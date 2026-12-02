"""FastSAM identity proposals followed by guarded SAM 2.1 Small boundaries.

All proposal decisions use the corrected page.  The original image pixels are
never replaced by model preprocessing; only binary masks leave this module.
"""

import cv2
import numpy as np
import torch
import time
from ultralytics import FastSAM
from sam2.sam2_image_predictor import SAM2ImagePredictor
from sam2.automatic_mask_generator import SAM2AutomaticMaskGenerator
from proposal_policy import mask_box
from carrier_policy import (find_composite_carriers, inside, overlap_count, page_edge_artifact,
                            proposal_area_cap, cached_proposal_overlaps)


def _printed_carrier_footer(item, carriers, height):
    """Ignore tiny printed credits at the foot of a collage carrier."""
    x0, y0, x1, y1 = item["bbox_xyxy"]
    width, item_height = x1-x0, y1-y0
    if item_height > height*.027 or width < item_height*3:
        return False
    for carrier, _ in carriers:
        cx0, cy0, cx1, cy1 = carrier["bbox_xyxy"]
        if y0 < cy0+(cy1-cy0)*.7:
            continue
        if inside(item, carrier) >= .7:
            return True
    return False


def _whole_paper_proposal(item, width, height):
    """Admit a large *observed* sheet, without turning its box into a mask.

    The normal area cap protects against A4/backdrop proposals. A complete
    interior sheet can exceed it, as in a two-sheet photo, but must have a
    nearly filled observed mask and no contact with the image boundary.
    """
    x0, y0, x1, y1 = item["bbox_xyxy"]
    box_area = (x1 - x0) * (y1 - y0)
    return (item["area"] <= width * height * .65
            and min(x0, y0, width - x1, height - y1) > 2
            and item["area"] / max(1, box_area) >= .94)


def _unbounded_page_backing(item, image):
    """Reject a large white page patch with no visible physical outer edge.

    An automatic mask can enclose several printed pieces simply because the
    white A4 backing has the same color on both sides of its *box*. This is a
    candidate-selection check; it never paints or reshapes model pixels.
    Requiring three quiet sides keeps actual cards with a visible outline.
    """
    height, width = image.shape[:2]
    x0, y0, x1, y1 = item["bbox_xyxy"]
    bw, bh = x1 - x0, y1 - y0
    if item["area"] < .18 * width * height or bw < .3 * width or bh < .3 * height:
        return False
    margin = max(3, round(min(bw, bh) * .012))
    if min(x0, y0, width - x1, height - y1) <= margin * 2:
        return False
    if item["area"] / max(1, bw * bh) < .78:
        return False
    # Compare narrow paired strips rather than the whole mask: printed
    # artwork inside a true sheet must not count as evidence of its edge.
    rgb = image.astype(np.int16, copy=False)
    xa, xb = x0 + bw // 4, x1 - bw // 4
    ya, yb = y0 + bh // 4, y1 - bh // 4
    pairs = (
        (rgb[y0 + margin, xa:xb], rgb[y0 - margin, xa:xb]),
        (rgb[y1 - margin, xa:xb], rgb[y1 + margin, xa:xb]),
        (rgb[ya:yb, x0 + margin], rgb[ya:yb, x0 - margin]),
        (rgb[ya:yb, x1 - margin], rgb[ya:yb, x1 + margin]),
    )
    quiet = 0
    for inner, outer in pairs:
        if inner.size == 0 or outer.size == 0:
            continue
        difference = np.linalg.norm(inner - outer, axis=-1)
        brightness = np.median(np.minimum(inner.mean(axis=-1), outer.mean(axis=-1)))
        if brightness >= 205 and np.median(difference) < 7:
            quiet += 1
    return quiet >= 3


def _clean_isolated_noise(mask):
    """Remove tiny disconnected model islands; never fill or reshape a mask."""
    count, labels, stats, _ = cv2.connectedComponentsWithStats(
        mask.astype(np.uint8), connectivity=8)
    if count <= 2:
        return mask
    areas = stats[1:, cv2.CC_STAT_AREA]
    substantial = np.flatnonzero(areas >= max(8, int(mask.sum() * .015))) + 1
    if len(substantial) != 1:
        return None
    return labels == int(substantial[0])


