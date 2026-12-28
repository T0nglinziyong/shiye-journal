import numpy as np, cv2


def smooth(lab, radius=8, blend=0.85):
    z = lab.copy()
    for m in [z, z.T]:
        y, x = np.where((m[:, :-1] != m[:, 1:]) & (m[:, :-1] > 0) & (m[:, 1:] > 0))
        x += 1
        left, right = m[y, x - 1], m[y, x]
        ids = left.astype(np.int64) * 65536 + right
        # Split into contiguous runs of the same directed label pair.
        order = np.lexsort((x, y, ids))
        for idx in np.split(
            order,
            1
            + np.flatnonzero(
                (np.diff(y[order]) != 1)
                | (np.diff(ids[order]) != 0)
                | (np.abs(np.diff(x[order])) > 2)
            ),
        ):
            if len(idx) < 2 * radius + 1:
                continue
            a = x[idx]
            b = y[idx]
            avg = cv2.GaussianBlur(
                a.astype("float32")[:, None],
                (1, 2 * radius + 1),
                radius * 0.5,
                borderType=cv2.BORDER_REPLICATE,
            ).ravel()
            d = np.clip(np.rint((avg - a) * blend), -1, 1).astype(int)
            l = left[idx]
            r = right[idx]
            ok = (a > 1) & (a < m.shape[1] - 1)
            valid = (
                ok
                & (m[b, np.maximum(a - 2, 0)] == l)
                & (m[b, np.minimum(a + 1, m.shape[1] - 1)] == r)
            )
            for ispos, values in ((True, l), (False, r)):
                sel = valid & (d == (1 if ispos else -1))
                m[b[sel], a[sel] - (not ispos)] = values[sel]
    return z
