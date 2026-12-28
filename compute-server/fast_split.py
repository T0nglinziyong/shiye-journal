"""Optional FastSAM children for the whole detector's immutable page regions."""
from collections import defaultdict
import base64
import zlib
import time
import traceback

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


def _pack(mask, alpha, left, top, *, geometry_only=False):
    clean = remove_isolated_noise(mask)
    x, y, w, h = cv2.boundingRect(clean.view(np.uint8))
    if not w or not h:
        return None
    crop = np.s_[y:y+h, x:x+w]
    binary = clean[crop]
    if geometry_only:
        return dict(bbox_xyxy=[left+x, top+y, left+x+w, top+y+h], area=int(binary.sum()))
    soft = np.minimum(soft_mask_alpha(binary), alpha[crop])
    soft[~binary] = 0
    return dict(bbox_xyxy=[left+x, top+y, left+x+w, top+y+h], area=int(binary.sum()),
                maskAlphaZlib=base64.b64encode(zlib.compress(soft.tobytes(), 3)).decode())


def _alpha(item):
    x, y, r, b = item['bbox_xyxy']
    raw = zlib.decompress(base64.b64decode(item['maskAlphaZlib']))
    return np.frombuffer(raw, dtype=np.uint8).reshape(b-y, r-x)


def grouped_children(objects, proposals, *, geometry_only=False):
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
                alpha = _alpha(item)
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
        children = [child for args in distinct if (child := _pack(*args, geometry_only=geometry_only))
                    and child['area'] >= parent_area*.005]
        if len(children) >= 2:
            result[int(i)] = children
    return result


def finish_children(image, parent, children):
    """Share the whole-object contour pass without growing into a sibling."""
    from smart_contour import finish_region

    left, top, _, _ = parent['bbox_xyxy']
    free = _alpha(parent) >= 128
    regions = []
    for child in children:
        x, y, r, b = child['bbox_xyxy']
        roi = free[y-top:b-top, x-left:r-left]
        binary = _alpha(child) >= 128
        roi[binary] = False
        regions.append((roi, binary))
    for child, (roi, binary) in zip(children, regions, strict=True):
        finish_region(image, child, allowed=roi | binary)
        if 'contourDelta' in child:
            delta = np.frombuffer(zlib.decompress(base64.b64decode(child['contourDelta'])),
                                  dtype=np.uint8).reshape(roi.shape)
            roi[(_alpha(child) ^ delta) >= 128] = False


def page_splits(image, objects, detector, device, predictor=None, timing=None, pool=None, capture=None):
    try:
        if not objects or max(image.shape[:2]) > 1024:
            return {}
        from orient import apply
        raw = apply(image,objects,detector,device,_prompts,3)
        if capture is not None: capture["raw25"] = raw
        sources = grouped_children(objects, raw)
        if capture is not None and predictor is not None and sources:
            try:
                from fine_engine import features
                capture["context"] = features(objects, image, predictor, raw)
            except Exception:
                traceback.print_exc()
        if sources and predictor is not None:
            start = time.perf_counter()
            try:
                sources = refine_children(image, objects, sources, predictor)
            except Exception:
                if timing is not None:
                    timing["splitRefineFailed"] = True
                traceback.print_exc()
            if timing is not None:
                timing["splitRefineMs"] = round(1000*(time.perf_counter()-start))
    finally:
        if predictor is not None:
            predictor.reset_predictor()
    if sources and capture is not None and capture.get("context") is not None:
        # The fine engine only reads original alpha. Large, fully replaced
        # groups would otherwise run the entire contour pass twice.
        pending = [i for i, children in sources.items() if len(children) >= 8]
        if pending:
            capture["pending"] = pending
    else:
        pending = ()
    if sources:
        start = time.perf_counter()
        def finish(i):
            finish_children(image, objects[i], sources[i])
        list((pool.map if pool else map)(finish, [i for i in sources if i not in pending]))
        if timing is not None:
            timing["splitContourMs"] = round(1000*(time.perf_counter()-start))
    return sources


