"""Full-page FastSAM proposals followed by guarded SAM 2.1 refinement.

All proposal decisions use the corrected page.  The original image pixels are
never replaced by model preprocessing; only binary masks leave this module.
"""

from concurrent.futures import ThreadPoolExecutor
import base64
import time

import cv2
import numpy as np
import torch
from ultralytics import FastSAM
from sam2.sam2_image_predictor import SAM2ImagePredictor
from sam2.automatic_mask_generator import SAM2AutomaticMaskGenerator
from proposal_policy import largest_connected_component, mask_box, select_proposals
from carrier_policy import (find_composite_carriers, inside, page_edge_artifact,
                            merge_aligned_tiled_masks, overlap_count, proposal_area_cap)


def _possible_composite_carrier(result, width, height):
    """Cheap box-only superset of the exact eight-child carrier test.

    False positives cost one extra FastSAM pass; false negatives would miss
    small pieces. Keep the geometry bounds deliberately more permissive than
    find_composite_carriers, and never use color for this decision.
    """
    if result.masks is None or len(result.boxes) < 9:
        return False
    boxes = result.boxes.xyxy.cpu().numpy()
    page_area = width * height
    for parent_index, parent in enumerate(boxes):
        x0, y0, x1, y1 = parent
        area = (x1-x0) * (y1-y0)
        if area < .16 * page_area:
            continue
        if x0 < width*.005 or y0 < height*.005 or x1 > width*.995 or y1 > height*.995:
            continue
        children = 0
        for child_index, child in enumerate(boxes):
            if child_index == parent_index:
                continue
            a, b, c, d = child
            overlap = max(0, min(x1,c)-max(x0,a)) * max(0, min(y1,d)-max(y0,b))
            if overlap > 0:
                children += 1
                if children >= 8:
                    return True
    return False


def physical_split_sources(parent_mask, children):
    """Promote touching physical pieces when the split covers their parent.

    FastSAM sometimes returns both a union of adjacent cards and the complete
    individual cards. Only complete, mostly rectangular, nonoverlapping masks
    may replace that union. Printed details occupy too little of the parent.
    """
    if not 2 <= len(children) <= 12:
        return []
    parent_area = int(np.count_nonzero(parent_mask))
    if parent_area == 0:
        return []
    masks = []
    for child in children:
        mask = child["segmentation"]
        box = mask_box(mask)
        if box is None:
            return []
        x0, y0, x1, y1 = box
        area = int(np.count_nonzero(mask))
        if (area < parent_area * .085 or
                area / max(1, (x1-x0) * (y1-y0)) < .88 or
                np.count_nonzero(mask & parent_mask) / area < .9):
            return []
        if any(np.count_nonzero(mask & prior) /
               max(1, min(area, int(np.count_nonzero(prior)))) > .08
               for prior in masks):
            return []
        masks.append(mask)
    coverage = np.count_nonzero(np.logical_or.reduce(masks) & parent_mask) / parent_area
    return children if coverage >= .82 else []


