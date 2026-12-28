"""Inference for one immutable parent at a time. No recursion or request state."""

from pathlib import Path
from time import perf_counter

import cv2
import numpy as np

import fine_boundaries as edges
import fine_layout as layout
from fast_split import _alpha, _pack, finish_children, grouped_children
from fine_distribution import disconnected, outline_support, tile_sheet
from fine_junctions import refine_junctions
from fine_paper import separate, printed_cards, without_imprint
from smart_contour import finish_region


def sheet(shape):
    h, w = shape[:2]
    return _pack(np.ones((h, w), bool), np.full((h, w), 255, "uint8"), 0, 0)


def features(objects, image, predictor, raw):
    """Read the existing SAM feature grid before it is released by the split worker."""
    if not objects or not predictor._is_image_set:
        return None
    f = predictor.get_image_embedding()[0].half().cpu().numpy()
    if f.shape != (256, 64, 64):
        return None
    h, w = image.shape[:2]
    pool = []
    for p in objects:
        x, y, r, b = p["bbox_xyxy"]
        v = (
            f[
                :,
                y * 64 // h : (b * 64 + h - 1) // h,
                x * 64 // w : (r * 64 + w - 1) // w,
            ]
            .reshape(256, -1)
            .astype("float32")
        )
        pool.append(np.r_[v.mean(1), v.std(1)])
    boxes = edges.seq(
        grouped_children([sheet(image.shape)], raw, geometry_only=True).get(0, [])
    )
    return pool, boxes


def validate(p, parts):
    """Reject the entire change before modifying a single parent on any violation."""
    x, y, r, b = edges.box(p)
    alpha = _alpha(p)
    seen = np.zeros_like(alpha)
    for item in parts:
        l, t, u, v = edges.box(item)
        if not (x <= l < u <= r and y <= t < v <= b):
            raise ValueError("子素材跨越父框")
        roi = np.s_[t - y : v - y, l - x : u - x]
        a = _alpha(item)
        if (
            cv2.countNonZero((a >= 128).view("uint8")) != item["area"]
            or not item["area"]
        ):
            raise ValueError("子素材的透明蒙版面积异常")
        if np.any(a > alpha[roi]) or np.any((a > 0) & (seen[roi] > 0)):
            raise ValueError("子素材遮挡或越过背景")
        np.maximum(seen[roi], a, out=seen[roi])
    if len(parts) == 1 or len(parts) > 250:
        raise ValueError("细分数量异常")


def peer_agrees(parent, existing, parts, *, allow_union=False):
    """Require direct overlap or, for corroboration, a proper union of full cells."""
    if not (1 < len(existing) <= 250 and 1 < len(parts) <= 250):
        return False
    # Compare the actual silhouettes. A motif can have the same bounding box
    # as a panel yet occupy only a small part of it.
    labels = edges.owner(parent, parts)
    areas = np.array([p["area"] for p in parts])
    x, y, _, _ = edges.box(parent)
    for item in existing:
        l, t, r, b = edges.box(item)
        roi = labels[t - y : b - y, l - x : r - x]
        mask = _alpha(item) >= 128
        if mask.shape != roi.shape:
            return False
        counts = np.bincount(roi[mask], minlength=len(parts) + 1)[1:]
        if np.any(counts >= 0.75 * (mask.sum() + areas - counts)):
            return True
        if allow_union:
            # A merged candidate can confirm a boundary of a group. Never
            # count a whole sheet or a partial crossing as independent evidence.
            inside = counts >= 0.9 * areas
            if 1 < inside.sum() < len(parts):
                overlap = counts[inside].sum()
                if overlap >= 0.90 * (mask.sum() + areas[inside].sum() - overlap):
                    return True
    return False