def _regularity(item):
    x0, y0, x1, y1 = item["bbox_xyxy"]
    occupancy = item["area"] / max(1, (x1-x0) * (y1-y0))
    # A tidier partial sheet must not displace a nearly complete sheet.
    return occupancy * item["area"] * (0.9 + .1 * item["predicted_iou"])


def _prefer_regular_overlaps(items):
    """For near-identical model proposals choose the cleaner observed mask."""
    ordered = sorted(items, key=_regularity, reverse=True)
    kept = []
    for item in ordered:
        if any((lambda shared: shared / max(1, item["area"] + other["area"] - shared) >= .82)(
                overlap_count(item, other)) for other in kept):
            continue
        kept.append(item)
    return kept


def _select_fast_proposals(items):
    """Remove contained primary proposals after FastSAM masks were cleaned.

    The generic SAM selector reruns a Python connected-component pass over
    every full-resolution mask. `_clean_isolated_noise` has already done that
    work here; children remain in `pool` for the optional split UI.
    """
    ordered = sorted(items, key=lambda item: (-item["area"], -item["predicted_iou"]))
    selected = []
    for item in ordered:
        if any(outer["area"] >= item["area"] * 1.18
               and inside(item, outer) >= .85 for outer in selected):
            continue
        selected.append(item)
    return selected


def _retain_original_proposals(original, original_backgrounds, original_children,
                               enhanced, enhanced_backgrounds, enhanced_children):
    """Let preprocessing add discoveries without erasing raw-image identities.

    Denoising can suppress a small physical object in the second FastSAM pass.
    The original pass is the stable anchor; only spatially new enhanced masks
    are admitted. Keep each mask exactly as predicted by its own pass.
    """
    items, children = list(original), list(original_children)
    for item, nested in zip(enhanced, enhanced_children):
        if any(overlap_count(item, kept) / max(1, min(item["area"], kept["area"])) >= .75
               for kept in items):
            continue
        items.append(item)
        children.append(nested)
    backgrounds = list(original_backgrounds)
    for item in enhanced_backgrounds:
        if any(np.count_nonzero(item & kept) / max(1, min(item.sum(), kept.sum())) >= .75
               for kept in backgrounds):
            continue
        backgrounds.append(item)
    return items, backgrounds[:16], children


def _sam_auto_candidates(sam_model, image):
    """Keep every valid SAM2 proposal position from a sparse automatic grid."""
    height, width = image.shape[:2]
    generator = SAM2AutomaticMaskGenerator(
        sam_model, points_per_side=16, points_per_batch=64,
        pred_iou_thresh=.88, stability_score_thresh=.95,
        box_nms_thresh=.7, crop_n_layers=0, min_mask_region_area=0)
    proposals = generator.generate(image)
    candidates = []
    for proposal in proposals:
        mask = _clean_isolated_noise(proposal["segmentation"])
        if mask is None:
            continue
        box = mask_box(mask)
        if box is None:
            continue
        area = int(mask.sum())
        candidate = {"segmentation": mask, "bbox_xyxy": box, "area": area,
                     "predicted_iou": float(proposal["predicted_iou"]),
                     "source_model": "sam2-auto"}
        if not .001 * width * height <= area <= .65 * width * height:
            continue
        margin_x, margin_y = max(3, round(width * .01)), max(3, round(height * .01))
        touching = (box[0] <= margin_x, box[1] <= margin_y,
                    box[2] >= width - margin_x, box[3] >= height - margin_y)
        box_fill = area / max(1, (box[2]-box[0]) * (box[3]-box[1]))
        # A sheet may be cut off at one side of the corrected page.  A mask
        # that also reaches a second side is the surrounding calibration page.
        one_side_sheet = (sum(touching) == 1 and (touching[0] or touching[2])
                          and box_fill >= .85 and area >= .12 * width * height)
        if any(touching) and not one_side_sheet:
            continue
        # Large, loose inverse masks are usually the photographed backing
        # around the material.  Keep compact white *materials*; color alone
        # is not grounds for removing a physical object.
        if area >= .16 * width * height and box_fill < .8:
            continue
        if _unbounded_page_backing(candidate, image):
            continue
        candidates.append(candidate)
    return sorted(candidates, key=lambda item: -item["area"])