def reconcile_sam_candidates(fast_items, fast_subregions, sam_items, width, height):
    """Keep small FastSAM pieces; use SAM16 to recover sparse, large cards.

    A large SAM mask with substantial coverage by several FastSAM pieces is a
    shared carrier, not an extra material. Sparse fragments inside a large
    mask are retained as split sources instead of duplicate top-level objects.
    """
    items = list(fast_items)
    subregions = list(fast_subregions)
    replaced = set()
    added = 0
    large_added = 0
    page_area = width * height
    for sam in sorted(sam_items, key=lambda item: -item.get("predicted_iou", 0)):
        area = sam["area"]
        if area < page_area * .001 or area > page_area * .6:
            continue
        if page_edge_artifact(sam, width, height):
            continue
        intersections = [overlap_count(sam, item) for item in items]
        matches = []
        for index in range(len(items)):
            fast = items[index]
            ratio = area / max(1, fast["area"])
            overlap = intersections[index]
            iou = overlap / max(1, area + fast["area"] - overlap)
            if .72 <= ratio <= 1.38 and iou >= .68:
                matches.append((iou, index))
        if matches:
            _, index = max(matches)
            if index not in replaced and items[index].get("source") != "sam2-auto":
                sam["source"] = "sam2-auto"
                if items[index].get("defer_split_sources"):
                    sam["defer_split_sources"] = True
                items[index] = sam
                replaced.add(index)
            continue
        if area >= page_area * .12:
            contained = [index for index, (item, overlap) in enumerate(zip(items, intersections))
                         if item.get("source") != "sam2-auto"
                         and item["area"] < area * .45
                         and overlap / max(1, item["area"]) >= .8]
            if contained:
                union = np.logical_or.reduce([items[index]["segmentation"] for index in contained])
                coverage = np.count_nonzero(union & sam["segmentation"]) / area
                if coverage < .35:
                    sam["defer_split_sources"] = True
                    sam["source"] = "sam2-auto"
                    sam_children = [{"segmentation": items[index]["segmentation"]}
                                    for index in contained]
                    for index in reversed(contained):
                        items.pop(index)
                        subregions.pop(index)
                    items.append(sam)
                    subregions.append(sam_children)
                    added += 1
                    large_added += 1
                # Dense children are a collage: leave every FastSAM piece alone.
            elif not any(overlap / max(1, area) >= .28 for overlap in intersections):
                sam["source"] = "sam2-auto"
                items.append(sam)
                subregions.append([])
                added += 1
                large_added += 1
            continue
        # A SAM mask inside an existing piece is a printed detail, not a new
        # physical material. A broad mask covering several pieces is likewise
        # not allowed to displace or duplicate their already stable identities.
        if any(overlap / max(1, area) >= .28 or
               overlap / max(1, min(area, item["area"])) >= .60
               for overlap, item in zip(intersections, items)):
            continue
        items.append(sam)
        sam["source"] = "sam2-auto"
        subregions.append([])
        added += 1
    # Two recovered large pieces can expose the narrow page-gap strip that
    # FastSAM mistook for a material. Suppress only a bridge spanning most of
    # the page between both pieces, or a tiny clipped fragment at the edge.
    large = [item for item in items if item.get("source") == "sam2-auto"
             and item["area"] >= page_area * .12]
    if len(large) >= 2:
        keep = []
        for index, item in enumerate(items):
            if item.get("source") == "sam2-auto":
                keep.append(index)
                continue
            x0, y0, x1, y1 = item["bbox_xyxy"]
            clipped_edge = (item["area"] < page_area * .005
                            and (y1 >= height-3 or x1 >= width-3)
                            and all(overlap_count(item, big) < item["area"] * .05
                                    for big in large))
            bridge = False
            if y1-y0 >= height * .7 and x1-x0 <= width * .22:
                for left in large:
                    for right in large:
                        lb, rb = left["bbox_xyxy"], right["bbox_xyxy"]
                        gap = rb[0] - lb[2]
                        if (width * .04 <= gap <= width * .25
                                and lb[2] - width * .04 <= x0 <= lb[2] + width * .04
                                and rb[0] - width * .04 <= x1 <= rb[0] + width * .04):
                            bridge = True
            if not (clipped_edge or bridge):
                keep.append(index)
        items = [items[index] for index in keep]
        subregions = [subregions[index] for index in keep]
    return items, subregions, len(replaced), added, large_added


def _complete_sheet_candidate(item, width, height):
    """Check whether a SAM mask can be a complete physical collage sheet."""
    page_area = width * height
    x0, y0, x1, y1 = item["bbox_xyxy"]
    box_area = (x1-x0)*(y1-y0)
    return (box_area > 0 and .04*page_area <= item["area"] <= .65*page_area
            and item["area"] / box_area >= .84
            # A material may be almost flush with the corrected A4 boundary.
            # Reject actual boundary masks, not valid sheets within a few px.
            and x0 > 2 and y0 > 2
            and x1 < width-2 and y1 < height-2
            and not page_edge_artifact(item, width, height))


