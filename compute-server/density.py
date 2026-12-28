"""Bounded local FastSAM proposals. Coordinates stay in the source image."""

import numpy as np
import cv2
from fast_split import _alpha


def detect(detector, device, image, parents, ids, size, conf=0.45):
    import torch

    crops = []
    for i in ids:
        l, t, r, b = parents[i]["bbox_xyxy"]
        a = cv2.cvtColor(image[t:b, l:r], cv2.COLOR_RGB2BGR)
        crops.append(np.rot90(a).copy() if r - l > b - t else a)
    with torch.inference_mode(), torch.autocast("cuda", enabled=False):
        results = detector.predict(
            crops,
            device=0 if device == "cuda" else "cpu",
            imgsz=size,
            conf=conf,
            iou=0.9,
            max_det=160,
            retina_masks=True,
            verbose=False,
            rect=False,
        )
        out = {}
        for i, res, crop in zip(ids, results, crops, strict=True):
            if res.masks is None or len(res.boxes) < 2:
                continue
            masks = res.masks.data
            if tuple(masks.shape[1:]) != crop.shape[:2]:
                continue
            data = res.boxes.data[:, :5].cpu().numpy()
            boxes = np.rint(data[:, :4]).astype(int).tolist()
            flat = (
                torch.cat(
                    [
                        m[y:b, x:r].reshape(-1)
                        for m, (x, y, r, b) in zip(masks, boxes, strict=True)
                    ]
                )
                .byte()
                .cpu()
                .numpy()
            )
            items = []
            at = 0
            l, t, _, _ = parents[i]["bbox_xyxy"]
            for (x, y, r, b), row in zip(boxes, data):
                w, h = r - x, b - y
                mask = flat[at : at + w * h].reshape(h, w)
                if parents[i]["bbox_xyxy"][2] - l > parents[i]["bbox_xyxy"][3] - t:
                    x, y, r, b = crop.shape[0] - b, x, crop.shape[0] - y, r
                    mask = np.rot90(mask, -1).copy()
                items.append(([x + l, y + t, r + l, b + t], float(row[4]), mask))
                at += w * h
            out[i] = items
    return out


def active(p):
    return p.get("subregions", []) if p.get("autoFine", True) else []


def cover(p, g):
    return min(1.0, sum(c["area"] for c in g) / max(p["area"], 1))


def scale(p):
    """Estimate items at full coverage, then bucket to share a detector batch."""
    g = p.get("subregions", [])
    expected = len(g) / max(0.20, cover(p, g))
    return 448 if expected > 14 else 320


def plan(parents):
    # Existing paper panels and full tessellations are settled upstream.
    if len(parents) < 2 or len(parents) > 250:
        return {}
    eligible = [(i, p) for i, p in enumerate(parents) if p["area"] >= 8192]
    if len(eligible) < 2:
        return {}
    # Density support in linear units. A few large partitions, or many
    # tiny specks, provide little evidence for another detector pass.
    groups = [(p, p.get("subregions", [])) for _, p in eligible]
    support = np.mean([np.sqrt(len(g)*cover(p,g)) for p,g in groups])
    if support < np.sqrt(2.0):
        return {}
    ranked = sorted(
        eligible,
        key=lambda x: x[1]["area"] * (1 - cover(x[1], active(x[1]))),
        reverse=True,
    )
    return {i: scale(p) for i, p in ranked[:10] if cover(p, active(p)) < 0.90}


def evidence(g):
    if not g:
        return 0.0
    b = np.asarray([v["bbox_xyxy"] for v in g])
    a = np.array([v["area"] for v in g], float)
    sz = b[:, 2:] - b[:, :2]
    ctr = (b[:, 2:] + b[:, :2]) * 0.5
    # A repeat is similar in size and aligned on at least one axis.
    dim = np.log(sz)
    sim = np.abs(dim[:, None] - dim).sum(2)
    offset = (np.abs(ctr[:, None] - ctr) / np.minimum(sz[:, None], sz)).min(2)
    support = (np.exp(-sim - 3 * offset) * (1 - np.eye(len(g)))).max(1)
    return np.sqrt(a) @ (0.5 + support) * np.sqrt(np.mean(a / sz.prod(1)))