def _combine_sam_fast_candidates(sam_candidates, fast_items, fast_children):
    """SAM2 positions take precedence; FastSAM adds spatially new pieces."""
    items, children = [], []
    matched_fast = set()
    for sam in sam_candidates:
        match = next((index for index, fast in enumerate(fast_items)
                      if index not in matched_fast
                      and .6 <= sam["area"] / max(1, fast["area"]) <= 1.5
                      and overlap_count(sam, fast) /
                      max(1, min(sam["area"], fast["area"])) >= .75), None)
        items.append(sam)
        children.append(fast_children[match] if match is not None else [])
        if match is not None:
            matched_fast.add(match)
    for index, fast in enumerate(fast_items):
        if index not in matched_fast:
            items.append(fast)
            children.append(fast_children[index])
    return items, children


def _dedupe_materials(items, subregions):
    """Keep one primary mask for the same piece across models and passes."""
    ordered = sorted(range(len(items)), key=lambda index: _regularity(items[index]), reverse=True)
    kept = []
    children = []
    for index in ordered:
        item = items[index]
        duplicate = next((slot for slot, previous in enumerate(kept)
            if .72 <= item["area"] / max(1, previous["area"]) <= 1.28
            and _box_overlap(item, previous) >= .78
            and overlap_count(item, previous) /
                max(1, min(item["area"], previous["area"])) >= .86), None)
        if duplicate is None:
            kept.append(item)
            children.append(list(subregions[index]))
        else:
            # A duplicate may have brought useful nested split choices.
            for child in subregions[index]:
                if len(children[duplicate]) >= 12:
                    break
                if not any(np.count_nonzero(child & other) /
                        max(1, min(int(child.sum()), int(other.sum()))) >= .75
                        for other in children[duplicate]):
                    children[duplicate].append(child)
    return kept, children


def _box_overlap(a, b):
    x0, y0, x1, y1 = a["bbox_xyxy"]
    u0, v0, u1, v1 = b["bbox_xyxy"]
    shared = max(0, min(x1, u1) - max(x0, u0)) * max(0, min(y1, v1) - max(y0, v0))
    return shared / max(1, (x1 - x0) * (y1 - y0) +
                        (u1 - u0) * (v1 - v0) - shared)


def _nest_contained_candidates(items, subregions):
    """Retain interior SAM positions for splitting, not duplicate imports."""
    ordered = sorted(range(len(items)), key=lambda index: -items[index]["area"])
    selected = []
    for index in ordered:
        item = items[index]
        parent_index = next((previous for previous in selected
                             if items[previous]["area"] >= item["area"] * 1.4
                             and inside(item, items[previous]) >= .9), None)
        if parent_index is None:
            selected.append(index)
            continue
        existing = subregions[parent_index]
        if len(existing) < 12 and not any(np.count_nonzero(item["segmentation"] & child) /
                   max(1, min(item["area"], int(child.sum()))) >= .75
                   for child in existing):
            existing.append(item["segmentation"])
        items[parent_index]["defer_split_sources"] = True
    return [items[index] for index in selected], [subregions[index] for index in selected]


