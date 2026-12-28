"""Dense rectangular contact seams. Called only if the default path chose context.

An existing parent and all candidate boxes stay immutable. Return None when the
image alone does not support a stable physical partition; the caller keeps the
previous split in that case.
"""

import cv2
import numpy as np

import fine_boundaries as edges
from fast_split import _alpha
from fine_layout import ratio


def rectified(image, alpha):
    mask = np.uint8(alpha >= 128)
    contour = max(
        cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0],
        key=cv2.contourArea,
        default=None,
    )
    if contour is None:
        return
    h, w = mask.shape
    hull = cv2.convexHull(contour)
    q = cv2.approxPolyDP(hull, 0.025 * min(h, w), True)
    if len(q) != 4:
        return
    src = q[:, 0].astype("float32")
    dst = np.array([[0, 0], [w - 1, 0], [w - 1, h - 1], [0, h - 1]], "float32")
    src = src[np.argmin(((src[:, None] - dst[None]) ** 2).sum(2), 0)]
    if np.max(abs(src - dst)) > 0.13 * min(h, w):
        return
    H = cv2.getPerspectiveTransform(src, dst)
    raw = cv2.warpPerspective(image, H, (w, h), borderMode=cv2.BORDER_REPLICATE)
    return raw, H, src


def warp_anchors(group, p, H):
    x, y, _r, _b = p["bbox_xyxy"]
    anchors = []
    for obj in group:
        u, v, s, t = obj["bbox_xyxy"]
        if obj["area"] < 0.85 * (s - u) * (t - v):
            continue
        bounds = cv2.perspectiveTransform(
            np.array(
                [[[u - x, v - y], [s - x, v - y], [s - x, t - y], [u - x, t - y]]],
                "float32",
            ),
            H,
        )[0]
        aY = sorted(bounds[:, 1])
        aX = sorted(bounds[:, 0])
        anchors.append(
            [0.5 * sum(aX[:2]), 0.5 * sum(aY[:2]), 0.5 * sum(aX[2:]), 0.5 * sum(aY[2:])]
        )
    return np.asarray(anchors).reshape(-1, 4)


def _projection(im, anchors, paper):
    _h, w = im.shape
    a = cv2.blur(im, (2, 5))
    l = np.roll(a, 4, 1)
    r = np.roll(a, -4, 1)
    trough = np.maximum(0, np.minimum(l, r) - a)
    step = abs(np.roll(a, 2, 1) - np.roll(a, -2, 1))
    grad = np.clip(trough / 24, 0, 1) + 0.45 * np.clip(step / 42, 0, 1)
    grad *= np.clip((np.minimum(l, r) / paper - 0.4) / 0.4, 0, 1)
    ridge = cv2.dilate(grad, np.ones((1, 5), "uint8"))
    x, y, r, b = anchors.T
    xx = np.arange(w)
    hit = (abs(xx - x[:, None]) < 5) | (abs(xx - r[:, None]) < 5)
    cross = (xx > x[:, None] + 6) & (xx < r[:, None] - 6)
    values = (0.14 * hit - 0.32 * cross).astype("float32")
    return (
        np.vstack([np.zeros((1, w), "float32"), np.cumsum(ridge, axis=0)]),
        values,
        y,
        b,
    )


