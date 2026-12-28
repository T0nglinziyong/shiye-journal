"""Protect real gutters between compact items on an even light background."""

import cv2
import numpy as np

from fine_boundaries import boxes


def components(d, t):
    mask = (d > t).view("uint8")
    contours = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0]
    labels = np.zeros_like(mask)
    n = 0
    for c in contours:
        _x, _y, w, h = cv2.boundingRect(c)
        if min(w, h) < 8 or cv2.contourArea(c) < max(64.0, 0.0001 * mask.size):
            continue
        n += 1
        if n > 250:
            return None
        cv2.drawContours(labels, [c], -1, n, -1)
    return labels if n >= 2 else None


def agreement(a, b):
    joint = np.bincount((a.astype("int32") * 256 + b).ravel(), minlength=65536).reshape(
        (256, 256)
    )
    return joint[1:, 1:] / np.maximum(
        1, (joint.sum(1)[:, None] + joint.sum(0)[None, :] - joint)[1:, 1:]
    )


def spans(im):
    r, g, b = cv2.split(im)
    a = 255 - cv2.min(cv2.min(r, g), b)
    return a


def contrast(im):
    v = spans(im)
    # Infer the paper brightness from the outer rim; require a homogeneous ground.
    rim = np.concatenate(
        (v[:5].ravel(), v[-5:].ravel(), v[:, :5].ravel(), v[:, -5:].ravel())
    )
    base = int(np.median(rim))
    if base > 22 or np.mean(abs(rim.astype("int32") - base) < 8) < 0.6:
        return None
    if np.mean(v <= base + 5) < 0.075:
        return None
    return v, base


def separate(im):
    item = contrast(im)
    if item is None:
        return
    v, base = item
    a, b = [components(v, base + t) for t in (12, 24)]
    if a is None or b is None:
        return
    # Stable, compact foreground islands on a homogeneous page. Ignore dust
    # below a small fraction of the typical material area, weighted by pixels.
    tab = boxes(b)[1:].astype("float64")
    size = tab[:, 4]
    order = np.argsort(size)
    med = size[order[np.searchsorted(np.cumsum(size[order]), size.sum() / 2)]]
    w, h = (tab[:, 2:4] - tab[:, :2]).T
    keep = (size >= max(0.06 * med, 0.0006 * v.size)) & (
        np.minimum(w, h) >= 0.016 * min(v.shape)
    )
    if not 3 <= keep.sum() <= 100:
        return
    conf = agreement(b, a).max(1)
    total = size[keep].sum()
    if total < 0.35 * v.size or size.max() > 0.5 * total:
        return
    solid = total / (w[keep] * h[keep]).sum()
    stable = size[keep & (conf > 0.87)].sum() / total
    if solid < 0.92 or stable < 0.93:
        return
    lut = np.zeros(256, "uint8")
    lut[1:][keep] = np.arange(1, keep.sum() + 1)
    return lut[b]


def standalone(image):
    """Positive evidence for a digital page where A4 correction does not apply."""
    labels = separate(image)
    if labels is None:
        return None
    stats = boxes(labels)
    result = []
    for j in np.flatnonzero(stats[:, 4]):
        x, y, r, b, area = map(int, stats[j])
        result.append(
            {"bbox_xyxy": [x, y, r, b], "area": area, "segmentation": labels == j}
        )
    return sorted(result, key=lambda o: (o["bbox_xyxy"][1], o["bbox_xyxy"][0]))