def _refinement_choice(original, candidates):
    """Choose one observed SAM2 mask only when identity and shape are credible.

    `candidates` contains (model logits, predicted IoU). Return None to keep
    the exact FastSAM proposal. No rectangle, hull, or blended mask is made.
    """
    old_box = mask_box(original)
    if old_box is None:
        return None
    old_area = int(original.sum())
    ow, oh = old_box[2] - old_box[0], old_box[3] - old_box[1]
    old_fill = old_area / max(1, ow * oh)
    accepted = []
    for logits, predicted_iou in candidates:
        if predicted_iou < .86:
            continue
        mask = logits > 0
        box = mask_box(mask)
        if box is None:
            continue
        area = int(mask.sum())
        nw, nh = box[2] - box[0], box[3] - box[1]
        ratio = area / old_area
        fill = area / max(1, nw * nh)
        if not (.7 <= nw / ow <= 1.45 and .7 <= nh / oh <= 1.45):
            continue
        if abs(box[0] + box[2] - old_box[0] - old_box[2]) > .28 * ow:
            continue
        if abs(box[1] + box[3] - old_box[1] - old_box[3]) > .28 * oh:
            continue
        shared = int(np.count_nonzero(original & mask))
        overlap = shared / max(1, old_area + area - shared)
        # Holes inside a printed piece can be filled by the later cutout
        # cleanup. Judge this step by the outside silhouette and its location,
        # rather than preferring FastSAM merely because it filled the inside.
        edge_shift = max(abs(box[0] - old_box[0]), abs(box[2] - old_box[2])) / ow
        edge_shift = max(edge_shift,
                         max(abs(box[1] - old_box[1]), abs(box[3] - old_box[3])) / oh)
        regular = (.72 <= ratio <= 1.35 and overlap >= .72
                   and (old_fill < .9 or edge_shift <= .08))
        # FastSAM can detect only the printed middle of a long label. A SAM2
        # mask that stays in the same place and completes its outline is a
        # valid refinement even when its area grows beyond the usual guard.
        slender = max(ow / oh, oh / ow) >= 2.5
        complete_strip = (slender and old_fill < .8 and fill >= .88
                          and fill >= old_fill + .15 and .48 <= overlap
                          and 1 <= ratio <= 1.8 and predicted_iou >= .9)
        if not (regular or complete_strip):
            continue
        accepted.append((predicted_iou + .03 * overlap + .03 * fill,
                         logits, mask))
    if not accepted:
        return None
    _, logits, mask = max(accepted, key=lambda item: item[0])
    return mask, logits


def _extract_fast_masks(result, image):
    height, width = image.shape[:2]
    if result.masks is None:
        return []
    all_items = []
    masks = result.masks.data.cpu().numpy() > .5
    confidences = result.boxes.conf.cpu().numpy()
    for index, mask in enumerate(masks):
        if np.count_nonzero(mask) < 64:
            continue
        raw_box = mask_box(mask)
        if raw_box is None:
            continue
        x0, y0, x1, y1 = raw_box
        # Connected components outside the observed mask box are all known
        # background. Running OpenCV on the full A4 frame for every tiny
        # sticker was the dominant CPU cost on dense pages.
        crop = mask[y0:y1, x0:x1]
        cleaned = _clean_isolated_noise(crop)
        if cleaned is None:
            continue
        if cleaned is crop:
            box = raw_box
        else:
            local_box = mask_box(cleaned)
            if local_box is None:
                continue
            box = [x0 + local_box[0], y0 + local_box[1],
                   x0 + local_box[2], y0 + local_box[3]]
            mask = np.zeros_like(mask)
            mask[y0:y1, x0:x1] = cleaned
        area = int(np.count_nonzero(mask))
        if area < 64 or area > .8 * width * height:
            continue
        all_items.append({"segmentation": mask, "bbox_xyxy": box,
                          "bbox": [box[0], box[1], box[2]-box[0], box[3]-box[1]],
                          "area": area, "predicted_iou": float(confidences[index])})
    return all_items


def _proposals_from_masks(all_items, image):
    with cached_proposal_overlaps():
        return _evaluate_proposals(all_items, image)


