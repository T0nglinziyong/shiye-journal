"""Fine recovery for under-resolved planar collections.

Estimate two page directions. Infer local periods by normalized windowed Fourier
responses, then score phase agreement in a 5 by 5 neighborhood. The original
coarse geometry is immutable. A missed sheet can use the alternate fine layer.
No training data or network calls are required.
"""

from density import active, detect, candidates, binary, race
from fast_split import _alpha, _pack
from smart_contour import finish_region
from fine_engine import validate
import cv2, numpy as np


def axes(im):
    gray = cv2.cvtColor(im, cv2.COLOR_RGB2GRAY)
    dx = cv2.Sobel(gray, cv2.CV_32F, 1, 0)
    dy = cv2.Sobel(gray, cv2.CV_32F, 0, 1)
    mag, ang = cv2.cartToPolar(dx, dy, angleInDegrees=True)
    ids = mag > 32
    hist = np.bincount(
        np.rint(ang[ids]).astype(int) % 180,
        weights=np.minimum(250, mag[ids]),
        minlength=180,
    )
    v = np.convolve(np.tile(hist, 3), cv2.getGaussianKernel(19, 3)[:, 0], "same")[
        180:360
    ]
    i = v.argmax()
    j = (np.roll(v, -i)[40:141].argmax() + 40 + i) % 180
    return i, j, v[i] / (v.mean() + 0.01), v[j] / (v.mean() + 0.01)


def transform(a, b):
    rad = np.deg2rad([a, b])
    return np.float32([np.cos(rad), np.sin(rad)]).T


def canvas(im):
    i, j, r, s = axes(im)
    if min(r, s) < 1.8:
        return None, None
    u = transform(i, j)
    h, w = im.shape[:2]
    b = np.float32([[0, 0], [0, h], [w, h], [w, 0]]) @ u.T
    a = np.column_stack([u, -b.min(0)])
    g = cv2.cvtColor(im, cv2.COLOR_RGB2GRAY)
    z = cv2.warpAffine(
        g,
        a,
        np.int32(np.ceil(np.ptp(b, axis=0))).tolist(),
        borderMode=cv2.BORDER_REPLICATE,
    )
    return z, a


def signal(z):
    f = z.astype("float32")
    dx = f - cv2.GaussianBlur(f, (13, 1), 2.3)
    dy = f - cv2.GaussianBlur(f, (1, 13), 0, sigmaY=2.3)
    return np.tanh(np.minimum(abs(dx), abs(dy)) * 0.13)


def both(f):
    """Estimate independent horizontal and vertical periods at half resolution."""
    scales = np.geomspace(5.7, 14, 7)
    shape = f.shape
    x = np.zeros(shape, "float32")
    y = x.copy()
    px = x.copy()
    py = x.copy()
    f2 = f * f
    for p in scales:
        a = np.arange(-int(2.5 * p), int(2.5 * p) + 1)
        w = np.hanning(len(a))
        w /= w.sum()
        c = np.cos(a * 2 * np.pi / p)
        v = w * (c - w @ c)
        sd = np.sqrt(
            cv2.sepFilter2D(f2, -1, w, w) - cv2.sepFilter2D(f, -1, w, w) ** 2 + 0.006
        )
        for r, period, m, n in [(x, px, v, w), (y, py, w, v)]:
            b = cv2.sepFilter2D(f, -1, m, n) / sd
            period[b > r] = p
            np.maximum(b, r, out=r)
    return x, y, px, py


def peaks(s):
    x, y, px, py = both(s)
    f = np.minimum(x, y) * 0.6 + 0.2 * (x + y)
    v, u = np.where((f == cv2.dilate(f, np.ones((5, 5), "uint8"))) & (f > 0.083))
    if not len(u) or len(u) > 5000:
        return np.empty((0, 5))
    du = []
    for g, i, j in [(x, 0, 1), (y, 1, 0)]:
        a = g[(v - i) % len(g), (u - j) % g.shape[1]]
        b = g[v, u]
        c = g[(v + i) % len(g), (u + j) % g.shape[1]]
        du.append(np.clip(0.5 * (c - a) / np.maximum(2 * b - a - c, 0.01), -0.7, 0.7))
    return np.stack([u + du[0], v + du[1], px[v, u], py[v, u], f[v, u]], 1)


