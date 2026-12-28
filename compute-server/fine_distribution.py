"""Find a filled regular matrix of prints with white gutters, at input resolution."""

import itertools

import cv2
import numpy as np


def _runs(rgb, ink):
    edges = np.flatnonzero(np.diff(np.pad((ink.mean(0) > 0.1).astype("int8"), 1)))
    spans = edges.reshape(-1, 2)
    if len(spans) < 3:
        return
    widths = spans[:, 1] - spans[:, 0]
    unit = float(np.median(widths))
    if unit < 12 or np.mean(abs(widths / unit - 1) < 0.14) < 0.7:
        return
    parts = []
    for (x, y), width in zip(spans, widths):
        n = round(width / unit)
        if not 1 <= n <= 4 or abs(width / (n * unit) - 1) > 0.15:
            return
        cuts = [x]
        for i in range(1, n):
            # An unbroken band only qualifies at a sharp, supported transition.
            q = round(x + i * width / n)
            rad = max(3, round(unit * 0.06))
            z = rgb[:, q - rad - 1 : q + rad + 1]
            profile = (cv2.absdiff(z[:, :-1], z[:, 1:]).max(2) > 12).mean(0)
            if profile.max() < 0.35 or profile.max() < 0.13 + np.median(profile):
                return
            cuts.append(q - rad + int(profile.argmax()))
        cuts.append(y)
        parts.extend(itertools.pairwise(cuts))
    return parts


def tile_sheet(rgb):
    r, g, b = cv2.split(rgb)
    level = cv2.min(cv2.min(r, g), b)
    ink = level < 241
    if ink.all():
        # A dimmed scan can still have a flat paper white. Require a repeated
        # bright level before rescaling. Cell and gutter tests remain unchanged.
        white = int(level.max())
        if white < 180 or np.count_nonzero(level >= white - 1) < 0.05 * level.size:
            return
        ink = level < round(241 * white / 255)
    if not 0.35 <= ink.mean() <= 0.93:
        return
    xs = _runs(rgb, ink)
    if not xs:
        return
    ys = _runs(rgb.transpose(1, 0, 2), ink.T)
    if not ys or not 12 <= len(xs) * len(ys) <= 250:
        return
    frame = np.zeros(ink.shape, "uint8")
    for j, (y, b) in enumerate(ys):
        for i, (x, r) in enumerate(xs):
            frame[y:b, x:r] = j * len(xs) + i + 1
    fill = np.bincount(frame[ink], minlength=256) / np.maximum(
        1, np.bincount(frame.ravel(), minlength=256)
    )
    cells = fill[1 : 1 + len(xs) * len(ys)]
    if np.any(cells < 0.1) or np.mean(cells > 0.3) < 0.95:
        return
    return frame


def disconnected(p, children):
    """Use only independent, already visible components backed by child masks."""
    from fast_split import _alpha

    mask = (_alpha(p) >= 128).view("uint8")
    count, ids, stats, _ = cv2.connectedComponentsWithStats(mask, 8)
    if count <= len(children):
        return False
    x, y, _, _ = p["bbox_xyxy"]
    used = set()
    for child in children:
        a, b, c, d = child["bbox_xyxy"]
        occupied = ids[b - y : d - y, a - x : c - x][_alpha(child) >= 128]
        hist = np.bincount(occupied, minlength=count)
        q = int(hist[1:].argmax() + 1)
        if q in used or hist[q] < 0.75 * (len(occupied) + stats[q, 4] - hist[q]):
            return False
        used.add(q)
    return stats[list(used), 4].sum() >= 0.75 * p["area"]


def outline_support(image, objects, candidates):
    """Confirm repeated split evidence on opaque collages.

    Require independent groups to agree. A single decorative border, a
    dominant illustration or a few tiny lettering strokes cannot trigger it.
    Return only indices of existing groups. Never invent a new outline.
    """
    from fast_split import _alpha

    possible = []
    for j, (parent, group) in enumerate(zip(objects, candidates)):
        if len(group) < 3:
            continue
        x, y, r, b = parent["bbox_xyxy"]
        mass = np.array([part["area"] for part in group], float)
        if (
            parent["area"] >= 0.8 * (b - y) * (r - x)
            and mass.sum() >= 0.25 * parent["area"]
            and mass.sum() ** 2 >= 2 * (mass @ mass)
        ):
            possible.append(j)
    if len(possible) < 2:
        return set()
    gray = cv2.cvtColor(image, cv2.COLOR_RGB2GRAY)
    close = cv2.dilate(cv2.Canny(gray, 40, 90), np.ones((5, 5), "uint8"))
    kernel = np.ones((3, 3), "uint8")

    def fraction(part):
        x, y, r, b = part["bbox_xyxy"]
        binary = (_alpha(part) >= 128).view("uint8")
        perimeter = binary - cv2.erode(binary, kernel, borderValue=0)
        return cv2.countNonZero(cv2.bitwise_and(perimeter, close[y:b, x:r])) / max(
            1, cv2.countNonZero(perimeter)
        )

    strong = set()
    for j in possible:
        if (
            np.median([fraction(part) for part in candidates[j]]) - fraction(objects[j])
            > 0.20
        ):
            strong.add(j)
    return strong if len(strong) >= 2 else set()
