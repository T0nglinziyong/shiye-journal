import cv2, numpy as np
from fast_split import _alpha


def disjoint(p, g):
    base = (_alpha(p) >= 128).view(np.uint8)
    n, ids, s, _ = cv2.connectedComponentsWithStats(base)
    if n <= 2:
        return 0.0
    l, t, _, _ = p["bbox_xyxy"]
    shares = {}
    for q in g:
        a, b, r, v = q["bbox_xyxy"]
        counts = np.bincount(
            ids[b - t : v - t, a - l : r - l][_alpha(q) >= 128], minlength=n
        )
        j = counts[1:].argmax() + 1
        overlap = counts[j] / max(1, s[j, 4] + q["area"] - counts[j])
        shares[j] = max(shares.get(j, 0), overlap * s[j, 4])
    return sum(shares.values()) / p["area"] * (len(shares) - 1) / (len(g) - 1)


def outlines(im, p, g):
    l, t, r, b = p["bbox_xyxy"]
    edges = cv2.dilate(
        cv2.Canny(
            cv2.cvtColor(
                im[max(0, t - 6) : b + 6, max(0, l - 6) : r + 6], cv2.COLOR_RGB2GRAY
            ),
            40,
            90,
        ),
        np.ones((5, 5), "uint8"),
    )
    edges = edges[
        t - max(t - 6, 0) : b - max(t - 6, 0), l - max(l - 6, 0) : r - max(l - 6, 0)
    ]

    def supported(q):
        x, y, r, b = q["bbox_xyxy"]
        a = (_alpha(q) >= 128).view("uint8")
        u = a - cv2.erode(a, None, borderValue=0)
        return cv2.countNonZero(
            cv2.bitwise_and(u, edges[y - t : b - t, x - l : r - l])
        ) / max(1, cv2.countNonZero(u))

    return np.median([supported(q) for q in g]) - supported(p)
