"""Compare SAM2 and GrabCut candidates for a user-drawn material box."""

import math
import sys

import cv2
import numpy as np


def mask_box_fit(mask, box):
    """IoU between the selected connected mask's bounds and the drawn box."""
    ys, xs = np.nonzero(mask)
    if not len(xs):
        return 0.0
    x0, y0, x1, y1 = map(float, box)
    left, top = float(xs.min()), float(ys.min())
    right, bottom = float(xs.max() + 1), float(ys.max() + 1)
    overlap = max(0, min(x1, right) - max(x0, left)) * max(
        0, min(y1, bottom) - max(y0, top))
    prompt_area = (x1 - x0) * (y1 - y0)
    bounds_area = (right - left) * (bottom - top)
    return overlap / (prompt_area + bounds_area - overlap)


def select_manual_prompt_mask(masks, scores, box, largest_component):
    """Return (connected mask, mask index) with box fit before SAM confidence.

    A box prompt is the user's intended material boundary. SAM's predicted IoU
    describes its confidence in a mask, not whether that mask covers the whole
    object the user enclosed. Compare the bounds of the mask we will actually
    return, after disconnected islands have been removed.
    """
    x0, y0, x1, y1 = map(float, box)
    prompt_area = (x1 - x0) * (y1 - y0)
    if prompt_area <= 0 or len(masks) != len(scores):
        raise ValueError("Invalid SAM manual prompt")
    best = None
    for index, (mask, score) in enumerate(zip(masks, scores)):
        connected, _, _ = largest_component(mask > 0)
        if not np.any(connected):
            continue
        fit = mask_box_fit(connected, box)
        confidence = float(score)
        rank = (fit, confidence if math.isfinite(confidence) else float("-inf"))
        if best is None or rank > best[0]:
            best = (rank, connected, index)
    if best is None:
        raise ValueError("SAM did not find a material in the manual box")
    return best[1], best[2]


def _mask_support(mask, box):
    x0, y0, x1, y1 = box
    width, height = x1-x0, y1-y0
    cx0, cx1 = x0+round(width*.35), max(x0+round(width*.65), x0+round(width*.35)+1)
    cy0, cy1 = y0+round(height*.35), max(y0+round(height*.65), y0+round(height*.35)+1)
    edge_x, edge_y = max(2, round(width*.06)), max(2, round(height*.06))
    edge_pixels = np.concatenate((
        mask[y0:y0+edge_y, x0:x1].ravel(),
        mask[y1-edge_y:y1, x0:x1].ravel(),
        mask[y0:y1, x0:x0+edge_x].ravel(),
        mask[y0:y1, x1-edge_x:x1].ravel()))
    return float(mask[cy0:cy1, cx0:cx1].mean()), float(edge_pixels.mean())


def _candidate_rank(mask, box, confidence):
    x0, y0, x1, y1 = box
    box_area = (x1-x0)*(y1-y0)
    ys, xs = np.nonzero(mask)
    area = len(xs)
    if area < max(8, box_area*.005):
        return None
    inside_area = int(mask[y0:y1, x0:x1].sum())
    if inside_area / area < .55 or area > box_area*1.2:
        return None
    # A page background may look huge and perfectly centered. It is not the
    # material the user enclosed, even when its bounding box fits the prompt.
    height, width = mask.shape
    reaches = sum((xs.min() <= 1, ys.min() <= 1,
                   xs.max() >= width-2, ys.max() >= height-2))
    if reaches >= 3 and area > box_area*.9:
        return None
    center, _ = _mask_support(mask, box)
    offset = math.hypot((float(xs.mean())-(x0+x1)/2)/(x1-x0),
                        (float(ys.mean())-(y0+y1)/2)/(y1-y0))
    coverage = min(1., inside_area/(box_area*.8))
    centrality = max(0., 1.-2.*offset)
    fit = mask_box_fit(mask, box)
    confidence = float(confidence)
    confidence = max(0., min(1., confidence)) if math.isfinite(confidence) else 0.
    score = (.38*center + .38*coverage + .14*centrality + .06*fit +
             .04*confidence)
    return (score, inside_area, confidence)