def collapse_complete_sheets(items, subregions, backgrounds, sam_items, width, height):
    """Promote only complete SAM masks; retain FastSAM pieces as split sources."""
    candidates = [item for item in sam_items
                  if _complete_sheet_candidate(item, width, height)]
    selected = []
    for candidate in sorted(candidates, key=lambda item: -item["area"]):
        if any(overlap_count(candidate, previous)/candidate["area"] >= .7
               for previous in selected):
            continue
        if any(overlap_count(candidate, previous)/min(candidate["area"], previous["area"]) > .08
               for previous in selected):
            continue
        selected.append(candidate)
    if not selected:
        return items, subregions, backgrounds
    children = [[] for _ in selected]
    owners = []
    for item, nested in zip(items, subregions):
        ratios = [overlap_count(item, sheet)/max(1,item["area"]) for sheet in selected]
        owner = int(np.argmax(ratios))
        if ratios[owner] < .75:
            owners.append(None)
            continue
        owners.append(owner)
        children[owner].append({"segmentation": item["segmentation"],
                                "subregions": nested})
    # A SAM region is a carrier only when it contains at least two material
    # candidates. FastSAM may already have nested them under one outer mask.
    eligible = {index for index, group in enumerate(children)
                if sum(max(1, len(child["subregions"])) for child in group) >= 2}
    if not eligible:
        return items, subregions, backgrounds
    result, result_subregions, inserted = [], [], set()
    for item, nested, owner in zip(items, subregions, owners):
        if owner not in eligible:
            result.append(item)
            result_subregions.append(nested)
        elif owner not in inserted:
            sheet = {**selected[owner], "defer_split_sources": True,
                     "complete_sheet": True}
            result.append(sheet)
            result_subregions.append(children[owner])
            inserted.add(owner)
    def matched_background(mask):
        box = mask_box(mask)
        if box is None:
            return False
        carrier = {"segmentation": mask, "bbox_xyxy": box, "area": int(mask.sum())}
        return any(overlap_count(carrier, selected[index]) /
                   min(carrier["area"], selected[index]["area"]) >= .75
                   for index in eligible)
    remaining = [mask for mask in backgrounds if not matched_background(mask)]
    return result, result_subregions, remaining


def inverted_sam_carriers(sam_items, materials, width, height):
    """Find material groups in holes of a SAM page-background mask.

    SAM's automatic masks have no semantic background label. A corrected A4
    can leave narrow unmasked strips along either short edge, so require
    substantial coverage on one opposing edge pair. Interior components
    must still be enclosed, compact, and contain multiple proposals.
    """
    page_area = width * height
    found = []
    for sam in sam_items:
        mask = sam["segmentation"]
        if mask.shape != (height, width) or not .12 <= sam["area"] / page_area <= .9:
            continue
        edge = max(2, round(min(width, height) * .004))
        border_coverage = (mask[:edge].mean(), mask[-edge:].mean(),
                           mask[:, :edge].mean(), mask[:, -edge:].mean())
        if max(min(border_coverage[0], border_coverage[1]),
               min(border_coverage[2], border_coverage[3])) < .25:
            continue
        count, labels, stats, _ = cv2.connectedComponentsWithStats(
            (~mask).astype(np.uint8), connectivity=8)
        for label in range(1, count):
            x0, y0, box_width, box_height, area = map(int, stats[label])
            x1, y1 = x0 + box_width, y0 + box_height
            if (not .015 * page_area <= area <= .65 * page_area or
                    min(x0, y0, width-x1, height-y1) < edge or
                    area / (box_width * box_height) < .82):
                continue
            component = labels[y0:y1, x0:x1] == label
            children = 0
            for material in materials:
                if material.get("complete_sheet"):
                    continue
                mx0, my0, mx1, my1 = material["bbox_xyxy"]
                if (mx0 < x0 or my0 < y0 or mx1 > x1 or my1 > y1 or
                        material["area"] >= area * .7):
                    continue
                overlap = np.count_nonzero(
                    component[my0-y0:my1-y0, mx0-x0:mx1-x0] &
                    material["segmentation"][my0:my1, mx0:mx1])
                if overlap / max(1, material["area"]) >= .75:
                    children += 1
                    if children >= 2:
                        break
            if children < 2:
                continue
            carrier = np.zeros((height, width), dtype=bool)
            carrier[y0:y1, x0:x1] = component
            proposal = {"segmentation": carrier, "bbox_xyxy": [x0, y0, x1, y1],
                        "area": area}
            # A smaller SAM-confirmed group may sit inside this larger group.
            # Suppress only an already-published sheet covering most of the
            # inverse group, not every contained complete sheet.
            if any(material.get("complete_sheet") and
                   overlap_count(proposal, material) / area >= .75
                   for material in materials):
                continue
            if any(overlap_count(proposal, other) /
                   min(area, other["area"]) >= .75 for other in found):
                continue
            found.append(proposal)
    return [item["segmentation"] for item in found[:12]]