def smooth(z):

    if not len(z):
        return np.zeros((0, 6))
    a = z[:, :2]
    p = z[:, 2:4]
    d = np.array([[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]])
    ids = nearest(a, a[:, None, :] + d * p[:, None, :])
    delta = a[ids] - a[:, None, :]
    diff = np.linalg.norm(delta / p[:, None, :] - d, axis=-1)
    weight = np.exp(
        -10 * diff**2 - 4 * np.sum(np.log(p[ids] / p[:, None, :]) ** 2, axis=2)
    )
    sup = weight.sum(1)
    wp = weight[:, :, None] * abs(d)
    pitch = (1.6 * p + np.sum(wp * abs(delta), 1)) / (1.6 + wp.sum(1))
    pos = (a * 2 + np.sum((a[ids] - pitch[:, None] * d) * weight[:, :, None], 1)) / (
        2 + sup[:, None]
    )
    return np.column_stack([pos, pitch, z[:, 4], sup])


def extended(g):
    """Weight coherent neighbors by distance, pitch and response strength."""

    if not len(g):
        return np.empty(0)
    d = np.mgrid[-2:3, -2:3].reshape(2, -1).T
    t = g[:, :2]
    p = g[:, 2:4]
    q = t[:, None] + p[:, None] * d[None]
    j = nearest(t, q)
    dist = np.linalg.norm(t[j] - q, axis=2)
    a = np.exp(
        -10 * (dist / p.mean(1)[:, None]) ** 2
        - 5 * (np.log(p[j] / p[:, None]) ** 2).sum(2)
    )
    return (a * np.minimum(g[j, 4], 0.25)).sum(1) / 25


def texture_support(g, f):
    """Contrast central markings against cell edges to suppress printed grids."""
    u, v = g[:, :2].T * 2 + 0.5
    pts = np.mgrid[-0.5:0.55:0.1, -0.5:0.55:0.1].reshape(2, -1)
    wide = u[:, None] + 2 * g[:, 2:3] * pts[0]
    high = v[:, None] + 2 * g[:, 3:4] * pts[1]
    d = cv2.remap(f, wide.astype("f"), high.astype("f"), cv2.INTER_LINEAR)
    ctr = d[:, np.max(abs(pts), axis=0) < 0.29].mean(1)
    edge = d[:, np.max(abs(pts), axis=0) > 0.39].mean(1)
    return np.clip((ctr - edge) * 5, 0, 1)


def study(im):
    z, a = canvas(im)
    if z is None:
        return (), (), None, ()
    f = signal(z)
    g = smooth(peaks(cv2.resize(f, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)))
    s = extended(g)
    sel = s > 0.04
    g = g[sel]
    s = s[sel]
    if not len(s):
        return g, s, a, np.zeros(0)
    ink = texture_support(g, f)
    return g, s, a, ink


def nearest(t, q):
    x, y = np.rint(t).astype(int).T
    m = np.ones((y.max() + 2, x.max() + 2), np.uint8)
    m[y, x] = 0
    labs = cv2.distanceTransformWithLabels(
        m, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL
    )[1]
    back = np.zeros(len(x) + 1, np.int32)
    back[labs[y, x]] = np.arange(len(x))
    u, v = np.rint(q).astype(int).transpose(2, 0, 1)
    return back[labs[np.clip(v, 0, m.shape[0] - 1), np.clip(u, 0, m.shape[1] - 1)]]


def quick(im):
    f = cv2.cvtColor(im, cv2.COLOR_RGB2GRAY)
    a = cv2.Sobel(f, cv2.CV_16S, 1, 0)
    b = cv2.Sobel(f, cv2.CV_16S, 0, 1)
    mag = cv2.max(cv2.convertScaleAbs(a), cv2.convertScaleAbs(b))
    g = cv2.resize(mag, None, fx=1 / 8, fy=1 / 8, interpolation=cv2.INTER_AREA)
    mean = cv2.blur(np.float32(g), (7, 7))
    std = np.sqrt(np.maximum(cv2.blur(np.float32(g) ** 2, (7, 7)) - mean**2, 0))
    return np.mean((mean > 25) & (std < mean * 0.55))


def panels(raw):
    # Find a repeated scale occupied by independent near-full rectangular masks.
    boxes = []
    for b, s, a in raw:
        if a.size >= 8192 and min(a.shape) > 55 and cv2.countNonZero(a) > 0.85 * a.size:
            boxes.append(b)
    if len(boxes) < 3:
        return []
    boxes = np.array(boxes)
    sz = boxes[:, 2:] - boxes[:, :2]
    support = abs(np.log(sz[:, None] / sz)).max(2) < 0.15
    mass = sz.prod(1)
    good = support[((support * mass).sum(1) * (support.sum(1) >= 3)).argmax()]
    if good.sum() < 3:
        return []
    rows = []
    for b in boxes[good]:
        if all(
            min(hi[2], b[2]) <= max(hi[0], b[0]) + 5
            or min(hi[3], b[3]) <= max(hi[1], b[1]) + 5
            for hi in rows
        ):
            rows.append(b)
    return np.array(rows).tolist()


