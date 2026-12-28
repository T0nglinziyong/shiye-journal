"""Fine segmentation for a photo of several low-contrast printed sheets.
Pure CPU inference. Input masks use the application's compressed alpha format.
If not applicable return None to keep existing results.
"""

import base64
import zlib
from functools import lru_cache

import cv2
import numpy as np

from fast_split import _alpha as alpha


def geometry(im, mask):
    h, w = im.shape[:2]
    curves = cv2.findContours(
        (mask >= 128).view("uint8"), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE
    )[0]
    hull = np.concatenate(curves, axis=0)
    theta = (cv2.minAreaRect(hull)[2] + 45) % 90 - 45
    transform = cv2.getRotationMatrix2D(((w - 1) / 2, (h - 1) / 2), theta, 1)
    return cv2.warpAffine(
        im.astype("float32"),
        transform,
        (w, h),
        flags=cv2.INTER_LINEAR,
        borderMode=cv2.BORDER_REPLICATE,
    ), transform


def magnitude(left, right):
    a, b, c = cv2.split(cv2.absdiff(left, right))
    return cv2.max(cv2.max(a, b), c)


def evidence(u):
    # Each position i is the cut between i-1 and i.
    # Contrast across a candidate seam, normalized by the nearby background.
    step = np.zeros(u.shape[:2], "float32")
    for size, tangent in ((3, 9), (6, 15)):
        sm = cv2.blur(u, (size, tangent))
        gap = np.zeros_like(step)
        gap[:, (size + 1) // 2 : -(size // 2)] = magnitude(sm[:, size:], sm[:, :-size])
        reference = cv2.blur(gap, (size * 6 + 1, 1))
        change = np.clip(gap / (reference + 0.7) - 0.95, 0, 1)
        step += 0.5 * cv2.blur(change, (3, 1))

    # A cut passing through a printed motif leaves strong tangent contrast.
    ink = np.zeros_like(step)
    for size in (3, 7):
        sm = cv2.blur(u, (size, size))
        stroke = np.zeros_like(step)
        stroke[(size + 1) // 2 : -(size // 2)] = magnitude(sm[size:], sm[:-size])
        context = cv2.blur(stroke, (41, 31))
        ink += 0.5 * cv2.blur(np.minimum(stroke / (context + 1), 1.6), (6, 1))
    return 0.5 * step + (0.55 - ink)


def fields(a):
    r, g, b = cv2.split(a)
    im = cv2.merge(((r + g + g + b) * 0.25, r - g, b - g))
    return [
        np.pad(np.cumsum(evidence(w), axis=0), ((1, 0), (0, 0)))
        for w in (im, cv2.transpose(im))
    ]


def prior(mask, p, cands, transform, scale):
    # A soft penalty for cutting through a confident interior. Rectangles much
    # larger than the peer scale may be whole groups and should not dominate.
    occ = np.zeros_like(mask, "float32")
    x, y, *_ = p["bbox_xyxy"]
    for c in cands:
        l, t, r, b = c["bbox_xyxy"]
        area = (r - l) * (b - t) / scale**2
        if area <= 0 or not (
            0 <= l - x < r - x <= mask.shape[1] and 0 <= t - y < b - y <= mask.shape[0]
        ):
            continue
        weight = np.exp(-0.5 * (np.log(area) / 0.8) ** 2)
        crop = np.s_[t - y : b - y, l - x : r - x]
        occ[crop] = np.maximum(occ[crop], weight * (alpha(c) >= 128))
    occ = cv2.warpAffine(occ, transform, (occ.shape[1], occ.shape[0]))
    occ = cv2.erode(occ, np.ones((7, 7), "uint8"))
    return [np.pad(w.cumsum(axis=0), ((1, 0), (0, 0))) for w in (occ, occ.T)]


def center(maps, weak, discount=0.4):
    # Colorful text and faded paper have different baseline texture. Center on
    # each axis of each parent but do not amplify a noisy, flat direction.
    out = []
    confidence = []
    for m, w in zip(maps, weak):
        interior = ((m[-7] - m[6]) / (m.shape[0] - 13))[20:-20]
        mean = interior.mean()
        confidence.append(float(interior.max() - mean))
        out.append(
            m - np.arange(len(m), dtype="float32")[:, None] * mean - discount * w
        )
    return out, float(np.sqrt(max(0.0, confidence[0]) * max(0.0, confidence[1])))


def partition(
    maps, scale, th=0.20, penalty=0.10, prior=0.1, aspect=0.30, beam=2, power=1.0
):
    # A page-level size distribution supplies soft evidence for weak seams.
    # No prescribed number of rows, panels, or children.
    h, w = maps[0].shape
    min_size = max(16, round(0.42 * scale))
    kernel = np.ones((1, 2 * round(0.175 * scale) + 1), "uint8")

    @lru_cache(None)
    def visit(box):
        x, y, u, v = box
        width, height = (u - x) / scale, (v - y) / scale
        score = -prior * (
            abs(width * height - 1) ** power + aspect * abs(width - height)
        )
        result = [box]
        choices = []
        for axis, a in enumerate(maps):
            start, end = box[axis] + min_size, box[axis + 2] - min_size
            if end < start:
                continue
            lo, hi = box[1 - axis], box[3 - axis]
            span = hi - lo
            line = (a[hi - 5, start : end + 1] - a[lo + 5, start : end + 1]) / (
                span - 10
            )
            peaks = np.flatnonzero(line == cv2.dilate(line[None], kernel)[0])
            if len(peaks) > 1 and np.any(np.diff(peaks) == 1):
                runs = np.split(peaks, np.flatnonzero(np.diff(peaks) > 1) + 1)
                peaks = [int((r[0] + r[-1]) // 2) for r in runs]
            for pos in peaks:
                cut = int(start + pos)
                distance = abs((cut - box[axis]) / (box[axis + 2] - box[axis]) - 0.5)
                gain = (float(line[pos]) - th) * (span / scale) ** 0.85 - penalty
                choices.append((gain - 0.2 * distance, gain, axis, cut))
        # Keep the strongest alternative on each axis before spending both
        # search branches on nearby parallel cuts.
        ranked = sorted(choices, reverse=True)
        if len(ranked) > beam and beam >= 2:
            alt = next((i for i, v in enumerate(ranked) if v[2] != ranked[0][2]), None)
            if alt is not None and alt >= beam:
                ranked.insert(1, ranked.pop(alt))
        for _, gain, axis, cut in ranked[:beam]:
            a = list(box)
            b = list(box)
            a[axis + 2] = b[axis] = cut
            left, g1 = visit(tuple(a))
            right, g2 = visit(tuple(b))
            if gain + left + right > score:
                score = gain + left + right
                result = g1 + g2
        return score, result

    try:
        result = visit((0, 0, w, h - 1))[1]
    finally:
        visit.cache_clear()
        visit = None  # Break the recursive closure after this page.
    return result


def masks(p, mask, transform, cells):
    h, w = mask.shape
    x, y, _, _ = p["bbox_xyxy"]
    owner = np.zeros((h, w), "uint16")
    for idx, (l, t, r, b) in enumerate(cells, 1):
        owner[t:b, l:r] = idx
    owner = cv2.warpAffine(
        owner,
        transform,
        (w, h),
        flags=cv2.INTER_NEAREST | cv2.WARP_INVERSE_MAP,
        borderMode=cv2.BORDER_REPLICATE,
    )
    owner[mask < 128] = 0
    out = []
    for idx in range(1, len(cells) + 1):
        keep = owner == idx
        l, t, dx, dy = cv2.boundingRect(keep.view("uint8"))
        sel = np.s_[t : t + dy, l : l + dx]
        crop = keep[sel]
        if dx * dy == 0 or cv2.connectedComponents(crop.view("uint8"))[0] != 2:
            return None
        a = np.where(crop, mask[sel], 0).astype("uint8")
        out.append(
            {
                "bbox_xyxy": [x + l, y + t, x + l + dx, y + t + dy],
                "area": int(crop.sum()),
                "maskAlphaZlib": base64.b64encode(
                    zlib.compress(a.tobytes(), 3)
                ).decode(),
            }
        )
    return out


def frame_margin(image):
    # Four sides sharing a uniform margin indicate a backing sheet. In that case
    # do not force a space-filling partition, even if internal ridges are strong.
    n = max(2, round(0.03 * min(image.shape[:2])))
    f = cv2.blur(image, (3, 3))
    edges = [
        v[n, n:-n]
        for v in (f, f[::-1], f.transpose(1, 0, 2), f.transpose(1, 0, 2)[::-1])
    ]
    median = np.median(np.concatenate(edges), axis=0)
    # Relative luminance differences shrink on underexposed paper.
    tolerance = np.clip(np.mean(median) * 0.05, 4, 10)
    return (
        np.mean([(np.max(abs(x - median), axis=-1) < tolerance).mean() for x in edges])
        > 0.75
    )


def texture(a):
    y = cv2.cvtColor(a, cv2.COLOR_RGB2GRAY)
    diff = cv2.GaussianBlur(y, (9, 9), 2) - cv2.GaussianBlur(y, (31, 31), 8)
    return diff / (3 + cv2.blur(abs(diff), (15, 15)))


def repeated(im, axis, cut, lo, hi, first, last):
    u = im if not axis else im.T
    if cut - first > last - cut:
        u = u[:, ::-1]
        first, cut, last = u.shape[1] - last, u.shape[1] - cut, u.shape[1] - first
    v = u[lo:hi, first:last]
    n = cut - first
    f, g = round(n * 0.15), round(v.shape[0] * 0.2)
    patch = v[g:-g, f : n - f]
    if patch.size < 128 or patch.std() < 0.05:
        return False
    candidate = v[:, n - f :]
    h, w = candidate.shape
    for degrees in (0, -5, 5, -10, 10, -15, 15, -20, 20):
        matrix = cv2.getRotationMatrix2D((w / 2, h / 2), degrees, 1)
        region = cv2.warpAffine(candidate, matrix, (w, h)) if degrees else candidate
        match = cv2.matchTemplate(region, patch, cv2.TM_CCOEFF_NORMED)
        if float(match.max()) > 0.6:
            return True
    return False


def merge_periodic(image, cells):
    # Only neighboring runs at the same level qualify. Similar non-adjacent
    # patterns are independent. Rebuild one straight shared border for the run.
    tex = texture(image)
    cells = list(cells)
    memo = {}
    while True:
        replacement = None
        for a in (0, 1):
            for left in cells:
                for right in cells:
                    if left[a + 2] != right[a]:
                        continue
                    lo = max(left[1 - a], right[1 - a])
                    hi = min(left[3 - a], right[3 - a])
                    span = max(left[3 - a], right[3 - a]) - min(
                        left[1 - a], right[1 - a]
                    )
                    if hi - lo < 0.90 * span:
                        continue
                    key = (a, left[a + 2], lo, hi, left[a], right[a + 2])
                    if key not in memo:
                        memo[key] = repeated(tex, *key)
                    if memo[key]:
                        replacement = left, right, a
                        break
                if replacement:
                    break
            if replacement:
                break
        if not replacement:
            return cells
        l, r, a = replacement
        cells.remove(l)
        cells.remove(r)
        box = list(l)
        box[a + 2] = r[a + 2]
        for d in (1 - a, 3 - a):
            # Snap collinear adjacent edges to keep ownership exhaustive.
            u, v = sorted((l[d], r[d]))
            if u == v:
                continue
            t = (u + v) // 2
            cells = [
                tuple(t if i % 2 != a and u <= x <= v else x for i, x in enumerate(b))
                for b in cells
            ]
            box[d] = t
        cells.append(tuple(box))


def split_peers(crops, parents, candidates, *, pool=None, exponent=1., **params):
    """Inputs are native RGB crops, parents, and *initial* child detections per parent.
    Returns a list per parent or None to preserve the caller's usual fine pass.
    Parent geometry and input dictionaries are never modified.
    """
    count = len(parents)
    if count < 3 or count != len(crops) or count != len(candidates):
        return None
    if sum(bool(x) for x in candidates) <= count / 2:
        return None
    sizes = np.array([c.shape[:2] for c in crops])
    if (
        sizes.min() < 80
        or sizes.max() > 640
        or np.max(np.std(np.log(sizes), axis=0)) >= 0.10
    ):
        return None
    if min(sizes.min(axis=1) / sizes.max(axis=1)) < 0.4:
        return None
    if np.median([p["area"] / (h * w) for p, (h, w) in zip(parents, sizes)]) < 0.9:
        return None
    # Only correct an exposure-induced rejection. Normally, keep native pixels.
    if any(cv2.meanStdDev(a)[1].mean() >= 32 for a in crops):
        from normalize21 import exposure
        adjusted = exposure(crops,1)
        if adjusted is crops or any(cv2.meanStdDev(a)[1].mean() >= 32 for a in adjusted):
            return None
        crops = adjusted
    # When existing candidate masks already cover the sheet, keep the dense
    # path. This method targets incomplete responses on weak, small sheets.
    coverage = [
        sum(c["area"] for c in g) / p["area"] for p, g in zip(parents, candidates)
    ]
    if np.median(coverage) >= 0.5:
        return None
    from similarity import describe, local
    desc = describe(parents,candidates)
    scales, _, _ = local(desc, exponent)
    # No observed children: back off to the population estimator.
    sim, _, _, mass, scale = desc
    if mass.sum() <= 0:return None
    center_scale = np.average(scale,weights=mass)
    scales = np.where(scales>0,scales,center_scale)
    scales = center_scale + (scales - center_scale) * (1 - sim.mean(1))
    if not 0.14 <= np.median(scales) <= 0.5:
        return None
    # Reuse the existing bounded CPU pool, preserving input order.
    run = pool.map if pool is not None else map

    def prepare(row):
        a, p, g, scale = row
        base = alpha(p)
        if base.shape != a.shape[:2]:
            return None
        image, tf = geometry(a, base)
        if frame_margin(image):
            return None
        length = float(np.clip(scale,0.14,0.50)) * max(a.shape[:2])
        maps, confidence = center(fields(image), prior(base, p, g, tf, length))
        return confidence, (p, base, tf, length, maps, image, len(g))

    prepared = list(run(prepare, zip(crops, parents, candidates, scales)))
    if not any(r is not None for r in prepared):
        return None

    def process(row):
        if row is None or (row[0] + np.median([v[0] for v in prepared if v is not None])) <= .4:return None
        p, base, tf, length, maps, image, count = row[1]
        options = params.copy()
        options["th"] = options.get("th", 0.20) + options.get("penalty", 0.1) / (
            2 * (count + 1)
        )
        from native22 import partition as search
        cells = search(maps, length, **options)
        cells = merge_periodic(image, cells)
        if len(cells) < 2:
            return None
        return masks(p, base, tf, cells)

    groups = list(run(process, prepared))
    return groups if any(groups) else None