def _evaluate_proposals(all_items, image):
    height, width = image.shape[:2]
    carriers = find_composite_carriers(all_items, image)
    has_composite_carrier = bool(carriers)
    pool = [item for item in all_items
            if (item["area"] / (width*height) < proposal_area_cap(item, carriers)
                or (_whole_paper_proposal(item, width, height)
                    and not any(inside(item, carrier) >= .7 for carrier, _ in carriers)))
            and not page_edge_artifact(item, width, height)
            and not _unbounded_page_backing(item, image)]
    pool = _prefer_regular_overlaps(pool)
    selected = _select_fast_proposals(pool)
    outside = []
    for child in selected:
        c = child["bbox_xyxy"]
        child_area = (c[2]-c[0])*(c[3]-c[1])
        if any(parent is not child and
               (lambda b: (b[2]-b[0])*(b[3]-b[1]) >= child_area*1.2 and
                max(0,min(c[2],b[2])-max(c[0],b[0]))*
                max(0,min(c[3],b[3])-max(c[1],b[1]))/max(1,child_area) >= .85)(parent["bbox_xyxy"])
               for parent in selected):
            continue
        outside.append(child)
    if has_composite_carrier:
        outside = [item for item in outside if item["area"] > width*height*.001
                   and not _printed_carrier_footer(item, carriers, height)]
    else:
        outside = [item for item in outside if item["area"] > width*height*.0018
                   and not (item["bbox_xyxy"][2]-item["bbox_xyxy"][0] < width*.06
                            and item["bbox_xyxy"][3]-item["bbox_xyxy"][1] > height*.12)
                   and not (item["bbox_xyxy"][2] >= width-2
                            and item["bbox_xyxy"][2]-item["bbox_xyxy"][0] > .45*width)]
    # These masks were already produced by FastSAM. Keep genuinely contained
    # alternatives so the client can change grouping without another pass.
    def nested_proposals(parent):
        pb = parent["bbox_xyxy"]
        def contained_box(item):
            b = item["bbox_xyxy"]
            overlap = max(0,min(b[2],pb[2])-max(b[0],pb[0])) * max(0,min(b[3],pb[3])-max(b[1],pb[1]))
            return overlap / max(1,(b[2]-b[0])*(b[3]-b[1])) >= .82
        children = [item for item in pool if item is not parent
                    and item["area"] >= width*height*.001
                    and item["area"] < parent["area"]*.85
                    and contained_box(item)
                    and overlap_count(item, parent)
                    / max(1,item["area"]) >= .8]
        children.sort(key=lambda item: item["area"], reverse=True)
        unique = []
        for item in children:
            if any(overlap_count(item, previous)
                   / max(1,min(item["area"],previous["area"])) >= .75 for previous in unique):
                continue
            unique.append(item)
            if len(unique) == 12:
                break
        return unique

    backgrounds = [carrier["segmentation"] for carrier, _ in carriers[:12]]
    expanded = []
    for parent in outside:
        # An intermediate mask covering much of a validated container can
        # join several separate printed pieces. Prefer its substantial,
        # disjoint child proposals when together they explain most of it;
        # retain the intermediate mask as a mergeable background.
        carrier = next((item for item, _ in carriers if inside(parent, item) >= .7), None)
        pb = parent["bbox_xyxy"]
        spatial = []
        if carrier is not None and parent["area"] >= carrier["area"] * .35:
            for item in sorted(pool, key=lambda candidate: -candidate["area"]):
                b = item["bbox_xyxy"]
                overlap = max(0, min(b[2], pb[2]) - max(b[0], pb[0])) * max(
                    0, min(b[3], pb[3]) - max(b[1], pb[1]))
                if (item["area"] < parent["area"] * .04 or
                        item["area"] >= parent["area"] * .85 or
                        overlap < (b[2]-b[0]) * (b[3]-b[1]) * .9):
                    continue
                if any(overlap_count(item, previous)
                       / max(1, min(item["area"], previous["area"])) >= .75
                       for previous in spatial):
                    continue
                spatial.append(item)
                if len(spatial) == 12:
                    break
        covered = np.count_nonzero(np.logical_or.reduce(
            [item["segmentation"] for item in spatial])) if spatial else 0
        if (carrier is not None and parent["area"] >= carrier["area"] * .35
                and len(spatial) >= 3 and covered >= parent["area"] * .5):
            expanded.extend(spatial)
            # The parent is an intermediate printed region, not necessarily
            # the physical backing. Only validated carrier proposals may be
            # offered as shared-paper masks.
        else:
            expanded.append(parent)
    outside = expanded
    subregions = [[item["segmentation"] for item in nested_proposals(parent)]
                  for parent in outside]
    return outside, backgrounds[:16], subregions


