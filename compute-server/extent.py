"""Estimate the occupied rectangle from known pieces, in the parent's axes."""

import numpy as np, cv2
from fast_split import _alpha
from fine_peers import geometry
import fine_boundaries as e


def envelope(b, weights):
    # Trim coordinates by mass, not count, so several little outliers cannot pull a side.
    pts = []
    for col, a in enumerate(b.T):
        order = np.argsort(a if col < 2 else -a)
        cut = np.cumsum(weights[order])
        pts.append(a[order[np.searchsorted(cut, cut[-1] * 0.035)]])
    return np.array(pts)


def interior(im, p, g, debug=False):
    mask = _alpha(p)
    aligned, tf = geometry(im, mask)
    h, w = mask.shape
    valid = cv2.warpAffine(mask, tf, (w, h), flags=cv2.INTER_NEAREST) >= 128
    labels = e.owner(p, g)
    current = cv2.warpAffine(labels, tf, (w, h), flags=cv2.INTER_NEAREST)
    coords = np.array(
        [cv2.boundingRect((current == i).view("uint8")) for i in range(1, len(g) + 1)]
    )
    coords[:, 2:] += coords[:, :2]
    mass = np.array([q["area"] for q in g])
    l, t, r, b = envelope(coords, mass)
    # Estimate stock colour from the strip between the support envelope and the page edge.
    band = valid.copy()
    band[t:b, l:r] = False
    band &= (
        cv2.erode(valid.view("uint8"), np.ones((13, 13), "uint8"), borderValue=0) > 0
    )
    if not band.any():
        return
    pixels = aligned[band][::5]
    colour = np.median(pixels, axis=0)
    delta = np.max(np.abs(aligned - colour), axis=2)
    spread = np.median(delta[band])
    pad = round(min(r - l, b - t) * 0.045)
    region = np.zeros_like(valid)
    region[max(0, t - pad) : b + pad, max(0, l - pad) : r + pad] = True
    region &= valid
    # Look for empty but non-background area in the inferred support.
    weight = delta / (delta + spread + 10)
    footprint = region.sum()
    if not footprint:
        return
    target = np.median(mass)
    proposals = {}
    for threshold in np.maximum(12, spread * 2) * np.array([1.0, 1.6, 2.5, 4.0]):
        field = cv2.morphologyEx(
            ((delta > threshold) & region).view("uint8"),
            cv2.MORPH_OPEN,
            np.ones((3, 3), "uint8"),
        )
        for contour in cv2.findContours(
            field, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE
        )[0]:
            x, y, u, v = cv2.boundingRect(contour)
            a = x + u
            z = y + v
            if min(u, v) < 20 or min(x, y, w - a, h - z) < 6 or u * v < target:
                continue
            hit = np.bincount(current[y:z, x:a].ravel(), minlength=len(g) + 1)
            contained = hit[1:] > 0.8 * mass
            # A cut must explain more visible content than it destroys.
            unexplained = current[y:z, x:a] == 0
            gain = weight[y:z, x:a][unexplained].sum()
            conflict = (
                hit[1:][~contained].sum() + (mass - hit[1:])[contained].clip(0).sum()
            )
            sides = []
            for arr, k, low, high, sign in [
                (delta, x, y, z, 1),
                (delta, a, y, z, -1),
                (delta.T, y, x, a, 1),
                (delta.T, z, x, a, -1),
            ]:
                q = arr[low + 2 : high - 2, k - 6 : k + 6]
                if sign < 0:
                    q = q[:, ::-1]
                step = q[:, 3:] - q[:, :-3]
                sides.append(np.clip(step / (spread + 20), -1, 1).mean(0).max())
            evidence = min(sides)
            value = (gain - 3 * conflict) * evidence - 0.28 * target - 0.05 * u * v
            if debug and u * v > target * 1.5:
                print(
                    [x, y, a, z],
                    round(value),
                    np.round(sides, 2),
                    int(gain),
                    int(conflict),
                )
            if value > 0:
                proposals[x, y, a, z] = (value, contained)
    added = 0
    for (x, y, a, z), (value, contained) in sorted(
        proposals.items(), key=lambda q: -q[1][0]
    ):
        frame = np.zeros_like(labels)
        frame[y:z, x:a] = 1
        take = (
            cv2.warpAffine(
                frame, tf, (w, h), flags=cv2.INTER_NEAREST | cv2.WARP_INVERSE_MAP
            )
            > 0
        ) & (mask >= 128)
        if not take.any() or labels[take].max() > len(g):
            continue
        labels[np.isin(labels, np.flatnonzero(contained) + 1)] = 0
        added += 1
        labels[take] = len(g) + added
    if added:
        return e.pack_regions(p, labels)