def uncertain(m):
    """Spend the extra compute only on sparse fine results."""
    ps = m["objects"]
    layer = m.get("paperPanels") or m.get("densePaperPanels")
    n = len(layer) if layer else sum(max(1, len(active(p))) for p in ps)
    return bool(ps) and n <= 24


def project(g, a):
    inv = cv2.invertAffineTransform(a)
    ctr = (g[:, :2] * 2 + 0.5) @ inv[:, :2].T + inv[:, 2]
    vertices = np.array([[-1, -1], [1, -1], [1, 1], [-1, 1]])
    polys = ctr[:, None, :] + (vertices * g[:, None, 2:4]) @ inv[:, :2].T
    return ctr, polys


def competition(m, raw, g, a, s, ink):
    if not len(s):
        return
    # Large regular fields must be supported by repeated texture and pitch agreement.
    weights = ink**2 * np.minimum(1, s / 0.12) * (s > 0.075)
    logp = np.log(g[:, 2:4])
    center = (logp * weights[:, None]).sum(0) / max(1, weights.sum())
    agree = np.exp(-15 * np.square(logp - center).sum(1))
    ctr, polys = project(g, a)
    if (weights * agree).sum() > 110:
        rel = s * (0.65 + 0.35 * ink) * (0.65 + 0.35 * agree)
        return "grid", ctr, polys, rel
    # For mixed layouts require both subproposals and several supported sheets.
    boxes = panels(raw)
    if not 3 <= len(boxes) <= 12:
        return
    mass = []
    children = 0
    for l, t, r, b in boxes:
        x, y = ctr.T
        sel = (x >= l) & (x < r) & (y >= t) & (y < b) & (s > 0.09)
        mass.append((ink[sel] ** 2).sum())
        children += sum(
            0.005 * (r - l) * (b - t) < mask.size < 0.45 * (r - l) * (b - t)
            and x > l - 2
            and y > t - 2
            and u < r + 2
            and v < b + 2
            for (x, y, u, v), _, mask in raw
        )
    if sorted(mass)[-2] > 14 and children > 2 * len(boxes):
        return "panels", boxes, ctr, polys, s, ink


def pack_grid(im, m, ctr, polys, rel):
    h, w = im.shape[:2]
    free = np.ones((h, w), np.uint8)
    owners = np.zeros((h, w), np.int32)
    ps = m["objects"]
    for i, p in enumerate(ps):
        l, t, r, b = p["bbox_xyxy"]
        owners[t:b, l:r][_alpha(p) >= 128] = i + 1
    sel = np.argsort(-rel)
    sel = sel[rel[sel] > 0.057][:850]
    xy = np.int32(np.rint(ctr))
    rows = {}
    whole = []
    for idx in sel:
        u, v = xy[idx]
        if not (0 <= u < w and 0 <= v < h):
            continue
        poly = polys[idx].astype("float32")
        l, t, ww, hh = cv2.boundingRect(poly)
        if l < 0 or t < 0 or l + ww > w or t + hh > h:
            continue
        # Inverse affine membership handles adjacent cells without double counting pixels.
        mat = cv2.getAffineTransform(
            poly[[0, 1, 3]], np.float32([[0, 0], [1, 0], [0, 1]])
        )
        x = np.arange(l, l + ww)
        y = np.arange(t, t + hh)[:, None]
        inside = np.ones((hh, ww), bool)
        for a, b, c in mat:
            z = a * x + b * y + c
            inside &= (z >= 0) & (z < 1)
        roi = np.s_[t : t + hh, l : l + ww]
        visible = inside & (free[roi] > 0)
        if visible.sum() < 0.8 * inside.sum():
            continue
        free[roi][visible] = 0
        whole.append((visible, l, t))
        i = owners[v, u] - 1
        if i < 0:
            continue
        part = visible & (owners[roi] == i + 1)
        if part.sum() < max(0.76 * inside.sum(), 0.005 * ps[i]["area"]):
            continue
        rows.setdefault(int(i), []).append((idx, part, l, t))
    valid = {i: g for i, g in rows.items() if len(g) >= 10}
    if sum(map(len, valid.values())) < 0.65 * len(sel):
        return standalone(im, whole)
    objs = list(ps)
    for i, parts in valid.items():
        p = ps[i]
        alpha = _alpha(p)
        l, t, _, _ = p["bbox_xyxy"]
        children = []
        for idx, part, x, y in parts:
            # Clip the rectangle to its parent before indexing the local alpha.
            y0, x0 = max(t - y, 0), max(l - x, 0)
            part = part[y0 : t + alpha.shape[0] - y, x0 : l + alpha.shape[1] - x]
            x += x0
            y += y0
            c = _pack(
                part,
                alpha[y - t : y - t + part.shape[0], x - l : x - l + part.shape[1]],
                x,
                y,
            )
            if c and c["area"] >= p["area"] * 0.005:
                finish_region(im, c, digital=True)
                children.append(c)
        if len(children) > 1:
            validate(p, children)
            objs[i] = dict(
                p, autoFine=True, deferSplitSources=True, subregions=children
            )
    if sum(len(p.get("subregions", [])) for p in objs) > 1000:
        return
    return dict(objects=objs)


