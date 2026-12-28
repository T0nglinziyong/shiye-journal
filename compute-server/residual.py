"""Optional residual search. Only inspect unexplained space inside the occupied extent."""

import numpy as np, cv2
from fine_boundaries import seq
from extent import envelope
import fine_boundaries as E
from fast_split import _pack, _alpha


def missing(im, p, g, min_size=0.005, threshold=2.5):
    if len(g) < 3:
        return []
    x, y, r, t = p["bbox_xyxy"]
    crop = im[y:t, x:r]
    occ = E.owner(p, g)
    parent = _alpha(p)
    inside = (parent >= 128).view("uint8")
    free = cv2.erode(
        ((occ == 0) & (inside > 0)).view("uint8"),
        np.ones((5, 5), "uint8"),
        borderValue=0,
    )
    if free.sum() < 0.15 * p["area"]:
        return []
    coords = np.array(seq(g)) - [x, y, x, y]
    mass = np.array([q["area"] for q in g])
    l, u, b, d = envelope(coords, mass)
    free[:u] = 0
    free[d:] = 0
    free[:, :l] = 0
    free[:, b:] = 0
    if not free.any():
        return []
    rgb = cv2.GaussianBlur(crop, (3, 3), 0)
    rgb = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype("int16")
    sample = rgb[free > 0][::5]
    diff = np.abs(rgb - np.median(sample, axis=0).astype("int16")).max(2)
    mad = np.median(diff[free > 0])
    vals = []
    for f in [1.0, 1.35]:
        m = ((diff > max(13, mad * threshold) * f) & (free > 0)).view("uint8")
        m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((3, 3), "uint8"))
        cs = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0]
        candidates = []
        for c in cs:
            a, b1, w, h = cv2.boundingRect(c)
            if w * h < min_size * p["area"] or w * h > mass.max() or min(h, w) < 8:
                continue
            mask = cv2.drawContours(np.zeros_like(inside), [c], 0, 1, -1)
            if (
                np.sum(mask & free) < 0.98 * mask.sum()
                or mask.sum() < min_size * p["area"]
            ):
                continue
            rim = cv2.dilate(mask, np.ones((5, 5), "uint8")) - mask
            if (rim & free).sum() < 0.88 * rim.sum():
                continue
            candidates.append((mask & free).astype(bool))
        vals.append(candidates)
    ans = []
    for q in vals[0]:
        if not any((q & v).sum() >= 0.78 * (q | v).sum() for v in vals[1]):
            continue
        a = _pack(q, parent, x, y)
        if a:
            ans.append(a)
    return ans