def _pick(field, rect, axis, minimum):
    x, y, r, b = rect
    if r - x < 2 * minimum:
        return
    total, bonus, start, end = field
    # Demand contrast on the weakest part of the line as well as overall.
    n = min(8, 1 + (b - y) // 16)
    sample = np.arange(n + 1)
    idx = y + sample * ((b - y) // n) + np.minimum((b - y) % n, sample)
    sums = total[idx, x:r]
    mean = (sums[-1] - sums[0]) / (b - y)
    worst = np.min(np.diff(sums, axis=0) / np.diff(idx)[:, None], axis=0)
    local = cv2.blur(mean[:, None], (1, 25)).ravel()
    overlap = (np.minimum(b, end) - np.maximum(y, start)) / (b - y)
    overlap[overlap < 0.1] = 0
    scores = (
        0.55 * mean + 0.45 * worst - 0.6 * local + (overlap @ bonus[:, x:r]).ravel()
    )
    j = int(np.argmax(scores[minimum : len(scores) - minimum + 1])) + minimum
    return scores[j], axis, j + x, mean[j], worst[j]


def _candidate(image, alpha, p, group, minimum=36):
    warp = rectified(image, alpha)
    if warp is None:
        return
    target, H, _ = warp
    anchors = warp_anchors(group, p, H).astype("float32")
    if len(anchors) < 3:
        return
    g = cv2.transform(target.astype("float32"), np.full((1, 3), 1 / 3, "float32"))
    paper = np.percentile(g[::4, ::4], 75)
    if paper < 50:
        return
    h, w = g.shape
    first = _projection(g, anchors, paper)
    second = _projection(g.T, anchors[:, [1, 0, 3, 2]], paper)
    stack = [(0, 0, w, h)]
    rects = []
    strength = []
    while stack:
        x, y, r, b = stack.pop()
        a = _pick(first, (x, y, r, b), 0, minimum)
        t = _pick(second, (y, x, b, r), 1, minimum)
        win = a if t is None or (a is not None and a[0] > t[0]) else t
        # Require that a moderate threshold change cannot flip any decision.
        if win is not None and 0.28 <= win[0] < 0.42:
            return
        if win is None or win[0] < 0.28:
            rects.append((x, y, r, b))
            continue
        _, axis, pos, level, worst = win
        strength.append([level, worst])
        if len(strength) > 100:
            return
        if axis == 0:
            stack.extend([(x, y, pos, b), (pos, y, r, b)])
        else:
            stack.extend([(x, y, r, pos), (x, pos, r, b)])
    if len(strength) < 3 or not 0.65 * len(group) <= len(rects) <= 1.5 * len(group):
        return
    combined, weakest = np.mean(strength, axis=0)
    if combined < 1.0 or weakest < 0.65:
        return
    mask = np.zeros(g.shape, "uint8")
    for i, (x, y, r, b) in enumerate(rects):
        mask[y:b, x:r] = i + 1
    m = cv2.warpPerspective(
        mask,
        H,
        (w, h),
        flags=cv2.INTER_NEAREST | cv2.WARP_INVERSE_MAP,
        borderMode=cv2.BORDER_REPLICATE,
    )
    m[alpha < 128] = 0
    if np.any(np.bincount(m.ravel(), minlength=len(rects) + 1)[1:] == 0):
        return
    return m


def _blank_run(image, alpha):
    # If a neutral strip runs through the interior, it may be an actual
    # paper gap omitted by the parent. Never paint over uncertain space.
    interior = cv2.erode(
        np.uint8(alpha >= 128),
        np.ones((7, 7), "uint8"),
        borderType=cv2.BORDER_CONSTANT,
        borderValue=0,
    )
    # Ignore dark ink, which is often neutral too.
    blank = cv2.inRange(
        cv2.cvtColor(image, cv2.COLOR_RGB2HSV), (0, 0, 135), (180, 22, 255)
    )
    blank &= interior
    return any(
        cv2.blur(blank.astype("float32"), size).max() >= 0.75
        for size in [(2, 21), (21, 2)]
    )


def recover(image, p, group):
    """Suggest an alternative inside an incomplete, already accepted split."""
    if (
        not 4 <= len(group) <= 100
        or min(image.shape[:2]) < 320
        or image.shape[0] * image.shape[1] > 4000000
    ):
        return
    if ratio(p) < 0.9 or np.median([ratio(x) for x in group]) < 0.8:
        return
    if not 0.4 <= sum(x["area"] for x in group) / p["area"] < 0.8:
        return
    alpha = _alpha(p)
    if alpha.shape != image.shape[:2]:
        return
    m = _candidate(image, alpha, p, group)
    if m is None or _blank_run(image, alpha):
        return
    # Short search only. A full floorplan fit could override a good local line.
    z = edges.update(image, m, 5, 6)
    if not np.array_equal(z > 0, m > 0) or not edges.cleanup(z):
        return
    parts = edges.pack_regions(p, z)
    if len(parts) != int(m.max()):
        return
    if np.mean(edges.best_all(edges.seq(group), edges.seq(parts)) > 0.5) < 0.6:
        return
    return parts
