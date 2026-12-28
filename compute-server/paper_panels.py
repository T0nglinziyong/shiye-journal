"""Find adjoining printed panels on a flat, already rectified sheet.

Use coherent steps in paper tone, not the silhouette of the ink. This is an
optional fine layer. Never turn an arbitrary user rectangle into a mask.
"""

import cv2
import numpy as np


def _steps(rgb, span=9, floor=0.95):
    smooth = cv2.blur(rgb, (3, span))
    diff = cv2.absdiff(smooth[:, 3:], smooth[:, :-3])
    delta = cv2.max(cv2.max(diff[:, :, 0], diff[:, :, 1]), diff[:, :, 2])
    delta = np.pad(delta.astype(np.float32), ((0, 0), (2, 1)))
    # Large isolated jumps usually belong to the drawing, not the paper.
    relative = delta / (cv2.blur(delta, (19, 1)) + floor)
    strength = np.clip((relative - 0.85) * 0.8, 0, 1) * np.clip(1.45 - delta / 25, 0, 1)
    return cv2.dilate(strength, np.ones((1, 3), np.uint8))


def anchor_weight(box, pixels):
    """Broad masks can be carriers, so a half-page mask cannot veto a strong seam."""
    fraction = (box[2] - box[0]) * (box[3] - box[1]) / pixels
    return max(0.0, 1.0 - (2 * fraction) ** 2)