def complete_pending(image, objects, pending, pool):
    """Contour metadata, not object identity, indicates a completed replacement."""
    def complete_group(i):
        parent = objects[i]
        children = parent.get("subregions", ())
        if any("contourBox" not in item for item in children):
            finish_children(image, parent, children)
    list(pool.map(complete_group, pending))


def _decode_children(predictor, boxes, crops):
    """Reuse the page embedding. Transfer cropped binary pixels, not page logits."""
    import torch

    with torch.inference_mode(), torch.autocast('cuda', dtype=torch.bfloat16):
        for i in range(0, len(boxes), 16):
            prompts = np.asarray(boxes[i:i+16], np.float32)
            # The public numpy API copies full resolution float maps for every box.
            _, _, _, encoded = predictor._prep_prompts(None, None, prompts, None, True)
            masks, scores, _ = predictor._predict(None, None, encoded, None, False,
                                                  return_logits=False)
            parts = [m[y:b, x:r].reshape(-1)
                     for m, (x, y, r, b) in zip(masks[:, 0], crops[i:i+16], strict=True)]
            data = torch.cat(parts).byte().cpu().numpy()
            offset = 0
            for part, score in zip(parts, scores.flatten().tolist(), strict=True):
                yield data[offset:offset+part.numel()], score
                offset += part.numel()


def refine_children(image, objects, sources, predictor):
    """One refinement per existing child. Reserve all original siblings first."""
    gray = cv2.GaussianBlur(cv2.cvtColor(image, cv2.COLOR_RGB2GRAY), (5, 5), 1.)
    gradient = cv2.magnitude(cv2.Sobel(gray, cv2.CV_32F, 1, 0),
                             cv2.Sobel(gray, cv2.CV_32F, 0, 1))
    kernel = np.ones((3, 3), np.uint8)

    def support(mask, edges):
        rim = cv2.morphologyEx(mask.view(np.uint8), cv2.MORPH_GRADIENT, kernel,
                               borderType=cv2.BORDER_CONSTANT, borderValue=0)
        return cv2.mean(edges, mask=rim)[0]

    boxes, crops, rows = [], [], []
    result = {}
    for i, children in sources.items():
        parent = _alpha(objects[i])
        l, t, u, v = objects[i]['bbox_xyxy']
        used = parent < 128
        minimum = .005 * np.count_nonzero(~used)
        result[i] = list(children)
        for j, child in enumerate(children):
            x, y, r, b = child['bbox_xyxy']
            old = _alpha(child) >= 128
            used[y-t:b-t, x-l:r-l] |= old
            left, top, right, bottom = max(l, x-4), max(t, y-4), min(u, r+4), min(v, b+4)
            roi = np.s_[top-t:bottom-t, left-l:right-l]
            prior = np.zeros_like(used[roi])
            prior[y-top:b-top, x-left:r-left] = old
            boxes.append(child['bbox_xyxy'])
            crops.append((left, top, right, bottom))
            rows.append((i, j, prior, used[roi], parent[roi], minimum))
    decoded = _decode_children(predictor, boxes, crops)
    for row, crop, (pixels, score) in zip(rows, crops, decoded, strict=True):
        i, j, prior, reserved, alpha, minimum = row
        mask = pixels.reshape(prior.shape).astype(bool) & (~reserved | prior)
        # Reject a change of subject, e.g. ink alone instead of the entire stamp.
        if not score >= .86 or (mask & prior).sum() < .65 * (mask | prior).sum():
            continue
        # Reject weak interior cutouts and shifts away from visible edges.
        x, y, r, b = crop
        edges = gradient[y:b, x:r]
        if support(mask, edges) <= 1.02 * support(prior, edges):
            continue
        child = _pack(mask, alpha, x, y)
        if child and child['area'] >= minimum:
            reserved |= mask
            result[i][j] = child
    return result