def select_manual_prompt_prediction(predict, box, image, largest_component,
                                    carrier_future=None):
    """Compare SAM masks, credible background inversions and an optional GrabCut.

    The user's box supplies a soft center/size prior, not a demand that every
    mask's bounding rectangle fit it. GrabCut is started by the caller before
    SAM image encoding so its CPU work can overlap the model's GPU work.
    """
    height, width = image.shape[:2]
    x0, y0, x1, y1 = box
    if not (0 <= x0 < x1 <= width and 0 <= y0 < y1 <= height):
        raise ValueError('Invalid SAM manual prompt')
    white = np.min(image, axis=2) >= 245
    border = np.concatenate((white[y0, x0:x1], white[y1-1, x0:x1],
                             white[y0:y1, x0], white[y0:y1, x1-1]))
    can_invert_background = float(white.mean()) >= 0.35 and \
        float(border.mean()) >= 0.70
    foreground_hint = None
    if can_invert_background:
        nonwhite = (np.min(image, axis=2) < 245).astype(np.uint8)
        hint = np.zeros((height, width), dtype=np.uint8)
        hint[y0:y1, x0:x1] = nonwhite[y0:y1, x0:x1]
        hint = cv2.morphologyEx(hint, cv2.MORPH_CLOSE,
                                np.ones((5, 5), dtype=np.uint8))
        hint, _, _ = largest_component(hint)
        if np.any(hint) and mask_box_fit(hint, box) >= 0.50:
            contours, _ = cv2.findContours(hint.astype(np.uint8),
                                           cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            filled = np.zeros((height, width), dtype=np.uint8)
            cv2.drawContours(filled, contours, -1, 1, -1)
            foreground_hint = cv2.dilate(filled, np.ones((5, 5), dtype=np.uint8)) > 0

    # A neutral non-white page can also be returned as a background mask.
    # Compare its color to the visible surround before trying the complement.
    ring = max(3, round(min(x1-x0, y1-y0)*.03))
    surround = []
    for crop in (image[max(0,y0-ring):y0, x0:x1],
                 image[y1:min(height,y1+ring), x0:x1],
                 image[y0:y1, max(0,x0-ring):x0],
                 image[y0:y1, x1:min(width,x1+ring)]):
        if crop.size:
            surround.append(crop.reshape(-1,3)[::4])
    surround_color = np.median(np.concatenate(surround),axis=0) if surround else None

    candidates = []

    def offer(mask, logits, confidence, source):
        rank = _candidate_rank(mask, box, confidence)
        if rank is not None:
            candidates.append((rank, mask, logits, confidence, source))

    def collect(masks, scores):
        for raw, score in zip(masks, scores):
            mask, _, _ = largest_component(raw > 0)
            if not np.any(mask):
                continue
            confidence = float(score)
            center, edge = _mask_support(mask, box)
            covered = float(mask[y0:y1,x0:x1].mean())
            background_shape = center < .30 and edge >= .55 and .15 <= covered <= .90
            if background_shape:
                page_like = can_invert_background and float(white[mask].mean()) >= .80
                if not page_like and surround_color is not None:
                    pixels = image[mask][::8].astype(float)
                    if len(pixels):
                        similarity = np.linalg.norm(pixels-surround_color,axis=1)
                        page_like = float(np.mean(similarity < 22)) >= .70
                if not page_like:
                    continue
                inverse = np.zeros_like(mask)
                inverse[y0:y1, x0:x1] = ~mask[y0:y1, x0:x1]
                mask, _, _ = largest_component(inverse)
                if not np.any(mask):
                    continue
                if foreground_hint is not None and can_invert_background:
                    mask &= foreground_hint
                    mask, _, _ = largest_component(mask)
                    if not np.any(mask):
                        continue
                inverse_coverage = float(mask[y0:y1,x0:x1].mean())
                inverse_center, _ = _mask_support(mask, box)
                if .12 <= inverse_coverage <= .85 and inverse_center >= .50:
                    # SAM confidence describes the background, not its inverse.
                    offer(mask, -raw, min(confidence,.5), 'sam-inverse')
            else:
                offer(mask, raw, confidence, 'sam')

    # SAM2 accepts multiple box prompts against one cached image embedding.
    # A modest expansion can expose a complete object or a background-with-hole
    # mask when the exact user box only yields a small detail.
    dx, dy = (x1-x0)*.04, (y1-y0)*.04
    expanded = [max(0, round(x0-dx)), max(0, round(y0-dy)),
                min(width, round(x1+dx)), min(height, round(y1+dy))]
    prompts = [box] if expanded == box else [box, expanded]
    masks, scores, _ = predict(box=np.asarray(prompts, dtype=np.float32),
                               multimask_output=True, return_logits=True)
    masks, scores = np.asarray(masks), np.asarray(scores)
    # SAM2 keeps a batch dimension for two prompts. Accept a single prompt
    # returned without that dimension for compatible predictor implementations.
    if masks.ndim == 3 and len(prompts) == 1:
        masks, scores = masks[None], scores[None]
    if masks.ndim != 4 or scores.shape != masks.shape[:2] or len(masks) != len(prompts):
        raise ValueError('Invalid batched SAM manual prediction')
    for prompt_masks, prompt_scores in zip(masks, scores):
        collect(prompt_masks, prompt_scores)

    if carrier_future is not None:
        try:
            carrier = carrier_future.result()
        except Exception as error:
            print(f'Optional GrabCut candidate failed: {error}', file=sys.stderr)
            carrier = None
        if carrier is not None:
            offer(carrier, None, .5, 'grabcut')
    if not candidates:
        raise ValueError('SAM did not find a material in the manual box')
    _, mask, logits, confidence, _ = max(candidates, key=lambda item:item[0])
    return mask, logits, confidence