class Engine:
    def __init__(self, folder):
        self.folder = Path(folder)
        with np.load(self.folder / "head.npz", allow_pickle=False) as head:
            self.w = head["w"]
            self.bias = float(head["b"].item())
        if (
            self.w.shape != (518,)
            or not np.isfinite(self.w).all()
            or not np.isfinite(self.bias)
        ):
            raise ValueError("细分模型格式不正确")

    def split_score(self, parent, old, context, j):
        if not old or context is None:
            return -1.0
        embeddings, boxes = context
        x, y, r, b = edges.box(parent)
        v = [
            layout.best([x, y, r, b], boxes),
            np.log(len(old)),
            sum(s["area"] for s in old) / parent["area"],
            layout.ratio(parent),
            np.mean([layout.best(edges.box(s), boxes) > 0.5 for s in old]),
            max(s["area"] for s in old) / parent["area"],
        ]
        return float(self.w @ np.r_[embeddings[j], v] + self.bias)

    def boundary(self, im, p, b, c, peers, alpha=None):
        parts, tag = edges.choose(im, b, c, p, peers, alpha)
        if tag == "context" and not peers and alpha is None:
            from fine_contact import recover

            contacts = recover(im, p, parts)
            if contacts:
                return contacts, "physical"
        if tag == "physical":
            labels = edges.owner(p, parts)
            revised = refine_junctions(im, labels, edges.boxes(labels))
            from smooth import smooth
            revised = smooth(revised,48)
            from straight import rectify
            revised = rectify(revised,1.5,2)
            if not np.array_equal(revised,labels):
                parts = edges.pack_regions(p, revised)
                tag = "junction"
        return parts, tag

    @staticmethod
    def prepare(image):
        # Only image-derived statistics can run ahead of the immutable parent list.
        fields = layout.pp.sheet_fields(image)
        levels = (
            layout.make_maps(layout.align(image)[0]) if fields is not None else None
        )
        return fields, levels

    def panels(self, image, objects, timing, pool, source_alpha=None, prepared=None):
        if source_alpha is not None:
            if not 2 <= len(objects) <= 100:
                return []
            p = sheet(image.shape)
            parts = edges.alphaobj(image, p, objects, source_alpha)
            if not parts or len(parts) > 100:
                return []
            # Partial silhouettes must not erase separately recognized stickers.
            if (
                len(parts) != len(objects)
                or (edges.best_all(edges.seq(objects), edges.seq(parts)) < 0.5).any()
            ):
                return []
            validate(p, parts)
            list(pool.map(lambda s: finish_region(image, s, digital=True), parts))
            timing["edges"] = ["alpha"]
            return parts
        # Estimate occupied bands only when there is independent evidence of
        # a dense sheet. Do not replace separate figures on a transparent page.
        if len(objects) >= 3 and all(d >= 128 for d in image.shape[:2]):
            matrix = tile_sheet(image)
            if matrix is not None and int(matrix.max()) > len(objects):
                for obj in objects:
                    x, y, r, b = edges.box(obj)
                    inside = matrix[y:b, x:r][_alpha(obj) >= 128]
                    if np.count_nonzero(inside) < 0.7 * obj["area"]:
                        return []
                p = sheet(image.shape)
                parts = edges.pack_regions(p, matrix)
                validate(p, parts)
                list(pool.map(lambda s: finish_region(image, s, digital=True), parts))
                timing["edges"] = ["matrix"]
                return parts
        page = layout.layout(image, objects, prepared=prepared)
        # A grounded sheet with gaps is a different measurement than printed,
        # touching panels. Do not extend either one to an isolated small object.
        separated = separate(image) if page is None and len(objects) >= 2 else None
        if page is None and separated is None:
            return []
        # Keep the physical carrier mask when it spans the entire frame.
        p = layout.pp.sheet_parent(objects, image.shape)
        full = sheet(image.shape)
        if p is not None and edges.box(p) != edges.box(full):
            return None
        p = p or full
        if separated is not None:
            # Never drop a small isolated sticker when replacing a page.
            # Reject ambiguous partial coverage instead of filling a gap.
            next_id = int(separated.max())
            for o in objects:
                l, t, r, b = edges.box(o)
                roi = separated[t:b, l:r]
                pixels = _alpha(o) >= 128
                hit = np.count_nonzero(roi[pixels])
                if hit >= 0.70 * o["area"]:
                    continue
                if hit or next_id >= 100:
                    return []
                next_id += 1
                roi[pixels] = next_id
            parts, tag = edges.pack_regions(p, separated), "gutters"
        else:
            group = layout.refine_grid(image, p, page, prepared=prepared)
            parts, tag = self.boundary(image, p, group, group, False)
        if not 2 <= len(parts) <= 100:
            raise ValueError("纸张分区过多")
        validate(p, parts)
        list(pool.map(lambda s: finish_region(image, s, digital=True), parts))
        timing["edges"] = [tag]
        return parts

    @staticmethod
    def filter_page(image, manifest, timing):
        """Retain original coarse objects and their manual split sources."""
        if "densePaperPanels" in manifest:
            return
        panels = manifest.get("paperPanels")
        items = panels or manifest["objects"]
        if not panels and any(
            o.get("subregions") and o.get("autoFine", True) for o in items
        ):
            return
        kept = without_imprint(image, items)
        if 2 <= len(kept) < len(items):
            manifest["paperPanels"] = [
                {
                    k: v
                    for k, v in obj.items()
                    if k not in ("subregions", "deferSplitSources", "autoFine")
                }
                for obj in kept
            ]
            timing["imprintExcluded"] = len(items) - len(kept)

    def refine(self, image, objects, context, timing, pool):
        """Return a patch only after validating every object. Preserve all coarse masks."""
        start = perf_counter()
        if context is None:
            return {}
        existing = [[item.copy() for item in p.get("subregions", [])] for p in objects]
        scores = [
            self.split_score(p, old, context, j)
            for j, (p, old) in enumerate(zip(objects, existing))
        ]
        # Peer support only adjusts near-ties. A single dominant object plus
        # specks is kept intact automatically, with a manual split still available.
        votes = [s > 0 for s, g in zip(scores, existing) if g]
        bias = min(0.0, 0.5 * (np.mean(votes) - 0.5)) if len(votes) > 1 else 0.0
        groups = []
        diverse_count = 0
        supported_groups = outline_support(image, objects, existing)
        preserve = set()
        for j, (p, old, score) in enumerate(zip(objects, existing, scores)):
            mass = np.asarray([s["area"] for s in old], float)
            diverse = mass.size and mass.sum() ** 2 >= 1.3 * (mass @ mass)
            # Existing distinct islands can independently confirm a vetoed split.
            if (
                diverse
                and score + bias <= 0
                and (j in supported_groups or disconnected(p, old))
            ):
                preserve.add(j)
            diverse_count += int(bool(diverse))
            groups.append(old if diverse and score + bias > 0 else [])
        peers = layout.repeat_group(objects, groups)
        common = peers and sum(bool(g) for g in groups) > len(groups) / 2
        timing["edges"] = []
        patch = {}
        # Allow a missing set of proposals on a degraded photo only when
        # three or more other sheets have diverse children. Two independent
        # high-overlap confirmations below are still necessary for recovery.
        supported = diverse_count >= max(3, len(objects) - 1)
        if peers and not preserve and (common or supported):
            import fine_peers

            crops = [image[t:b, x:r] for x, t, r, b in edges.seq(objects)]
            multi = fine_peers.split_peers(
                crops, objects, groups if common else existing, pool=pool
            )
            if multi and not common:
                rows = list(zip(objects, existing, multi))
                strong = [peer_agrees(*row) for row in rows]
                if (
                    not any(strong)
                    or sum(
                        ok or peer_agrees(*row, allow_union=True)
                        for ok, row in zip(strong, rows)
                    )
                    < 2
                ):
                    multi = None
            if multi:
                for p, parts in zip(objects, multi):
                    validate(p, parts)
                    list(
                        pool.map(lambda s: finish_region(image, s, digital=True), parts)
                    )
                timing["edges"] = ["multi"]
                return dict(enumerate(multi))
        cards = printed_cards(image, objects) if any(existing) else set()
        for j, (p, g) in enumerate(zip(objects, groups)):
            if (
                j in cards
                and existing[j]
                and sum(q["area"] for q in existing[j]) < 0.65 * p["area"]
            ):
                patch[j] = []
                timing["edges"].append("card")
                continue
            if j in preserve:
                # These independent silhouettes have their own contour evidence.
                # Keep their original separation instead of snapping them to a grid.
                validate(p, existing[j])
                timing["edges"].append("islands")
                continue
            if (peers and not common) or not g:
                if p.get("subregions"):
                    patch[j] = []
                continue
            x, y, r, b = edges.box(p)
            im = image[y:b, x:r].copy()
            if min(im.shape[:2]) < 48 or len(g) > 250:
                continue
            proposed = layout.packed(p, g) or g
            parts, tag = self.boundary(im, p, g, proposed, peers)
            if tag == "context" and not peers:
                framed = edges.framed_photos(im, p, parts)
                if framed and 2 <= len(framed) <= len(parts):
                    parts, tag = framed, "framed"
            validate(p, parts)
            if parts and parts != p.get("subregions"):
                parts = [
                    {k: o[k] for k in ("bbox_xyxy", "area", "maskAlphaZlib")}
                    for o in parts
                ]
                if (
                    tag
                    in ("framed", "alpha", "physical", "junction", "seams", "repeat")
                    or sum(o["area"] for o in parts) == p["area"]
                ):
                    list(
                        pool.map(lambda s: finish_region(image, s, digital=True), parts)
                    )
                elif parts != p.get("subregions"):
                    finish_children(image, p, parts)
            patch[j] = parts
            timing["edges"].append(tag)
        timing["edgeMs"] = round((perf_counter() - start) * 1000)
        return patch


def promote_full_sheet(image, manifest):
    """A verified edge-to-edge partition describes a single printed sheet.

    Run only after fine selection. Never infer a full sheet from an empty
    detector response, bounding boxes, or merely from the shape of the input.
    """
    parts = manifest.get("paperPanels")
    if not parts or not 2 <= len(parts) <= 100:
        return False
    h, w = image.shape[:2]
    size = h * w
    areas = [child["area"] for child in parts]
    if sum(areas) != size or min(areas) < .005 * size:
        return False
    parent = sheet(image.shape)
    validate(parent, parts)
    finish_region(image, parent, digital=True)
    parent.update(subregions=parts, deferSplitSources=True)
    manifest["objects"][:] = [parent]
    del manifest["paperPanels"]
    return True