def standalone(im, whole):
    # Older decoders receive only the strongest 250. Extra cells have disjoint support.
    parts = []
    for vis, l, t in whole:
        c = _pack(vis, np.full(vis.shape, 255, np.uint8), l, t)
        if c:
            finish_region(im, c, digital=True)
            parts.append(c)
    return layer(parts)


def layer(parts):
    if len(parts) > 250:
        return dict(densePaperPanels=parts[:250], extendedFinePanels=parts[250:])
    if len(parts) >= 2:
        return {"paperPanels" if len(parts) <= 100 else "densePaperPanels": parts}


def remaining(m):
    layer = m.get("paperPanels") or m.get("densePaperPanels")
    if layer:
        return layer
    return [c for p in m["objects"] for c in (active(p) or [p])]


def mixed(im, m, detector, device, boxes, ctr, polys, s, ink):
    ps = [dict(bbox_xyxy=b) for b in boxes]
    found = {}
    for j in range(0, len(ps), 6):
        found.update(
            detect(
                detector, device, im, ps, list(range(j, min(j + 6, len(ps)))), 640, 0.36
            )
        )
    parts = []
    free = np.ones(im.shape[:2], np.uint8) * 255
    for i, (l, t, r, b) in enumerate(boxes):
        roi = free[t:b, l:r]
        parent = _pack(roi > 0, roi, l, t)
        if not parent:
            continue
        region = candidates(parent, found.get(i, []))
        x, y = ctr.T
        ids = np.flatnonzero(
            (x > l) & (x < r) & (y > t) & (y < b) & (s > 0.075) & (ink > 0.5)
        )
        ids = ids[np.argsort(-s[ids])]
        grid = []
        for j in ids:
            poly = polys[j]
            a, d = np.rint(poly.min(0)).astype(int)
            u, v = np.rint(poly.max(0)).astype(int)
            if a >= l and d >= t and u <= r and v <= b and u > a and v > d:
                grid.append(
                    (
                        [int(a), int(d), int(u), int(v)],
                        float(s[j]),
                        np.ones((v - d, u - a), np.uint8),
                    )
                )
        if len(grid) > 1:
            region = race(dict(parent, subregions=region), grid)
        for c in region if len(region) > 1 else [parent]:
            finish_region(im, c, digital=True)
            parts.append(c)
        roi[:] = 0
    # Retain pre-existing objects outside recovered panels.
    for c in remaining(m):
        x, y, u, v = c["bbox_xyxy"]
        roi = free[y:v, x:u]
        mask = binary(c)
        if np.all(roi[mask]):
            parts.append(
                {
                    k: v
                    for k, v in c.items()
                    if k not in ("subregions", "deferSplitSources", "autoFine")
                }
            )
            roi[mask] = 0
    return (
        layer(parts) if len(parts) > len(remaining(m)) and len(parts) <= 850 else None
    )


def improve(im, m, raw, detector, device, timing):
    if min(im.shape[:2]) < 64 or not uncertain(m) or quick(im) < 0.08:
        return
    g, s, a, i = study(im)
    result = competition(m, raw, g, a, s, i)
    if not result:
        return
    kind, *args = result
    patch = (
        pack_grid(im, m, *args)
        if kind == "grid"
        else mixed(im, m, detector, device, *args)
    )
    if patch:
        # Change a single layer only after the entire result has been built.
        m.pop("paperPanels", None)
        m.pop("densePaperPanels", None)
        m.update(patch)
        timing["repeatKind"] = kind
