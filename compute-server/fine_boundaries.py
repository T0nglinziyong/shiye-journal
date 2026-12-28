"""Shared seams in a single ownership map. No independent contour expansion."""

import base64
import ctypes as C
import itertools
import zlib
from pathlib import Path

import cv2
import numpy as np

from fast_split import _alpha
from fine_layout import ratio


def box(p):
    return p["bbox_xyxy"]


def seq(g):
    return [box(item) for item in g]


_kernel = C.CDLL(str(Path(__file__).with_name("_fine_edges.so")))
_kernel.refine.argtypes = [C.c_void_p, C.c_void_p, C.c_int, C.c_int, C.c_int, C.c_int]
_kernel.project.argtypes = [C.c_void_p, C.c_int, C.c_int, C.c_void_p]
_kernel.project.restype = None
_kernel.follow.argtypes = [
    C.c_void_p,
    C.c_void_p,
    C.c_int,
    C.c_int,
    C.c_int,
    C.c_float,
    C.c_float,
]
_kernel.dark_align.argtypes = [C.c_void_p, C.c_void_p, C.c_int, C.c_int, C.c_void_p]
_kernel.bounds.argtypes = [C.c_void_p, C.c_int, C.c_int, C.c_void_p]
_kernel.bounds.restype = None


def periodic(s):
    n = len(s)
    options = []
    for count in range(2, min(20, n // 27) + 1):
        pitch = n / count
        r = int(max(4, pitch * 0.06))
        x = np.rint(np.arange(1, count) * pitch).astype(int)
        peak = np.array([int(np.argmax(s[t - r : t + r + 1])) + t - r for t in x])
        v = s[peak]
        strength = v.mean() - 0.35 * v.std() + 0.035 * min(5, count - 2)
        options.append((strength, np.r_[0, peak, n].tolist()))
    return max(options, default=(0, [0, n]))


def best_all(a, b):
    a = np.asarray(a, dtype=float).reshape(-1, 4)
    b = np.asarray(b, dtype=float).reshape(-1, 4)
    inter = np.maximum(
        0,
        np.minimum(a[:, None, 2:], b[None, :, 2:])
        - np.maximum(a[:, None, :2], b[None, :, :2]),
    ).prod(2)
    return (
        inter
        / np.maximum(
            1,
            np.prod(a[:, 2:] - a[:, :2], 1)[:, None]
            + np.prod(b[:, 2:] - b[:, :2], 1)[None, :]
            - inter,
        )
    ).max(1, initial=0)


def lattice(im, b, p):
    if len(b) < 6:
        return
    a = np.array(seq(b)) - box(p)[:2] * 2
    dims = a[:, 2:] - a[:, :2]
    siz = np.median(dims, 0)
    ok = (abs(np.log(dims / siz)) < 0.20).all(1)
    if ok.mean() < 0.68:
        return
    rect = a[ok]
    sz = dims[ok]
    cent = (rect[:, 2:] + rect[:, :2]) / 2
    coords = []
    for axis in (0, 1):
        v = np.sort(cent[:, axis])
        bins = np.split(v, np.where(np.diff(v) > 0.42 * siz[axis])[0] + 1)
        points = np.array([np.median(B) for B in bins if len(B) >= 2])
        if len(points) < 2:
            return
        if np.min(np.diff(points)) < 0.85 * siz[axis]:
            return
        coords.append(points)
    xx, yy = coords
    w, h = np.median(sz, 0)
    if not 0.78 <= len(rect) / (len(xx) * len(yy)) <= 1.02:
        return
    cells = []
    for y in yy:
        for x in xx:
            l, t = np.maximum(0, np.rint([x - w / 2, y - h / 2]).astype(int))
            r, u = np.minimum(
                im.shape[:2][::-1], np.rint([x + w / 2, y + h / 2]).astype(int)
            )
            cells.append([l, t, r, u])
    overlap = best_all(cells, rect)
    if np.mean(overlap > 0.66) < 0.78:
        return
    # A repeated offset alone cannot justify adding a blank cell.
    support = overlap > 0.6
    contrast = np.array(
        [
            np.std(im[t:u, l:r].astype("float32"), axis=(0, 1)).mean()
            for l, t, r, u in cells
        ]
    )
    keep = support | (contrast > 0.15 * np.median(contrast[support]))
    return [q for q, k in zip(cells, keep) if k]


def band(im, g, p):
    if len(g) < 3:
        return
    h, w = im.shape[:2]
    A = np.array(seq(g)) - box(p)[:2] * 2
    for axis in [0, 1]:
        nx, ny = (w, h) if axis == 0 else (h, w)
        rows = A[:, [0, 1, 2, 3] if axis == 0 else [1, 0, 3, 2]]
        long = rows[(rows[:, 2] - rows[:, 0]) >= nx * 0.65]
        if len(long) < max(3, 0.6 * len(g)):
            continue
        thick = np.median(long[:, 3] - long[:, 1])
        centers = np.sort((long[:, 3] + long[:, 1]) / 2)
        centers = np.array(
            [
                cl.mean()
                for cl in np.split(
                    centers, np.where(np.diff(centers) > thick * 0.5)[0] + 1
                )
            ]
        )
        if len(centers) < 3:
            continue
        step = np.median(np.diff(centers))
        t = np.arange(len(centers))
        if (
            step < thick * 0.97
            or np.max(abs(centers - centers[0] - step * t)) > step * 0.22
        ):
            continue
        slope, b = np.polyfit(t, centers, 1)
        left, right = np.median(long[:, [0, 2]], 0)
        cells = []
        for c in slope * t + b:
            r = [left, max(0, c - thick / 2), right, min(ny, c + thick / 2)]
            cells.append(
                np.rint(r if axis == 0 else [r[t] for t in [1, 0, 3, 2]])
                .astype(int)
                .tolist()
            )
        return cells


def attention(g):
    if len(g) < 3:
        return g
    r = np.array(seq(g))
    size = r[:, 2:] - r[:, :2]
    # Pair message for containment, alignment and shape reliability
    inner = np.maximum(
        0,
        np.minimum(r[:, None, 2:], r[None, :, 2:])
        - np.maximum(r[:, None, :2], r[None, :, :2]),
    ).prod(2)
    frac = inner / size.prod(1)[:, None]
    sim = np.exp(-np.abs(np.log(size[:, None] / size[None, :])).sum(2))
    align = (
        np.minimum(
            abs(r[:, None, 2:] - r[None, :, 2:]), abs(r[:, None, :2] - r[None, :, :2])
        )
        / size[:, None]
    )
    support = ((frac < 0.05) * sim * np.exp(-4 * align.min(2))).sum(1)
    fill = np.array([ratio(o) for o in g])
    vote = (
        (frac > 0.92)
        & (size[None].prod(2) > 1.8 * size[:, None].prod(2))
        & (fill[None, :] > 0.78)
        & (support[None, :] > 1.15 * support[:, None])
    )
    return [o for i, o in enumerate(g) if not vote[i].any()] or g


def owner(p, g):
    x, y, r, b = box(p)
    a = np.zeros((b - y, r - x), "uint8")
    for i, o in enumerate(g, 1):
        u, v, w, h = box(o)
        a[v - y : h - y, u - x : w - x][_alpha(o) >= 128] = i
    return a


def update(im, a, mode=3, r=6):
    im = np.ascontiguousarray(im, "uint8")
    z = np.array(a, dtype="uint8", copy=True, order="C")
    h, w = z.shape
    if im.shape != (h, w, 3) or h * w > 4000000 or not 1 <= r <= 32:
        raise ValueError("细分轮廓尺寸错误")
    _kernel.refine(z.ctypes.data, im.ctypes.data, w, h, mode, r)
    return z


def boxes(m):
    if (
        m.ndim != 2
        or m.dtype != np.uint8
        or not m.flags.c_contiguous
        or m.size > 4000000
    ):
        raise ValueError("细分标签格式错误")
    v = np.zeros((256, 5), "int32")
    _kernel.bounds(m.ctypes.data, m.shape[1], m.shape[0], v.ctypes.data)
    return v


def pack_regions(p, m, source=None):
    x, y, _, _ = box(p)
    base = _alpha(p)
    if source is not None:
        base = np.minimum(base, source)
    m[base < 128] = 0
    v = boxes(m)
    out = []
    for j in np.where(v[:, 4] > 0)[0]:
        a, b, c, d, n = map(int, v[j])
        s = np.s_[b:d, a:c]
        a8 = cv2.bitwise_and(base[s], base[s], mask=(m[s] == j).view("uint8"))
        out.append(
            {
                "bbox_xyxy": [x + a, y + b, x + c, y + d],
                "area": n,
                "maskAlphaZlib": base64.b64encode(
                    zlib.compress(a8.tobytes(), 2)
                ).decode(),
            }
        )
    return out


def floorplan(m):
    # Estimate each side from the central part, then resolve junctions with a single ownership field.
    out = np.zeros_like(m)
    score = np.full(m.shape, -1e4, "float32")
    for j, (x, y, r, b, n) in enumerate(boxes(m)):
        if not n:
            continue
        a = m[y:b, x:r] == j
        if n < 0.65 * a.size:
            return m
        x1 = max(0, x - 12)
        x2 = min(m.shape[1], r + 12)
        y1 = max(0, y - 12)
        y2 = min(m.shape[0], b + 12)
        yy = np.arange(y1 - y, y2 - y, dtype="float32")[:, None]
        xx = np.arange(x1 - x, x2 - x, dtype="float32")[None, :]
        dist = np.full((len(yy), xx.shape[1]), 1e3, "float32")
        for z, u, v in [(a, xx, yy), (a.T, yy, xx)]:
            _h, w = z.shape
            rows = np.where(z.any(1))[0]
            rows = rows[len(rows) // 6 : len(rows) - len(rows) // 6]
            if len(rows) < 8:
                return m
            cols = z[rows]
            for sign, bd in [
                (1, np.argmax(cols, 1)),
                (-1, w - np.argmax(cols[:, ::-1], 1)),
            ]:
                n3 = len(rows) // 3
                slope = np.clip(
                    (np.median(bd[-n3:]) - np.median(bd[:n3]))
                    / (np.mean(rows[-n3:]) - np.mean(rows[:n3])),
                    -0.075,
                    0.075,
                )
                c = np.median(bd - slope * rows)
                dist = np.minimum(dist, sign * (u + 0.5 - (slope * v + c)))
        s = np.s_[y1:y2, x1:x2]
        take = dist > score[s]
        score[s][take] = dist[take]
        out[s][take] = j
    out[m == 0] = 0
    return out


def alphaobj(im, p, g, source):
    src = np.minimum(source, _alpha(p))
    n, idx, t, _ = cv2.connectedComponentsWithStats((src >= 128).astype("uint8"))
    keep = np.where(t[1:, 4] >= max(40, 0.0003 * src.size))[0] + 1
    if not 2 <= len(keep) < 255 or not g:
        return None
    r = t[keep, :4].copy()
    r[:, 2:] += r[:, :2]
    a = np.array(seq(g)) - box(p)[:2] * 2
    if np.mean(best_all(r, a) > 0.5) < 0.85 or np.mean(best_all(a, r) > 0.5) < 0.8:
        return None
    lut = np.zeros(n, "uint8")
    lut[keep] = np.arange(1, len(keep) + 1)
    return pack_regions(p, lut[idx], source)


def gridmap(im, cells):
    m = np.zeros(im.shape[:2], "uint8")
    for j, (l, t, r, b) in enumerate(cells, 1):
        m[t:b, l:r] = j
    return m


def line_cv(a):
    # OpenCV fused per-channel work on interleaved RGB, no H x W x 3 norm temporary.
    q = cv2.boxFilter(a, cv2.CV_32F, (3, 11))
    d = cv2.absdiff(q[:, 3:], q[:, :-3])
    x, y, z = cv2.split(d)
    u = cv2.magnitude(cv2.magnitude(x, y), z)
    e = cv2.copyMakeBorder(u, 0, 0, 2, 1, cv2.BORDER_CONSTANT, value=0)
    s = cv2.divide(e - 1.0, cv2.blur(e, (31, 1)) + 3.0) * (1.0 / 3)
    return cv2.reduce(
        cv2.dilate(np.clip(s, 0.0, 1.0), np.ones((1, 5), "uint8")), 0, cv2.REDUCE_AVG
    ).ravel()


def line_strength(a):
    a = np.ascontiguousarray(a, "uint8")
    h, w, c = a.shape
    if c != 3 or min(w, h) < 32:
        return line_cv(a)
    v = np.zeros(w, "float32")
    _kernel.project(a.ctypes.data, h, w, v.ctypes.data)
    return v


def regular_grid(im, g, p):
    h, w = im.shape[:2]
    if min(w, h) < 120 or ratio(p) < 0.9:
        return
    axes = [periodic(line_strength(z)) for z in [im, cv2.transpose(im)]]
    x, y = [
        loc if strength >= 0.84 else [0, size]
        for (strength, loc), size in zip(axes, [w, h])
    ]
    cells = [
        [a, b, c, d] for a, c in itertools.pairwise(x) for b, d in itertools.pairwise(y)
    ]
    if not 3 <= len(cells) < 255:
        return
    if (
        max(s for s, c in axes) < 1
        and np.mean(best_all(cells, np.array(seq(g)) - box(p)[:2] * 2) > 0.56) < 0.55
    ):
        return
    return cells


def snap_grid(im, m, p):
    """A seam correction cannot erase a narrow strip or annex a spacer."""
    z = update(im, m, 4, 4)
    alpha = _alpha(p)
    for layer in (m, z):
        layer[alpha < 128] = 0
    before, after = boxes(m)[:, 4], boxes(z)[:, 4]
    if (
        np.any(after < before * 0.65)
        or np.any(after > before * 1.5)
        or not np.array_equal(m > 0, z > 0)
    ):
        z = m
    return pack_regions(p, z)


def choose(im, b, c, p, peers=False, src=None):
    if src is not None:
        parts = alphaobj(im, p, b or c, src)
        if parts:
            return parts, "alpha"
    if len(b) > 250 or len(c) > 250 or not b or not c:
        return c, "keep"
    cells = regular_grid(im, b, p) or band(im, b, p)
    if cells and len(cells) < 255:
        m = gridmap(im, cells)
        return snap_grid(im, m, p), "seams"
    cells = lattice(im, b, p)
    if (
        cells
        and len(b) < len(cells) < 255
        and np.median(best_all(np.array(seq(b)) - box(p)[:2] * 2, cells)) > 0.90
    ):
        m = gridmap(im, cells)
        return snap_grid(im, m, p), "repeat"
    cover = sum(o["area"] for o in c) / p["area"]
    if not peers and cover > 0.97 and np.mean(best_all(seq(b), seq(c)) > 0.65) < 0.8:
        return attention(b), "open"
    g = attention(c)
    if (
        len(g) < 2
        or len(g) > 254
        or cover < 0.97
        or min(im.shape[:2]) < 320
        or np.median([ratio(o) for o in g]) < 0.9
    ):
        return g, "context"
    m = owner(p, g)
    rgb = np.ascontiguousarray(im, "uint8")
    # Only commit a large displacement when several long, dark grooves are present.
    dark = update(im, m, 5, 32)
    if np.mean(dark != m) > 0.01:
        z = floorplan(dark)
        stats = boxes(z)
        _kernel.dark_align(
            z.ctypes.data, rgb.ctypes.data, z.shape[1], z.shape[0], stats.ctypes.data
        )
    else:
        z = update(rgb, m, 3, 5)
        _kernel.follow(
            z.ctypes.data, rgb.ctypes.data, z.shape[1], z.shape[0], 4, 0.075, 5.0
        )
    if not np.array_equal(m > 0, z > 0) or not cleanup(z):
        return g, "reject"
    parts = pack_regions(p, z)
    if len(parts) != len(g) or any(
        not 0.65 < q["area"] / v["area"] < 1.5 for q, v in zip(parts, g)
    ):
        return g, "reject"
    return parts, "physical"


def cleanup(z):
    # Transfer a disconnected sliver only to a touching neighbour. Never cross background.
    for j, (a, b, c, d, n) in enumerate(boxes(z)):
        if n == 0:
            continue
        roi = z[max(0, b - 1) : d + 1, max(0, a - 1) : c + 1]
        num, comps, stats, _ = cv2.connectedComponentsWithStats(
            (roi == j).astype("uint8")
        )
        if num <= 2:
            continue
        main = 1 + stats[1:, 4].argmax()
        for v in range(1, num):
            if v == main:
                continue
            if stats[v, 4] > 0.02 * n:
                return False
            sliver = comps == v
            near = roi[
                (cv2.dilate(sliver.view("uint8"), np.ones((3, 3), "uint8")) > 0)
                & ~sliver
            ]
            near = near[(near > 0) & (near != j)]
            if not len(near):
                return False
            roi[sliver] = np.bincount(near).argmax()
    return True


def framed_photos(image, parent, children):
    """Recover closed photographic prints on dark stock from interior suggestions."""
    if (
        not 2 <= len(children) <= 100
        or min(image.shape[:2]) < 128
        or ratio(parent) < 0.86
    ):
        return
    from fine_peers import geometry

    base = _alpha(parent)
    h, w = base.shape
    aligned, tf = geometry(image, base)
    valid = cv2.warpAffine(base, tf, (w, h))
    gray = cv2.cvtColor(aligned, cv2.COLOR_RGB2GRAY)
    n = min(w, h) // 25
    inside = cv2.erode(
        (valid >= 128).view("uint8"), np.ones((2 * n + 1,) * 2, "uint8"), borderValue=0
    )
    rim = (inside > 0) & (cv2.erode(inside, np.ones((n // 2 + 1,) * 2, "uint8")) == 0)
    if not rim.any():
        return
    level = np.median(gray[rim])
    if level > 110:
        return
    proposals = []
    for step in range(15, 56, 10):
        field = cv2.morphologyEx(
            ((gray > level + step) & (inside > 0)).view("uint8"),
            cv2.MORPH_OPEN,
            np.ones((3, 3), "uint8"),
        )
        for c in cv2.findContours(field, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0]:
            x, y, l, t = cv2.boundingRect(c)
            if not (
                0.12 * h * w <= l * t <= 0.60 * h * w
                and cv2.contourArea(c) > 0.60 * l * t
            ):
                continue
            r, b = x + l, y + t
            if min(x, y, w - r, h - b) < 8 or min(l, t) < 24:
                continue
            # Require continuous contrast at each side, not a single interior edge.
            edges = []
            for a, z, lo, hi in [
                (gray, x, y, b),
                (gray, r, y, b),
                (gray.T, y, x, r),
                (gray.T, b, x, r),
            ]:
                stripe = a[lo + 4 : hi - 4, z - 8 : z + 8]
                edges.append(
                    np.max(np.minimum(abs(stripe[:, 4:] - stripe[:, :-4]), 36).mean(0))
                )
            if min(edges) > 24:
                proposals.append((sum(edges), x, y, r, b))
    if not proposals:
        return
    labels = owner(parent, children)
    areas = np.array([s["area"] for s in children])
    edited = False
    new = len(children)
    for _, x, y, r, b in sorted(proposals, reverse=True):
        frame = np.zeros((h, w), "uint8")
        frame[y:b, x:r] = 1
        take = (
            cv2.warpAffine(
                frame, tf, (w, h), flags=cv2.INTER_NEAREST | cv2.WARP_INVERSE_MAP
            )
            > 0
        ) & (base >= 128)
        if not take.any() or labels[take].max() > len(children):
            continue
        count = np.bincount(labels[take], minlength=len(children) + 1)[1:]
        enclosed = count >= 0.9 * areas
        if (
            not enclosed.any()
            or count[~enclosed].sum() > 0.02 * take.sum()
            or count.sum() > 0.65 * take.sum()
        ):
            continue
        labels[np.isin(labels, np.flatnonzero(enclosed) + 1)] = 0
        new += 1
        labels[take] = new
        edited = True
    if edited:
        return pack_regions(parent, labels)
