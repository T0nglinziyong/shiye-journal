"""Joint page and part ranking. Each move has a gain relative to keeping the parent.
A parent has three possible states: keep, split, unexplained margin. A new sheet
partition competes with the sum of disjoint local gains. No input or sample IDs.
"""

import numpy as np, cv2
import fine_engine as f, fine_peers
from fine_engine import edges, layout
from spatial import box, cut, stats, norm, sub_features
from dataclasses import dataclass


@dataclass
class Move:
    kind: str
    parts: list
    vector: np.ndarray
    neighbors: object = None


# One linear energy with sparse blocks for subdivision, background and new layout.
prior = np.array(
    [
        -0.17,
        1.0,
        0.30,
        0.13,
        0.10,
        0.15,
        -1.1,
        -0.30,
        0.40,
        0.82,
        0.10,
        1.35,
        -0.94,
        0.55,
        0.47,
        0.23,
        0.29,
        0.16,
        -0.26,
        1.2,
        0.53,
        0.32,
        0.20,
        1.8,
    ]
)


def move(kind, parts, start, values):
    v = np.zeros(len(prior))
    v[start : start + len(values)] = values
    return Move(kind, parts, v)


def margins(im, items):
    if len(items) < 3:
        return {}
    b, sz, a = stats(items)
    # Robust scale; margin evidence is continuous and independent of reading direction.
    scale = np.median(sz, 0)
    size = np.minimum(1, sz / scale).prod(1)
    from extent import envelope

    x0, y0, x1, y1 = envelope(b, a * size**2)
    if min(x1 - x0, y1 - y0) <= 0:
        return {}
    out = {}
    for i in np.where(size < 0.65)[0]:
        x, y, r, t = b[i]
        sep = np.clip(
            0.68 + max(x0 - r, y0 - t, x - x1, y - y1) * 8 / scale.min(), 0, 1
        )
        crop = cut(im, items[i])[::2, ::2]
        # Estimate the local stock on both light and dark pages.
        xlo, ylo, hi, bot = map(int, b[i])
        strip = im[max(0, ylo - 6) : bot + 6 : 3, max(0, xlo - 6) : hi + 6 : 3]
        edge = np.vstack([strip[0], strip[-1], strip[:, 0], strip[:, -1]])
        level = np.median(edge, axis=0)
        white = np.mean(
            np.max(
                np.abs(crop.astype(np.int16) - np.rint(level).astype(np.int16)), axis=2
            )
            < 30
        )
        neutral = np.mean(np.ptp(crop, 2) < 25)
        sparse = 1 - a[i] / sz[i].prod()
        # Full printed miniatures have supported outer edges even at the perimeter.
        sep *= 1 - 2.5 * max(0.0, 1 - white * 1.45) * min(1.0, a[i] / sz[i].prod())
        out[i] = move("margin", [], 12, [1, sep, white, neutral, sparse, -size[i]])
    return out


