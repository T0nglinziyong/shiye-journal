"""Choose a SAM mask for a user-drawn box by its resulting boundary."""

import math

import numpy as np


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
        ys, xs = np.nonzero(connected)
        if not len(xs):
            continue
        left, top = float(xs.min()), float(ys.min())
        right, bottom = float(xs.max() + 1), float(ys.max() + 1)
        overlap = max(0, min(x1, right) - max(x0, left)) * max(
            0, min(y1, bottom) - max(y0, top))
        bounds_area = (right - left) * (bottom - top)
        fit = overlap / (prompt_area + bounds_area - overlap)
        confidence = float(score)
        rank = (fit, confidence if math.isfinite(confidence) else float("-inf"))
        if best is None or rank > best[0]:
            best = (rank, connected, index)
    if best is None:
        raise ValueError("SAM did not find a material in the manual box")
    return best[1], best[2]
