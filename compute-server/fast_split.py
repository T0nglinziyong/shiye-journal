"""Optional FastSAM children for the whole detector's immutable page regions."""
from collections import defaultdict
import base64
import zlib

import cv2
import numpy as np

from mask_alpha import remove_isolated_noise, soft_mask_alpha


def _prompts(image, detector, device):
    """One pass on the corrected page. Transfer cropped masks in one batch."""
    import torch

    with torch.inference_mode(), torch.autocast('cuda', enabled=False):
        result = detector.predict(cv2.cvtColor(image, cv2.COLOR_RGB2BGR),
                                  device=0 if device == 'cuda' else 'cpu',
                                  imgsz=768, conf=.60, iou=.9, max_det=160,
                                  retina_masks=True, verbose=False)[0]
        if result.masks is None or len(result.boxes) < 2:
            return []
        masks = result.masks.data
        if tuple(masks.shape[1:]) != image.shape[:2]:
            return []
        rows = result.boxes.data[:, :5].cpu().numpy()
        boxes = np.rint(rows[:, :4]).astype(int).tolist()
        parts = [mask[y:b, x:r].reshape(-1) for mask, (x, y, r, b) in zip(masks, boxes, strict=True)]
        data = torch.cat(parts).byte().cpu().numpy()
        at, proposals = 0, []
        for box, row, part in zip(boxes, rows, parts, strict=True):
            x, y, r, b = box
            mask = data[at:at+part.numel()].reshape(b-y, r-x)
            at += part.numel()
            proposals.append((box, float(row[4]), mask))
        return proposals


def _pack(mask, alpha, left, top):
    clean = remove_isolated_noise(mask)
    x, y, w, h = cv2.boundingRect(clean.view(np.uint8))
    if not w or not h:
        return None
    crop = np.s_[y:y+h, x:x+w]
    binary = clean[crop]
    soft = np.minimum(soft_mask_alpha(binary), alpha[crop])
    soft[~binary] = 0
    return dict(bbox_xyxy=[left+x, top+y, left+x+w, top+y+h], area=int(binary.sum()),
                maskAlphaZlib=base64.b64encode(zlib.compress(soft.tobytes(), 3)).decode())


def grouped_children(objects, proposals):
    """Assign each mask to at most one parent. Never split nested print details."""
    if not objects or len(proposals) < 2:
        return {}
    boxes = np.asarray([item['bbox_xyxy'] for item in objects])
    sizes = (boxes[:, 2:] - boxes[:, :2]).prod(1)
    order = np.argsort(sizes, kind='stable')
    parents, groups = {}, defaultdict(list)
    for (x, y, r, b), score, mask in proposals:
        if min(r-x, b-y) < 5 or not np.isfinite(score):
            continue
        size = (r-x)*(b-y)
        overlap = (np.minimum([r, b], boxes[:, 2:]) - np.maximum([x, y], boxes[:, :2]))
        possible = (overlap.clip(0).prod(1) >= size*.8) & (size < sizes*.87) & (size >= sizes*.003)
        for i in order[possible[order]]:
            item = objects[i]
            l, t, u, v = item['bbox_xyxy']
            if i not in parents:
                alpha = np.frombuffer(zlib.decompress(base64.b64decode(item['maskAlphaZlib'])),
                                      dtype=np.uint8).reshape(v-t, u-l)
                parents[i] = alpha, int(np.count_nonzero(alpha >= 128))
            alpha, parent_area = parents[i]
            x0, y0, x1, y1 = max(x, l), max(y, t), min(r, u), min(b, v)
            roi = np.s_[y0-t:y1-t, x0-l:x1-l]
            clipped = mask[y0-y:y1-y, x0-x:x1-x] & (alpha[roi] >= 128)
            n = cv2.countNonZero(clipped)
            if n < max(24, parent_area*.005, cv2.countNonZero(mask)*.88) or n > parent_area*.8:
                continue
            groups[i].append((score*n**.35, n, clipped, roi, x0, y0))
            break

    result = {}
    for i, candidates in groups.items():
        if len(candidates) < 2:
            continue
        alpha, parent_area = parents[i]
        used = np.zeros(alpha.shape, np.uint8)
        distinct = []
        for _, area, mask, roi, x, y in sorted(candidates, key=lambda row: -row[0]):
            # Rank whole pieces ahead of artwork contained within them.
            unique = mask & (1-used[roi])
            if cv2.countNonZero(unique) < max(area*.5, parent_area*.005):
                continue
            used[roi] |= unique
            distinct.append((unique, alpha[roi], x, y))
        if len(distinct) < 2:
            continue
        # Spend time on edge cleanup and encoding only after deduplication.
        children = [child for args in distinct if (child := _pack(*args))
                    and child['area'] >= parent_area*.005]
        if len(children) >= 2:
            result[int(i)] = children
    return result


def page_splits(image, objects, detector, device):
    if not objects or max(image.shape[:2]) > 1024:
        return {}
    return grouped_children(objects, _prompts(image, detector, device))
