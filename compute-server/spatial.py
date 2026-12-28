"""Page-conditioned ranking experiment. No per-dataset IDs or reference boxes."""

import numpy as np, cv2
import fine_engine as f, fine_peers
from fine_engine import edges, layout


def box(q):
    return q["bbox_xyxy"]


def cut(im, q):
    x, y, r, b = box(q)
    return im[y:b, x:r]


def stats(items):
    B = np.array([box(q) for q in items], float)
    sz = B[:, 2:] - B[:, :2]
    return B, sz, np.array([q["area"] for q in items], float)


def norm(sz):
    z = np.log(sz)
    return np.exp(-np.abs(z[:, None] - z[None, :]).sum(2) * 2.0)


def sub_features(p, g, pred, similar, n, coherence, edge=0):
    b, sz, a = stats(g)
    support = a.sum() / p["area"]
    eff = a.sum() ** 2 / (a @ a)
    repeat = (norm(sz).sum(1) - 1).mean() / max(1, len(g) - 1)
    rect = np.mean(a / sz.prod(1))
    return np.array(
        [
            1,
            pred,
            support - 0.5,
            1 - 1 / eff,
            rect - 0.7,
            repeat,
            similar,
            n,
            coherence,
            edge,
        ]
    )