def _carrier_prompt_boxes(backgrounds, sam_items, width, height):
    """Use FastSAM carriers only as box hints for missing SAM sheets."""
    carriers = []
    for mask in backgrounds:
        box = mask_box(mask)
        if box is None:
            continue
        carriers.append({"segmentation": mask, "bbox_xyxy": box,
                         "area": int(mask.sum())})
    boxes, unique = [], []
    for carrier in sorted(carriers, key=lambda item: -item["area"]):
        if any(overlap_count(carrier, other) /
               min(carrier["area"], other["area"]) >= .7 for other in unique):
            continue
        unique.append(carrier)
        if any(_complete_sheet_candidate(sam, width, height) and
               overlap_count(carrier, sam) /
               max(1, carrier["area"] + sam["area"] - overlap_count(carrier, sam)) >= .65
               for sam in sam_items):
            continue
        boxes.append(carrier["bbox_xyxy"])
    return boxes


def _sam_automatic_candidates(sam_model, image):
    height, width = image.shape[:2]
    generator = SAM2AutomaticMaskGenerator(
        sam_model, points_per_side=16, points_per_batch=128,
        pred_iou_thresh=.88, stability_score_thresh=.95,
        box_nms_thresh=.7, crop_n_layers=0, min_mask_region_area=0)
    candidates = []
    for proposal in generator.generate(image):
        mask, _, _ = largest_connected_component(proposal["segmentation"])
        box = mask_box(mask)
        if box is None:
            continue
        candidates.append({"segmentation": mask, "bbox_xyxy": box,
                           "area": int(mask.sum()),
                           "predicted_iou": float(proposal["predicted_iou"])})
    return candidates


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


def _merge_aligned_photograph_fragments(items, width):
    # A photo may be split at a horizon. Join only near full-width aligned
    # horizontal strips. Collage labels on a carrier remain separate.
    parent = list(range(len(items)))

    def root(index):
        while parent[index] != index:
            parent[index] = parent[parent[index]]
            index = parent[index]
        return index

    for index, left in enumerate(items):
        a = left["bbox_xyxy"]
        for next_index in range(index + 1, len(items)):
            b = items[next_index]["bbox_xyxy"]
            overlap = max(0, min(a[2], b[2]) - max(a[0], b[0])) / max(1, min(a[2] - a[0], b[2] - b[0]))
            gap = max(0, b[1] - a[3], a[1] - b[3])
            width_match = min(a[2] - a[0], b[2] - b[0]) / max(a[2] - a[0], b[2] - b[0])
            if overlap > .92 and width_match > .8 and gap <= max(12, round(width * .012)):
                parent[root(next_index)] = root(index)
    groups = {}
    for index, item in enumerate(items):
        groups.setdefault(root(index), []).append(item)
    merged = []
    for group in groups.values():
        if len(group) == 1:
            merged.append(group[0])
            continue
        mask = np.logical_or.reduce([item["segmentation"] for item in group])
        merged.append({**group[0], "segmentation": mask, "bbox_xyxy": mask_box(mask),
                       "area": int(mask.sum())})
    return merged


def _proposal_items(result, image):
    height, width = image.shape[:2]
    if result is None or result.masks is None:
        return []
    all_items = []
    mask_data = result.masks.data
    confidences = result.boxes.conf.cpu().numpy()
    if getattr(mask_data, "is_cuda", False):
        # Calculate cheap proposal metadata before copying any pixel masks.
        # Rejected masks never cross the PCIe bus; retained masks cross once.
        binary = mask_data > .5
        areas = binary.sum(dim=(1, 2)).cpu().numpy()
        rows = binary.any(dim=2)
        cols = binary.any(dim=1)
        mask_height, mask_width = binary.shape[-2:]
        row_ids = torch.arange(mask_height, device=binary.device)[None, :]
        col_ids = torch.arange(mask_width, device=binary.device)[None, :]
        boxes = torch.stack((
            torch.where(cols, col_ids, mask_width).min(dim=1).values,
            torch.where(rows, row_ids, mask_height).min(dim=1).values,
            torch.where(cols, col_ids, -1).max(dim=1).values + 1,
            torch.where(rows, row_ids, -1).max(dim=1).values + 1,
        ), dim=1).cpu().numpy()
        selected = np.flatnonzero((areas >= 64) & (areas <= .8 * width * height))
        masks = binary.index_select(
            0, torch.as_tensor(selected, device=binary.device)).cpu().numpy()
        proposals = ((int(index), masks[offset], int(areas[index]),
                      list(map(int, boxes[index])))
                     for offset, index in enumerate(selected))
    else:
        masks = mask_data.cpu().numpy() > .5
        proposals = ((index, mask, int(mask.sum()), mask_box(mask))
                     for index, mask in enumerate(masks))
    for index, mask, area, box in proposals:
        if area < 64 or area > .8 * width * height or box is None:
            continue
        all_items.append({"segmentation": mask, "bbox_xyxy": box,
                          "bbox": [box[0], box[1], box[2]-box[0], box[3]-box[1]],
                          "area": area, "predicted_iou": float(confidences[index])})
    return all_items