def alignment(im, items):
    # Sample the four sides vs parallel lines 3px away; short texture edges cancel.
    h, w = im.shape[:2]
    gray = cv2.cvtColor(im, cv2.COLOR_RGB2GRAY)
    scores = []
    for q in items:
        l, t, r, b = box(q)
        for img, x, u, v in [
            (gray, l, t, b),
            (gray, r, t, b),
            (gray.T, t, l, r),
            (gray.T, b, l, r),
        ]:
            if x < 4 or x + 4 > img.shape[1]:
                continue
            patch = img[u : v : max(1, (v - u) // 32), x - 4 : x + 4].astype(np.float32)
            diff = np.abs(np.diff(patch, axis=1))
            scores.append(
                (diff[:, 2:5].max(1) - 0.5 * (diff[:, 0] + diff[:, -1])).mean()
            )
    return float(np.tanh(np.mean(scores) / 20)) if scores else 0.0


def layout_move(im, ps, pg):
    _, sz, a = stats(pg)
    full = a.sum() / np.prod(im.shape[:2])
    rec = np.average(a / sz.prod(1), weights=a)
    evidence = alignment(im, pg)
    delta = np.tanh(np.log(len(pg) / max(1, len(ps))))
    return move("layout", pg, 18, [1, full, rec, evidence, delta])


def proposals(en, im, ps, ctx, pg, pool, fast=False, w=prior):
    if not ps:
        return [], None, None
    old = [p.get("subregions", []) for p in ps]
    scores = np.array(
        [en.split_score(p, g, ctx, i) for i, (p, g) in enumerate(zip(ps, old))]
    )
    B, sz, a = stats(ps)
    from similarity import describe, local
    from orient import comparable
    desc = describe(ps,old) if comparable(ps) else None
    profile = local(desc,1) if desc is not None else None
    aff = norm(sz) - np.eye(len(ps))
    similar = (aff.sum(1) - aff.max(1)) / max(1, len(ps) - 2)
    n = 1 - 1 / len(ps)
    # Only parents with candidate evidence vote. One vote per sheet.
    votes = np.tanh([s for s, g in zip(scores, old) if g])
    coh = votes.mean() if len(votes) else 0.0
    coh = coh * abs(coh) * 2
    pg_move = layout_move(im, ps, pg) if pg else None
    margins0 = margins(im, ps)
    multi = None
    if len(ps) >= 3 and any(old):
        # Estimate the shared scale on the dominant size cluster, allowing
        # unrelated parents to retain their independent proposals.
        logsize = np.log(np.maximum(sz, 1))
        peers = np.flatnonzero(np.max(abs(logsize - np.median(logsize, axis=0)), axis=1) <= 0.10)
        if len(peers) >= 3:
            match = fine_peers.split_peers(
                [cut(im, ps[i]) for i in peers], [ps[i] for i in peers],
                [old[i] for i in peers], pool=pool, exponent=1)
            if match:
                multi = dict(zip(peers, match))
    groups = []
    from evidence import outlines

    # Measure independent silhouettes relative to the carrier contour.
    # The strongest *other* group contributes a soft corroboration term.
    support = np.zeros(len(ps))
    if not pg and not multi:
        for i, (p, g) in enumerate(zip(ps, old)):
            if len(g) >= 2 and len(ps) > 1:
                mass = np.array([x["area"] for x in g]) / p["area"]
                coverage = min(1.0, mass.sum() * 2.5)
                diversity = 1 - (mass @ mass) / mass.sum() ** 2
                support[i] = (
                    max(0.0, outlines(im, p, g)) * coverage * min(1.0, 2 * diversity)
                )
    agreement = np.median(np.partition(aff, -2, axis=1)[:, -2]) if len(ps) > 2 else 0.0
    support *= (1 - agreement**4) ** 2
    sibling = np.partition(support, -2)[-2] if len(ps) >= 2 else 0.0
    for i, p in enumerate(ps):
        choices = [move("keep", [p], 0, [])]
        groups.append(choices)
        if i in margins0:
            choices.append(margins0[i])
        g = old[i]
        if not g:
            continue

        def split(parts, kind):
            u = sub_features(
                p, parts, scores[i], similar[i], n, coh, 1 - layout.ratio(p)
            )
            # Recall credit grows with independent occupied area, repeated children,
            # and agreement across parents, never by the count of detections alone.
            u[0] = 1
            u[1] += (
                0.42
                * (u[2] + 0.5)
                * u[3]
                * (1 - similar[i]) ** 2
                * (u[5] + max(0, coh))
            )
            return move(kind, parts, 0, [*u, 0.0, 0.0])

        raw = split(g, "raw")
        choices.append(raw)
        from evidence import disjoint

        raw.vector[-1] = max(disjoint(p, g) ** 2, 2.1 * min(support[i], sibling))
        # A full silhouette can contradict a poorly calibrated texture classifier.
        raw.vector[1] *= 1 - min(1.0, raw.vector[-1]) if raw.vector[1] < 0 else 1.0
        if min(sz[i]) >= 48 and (not fast or w @ raw.vector > -0.12):
            crop = cut(im, p).copy()
            parts, kind = en.boundary(crop, p, g, layout.packed(p, g) or g, False)
            if parts:
                f.validate(p, parts)
                geo = split(parts, kind)
                geo.vector[10] = 0.4
                choices.append(geo)
                if kind == "context":
                    from extent import interior

                    framed = (
                        interior(crop, p, parts)
                        if 2 <= len(parts) <= 100 and min(crop.shape[:2]) >= 100
                        else None
                    )
                    if framed and len(framed) >= 2:
                        f.validate(p, framed)
                        fr = split(framed, "extent")
                        fr.vector[10] = 0.4
                        choices.append(fr)
    mesh = []
    if multi:
        for i, p in enumerate(ps):
            if not multi.get(i):
                mesh.append(max(groups[i], key=lambda m: w @ m.vector))
                continue
            g = multi[i]
            f.validate(p, g)
            u = sub_features(p, g, scores[i], similar[i], n, coh, 1 - layout.ratio(p))
            mesh.append(move("share", g, 0, [*u, 0.0, 1.0]))
            mesh[-1].neighbors = desc[0][i] if desc is not None else np.eye(len(ps))[i]
    # Apply the same extent likelihood to nested layouts, in parent support.
    for options in groups:
        for m in options:
            if m.kind not in ("extent", "context") or len(m.parts) < 3:
                continue
            drops = {i: x for i, x in margins(im, m.parts).items() if x.vector @ w > 0}
            if drops and len(m.parts) - len(drops) >= 2:
                m.parts = [a for i, a in enumerate(m.parts) if i not in drops]
                m.vector += sum(q.vector for q in drops.values())
    if profile is not None:
        sim, quality, occupied, _, _ = desc
        # Exclude self: repeats inside one drawing cannot corroborate themselves.
        peer = sim - np.eye(len(ps))
        degree = peer.sum(1)
        trust = (peer @ quality)/np.maximum(degree, 1.)
        # Reliability of repeated structure increases smoothly with the
        # occupied fraction. Empty sheets contribute no positive vote.
        density = np.sqrt(occupied * occupied.mean())
        evidence = np.sqrt(trust * quality) * np.tanh(2.5 * density)
        if mesh:
            # A good peer fit makes a competing local pattern less informative.
            evidence /= (1 + degree)
        for i, options in enumerate(groups):
            for m in options:
                if m.kind not in ("keep","margin"):
                    m.vector[0] -= 1.55 * evidence[i] / .17
    return groups, pg_move, mesh


def select(im, ps, pg, proposed, w=prior, detail=None):
    groups, page, mesh = proposed
    if not groups:
        return pg or []
    chosen = [max(g, key=lambda m: w @ m.vector) for g in groups]
    alternatives = [
        (
            sum(
                (w @ m.vector)
                * (
                    1.0
                    if m.kind == "margin"
                    else np.sqrt(min(1.0, len(m.parts) / len(pg)))
                )
                for m in chosen
            )
            if pg
            else sum(w @ m.vector for m in chosen),
            chosen,
        )
    ]
    if mesh:
        # Compare LOCAL differences, then pool only the votes of peers
        # weighted by layout similarity. Empty profiles keep their own vote.
        delta = np.array([w @ (m.vector - own.vector) if m.kind=="share" else 0.
                          for m, own in zip(mesh, chosen)])
        for i, m in enumerate(mesh):
            if m.kind != "share" or m.neighbors @ delta < 0:
                mesh[i] = chosen[i]
        mesh = mesh if any(m.kind=="share" for m in mesh) else []
    if mesh:
        alternatives.append((sum(w @ m.vector for m in mesh), mesh))
    if page:
        others = margins(im, pg)
        ids = {j for j, m in others.items() if w @ m.vector > 0}
        cost = w @ page.vector * np.sqrt(max(1.0, len(pg) / len(ps))) + sum(
            w @ others[j].vector for j in ids
        )
        revised = [p for j, p in enumerate(pg) if j not in ids]
        if mesh and revised:
            # Discount the part of the page hypothesis already described by
            # coarse parents. Duplicating existing boxes is not a subdivision.
            pb, _, _ = stats(ps)
            qb, _, _ = stats(revised)
            overlap = np.maximum(0, np.minimum(pb[None,:,2:],qb[:,None,2:]) -
                                 np.maximum(pb[None,:,:2],qb[:,None,:2])).prod(2)
            area = (qb[:,2:] - qb[:,:2]).prod(1)
            total = area[:,None] + (pb[:,2:] - pb[:,:2]).prod(1) - overlap
            similarity = (overlap / np.maximum(total,1)).max(1)
            cost -= max(0, cost) * np.average(similarity, weights=area)
        if len(revised) > 1:
            alternatives.append((cost, [Move("layout", revised, page.vector)]))
    selection = max(alternatives, key=lambda v: v[0])[1]
    if detail is not None:
        detail.extend(selection)
    answer = [q for m in selection for q in m.parts]
    return answer if len(answer) >= 2 else ps