def candidates(p, raw):
    """Assign proposals to the active sheet. Compute the compact mask only once."""
    from fast_split import _pack

    parent = _alpha(p)
    l, t, r, b = p["bbox_xyxy"]
    minimum = max(24, p["area"] * 0.005)
    rows = []
    for (x, y, u, v), prob, mask in raw:
        if not (l <= x < u <= r and t <= y < v <= b and np.isfinite(prob)):
            continue
        area = cv2.countNonZero(mask)
        if not minimum <= area <= 0.9 * p["area"]:
            continue
        roi = np.s_[y - t : v - t, x - l : u - l]
        valid = mask & (parent[roi] >= 128)
        n = cv2.countNonZero(valid)
        if n < max(minimum, area * 0.88):
            continue
        rows.append((prob * n**0.35, valid, roi, x, y, n))
    out = []
    free = np.ones_like(parent)
    for _, m, roi, x, y, n in sorted(rows, key=lambda a: -a[0]):
        visible = m & free[roi]
        if cv2.countNonZero(visible) < max(minimum, n * 0.5):
            continue
        child = _pack(visible, parent[roi], x, y)
        if child and child["area"] >= minimum:
            free[roi][visible > 0] = 0
            out.append(child)
    return out


def race(p, raw, penalty=0.2, bias=0.25):
    """Compare three hypotheses using normalized support. Ties keep existing masks."""
    old = active(p)
    local = candidates(p, raw)
    if len(local) < 2:
        return old
    norm = np.sqrt(p["area"])
    if not old:
        return local if evidence(local) > norm * penalty else old
    from spatial import stats

    a = stats(old)[0]
    b = stats(local)[0]
    area = (a[:, 2:] - a[:, :2]).prod(1)
    masses = (b[:, 2:] - b[:, :2]).prod(1)
    ov = np.maximum(
        0, np.minimum(a[:, None, 2:], b[:, 2:]) - np.maximum(a[:, None, :2], b[:, :2])
    ).prod(2)
    iou = ov / np.maximum(1, area[:, None] + masses - ov)
    # Preserve original contours in the mixed hypothesis. Exclude any mask
    # that covers the same foreground pixels, including contour adjustments.
    extras = []
    for j in np.flatnonzero(ov.sum(0) < masses * 0.2):
        c = local[j]
        if not ov[:, j].any() or not touches(
            c, [old[i] for i in np.flatnonzero(ov[:, j])]
        ):
            extras.append(c)
    merged = old + extras
    votes = evidence(local) - bias * np.sqrt(area) @ (1 - iou.max(1))
    opt = max(
        [
            (evidence(old) + penalty * norm, old),
            (votes, local),
            (evidence(merged), merged),
        ],
        key=lambda x: x[0],
    )
    return opt[1]


def binary(c):
    import base64, zlib

    a = _alpha(c)
    if c.get("contourDelta"):
        delta = np.frombuffer(
            zlib.decompress(base64.b64decode(c["contourDelta"])), np.uint8
        ).reshape(a.shape)
        return (a >= 128) | ((a ^ delta) >= 128)
    return a >= 128


def touches(c, g):
    l, t, r, b = c["bbox_xyxy"]
    for item in g:
        x, y, u, v = item["bbox_xyxy"]
        i, j, k, h = max(l, x), max(t, y), min(r, u), min(b, v)
        if np.any(
            binary(c)[j - t : h - t, i - l : k - l]
            & binary(item)[j - y : h - y, i - x : k - x]
        ):
            return True
    return False


def improve(image, manifest, detector, device, pool, timing, conf=0.60):
    from fine_engine import validate

    ps = manifest["objects"]
    if manifest.get("paperPanels") or manifest.get("densePaperPanels"):
        return
    schedule = plan(ps)
    if not schedule:
        return
    changes = {}
    for sz in sorted(set(schedule.values())):
        ids = [i for i in schedule if schedule[i] == sz]
        for j in range(0, len(ids), 6):
            batch = detect(detector, device, image, ps, ids[j : j + 6], sz, conf)
            for i, raw in batch.items():
                old = active(ps[i])
                g = race(ps[i], raw)
                if g and g is not old and len(g) <= 250:
                    validate(ps[i], g)
                    changes[i] = [dict(child) for child in g]
    timing["densitySizes"] = list(schedule.values())
    if not changes:
        return
    if (
        sum(len(changes.get(i, p.get("subregions", []))) for i, p in enumerate(ps))
        > 1000
    ):
        return

    def finish(i):
        from smart_contour import finish_region

        p = ps[i]
        l, t, _, _ = p["bbox_xyxy"]
        free = _alpha(p) >= 128

        def crop(c):
            x, y, r, b = c["bbox_xyxy"]
            return free[y - t : b - t, x - l : r - l]

        for c in changes[i]:
            crop(c)[binary(c)] = False
        for c in changes[i]:
            if "contourBox" not in c:
                roi = crop(c)
                finish_region(image, c, allowed=roi | binary(c))
                roi[binary(c)] = False

    list(pool.map(finish, changes))
    revised = list(ps)
    for i, g in changes.items():
        revised[i] = dict(ps[i], subregions=g, deferSplitSources=True, autoFine=True)
    # All parents are validated before publishing any staged group.
    manifest["objects"] = revised
    timing["densityChanges"] = len(changes)