def _proposals(result, image, extra_result=None):
    """Select proposals while allowing callers to reuse cleaned raw masks."""
    masks = _extract_fast_masks(result, image)
    if extra_result is not None:
        masks += _extract_fast_masks(extra_result, image)
    return _proposals_from_masks(masks, image)


class FastSamHybrid:
    def __init__(self, checkpoint):
        self.fast = FastSAM(str(checkpoint))

    def segment(self, image, sam_model, device, refinement_image=None, timings=None):
        timings = timings if timings is not None else {}
        phase_started = time.perf_counter()
        def finish_phase(name):
            nonlocal phase_started
            now = time.perf_counter()
            timings[name] = round((now - phase_started) * 1000)
            phase_started = now
        # FastSAM proposes physical pieces from the corrected camera image.
        # CLAHE/denoising may erase a pale card's outer edge while amplifying
        # its printed details; use it only for a second proposal pass when a
        # composite carrier needs more internal pieces.
        if refinement_image is None:
            refinement_image = image
        # FastSAM's small-object proposals change in BF16; use FP32 here.
        def predict(source):
            with torch.autocast("cuda", enabled=False) if device == "cuda" else torch.no_grad():
                return self.fast.predict(cv2.cvtColor(source,cv2.COLOR_RGB2BGR),
                    device=0 if device == "cuda" else "cpu", imgsz=1024, conf=.25,
                    iou=.9, max_det=500, retina_masks=True, verbose=False)[0]
        result = predict(image)
        finish_phase("fastSamMs")
        original_masks = _extract_fast_masks(result, image)
        items, backgrounds, subregions = _proposals_from_masks(original_masks, image)
        finish_phase("proposalsMs")
        # A structured collage can benefit from the enhanced image's extra
        # small proposals. Keep the original pass as the anchor and combine
        # both only when an interior multi-object carrier was observed.
        if backgrounds and refinement_image is not image:
            enhanced = predict(refinement_image)
            finish_phase("enhancedFastSamMs")
            extra_masks = _extract_fast_masks(enhanced, image)
            extra_items, extra_backgrounds, extra_subregions = _proposals_from_masks(
                original_masks + extra_masks, image)
            items, backgrounds, subregions = _retain_original_proposals(
                items, backgrounds, subregions,
                extra_items, extra_backgrounds, extra_subregions)
            finish_phase("enhancedProposalsMs")
        if sam_model is None:
            raise ValueError("SAM2 Small model is required for refinement")
        sam_candidates = _sam_auto_candidates(sam_model, image)
        timings["samAutoCount"] = len(sam_candidates)
        finish_phase("samAutoCandidatesMs")
        sam_carriers = []
        sam_foreground = []
        height, width = image.shape[:2]
        for candidate in sam_candidates:
            area = candidate["area"]
            covered = sum(child["area"] < area * .4 and
                          inside(child, candidate) >= .7 for child in items)
            if area >= .16 * width * height and covered >= 3:
                if not any(overlap_count(candidate, previous) /
                           max(1, min(area, previous["area"])) >= .75
                           for previous in sam_carriers):
                    sam_carriers.append(candidate)
            else:
                sam_foreground.append(candidate)
        items, subregions = _combine_sam_fast_candidates(
            sam_foreground, items, subregions)
        items, subregions = _dedupe_materials(items, subregions)
        items, subregions = _nest_contained_candidates(items, subregions)
        finish_phase("combineCandidatesMs")
        background_models = ["sam2-auto"] * len(sam_carriers) + ["fastsam"] * len(backgrounds)
        backgrounds = ([item["segmentation"] for item in sam_carriers] + backgrounds)[:12]
        background_models = background_models[:len(backgrounds)]
        if not items:
            return [], backgrounds, [], background_models
        predictor = SAM2ImagePredictor(sam_model)
        predictor.set_image(refinement_image)
        finish_phase("samEncodeMs")
        accepted = 0
        # One page embedding and one anchored batch pass. Only questionable
        # proposals need the additional box-only multi-mask pass.
        box_fallbacks = 0
        fast_indices = [index for index, item in enumerate(items)
                        if item.get("source_model") != "sam2-auto"]
        timings["fastRefinementCandidates"] = len(fast_indices)
        for start in range(0, len(fast_indices), 12):
            batch = [items[index] for index in fast_indices[start:start + 12]]
            boxes = []
            mask_inputs = []
            for item in batch:
                x0, y0, x1, y1 = item["bbox_xyxy"]
                padx = max(3, round((x1 - x0) * .025))
                pady = max(3, round((y1 - y0) * .08))
                boxes.append([max(0, x0 - padx), max(0, y0 - pady),
                              min(width, x1 + padx), min(height, y1 + pady)])
                low = cv2.resize(item["segmentation"].astype(np.float32),
                                 (256, 256), interpolation=cv2.INTER_AREA)
                mask_inputs.append((low - .5) * 12)
            boxes = np.asarray(boxes, dtype=np.float32)
            anchored, anchored_scores, _ = predictor.predict(
                box=boxes, mask_input=np.asarray(mask_inputs, dtype=np.float32)[:, None],
                multimask_output=False, return_logits=True)
            if len(batch) == 1:
                anchored, anchored_scores = anchored[None], anchored_scores[None]
            choices = []
            fallback_indexes = []
            for index, item in enumerate(batch):
                choice = _refinement_choice(item["segmentation"],
                    [(anchored[index, 0], float(anchored_scores[index, 0]))])
                choices.append(choice)
                x0, y0, x1, y1 = item["bbox_xyxy"]
                box_area = max(1, (x1 - x0) * (y1 - y0))
                slender = max((x1 - x0) / max(1, y1 - y0),
                              (y1 - y0) / max(1, x1 - x0)) >= 2.5
                if choice is None or (slender and item["area"] / box_area < .85):
                    fallback_indexes.append(index)
            if fallback_indexes:
                box_fallbacks += len(fallback_indexes)
                plain, plain_scores, _ = predictor.predict(
                    box=boxes[fallback_indexes], multimask_output=True,
                    return_logits=True)
                if len(fallback_indexes) == 1:
                    plain, plain_scores = plain[None], plain_scores[None]
                for row, index in enumerate(fallback_indexes):
                    options = [(mask, float(score)) for mask, score in
                               zip(plain[row], plain_scores[row])]
                    options.append((anchored[index, 0],
                                    float(anchored_scores[index, 0])))
                    choices[index] = _refinement_choice(
                        batch[index]["segmentation"], options)
            for item, choice in zip(batch, choices):
                if choice is None:
                    continue
                item["segmentation"], item["soft_logits"] = choice
                item["bbox_xyxy"] = mask_box(choice[0])
                item["area"] = int(choice[0].sum())
                accepted += 1
        timings["samCandidates"] = len(items)
        timings["samAccepted"] = accepted
        timings["samBoxFallbacks"] = box_fallbacks
        finish_phase("samRefineMs")
        # A narrow edge sliver can appear only after the final SAM boundary
        # pass.  Apply the same physical-page guard to the finished masks.
        kept = [(item, nested) for item, nested in zip(items, subregions)
                if not page_edge_artifact(item, width, height)
                and not _unbounded_page_backing(item, image)]
        items = [item for item, _ in kept]
        subregions = [nested for _, nested in kept]
        items, subregions = _dedupe_materials(items, subregions)
        return items, backgrounds, [[{
            "segmentation": item["segmentation"],
            "subregions": [{"segmentation": mask} for mask in children]}]
            for item, children in zip(items, subregions)], background_models
