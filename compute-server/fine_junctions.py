"""Repair a misplaced T junction only when a pattern continues across its bar.

The supplied bounds are the per-label [x0,y0,x1,y1,area] table for owner.
No I/O, state, learned thresholds, or access to ground truth. On an abstention
return the input itself. Call on dense rectangular partitions after cleanup.
"""

import cv2
import numpy as np


def _repeat_score(strip, split):
    # Query crosses the current seam. Search only *inside* the same strip,
    # far enough from it to avoid matching adjoining pixels of that query.
    h, w = strip.shape[:2]
    r = min(w // 4, split // 2, (h - split) // 5)
    if r < 10:
        return 0.0
    dx = max(2, w // 24)
    query = strip[split - r : split + r, 2 * dx : -2 * dx]
    target = strip[split + r :, dx:-dx]
    corr = cv2.matchTemplate(target, query, cv2.TM_CCOEFF_NORMED)
    score = 1.0
    for _ in range(2):
        _, high, _, (x, y) = cv2.minMaxLoc(corr)
        score = min(score, high)
        if score < 0.65:
            return score
        # A blank or unrelated half must not borrow its neighbor's match.
        for off in (0, r):
            ref = query[off : off + r]
            test = target[y + off : y + off + r, x : x + query.shape[1]]
            if cv2.meanStdDev(ref)[1].max() < 4:
                return 0.0
            match = cv2.matchTemplate(test, ref, cv2.TM_CCOEFF_NORMED)
            score = min(score, float(match[0, 0]))
        corr[max(0, y - 2 * r + 1) : y + 2 * r] = -1
    return score


def _divider(strip, split):
    # Reward an abrupt color transition along a quiet, continuous separator.
    # A high gradient alone is also common inside the printed illustration.
    h, w = strip.shape[:2]
    dr = min(split, h - split) // 2
    pad = min(16, dr)
    x = max(3, w // 24)
    start = split - dr - pad
    a = strip[start : split + dr + pad, x:-x].astype(np.float32)
    texture = np.linalg.norm(cv2.blur(a, (7, 3)).std(axis=1), axis=-1)
    score = np.zeros(len(a), np.float32)
    for n in (1, 3):
        sm = cv2.blur(a, (15, n))
        grad = np.linalg.norm(sm[n:] - sm[:-n], axis=-1)
        edge = grad.mean(axis=1) / (1.0 + cv2.blur(grad, (1, 27)).mean(axis=1))
        k = (n + 1) // 2
        score[k : k + len(edge)] += edge / (5.0 + 0.5 * (texture[n:] + texture[:-n]))
    old = split - start
    score *= np.exp(-0.5 * ((np.arange(len(score)) - old) / dr) ** 2)
    best = int(np.argmax(score[pad : 1 - pad])) + pad
    if score[best] <= 1.5 * score[old - 3 : old + 4].max():
        return split
    return start + best


def _junctions(b):
    # Oriented so that broad label C sits above A and B.
    x, y, r, d, _n = b.T
    near = np.maximum(3, np.minimum(r - x, d - y) // 24)
    for c in np.flatnonzero(r - x >= 80):
        good = np.abs(y - d[c]) <= near[c]
        for a in np.flatnonzero(good & (np.abs(x - x[c]) <= near[c])):
            right = good & (np.abs(r - r[c]) <= near[c]) & (np.abs(x - r[a]) <= near[c])
            for q in np.flatnonzero(right):
                split = (int(d[c]) + int(y[a]) + int(y[q])) // 3
                seam = round((int(r[a]) + int(x[q])) / 2)
                if (
                    min(
                        r[c] - seam,
                        seam - x[c],
                        split - y[c],
                        d[a] - split,
                        d[q] - split,
                    )
                    >= 40
                ):
                    yield c, a, q, seam, split


def refine_junctions(rgb, owner, bounds):
    valid = bounds[:, 4] > 0
    valid[0] = False
    ids = np.flatnonzero(valid)
    if len(ids) < 3 or len(ids) > 64:
        return owner
    bounds = np.array(bounds[ids], np.int32)
    x, y, r, d, n = bounds.T
    if n.sum() < 0.95 * owner.size or np.any(n < 0.90 * (r - x) * (d - y)):
        return owner

    out = owner
    used = set()
    for rot in range(4):
        im = np.rot90(rgb, rot)
        for c, a, q, seam, split in _junctions(bounds):
            if {c, a, q} & used:
                continue
            left, top, right = bounds[c, :3]
            strips = (
                im[top : bounds[a, 3], left:seam],
                im[top : bounds[q, 3], seam:right],
            )
            p, s = [_repeat_score(v, split - top) for v in strips]
            # Both sides repeating is ambiguous. Keep the previous decision.
            if max(p, s) < 0.65 or abs(p - s) < 0.20:
                continue
            merge_left = p > s
            # Reject regular blank gutters shared by repeated objects.
            crossing = strips[int(not merge_left)]
            margin = max(2, crossing.shape[1] // 24) * 2
            line = crossing[split - top - 1 : split - top + 1, margin:-margin]
            if cv2.meanStdDev(line)[1].mean() < 4:
                continue
            shorter, longer = (q, a) if merge_left else (a, q)
            new_split = top + _divider(strips[int(merge_left)], split - top)
            if out is owner:
                out = owner.copy()
            cid, sid, lid = ids[[c, shorter, longer]]
            v = np.rot90(out, rot)[top : bounds[shorter, 3], left:right]
            y, x = np.ogrid[top : top + v.shape[0], left:right]
            extend = (x < seam) if merge_left else (x >= seam)
            v[(v == cid) & extend] = lid
            arr = (v == cid) | (v == sid)
            v[arr & (y < new_split)] = cid
            v[arr & (y >= new_split)] = sid
            # A corner with a hole or an intervening object can disconnect a
            # piece, even if its enclosing rectangle looked well aligned.
            changed = bounds[[c, a, q], :]
            x0, y0 = changed[:, :2].min(axis=0)
            x1, y1 = changed[:, 2:4].max(axis=0)
            zone = np.rot90(out, rot)[y0:y1, x0:x1]
            for label in (cid, sid, lid):
                if cv2.connectedComponents((zone == label).view(np.uint8))[0] != 2:
                    return owner
            used.update((c, a, q))
        # integer, half-open bounds in the next counterclockwise frame
        w = im.shape[1]
        x, y, r, d, n = bounds.T
        bounds = np.column_stack((y, w - r, d, w - x, n))
    return out