def _proposals_from_items(all_items, image, carriers=None):
    height, width = image.shape[:2]
    if not all_items:
        return [], [], []
    if carriers is None:
        carriers = find_composite_carriers(all_items, image)
    has_composite_carrier = bool(carriers)
    pool = [item for item in all_items
            if item["area"] / (width*height) < proposal_area_cap(item, carriers)
            and not page_edge_artifact(item, width, height)]
    selected, _ = select_proposals(pool, (width, height), "coarse", 500)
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
        outside = _merge_aligned_photograph_fragments(outside, width)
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
            backgrounds.append(parent["segmentation"])
        else:
            expanded.append(parent)
    outside = expanded
    subregions = [[item["segmentation"] for item in nested_proposals(parent)]
                  for parent in outside]
    return outside, backgrounds[:16], subregions


def _proposals(result, image, extra_result=None):
    all_items = _proposal_items(result, image)
    if extra_result is not None:
        all_items.extend(_proposal_items(extra_result, image))
    return _proposals_from_items(all_items, image)


class FastSamHybrid:
    def __init__(self, checkpoint):
        self.fast = FastSAM(str(checkpoint))

    def match_proposals(self, image, device, timings=None):
        """Return temporary FastSAM masks for SIFT search, without SAM2 refinement.

        These masks are search hints only. They are never exported as cutouts or
        accepted as proof that a library material occurs on the page.
        """
        timings = timings if timings is not None else {}
        started = time.perf_counter()
        result = self.fast.predict(cv2.cvtColor(image, cv2.COLOR_RGB2BGR),
            device=0 if device == "cuda" else "cpu", imgsz=1024, conf=.25,
            iou=.9, max_det=500, retina_masks=True, verbose=False)[0]
        timings["fastInferenceMs"] = round((time.perf_counter() - started) * 1000)
        items = _proposal_items(result, image)
        height, width = image.shape[:2]
        # Matching needs search windows, not the importer's costly carrier,
        # split-source and parent/child mask reconciliation policy.
        page_area = width * height
        candidates = [item for item in items
                      if .001 < item["area"] / page_area < .55
                      and item["bbox_xyxy"][2]-item["bbox_xyxy"][0] >= 25
                      and item["bbox_xyxy"][3]-item["bbox_xyxy"][1] >= 25]
        candidates.sort(key=lambda item: item.get("predicted_iou", 0), reverse=True)
        objects = []
        def duplicate(box, other):
            x0, y0, x1, y1 = box
            a0, b0, a1, b1 = other
            area = (x1-x0)*(y1-y0)
            other_area = (a1-a0)*(b1-b0)
            shared = max(0, min(x1, a1)-max(x0, a0))*max(0, min(y1, b1)-max(y0, b0))
            return (shared/max(1, min(area, other_area)) > .88 and
                    min(area, other_area)/max(1, max(area, other_area)) > .65)
        for item in candidates:
            # Keep later small objects on dense sticker sheets. The model has
            # already produced these masks; truncating at 64 discarded the
            # bottles at raw proposal positions 97 and 143 on the BBQ sample.
            if len(objects) >= 160:
                break
            mask = item["segmentation"]
            x0, y0, x1, y1 = item["bbox_xyxy"]
            box_area = (x1-x0)*(y1-y0)
            edge_count = sum((x0 <= 2, y0 <= 2, x1 >= width-2, y1 >= height-2))
            if (box_area > .2 * page_area and edge_count >= 2 or
                    box_area > .6 * page_area and item["area"] / box_area < .65):
                continue
            if any(duplicate(item["bbox_xyxy"], entry["bbox_xyxy"])
                   for entry in objects):
                continue
            packed = np.packbits(mask[y0:y1, x0:x1].reshape(-1), bitorder="little")
            objects.append({"bbox_xyxy": [x0, y0, x1, y1], "area": item["area"],
                "maskBits": base64.b64encode(packed.tobytes()).decode("ascii")})
        timings["fastRegionsMs"] = round((time.perf_counter() - started) * 1000)
        timings["fastRegions"] = len(objects)
        return {"version": 2, "width": width, "height": height,
                "model": "fastsam-match", "objects": objects}

    def segment(self, image, sam_model, device, refinement_image=None, timings=None):
        timings = timings if timings is not None else {}
        # FastSAM proposes physical pieces from the corrected camera image.
        # CLAHE/denoising may erase a pale card's outer edge while amplifying
        # its printed details; use it only for the SAM boundary refinement.
        if refinement_image is None:
            refinement_image = image
        # FastSAM's small-object proposals change in BF16; run its forward pass
        # in original FP32 even though the surrounding SAM inference uses BF16.
        def predict(source):
            with torch.autocast("cuda", enabled=False) if device == "cuda" else torch.no_grad():
                return self.fast.predict(cv2.cvtColor(source,cv2.COLOR_RGB2BGR),
                    device=0 if device == "cuda" else "cpu", imgsz=1024, conf=.25,
                    iou=.9, max_det=500, retina_masks=True, verbose=False)[0]
        def automatic():
            # Autocast and inference mode are thread-local. The same SAM model
            # is used by the box predictor only after this future completes.
            context = torch.autocast("cuda", dtype=torch.bfloat16) if device == "cuda" else torch.no_grad()
            automatic_started = time.perf_counter()
            with torch.inference_mode(), context:
                proposals = _sam_automatic_candidates(sam_model, image)
            timings["samAutoMs"] = round((time.perf_counter() - automatic_started) * 1000)
            return proposals

        started = time.perf_counter()
        height, width = image.shape[:2]
        with ThreadPoolExecutor(max_workers=1) as executor:
            sam_future = executor.submit(automatic)
            result = predict(image)
            timings["fastOriginalMs"] = round((time.perf_counter() - started) * 1000)
            original_items = _proposal_items(result, image)
            # The cheap box precheck avoids exact pairwise mask comparisons on
            # ordinary pages; the exact carrier decision prevents false
            # positives from triggering the enhanced FastSAM pass.
            carriers = (find_composite_carriers(original_items, image)
                        if refinement_image is not image and _possible_composite_carrier(
                            result, image.shape[1], image.shape[0]) else [])
            if carriers:
                enhanced = predict(refinement_image)
                all_items = original_items + _proposal_items(enhanced, image)
                items, backgrounds, subregions = _proposals_from_items(all_items, image)
                timings["enhancedFastSam"] = True
            else:
                items, backgrounds, subregions = _proposals_from_items(
                    original_items, image, carriers)
                timings["enhancedFastSam"] = False
            timings["fastProposalMs"] = round((time.perf_counter() - started) * 1000)
            # FastSAM-only grouping is independent of SAM16; finish it while
            # the automatic SAM pass is still running on the other lane.
            source_subregions = {id(item): children for item, children in zip(items, subregions)}
            items = merge_aligned_tiled_masks(items, width, height)
            subregions = [
                [child for member in item.get("tile_members", [item])
                 for child in source_subregions.get(id(member), [])]
                for item in items]
            sam_items = sam_future.result()
        timings["parallelProposalMs"] = round((time.perf_counter() - started) * 1000)
        items, subregions, replaced, added, large_added = reconcile_sam_candidates(
            items, subregions, sam_items, width, height)
        timings["samAutoCount"] = len(sam_items)
        timings["samReplaced"] = replaced
        timings["samAdded"] = added
        timings["samLargeAdded"] = large_added
        original_subregions = {id(item): children for item, children in zip(items, subregions)}
        fast_indices = [index for index, item in enumerate(items)
                        if item.get("source") != "sam2-auto"]
        carrier_boxes = _carrier_prompt_boxes(backgrounds, sam_items, width, height)
        timings["carrierPrompts"] = len(carrier_boxes)
        if fast_indices or carrier_boxes:
            boxes = []
            for index in fast_indices:
                x0, y0, x1, y1 = items[index]["bbox_xyxy"]
                margin_x = max(3, round((x1-x0)*.025))
                margin_y = max(3, round((y1-y0)*.08))
                boxes.append([max(0,x0-margin_x), max(0,y0-margin_y),
                              min(width,x1+margin_x), min(height,y1+margin_y)])
            boxes.extend(carrier_boxes)
            predictor = SAM2ImagePredictor(sam_model)
            predictor.set_image(refinement_image)
            masks, scores, _ = predictor.predict(box=np.asarray(boxes,dtype=np.float32),
                                             multimask_output=False, return_logits=True)
            if masks.ndim == 3:
                masks = masks[:, np.newaxis]
            elif masks.ndim == 2:
                masks = masks[np.newaxis, np.newaxis]
            for mask_index, item_index in enumerate(fast_indices):
                item = items[item_index]
                original = item["segmentation"]
                refined = masks[mask_index,0] > 0
                refined_box = mask_box(refined)
                intersection = np.count_nonzero(original & refined)
                agreement = intersection/max(1,np.count_nonzero(original | refined))
                area_ratio = int(refined.sum())/max(1,item["area"])
                keep = agreement >= .68 and .68 <= area_ratio <= 1.4 and refined_box is not None
                if keep:
                    box = item["bbox_xyxy"]
                    old_area = (box[2]-box[0])*(box[3]-box[1])
                    new_area = (refined_box[2]-refined_box[0])*(refined_box[3]-refined_box[1])
                    if item["area"]/old_area > .94 and new_area > old_area*1.12 and int(refined.sum())/new_area < .90:
                        keep = False
                if keep:
                    item["segmentation"] = refined
                    item["soft_logits"] = masks[mask_index,0]
                continuous, _, _ = largest_connected_component(item["segmentation"])
                item["segmentation"] = continuous
                item["bbox_xyxy"] = mask_box(continuous)
                item["area"] = int(continuous.sum())
            for offset in range(len(carrier_boxes)):
                index = len(fast_indices) + offset
                continuous, _, _ = largest_connected_component(masks[index, 0] > 0)
                box = mask_box(continuous)
                if box is not None:
                    candidate = {"segmentation": continuous, "bbox_xyxy": box,
                                 "area": int(continuous.sum()),
                                 "predicted_iou": float(np.asarray(scores).reshape(-1)[index]),
                                 "source": "sam2-box"}
                    if _complete_sheet_candidate(candidate, width, height):
                        sam_items.append(candidate)
        timings["refinementMs"] = round((time.perf_counter() - started) * 1000) - timings["parallelProposalMs"]
        joined = merge_aligned_tiled_masks(items, width, height)
        def leaves(item):
            return [leaf for member in item.get("tile_members", [item])
                    for leaf in (leaves(member) if member is not item and member.get("tile_members") else [member])]
        joined_subregions = [
            [{"segmentation": member["segmentation"],
              "subregions": [child if isinstance(child, dict) else {"segmentation": child}
                             for child in original_subregions.get(id(member), [])]}
             for member in leaves(item)]
            if item.get("tile_members") else
            [child if isinstance(child, dict) else {"segmentation": child}
             for child in original_subregions.get(id(item), [])]
            for item in joined]
        joined, joined_subregions, backgrounds = collapse_complete_sheets(
            joined, joined_subregions, backgrounds, sam_items, width, height)
        timings["completeSheets"] = sum(bool(item.get("complete_sheet")) for item in joined)
        inverted = inverted_sam_carriers(sam_items, joined, width, height)
        timings["invertedSamCarriers"] = len(inverted)
        # FastSAM carriers are useful as SAM box prompts and as sources of
        # nested small proposals, but an unconfirmed large mask must not be
        # offered as a mergeable backing. Direct SAM sheets are in `joined`;
        # only SAM-confirmed inverted sheets remain in the background list.
        timings["fastCarrierHints"] = len(backgrounds)
        return (joined, inverted, joined_subregions,
                ["sam2-auto"] * len(inverted))
