"""Full-page FastSAM proposals with original model-mask boundaries.

All proposal decisions use the corrected page.  The original image pixels are
never replaced by model preprocessing; only binary masks leave this module.
"""

import cv2
import numpy as np
import torch
import time
from ultralytics import FastSAM
from proposal_policy import mask_box, select_proposals
from carrier_policy import (find_composite_carriers, inside, overlap_count, page_edge_artifact,
                            proposal_area_cap)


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


def _proposals(result, image, extra_result=None):
    height, width = image.shape[:2]
    if result.masks is None:
        return [], [], []
    all_items = []
    for prediction in (result, extra_result):
        if prediction is None or prediction.masks is None:
            continue
        masks = prediction.masks.data.cpu().numpy() > .5
        confidences = prediction.boxes.conf.cpu().numpy()
        for index, mask in enumerate(masks):
            mask = _clean_isolated_noise(mask)
            if mask is None:
                continue
            area = int(mask.sum())
            if area < 64 or area > .8 * width * height:
                continue
            box = mask_box(mask)
            if box is None:
                continue
            all_items.append({"segmentation": mask, "bbox_xyxy": box,
                              "bbox": [box[0], box[1], box[2]-box[0], box[3]-box[1]],
                              "area": area, "predicted_iou": float(confidences[index])})
    carriers = find_composite_carriers(all_items, image)
    has_composite_carrier = bool(carriers)
    pool = [item for item in all_items
            if (item["area"] / (width*height) < proposal_area_cap(item, carriers)
                or (_whole_paper_proposal(item, width, height)
                    and not any(inside(item, carrier) >= .7 for carrier, _ in carriers)))
            and not page_edge_artifact(item, width, height)]
    pool = _prefer_regular_overlaps(pool)
    selected, _ = select_proposals(pool, (width, height), "coarse", 500)
    # Proposal selection may inspect a largest component, but the result must
    # be a mask FastSAM actually returned. Discard candidates whose raw mask
    # differs materially; keep the exact raw pixels for every accepted one.
    selected = [pool[item["raw_index"] - 1] for item in selected
                if item["retained_fraction"] >= .995]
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


class FastSamHybrid:
    def __init__(self, checkpoint):
        self.fast = FastSAM(str(checkpoint))

    def segment(self, image, device, refinement_image=None, timings=None):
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
        items, backgrounds, subregions = _proposals(result, image)
        finish_phase("proposalsMs")
        # A structured collage can benefit from the enhanced image's extra
        # small proposals. Keep the original pass as the anchor and combine
        # both only when an interior multi-object carrier was observed.
        if backgrounds and refinement_image is not image:
            enhanced = predict(refinement_image)
            finish_phase("enhancedFastSamMs")
            items, backgrounds, subregions = _proposals(result, image, enhanced)
            finish_phase("enhancedProposalsMs")
        if not items:
            return [], backgrounds, []
        height,width = image.shape[:2]
        # Do not synthesize a rectangle/convex hull or polish a proposal into
        # different pixels. The UI receives exact model masks; if no physical
        # carrier was proposed it cannot silently manufacture one.
        joined = items
        finish_phase("maskPolishMs")
        return joined, backgrounds, [[{
            "segmentation": item["segmentation"],
            "subregions": [{"segmentation": mask} for mask in children]}]
            for item, children in zip(joined, subregions)]