def without_imprint(image, items):
    """Exclude a detached imprint only from the alternate fine layer."""
    if not 3 <= len(items) <= 100:
        return items
    h, w = image.shape[:2]
    coords = np.array([q["bbox_xyxy"] for q in items])
    widths, heights = (coords[:, 2:] - coords[:, :2]).T
    area = widths * heights
    large = (area >= 0.18 * area.max()) & (heights > 0.14 * h)
    if large.sum() < 2 or large.all() or area[large].sum() < 0.3 * w * h:
        return items
    y = coords[large, 3].max()
    if not 0.5 * h <= y < 0.97 * h:
        return items
    below = (coords[:, 1] >= y - 2) & ~large
    if not below.any():
        return items
    # Text requires an isolated baseline of numerous similar, neutral glyphs.
    # A small or low-lying object alone is never evidence of a footer.
    band = image[y:]
    gray = cv2.cvtColor(band, cv2.COLOR_RGB2GRAY)
    if np.mean(gray > 235) < 0.75:
        return items
    ink = (gray < 195).astype("uint8")
    rows = ink.sum(1) > 0.004 * w
    spans = np.flatnonzero(np.diff(np.r_[False, rows, False])).reshape(-1, 2)
    if len(spans) == 0:
        return items
    a, b = spans[0]
    if a < 2 or b - a > 0.24 * np.median(heights[large]):
        return items
    _, _, stats, _ = cv2.connectedComponentsWithStats(ink[a:b])
    x, _, dx, dy, size = stats[1:].T
    letters = (dy >= (b - a) * 0.35) & (dx < 2 * (b - a)) & (size >= 4)
    if (
        letters.sum() < 10
        or np.ptp(x[letters]) < 0.32 * w
        or size[letters].sum() < size.sum() * 0.65
    ):
        return items
    if np.quantile(dx[letters], 0.9) > 1.4 * (b - a):
        return items
    lettering = band[a:b][ink[a:b] > 0]
    if np.mean(np.ptp(lettering, axis=1) > 30) > 0.12:
        return items
    # Keep anything outside the line except a compact centered signature.
    on_line = (
        below
        & (coords[:, 1] < y + b)
        & (coords[:, 3] > y + a)
        & (heights <= 2 * (b - a))
    )
    # A detector may return the signature alone or the entire sparse band.
    # Only consider the latter if the tail is blank or monochrome and compact.
    yy, xx = np.nonzero(ink[b:])
    signature = not xx.size or (
        np.ptp(xx) < 0.20 * w
        and abs((int(xx.max()) + int(xx.min())) / 2 - w / 2) < 0.06 * w
        and len(xx) < size.sum() * 0.6
        and np.quantile(np.ptp(band[b:][ink[b:] > 0], axis=1), 0.9) < 30
    )
    if signature:
        on_line |= (
            below
            & (coords[:, 1] < y + b)
            & (coords[:, 3] > y + a)
            & (widths > 0.5 * w)
            & (heights < 0.17 * h)
        )
    extra = below & ~on_line
    if signature and extra.any():
        l, t = coords[extra, :2].min(0)
        r, v = coords[extra, 2:].max(0)
        if (
            t >= y + b
            and r - l < 0.18 * w
            and abs((l + r) / 2 - w / 2) < 0.06 * w
            and v - t < 4 * (b - a)
            and ink[b:].sum() < ink[a:b].sum() * 0.6
        ):
            on_line |= extra
    return [q for q, drop in zip(items, on_line) if not drop]


def printed_cards(image, objects):
    """A white gutter grid and repeated filled rectangles support keeping each card."""
    if len(objects) < 3:
        return set()
    h, w = image.shape[:2]
    table = np.array([o["bbox_xyxy"] for o in objects])
    widths, heights = (table[:, 2:] - table[:, :2]).T
    boxes = widths * heights
    filled = np.array([o["area"] for o in objects]) / boxes
    strong = (filled > 0.9) & (boxes > 0.02 * h * w)
    # Only repeated sizes can vote. A large collection sheet beside smaller
    # cards must retain its own split decision.
    if strong.sum() < 3:
        return set()
    same_size = abs(np.log(boxes / np.median(boxes[strong]))) < np.log(1.5)
    strong &= same_size
    if strong.sum() < 3 or boxes[strong].sum() < 0.40 * h * w:
        return set()
    white = spans(image) < 40
    axes = 0
    for axis in (0, 1):
        tracks = white.mean(axis=axis)
        mid = np.flatnonzero(tracks > 0.8)
        mid = mid[(mid > 0.1 * len(tracks)) & (mid < 0.9 * len(tracks))]
        lo = table[strong, axis + 2].min()
        hi = table[strong, axis].max()
        axes += int(np.any((mid >= lo - 2) & (mid <= hi + 2)))
    if axes < 2:
        if axes != 1 or len(without_imprint(image, objects)) == len(objects):
            return set()
        # For a single strip also require independently aligned opposite sides.
        if not any(
            np.ptp(table[strong][:, [j, j + 2]], axis=0).max() < 0.04 * max(w, h)
            for j in [0, 1]
        ):
            return set()
    return set(np.flatnonzero(strong))
