"""Transactional fine-only layer selection for the recognition worker."""

import joint as rank
import fine_engine as f


def apply(engine, im, manifest, context, sheet_group, pool, timing):
    ps = manifest["objects"]
    page = (
        sheet_group or manifest.get("paperPanels") or manifest.get("densePaperPanels")
    )
    if not ps or len(ps) > 250:
        return
    choices = rank.proposals(engine, im, ps, context, page, pool, fast=True)
    from group21 import rerank
    rerank(ps,choices,0.4)
    selected = []
    parts = rank.select(im, ps, page, choices, detail=selected)
    if len(parts) < 2 or len(parts) > 250:
        return
    timing["selection"] = [m.kind for m in selected if m.kind != "keep"]
    staged = [dict(o) for o in ps]
    layer = None
    if selected[0].kind == "layout":
        if sheet_group:
            staged[0].update(subregions=parts, deferSplitSources=True)
        else:
            layer = parts
    else:
        for p, m in zip(staged, selected, strict=True):
            if m.kind in ("margin", "keep"):
                if p.get("subregions"):
                    p["autoFine"] = False
                continue
            f.validate(p, m.parts)
            clean = [dict(q) for q in m.parts]
            if m.kind != "raw":
                if (
                    m.kind
                    in (
                        "share",
                        "extent",
                        "alpha",
                        "physical",
                        "junction",
                        "seams",
                        "repeat",
                    )
                    or sum(q["area"] for q in clean) == p["area"]
                ):
                    list(
                        pool.map(lambda q: f.finish_region(im, q, digital=True), clean)
                    )
                else:
                    f.finish_children(im, p, clean)
            # Recover independently visible residuals, never change accepted pixels.
            if (
                m.kind in ("context", "raw", "extent")
                and 3 <= len(clean) < 250
                and sum(q["area"] for q in clean) < 0.85 * p["area"]
            ):
                from residual import missing

                extra = missing(im, p, clean)
                if extra and len(clean) + len(extra) <= 250:
                    f.validate(p, clean + extra)
                    for q in extra:
                        f.finish_region(im, q, digital=True)
                    clean.extend(extra)
                    timing["recovered"] = timing.get("recovered", 0) + len(extra)
            p.update(subregions=clean, deferSplitSources=True)
        if any(m.kind == "margin" for m in selected):
            layer = [
                {
                    k: v
                    for k, v in q.items()
                    if k not in ("subregions", "autoFine", "deferSplitSources")
                }
                for p, m in zip(staged, selected)
                if m.kind != "margin"
                for q in ([p] if m.kind == "keep" else p["subregions"])
            ]
            for q in layer:
                if "contourBox" not in q:
                    f.finish_region(im, q, digital=True)
    ps[:] = staged
    manifest.pop("paperPanels", None)
    manifest.pop("densePaperPanels", None)
    if layer is not None:
        manifest["paperPanels" if len(layer) <= 100 else "densePaperPanels"] = layer
