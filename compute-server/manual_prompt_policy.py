"""Choose a SAM mask for a user-drawn box by its resulting boundary."""

import math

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


def select_manual_prompt_prediction(predict, box, image, largest_component):
    """Retry a poorly fitted box while rejecting SAM's white-page background.

    The expanded prompt sometimes yields a mask of the white space around the
    object, whose bounding box alone looks perfect. On a verified near-white
    page, its complement *inside the user's box* is model-derived foreground.
    Keep this special case narrow; on other backgrounds, never invert a mask.
    """
    height, width = image.shape[:2]
    x0, y0, x1, y1 = box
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

    def run(prompt):
        masks, scores, _ = predict(box=np.asarray(prompt, dtype=np.float32),
                                   multimask_output=True, return_logits=True)
        best = None
        for index, (raw, score) in enumerate(zip(masks, scores)):
            mask, _, _ = largest_component(raw > 0)
            if not np.any(mask):
                continue
            logits = raw
            confidence = float(score)
            if can_invert_background and float(white[mask].mean()) >= 0.80:
                inverse = np.zeros_like(mask)
                inverse[y0:y1, x0:x1] = ~mask[y0:y1, x0:x1]
                mask, _, _ = largest_component(inverse)
                if not np.any(mask):
                    continue
                if foreground_hint is not None:
                    mask &= foreground_hint
                    mask, _, _ = largest_component(mask)
                    if not np.any(mask):
                        continue
                logits = -raw
                # SAM's confidence applies to the background mask, not its
                # complement. Avoid presenting it as foreground confidence.
                confidence = min(confidence, 0.5)
            fit = mask_box_fit(mask, box)
            rank = (fit, confidence if math.isfinite(confidence) else float('-inf'))
            if best is None or rank > best[0]:
                best = (rank, mask, logits, confidence)
        if best is None:
            raise ValueError('SAM did not find a material in the manual box')
        return best[1], best[2], best[3], best[0][0]

    selected = run(box)
    if selected[3] >= 0.45:
        return selected[:3]
    for fraction in (0.04, 0.08):
        dx, dy = (x1-x0)*fraction, (y1-y0)*fraction
        expanded = [max(0, round(x0-dx)), max(0, round(y0-dy)),
                    min(width, round(x1+dx)), min(height, round(y1+dy))]
        if expanded == box:
            break
        try:
            candidate = run(expanded)
        except ValueError:
            continue
        if candidate[3] >= 0.65 and candidate[3] >= selected[3] + 0.20:
            return candidate[:3]
    return selected[:3]
