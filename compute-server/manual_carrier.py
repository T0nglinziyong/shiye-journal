"""Conservative whole-carrier recovery for a user-drawn SAM box.

SAM may return ink or an object printed on a paper carrier instead of the
physical sheet. Only prefer a classical GrabCut result when the box itself
closely encloses one contrasting, nearly rectangular carrier.
"""

import cv2
import numpy as np


def _largest_filled_component(binary):
    count, labels, stats, _ = cv2.connectedComponentsWithStats(
        binary.astype(np.uint8), connectivity=8)
    if count < 2:
        return None
    index = int(np.argmax(stats[1:, cv2.CC_STAT_AREA])) + 1
    component = (labels == index).astype(np.uint8)
    size = max(3, round(min(binary.shape) * .01)) | 1
    component = cv2.morphologyEx(component, cv2.MORPH_CLOSE,
                                 cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (size, size)))
    contours, _ = cv2.findContours(component, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return None
    filled = np.zeros_like(component)
    cv2.drawContours(filled, contours, -1, 1, thickness=-1)
    return filled.astype(bool)


def whole_carrier_in_manual_box(image, box):
    """Return a physical sheet mask, or None if the evidence is ambiguous."""
    height, width = image.shape[:2]
    x0, y0, x1, y1 = map(int, box)
    bw, bh = x1 - x0, y1 - y0
    if bw < 40 or bh < 40 or x0 < 0 or y0 < 0 or x1 > width or y1 > height:
        return None
    # A surround is essential: if the user boxes the entire photograph,
    # GrabCut has no known background and can fabricate a rectangle.
    ring = max(8, round(min(bw, bh) * .04))
    if min(x0, y0, width - x1, height - y1) < ring:
        return None
    lab = cv2.cvtColor(image, cv2.COLOR_RGB2LAB)
    inset = max(4, round(min(bw, bh) * .05))
    interior = lab[y0 + inset:y1 - inset, x0 + inset:x1 - inset]
    exterior = np.concatenate((
        lab[y0 - ring:y0, x0:x1].reshape(-1, 3),
        lab[y1:y1 + ring, x0:x1].reshape(-1, 3),
        lab[y0:y1, x0 - ring:x0].reshape(-1, 3),
        lab[y0:y1, x1:x1 + ring].reshape(-1, 3)), axis=0)
    if interior.size == 0 or exterior.size == 0:
        return None
    contrast = np.linalg.norm(np.median(interior.reshape(-1, 3), axis=0).astype(float)
                              - np.median(exterior, axis=0).astype(float))
    if contrast < 18:
        return None
    # GrabCut only needs the user box and a narrow, known-background surround.
    # Working on the full corrected page spent most of its time on unrelated
    # pixels. Resize this local view for the proposal, then validate the mask
    # against the original-resolution geometry below.
    roi = image[y0 - ring:y1 + ring, x0 - ring:x1 + ring]
    scale = min(1.0, 512 / max(roi.shape[:2]))
    if scale < 1:
        working = cv2.resize(roi, (max(1, round(roi.shape[1] * scale)),
                                   max(1, round(roi.shape[0] * scale))),
                             interpolation=cv2.INTER_AREA)
    else:
        working = roi
    labels = np.zeros(working.shape[:2], np.uint8)
    rect = (round(ring * scale), round(ring * scale),
            max(1, round(bw * scale)), max(1, round(bh * scale)))
    try:
        cv2.grabCut(cv2.cvtColor(working, cv2.COLOR_RGB2BGR), labels,
                    rect, np.zeros((1, 65), np.float64),
                    np.zeros((1, 65), np.float64), 4, cv2.GC_INIT_WITH_RECT)
    except cv2.error:
        return None
    foreground = ((labels == cv2.GC_FGD) | (labels == cv2.GC_PR_FGD)).astype(np.uint8)
    if scale < 1:
        foreground = cv2.resize(foreground, (roi.shape[1], roi.shape[0]),
                                interpolation=cv2.INTER_NEAREST)
    original_size = np.zeros((height, width), np.uint8)
    original_size[y0 - ring:y1 + ring, x0 - ring:x1 + ring] = foreground
    mask = _largest_filled_component(original_size)
    if mask is None:
        return None
    ys, xs = np.nonzero(mask)
    left, top, right, bottom = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    carrier_width, carrier_height = right - left, bottom - top
    fill = mask.sum() / max(1, carrier_width * carrier_height)
    # Hand-drawn boxes often leave roughly 5–10% padding around each side.
    # Require a compact carrier, but do not require its bounds to fill the box.
    if (fill < .84 or carrier_width < bw * .82 or
            carrier_height < bh * .82 or
            min(left - x0, top - y0, x1 - right, y1 - bottom) < 1):
        return None
    return mask


def prefer_whole_carrier(image, box, sam_mask):
    """Keep the selected SAM mask unless the box evidences a whole carrier."""
    x0, y0, x1, y1 = map(int, box)
    if sam_mask.sum() >= (x1 - x0) * (y1 - y0) * .85:
        return sam_mask, False
    carrier = whole_carrier_in_manual_box(image, box)
    if carrier is None or sam_mask.sum() >= carrier.sum() * .88:
        return sam_mask, False
    return carrier, True