def _partition(maps, bounds, minimum, cuts, anchors):
    left, top, right, bottom = bounds
    best = (0.0, 0, 0)
    for axis, (a, b, lo, hi) in enumerate(((top, bottom, left, right), (left, right, top, bottom))):
        if hi - lo < 2 * minimum:
            continue
        values = maps[axis][a:b, lo:hi]
        first = values[: len(values) // 2].mean(axis=0)
        last = values[len(values) // 2 :].mean(axis=0)
        # A seam should continue across both halves and stand out against
        # neighbouring texture. Short strokes need stronger support.
        avg = (first + last) * 0.5 - 0.24 * abs(first - last)
        score = avg - 0.4 * cv2.blur(avg[None, :], (33, 1))[0] - 0.085 * (200 / (b - a) - 1)
        # A detected compact piece supports its sides and argues against
        # interpreting pattern strokes inside it as cutting lines.
        for rect in anchors:
            p, q = rect[axis], rect[axis + 2]
            overlap = min(b, rect[3 - axis]) - max(a, rect[1 - axis])
            if overlap > 0:
                distance = np.arange(lo, hi)
                weight = overlap / (b - a)
                score[(distance > p + 6) & (distance < q - 6)] -= 0.35 * weight * (rect[4] if len(rect) > 4 else 1.0)
                score[(abs(distance - p) <= 4) | (abs(distance - q) <= 4)] += 0.12 * weight
        k = int(np.argmax(score[minimum : len(avg) - minimum + 1])) + minimum
        best = max(best, (float(score[k]), axis, k + lo))
    score, axis, k = best
    if score < 0.34:
        return [bounds]
    cuts.append((axis, k, score))
    one, two = list(bounds), list(bounds)
    one[axis + 2] = two[axis] = k
    return _partition(maps, one, minimum, cuts, anchors) + _partition(
        maps, two, minimum, cuts, anchors
    )


def _stable_steps(rgb):
    # JPEG block edges are usually short. The geometric mean requires
    # support in both a narrow and a longer strip along the proposed seam.
    return cv2.sqrt(_steps(rgb, 9, 0.8) * _steps(rgb, 13, 0.8))


def sheet_parent(objects, shape):
    # A mask covering the page is the carrier itself, not a protected
    # individual decoration. Keep its extent as a hard mask for all children.
    h, w = shape[:2]
    if len(objects) == 1 and objects[0]["area"] >= 0.80 * w * h:
        return objects[0]
    return None


def sheet_fields(image, automatic=True):
    h, w = image.shape[:2]
    if min(w, h) < 320 or max(w, h) > 1024 or max(w, h) > 2.5 * min(w, h):
        return None
    ratio = 512 / max(w, h)
    small = cv2.resize(image, (round(w * ratio), round(h * ratio)), interpolation=cv2.INTER_AREA)
    # Restrict the full-frame interpretation to low-contrast paper with
    # visible print reaching the margins. Do not tile loose items on a desk.
    contrast = cv2.meanStdDev(small)[1].mean()
    margin_floor = min(10, contrast * 0.5) if automatic else 10
    if (
        contrast > 45
        or sum(
            cv2.meanStdDev(strip)[1].mean() < margin_floor
            for strip in (small[:32], small[-32:], small[:, :32], small[:, -32:])
        )
        >= 2
    ):
        return None
    if automatic:
        # Preserve fractional tone differences and bound the amplification
        # of noise. Never apply this normalization to the original or SAM.
        work = cv2.resize(
            image.astype(np.float32), (small.shape[1], small.shape[0]), interpolation=cv2.INTER_AREA
        )
        work *= 30 / np.clip(cv2.meanStdDev(work)[1].mean(), 16, 36)
        maps = (_stable_steps(work), _stable_steps(work.transpose(1, 0, 2)))
    else:
        # Manual prompts retain their original local edge measurements.
        maps = (_steps(small), _steps(small.transpose(1, 0, 2)))
    return maps


def sheet_layout(image, objects=None, *, prepared=None, soft_anchors=False):
    # Never substitute an inferred full page for a crowd of independent objects.
    if objects is not None and len(objects) > 6:
        return None
    h, w = image.shape[:2]
    ratio = 512 / max(w, h)
    maps = sheet_fields(image, objects is not None) if prepared is None else prepared[0]
    if maps is None:
        return None
    objects = objects or ()
    cuts = []
    anchors = []
    for o in () if sheet_parent(objects, image.shape) is not None else objects:
        x, y, r, b = o["bbox_xyxy"]
        if o["area"] >= 0.80 * (r - x) * (b - y):
            box = tuple(round(k * ratio) for k in (x, y, r, b))
            anchors.append((*box, anchor_weight(box, maps[0].size)) if soft_anchors else box)
    cells = _partition(maps, (0, 0, maps[0].shape[1], maps[0].shape[0]), 48, cuts, anchors)
    # Do not replace separate sheets with a coarser or equal-sized grid.
    if len(cells) <= max(4, len(objects)) or len({axis for axis, _, _ in cuts}) != 2:
        return None
    scale = (w / maps[0].shape[1], h / maps[0].shape[0])
    boxes = [[round(n * scale[j % 2]) for j, n in enumerate(cell)] for cell in cells]
    return boxes, maps, scale


def _track(values, edge, start, stop, scale, other, length, radius):
    """Fit a slightly varying boundary to the local colour steps."""
    pos = round(edge / scale)
    if pos <= 0 or pos >= values.shape[1]:
        return np.full(stop - start, edge, np.int32)
    u, v = max(0, pos - radius), min(values.shape[1], pos + radius + 1)
    a, b = round(start / other), round(stop / other)
    strip = values[a:b, u:v]
    coords = np.arange(u, v, dtype=np.float32)
    weights = cv2.blur(strip, (1, min(len(strip), 27))) ** 3
    weights *= np.exp(-0.5 * ((coords - pos) / max(radius * 0.5, 1)) ** 2)
    offset = (weights @ (coords - pos)) / (weights.sum(axis=1) + 0.05)
    return np.clip(
        np.rint(
            edge
            + scale
            * cv2.resize(offset[:, None], (1, stop - start), interpolation=cv2.INTER_LINEAR)[:, 0]
        ),
        0,
        length,
    ).astype(np.int32)


def _shape(layout, box, shape, radius):
    _, maps, (sx, sy) = layout
    h, w = shape
    x, y, r, b = box
    left, right = [_track(maps[0], p, y, b, sx, sy, w, radius) for p in (x, r)]
    top, bottom = [_track(maps[1], p, x, r, sy, sx, h, radius) for p in (y, b)]
    yy, xx = np.ogrid[y:b, x:r]
    return (xx >= left[:, None]) & (xx < right[:, None]) & (yy >= top) & (yy < bottom)


def manual_panel(layout, box, mask):
    if layout is None:
        return mask
    x, y, r, b = box
    if min(r - x, b - y) < 40:
        return mask
    cells, maps, scale = layout
    # Keep real die cuts inside a panel. Only straighten a near-complete
    # selection or a box aligned to all four sides of a measured cell.
    near = any(
        all(
            abs(a - c) <= max(8, 0.07 * size)
            for a, c, size in zip(box, cell, (r - x, b - y, r - x, b - y))
        )
        for cell in cells
    )
    if not near and mask[y:b, x:r].mean() < 0.60:
        return mask
    edges = []
    for j, edge in enumerate(box):
        axis = j % 2
        a, z = (y, b) if not axis else (x, r)
        length = mask.shape[1 - axis]
        factor = scale[axis]
        pos = round(edge / factor)
        window = max(2, round(min(12, 0.045 * ((r - x) if not axis else (b - y))) / factor))
        u, v = max(0, pos - window), min(maps[axis].shape[1], pos + window + 1)
        profile = maps[axis][round(a / scale[1 - axis]) : round(z / scale[1 - axis]), u:v].mean(
            axis=0
        )
        score = profile - 0.1 * abs(np.arange(u, v) - pos) / window
        k = int(np.argmax(score))
        if score[k] >= 0.32:
            edges.append((j, round((u + k) * factor)))
        elif min(edge, length - edge) <= window * factor:
            edges.append((j, edge))
    if not near and (len(edges) < 2 or (len(edges) == 2 and mask[y:b, x:r].mean() < 0.75)):
        return mask
    adjusted = list(map(int, box))
    for j, p in edges:
        limit = min(10, round(0.04 * ((r - x) if j % 2 == 0 else (b - y))))
        adjusted[j] = max(box[j] - limit, min(box[j] + limit, p))
    x, y, r, b = adjusted
    result = np.zeros_like(mask)
    result[y:b, x:r] = _shape(layout, adjusted, mask.shape, 2)
    return result


def fine_panels(image, objects):
    from fast_split import _pack, _alpha

    layout = sheet_layout(image, objects)
    if layout is None:
        return []
    cells, _, _ = layout
    parent = sheet_parent(objects, image.shape)
    allowed = np.full(image.shape[:2], 255, np.uint8)
    if parent is not None:
        left, top, right, bottom = parent["bbox_xyxy"]
        allowed.fill(0)
        allowed[top:bottom, left:right] = _alpha(parent)
    result = []
    for x, y, r, b in cells:
        region = _shape(layout, (x, y, r, b), image.shape[:2], 3)
        alpha = allowed[y:b, x:r]
        region &= alpha >= 128
        part = _pack(region, alpha, x, y)
        if part is None:
            return []
        result.append(part)
    return result
