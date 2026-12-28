"""Infer physical cuts from rectified RGB. Only used after coarse detection."""

from functools import lru_cache

import cv2
import numpy as np

import paper_panels as pp
from fast_split import _alpha


def profile(maps, anchors, bounds, axis, adjust=0.085, bal=0.24):
    a, b, lo, hi = [bounds[j] for j in ([1, 3, 0, 2] if not axis else [0, 2, 1, 3])]
    block = maps[axis][a:b, lo:hi]
    u, v = np.split(block, [len(block) // 2])
    f = u.mean(0)
    l = v.mean(0)
    avg = (f + l) * 0.5 - bal * abs(f - l)
    score = (
        avg - 0.4 * cv2.blur(avg[None, :], (33, 1))[0] - adjust * (200 / (b - a) - 1)
    )
    if anchors:
        d = np.arange(lo, hi)
        for box in anchors:
            p, q = box[axis], box[axis + 2]
            w = (min(b, box[3 - axis]) - max(a, box[1 - axis])) / (b - a)
            if w > 0:
                score[(d > p + 6) & (d < q - 6)] -= (
                    0.35 * w * pp.anchor_weight(box, maps[0].size)
                )
                score[(abs(d - p) <= 4) | (abs(d - q) <= 4)] += 0.12 * w
    return score


def opt(
    maps, scale, anchors, th=0.34, beam=3, adj=0.085, bal=0.24, pow=1.0, minimum=48
):
    @lru_cache(None)
    def solve(box):
        best = 0.0, [box]
        options = []
        for axis in [0, 1]:
            wide = box[axis + 2] - box[axis]
            span = box[3 - axis] - box[1 - axis]
            if wide < 2 * minimum:
                continue
            score = profile(maps, anchors, box, axis, adj, bal)
            sl = score[minimum : wide - minimum + 1]
            for k in np.flatnonzero(
                (sl == cv2.dilate(sl[None, :], np.ones((1, 29), "uint8"))[0])
                & (sl > th - 0.02)
            ):
                options.append(
                    (
                        (float(sl[k]) - th) * (span / 200) ** pow,
                        axis,
                        int(k) + box[axis] + minimum,
                    )
                )
        for val, axis, k in sorted(options, reverse=True)[:beam]:
            l = list(box)
            r = list(box)
            l[axis + 2] = r[axis] = k
            v1, a = solve(tuple(l))
            v2, b = solve(tuple(r))
            if val + v1 + v2 > best[0] + 1e-8:
                best = val + v1 + v2, a + b
        return best

    h, w = maps[0].shape
    try:
        _, cells = solve((0, 0, w, h))
    finally:
        solve.cache_clear()
        solve = None  # Break the recursive closure after this page.
    return [[round(v * scale[j % 2]) for j, v in enumerate(box)] for box in cells]


def step(img, span=5):
    return pp._steps(img, span, 0.65)


def best(b, arr):
    return max([iou(b, x) for x in arr] + [0])


def iou(x, y):
    a, b, c, d = x[:4]
    e, f, g, h = y[:4]
    u = max(0, min(c, g) - max(a, e)) * max(0, min(d, h) - max(b, f))
    return u / max(1, (c - a) * (d - b) + (g - e) * (h - f) - u)


def layout(im, objects, policy="stable", *, prepared=None):
    initial = pp.sheet_layout(im, objects, prepared=prepared, soft_anchors=True)
    if not initial:
        # Printed motifs can dominate the detector after a turn. Only consider a
        # second interpretation on faint, full-bleed pages with both cut axes.
        if not objects or (prepared is not None and prepared[0] is None):
            return None
        if cv2.meanStdDev(im)[1].mean() > 30:
            return None
        alt = pp.sheet_layout(im, [], prepared=prepared)
        if not alt:
            return None
        pixels = im.shape[0] * im.shape[1]
        # Require either sparse ink fragments or majority confirmation by the
        # original detections. Do not merge separate cards into guessed panels.
        fragments = (
            sum(o["area"] for o in objects) < 0.4 * pixels
            and np.median([ratio(o) for o in objects]) < 0.8
        )
        aligned = (
            len(alt[0]) > len(objects)
            and sum(best(o["bbox_xyxy"], alt[0]) > 0.5 for o in objects)
            > len(objects) / 2
        )
        if not fragments and not aligned:
            return None
        initial, objects = alt, ()
    cells, maps, sc = initial
    anchors = []
    for obj in () if pp.sheet_parent(objects, im.shape) else objects:
        x, y, r, b = obj["bbox_xyxy"]
        if obj["area"] >= 0.8 * (r - x) * (b - y):
            anchors.append(
                tuple(round(k / sc[j % 2]) for j, k in enumerate((x, y, r, b)))
            )
    work = cv2.resize(
        im.astype("float32"), maps[0].shape[::-1], interpolation=cv2.INTER_AREA
    )
    work *= 30 / np.clip(cv2.meanStdDev(work)[1].mean(), 16, 36)
    z = [
        0.5 * orig + 0.5 * step(q, 5)
        for orig, q in zip(maps, [work, cv2.transpose(work)])
    ]
    candidate = opt(z, sc, anchors, 0.33, 2)
    if len(candidate) <= max(len(objects), 4):
        return initial
    if len(candidate) > len(cells):
        if policy == "conservative":
            return initial
        if policy == "stable":
            check = opt(z, sc, anchors, 0.32, 2)
            if (
                len(check) != len(candidate)
                or min(best(c, check) for c in candidate) <= 0.8
            ):
                return initial
    return candidate, maps, sc


def partition(layout, shape, allowed=None):
    """One owner per active pixel. Share the path on both sides of each cut."""
    cells, maps, (sx, sy) = layout
    h, w = shape
    owner = np.zeros((h, w), np.uint16)
    for i, (x, y, r, b) in enumerate(cells, 1):
        owner[y:b, x:r] = i
    if not owner.all():
        raise ValueError("incomplete sheet layout")
    for axis, (arr, scale, other) in enumerate([(owner, sx, sy), (owner.T, sy, sx)]):
        height, width = arr.shape
        for p in sorted({box[axis] for box in cells} - {0}):
            seam = pp._track(maps[axis], p, 0, height, scale, other, width, 3)
            a, b = arr[:, p - 1].copy(), arr[:, p].copy()
            active = a != b
            for k in range(int(seam.min()), int(seam.max())):
                right = active & (k >= seam)
                left = active & (k < seam)
                arr[right, k] = b[right]
                arr[left, k] = a[left]
    if allowed is not None:
        owner[allowed < 128] = 0
    return owner


def align(im, span=640):
    h, w = im.shape[:2]
    ratio = span / max(h, w)
    W, H = round(w * ratio), round(h * ratio)
    M = cv2.getRotationMatrix2D(((w - 1) / 2, (h - 1) / 2), 0, ratio)
    M[:, 2] += [(W - w) / 2, (H - h) / 2]
    return cv2.warpAffine(
        im.astype("float32"),
        M,
        (W, H),
        flags=cv2.INTER_LINEAR,
        borderMode=cv2.BORDER_REPLICATE,
    ), M


def make_maps(a):
    # Only the agreed long and short edge response is needed.
    a = a * np.float32(30 / np.clip(cv2.meanStdDev(a)[1].mean(), 16, 50))
    return [
        cv2.addWeighted(step(u), 0.5, pp._stable_steps(u), 0.5, 0)
        for u in (a, cv2.transpose(a))
    ]


def ratio(p):
    x, y, r, b = p["bbox_xyxy"]
    return p["area"] / ((r - x) * (b - y))


def clip_parts(p, owner):
    from fine_boundaries import pack_regions

    if owner.max(initial=0) > 250:
        raise ValueError("分区数量过多")
    return pack_regions(p, np.ascontiguousarray(owner, dtype="uint8"))


def repeat_group(parents, old):
    if len(parents) < 3:
        return False
    sizes = np.array(
        [np.subtract(p["bbox_xyxy"][2:], p["bbox_xyxy"][:2]) for p in parents]
    )
    return (
        np.std(np.log(sizes), 0).max() < 0.10
        and np.median([ratio(p) for p in parents]) > 0.9
    )


def packed(p, g, width=0.20):
    if (
        len(g) < 3
        or sum(o["area"] for o in g) / p["area"] < 0.8
        or np.median([ratio(o) for o in g]) < 0.85
    ):
        return None
    a = _alpha(p)
    occ = np.zeros(a.shape, "uint16")
    x, y, _r, _b = p["bbox_xyxy"]
    candidates = []
    for o in g:
        u, v, s, t = o["bbox_xyxy"]
        inside = [
            q
            for q in g
            if q is not o
            and iou(q["bbox_xyxy"], o["bbox_xyxy"]) > 0.2
            and q["bbox_xyxy"][0] >= u
            and q["bbox_xyxy"][1] >= v
            and q["bbox_xyxy"][2] <= s
            and q["bbox_xyxy"][3] <= t
        ]
        if ratio(o) > 0.76 or inside:
            candidates.append([u - x, v - y, s - x, t - y])
    if not candidates:
        return None
    for index, (l, t, u, v) in enumerate(
        sorted(candidates, key=lambda b: (b[2] - b[0]) * (b[3] - b[1])), 1
    ):
        occ[t:v, l:u] = index
    occ[a < 128] = 0
    # Find compact unexplained cavities between existing block edges.
    scale = np.sqrt(p["area"] / len(g))
    radius = max(2, round(width * scale))
    holes = cv2.morphologyEx(
        ((a >= 128) & (occ == 0)).astype("uint8"),
        cv2.MORPH_OPEN,
        np.ones((radius * 2 + 1,) * 2, "uint8"),
    )
    _n, labels, stats, _ = cv2.connectedComponentsWithStats(holes)
    for j, (l, t, w, h, size) in enumerate(stats[1:], 1):
        if size > 0.25 * scale**2 and size > 0.7 * w * h:
            occ[labels == j] = len(candidates) + j
    if not occ.any():
        return None
    _, nearest = cv2.distanceTransformWithLabels(
        (occ == 0).astype("uint8"), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL
    )
    owner = np.r_[0, occ[occ > 0]][nearest]
    return clip_parts(p, owner)


def refine_grid(im, p, layout, threshold=0.34, *, prepared=None):
    cells, maps, sc = layout
    levels = prepared[1] if prepared is not None else make_maps(align(im)[0])
    parts = []
    # A secondary cut must have both line support and neighbouring widths/heights.
    for rect in cells:
        z = np.rint(np.array(rect) * (640 / max(im.shape[:2]))).astype(int)
        best = threshold
        move = None
        for axis in (0, 1):
            start, end = z[axis], z[axis + 2]
            if end - start <= 104:
                continue
            s = profile(levels, [], z, axis, 0.075, 0.24)
            mid = s[52:-52]
            pos = round((start + 52 + mid.argmax()) * max(im.shape[:2]) / 640)
            if max(mid) <= best:
                continue
            dims = np.array([q[axis + 2] - q[axis] for q in cells if q != rect])
            if all(
                np.min(abs(np.log(dims / v))) < 0.12
                for v in [pos - rect[axis], rect[axis + 2] - pos]
            ):
                best = max(mid)
                move = axis, pos
        if move:
            axis, pos = move
            u = list(rect)
            v = list(rect)
            u[axis + 2] = v[axis] = pos
            parts.extend([u, v])
        else:
            parts.append(rect)
    return clip_parts(p, partition((parts, maps, sc), im.shape[:2]))
