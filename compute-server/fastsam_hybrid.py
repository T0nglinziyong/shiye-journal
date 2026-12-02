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
    """Reject a large backing patch whose observed contour has no image edge.

    Use the mask contour, not its axis-aligned box: a rotated physical sheet
    leaves blank box corners. The test is color agnostic and never changes the
    model's mask pixels.
    """
    height, width = image.shape[:2]
    x0, y0, x1, y1 = item["bbox_xyxy"]
    bw, bh = x1 - x0, y1 - y0
    if item["area"] < .18 * width * height or bw < .3 * width or bh < .3 * height:
        return False
    if min(x0, y0, width - x1, height - y1) <= 6:
        return False
    if item["area"] / max(1, bw * bh) < .78:
        return False
    return _mask_edge_support(item["segmentation"], image) < .2


def _mask_edge_support(mask, image):
    """Fraction of the observed mask contour supported by an image edge."""
    box = mask_box(mask)
    if box is None:
        return 0.
    x0, y0, x1, y1 = box
    height, width = image.shape[:2]
    pad = 3
    ax0, ay0 = max(0, x0-pad), max(0, y0-pad)
    ax1, ay1 = min(width, x1+pad), min(height, y1+pad)
    local_mask = mask[ay0:ay1, ax0:ax1].astype(np.uint8)
    contour = local_mask & ~cv2.erode(local_mask, np.ones((3, 3), np.uint8))
    if not np.any(contour):
        return 0.
    gray = cv2.cvtColor(image[ay0:ay1, ax0:ax1], cv2.COLOR_RGB2GRAY)
    gradient = cv2.magnitude(cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3),
                             cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3))
    return np.count_nonzero(gradient[contour.astype(bool)] > 20) / np.count_nonzero(contour)


def _top_overhang_prompt(mask, image):
    """Offer a model re-prompt when a near-rectangle has a weak narrow top lip."""
    box = mask_box(mask)
    if box is None:
        return None
    x0, y0, x1, y1 = box
    width, height = x1-x0, y1-y0
    if width < 60 or height < 100 or mask.sum() / (width*height) < .88:
        return None
    rows = mask[y0:y1, x0:x1].sum(axis=1)
    dense = np.flatnonzero(rows >= .9 * np.median(rows[height//5:height*4//5]))
    if len(dense) == 0:
        return None
    lip = int(dense[0])
    if not max(7, round(height*.04)) <= lip <= height*.15:
        return None
    if _mask_edge_support(mask, image) >= .6:
        return None
    negative_y = y0 + max(2, lip//3)
    negative_xs = np.flatnonzero(mask[negative_y, x0:x1])
    if len(negative_xs) == 0:
        return None
    negative_x = x0 + int(np.median(negative_xs))
    positive_y = y0 + height//2
    positive_xs = np.flatnonzero(mask[positive_y, x0:x1])
    if len(positive_xs) == 0:
        return None
    positive_x = x0 + int(np.median(positive_xs))
    return (np.asarray([x0, max(0, y0+lip-6), x1, y1], dtype=np.float32),
            np.asarray([[negative_x, negative_y], [positive_x, positive_y]], dtype=np.float32),
            np.asarray([0, 1], dtype=np.int32))


def _edge_reprompt_choice(predictor, original, image):
    """Choose an observed SAM2 mask only if it fixes a protruding weak edge."""
    prompt = _top_overhang_prompt(original, image)
    if prompt is None:
        return None
    box, points, labels = prompt
    logits, scores, _ = predictor.predict(
        box=box, point_coords=points, point_labels=labels,
        multimask_output=True, return_logits=True)
    old_box = mask_box(original)
    old_area = int(original.sum())
    old_support = _mask_edge_support(original, image)
    choices = []
    for soft, score in zip(logits, scores):
        if score < .82:
            continue
        mask = soft > 0
        new_box = mask_box(mask)
        if new_box is None:
            continue
        area = int(mask.sum())
        if not .88 <= area / old_area <= 1.1:
            continue
        if np.count_nonzero(mask & original) / old_area < .86:
            continue
        if new_box[1] - old_box[1] < .04 * (old_box[3]-old_box[1]):
            continue
        if (new_box[2]-new_box[0]) < .95 * (old_box[2]-old_box[0]):
            continue
        support = _mask_edge_support(mask, image)
        if support < old_support + .15:
            continue
        choices.append((support + .1*float(score), mask, soft))
    if not choices:
        return None
    _, mask, soft = max(choices, key=lambda choice: choice[0])
    return mask, soft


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


def _sam_auto_candidates(sam_model, image, points_per_side=32):
    """Keep every valid SAM2 proposal position from a 32x32 automatic grid."""
    height, width = image.shape[:2]
    generator = SAM2AutomaticMaskGenerator(
        sam_model, points_per_side=points_per_side, points_per_batch=64,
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


def _geometric_sheet_boxes(image):
    """Find observed paper quadrilaterals as *prompts*, never as masks.

    Canny uses luminance boundaries rather than a paper-colour rule.  SAM2
    must still produce and validate every final pixel of a recovered sheet.
    """
    height, width = image.shape[:2]
    gray = cv2.cvtColor(image, cv2.COLOR_RGB2GRAY)
    page_area = width * height
    boxes = []
    for low in (12, 24, 40):
        edges = cv2.Canny(gray, low, low * 3)
        for size in (3, 5, 9):
            closed = cv2.morphologyEx(edges, cv2.MORPH_CLOSE,
                cv2.getStructuringElement(cv2.MORPH_RECT, (size, size)))
            contours, _ = cv2.findContours(closed, cv2.RETR_LIST,
                                            cv2.CHAIN_APPROX_SIMPLE)
            for contour in contours:
                perimeter = cv2.arcLength(contour, True)
                corners = cv2.approxPolyDP(contour, .025 * perimeter, True)
                if len(corners) != 4 or not cv2.isContourConvex(corners):
                    continue
                area = cv2.contourArea(corners)
                if not .035 * page_area <= area <= .65 * page_area:
                    continue
                x, y, bw, bh = cv2.boundingRect(corners)
                if min(x, y, width - x - bw, height - y - bh) <= 8:
                    continue
                box = [x, y, x + bw, y + bh]
                if any(_box_iou(box, prior[0]) >= .78 for prior in boxes):
                    continue
                boxes.append((box, area))
    return sorted(boxes, key=lambda entry: -entry[1])[:12]


def _box_iou(a, b):
    shared = max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(
        0, min(a[3], b[3]) - max(a[1], b[1]))
    aa = (a[2] - a[0]) * (a[3] - a[1])
    bb = (b[2] - b[0]) * (b[3] - b[1])
    return shared / max(1, aa + bb - shared)


def _box_coverage(inner, outer):
    shared = max(0, min(inner[2], outer[2]) - max(inner[0], outer[0])) * max(
        0, min(inner[3], outer[3]) - max(inner[1], outer[1]))
    return shared / max(1, (inner[2] - inner[0]) * (inner[3] - inner[1]))


def _prompt_missing_sheets(sam_model, image, candidates):
    """Recover a whole sheet absent from SAM2's automatic point grid."""
    height, width = image.shape[:2]
    proposals = [(box, area) for box, area in _geometric_sheet_boxes(image)
        if not any((_box_iou(box, item["bbox_xyxy"]) >= .78 or
                    _box_coverage(box, item["bbox_xyxy"]) >= .9)
                   and item["area"] >= area * .72 for item in candidates)]
    if not proposals:
        return []
    predictor = SAM2ImagePredictor(sam_model)
    predictor.set_image(image)
    recovered = []
    for box, contour_area in proposals:
        x0, y0, x1, y1 = box
        padx = max(5, round((x1 - x0) * .03))
        pady = max(5, round((y1 - y0) * .03))
        prompt = np.asarray([max(0, x0 - padx), max(0, y0 - pady),
            min(width, x1 + padx), min(height, y1 + pady)], dtype=np.float32)
        masks, scores, _ = predictor.predict(box=prompt, multimask_output=True)
        valid = []
        for mask, score in zip(masks, scores):
            mask = mask > 0
            observed = mask_box(mask)
            if observed is None:
                continue
            area = int(mask.sum())
            if (score < .9 or _box_iou(box, observed) < .78
                    or not .72 <= area / contour_area <= 1.15
                    or area / max(1, (observed[2] - observed[0]) *
                                  (observed[3] - observed[1])) < .78):
                continue
            item = {"segmentation": mask, "bbox_xyxy": observed,
                    "area": area, "predicted_iou": float(score),
                    "source_model": "sam2-auto"}
            if _unbounded_page_backing(item, image):
                continue
            valid.append(item)
        if not valid:
            continue
        chosen = max(valid, key=lambda item: (item["predicted_iou"], item["area"]))
        if any(_box_iou(chosen["bbox_xyxy"], previous["bbox_xyxy"]) >= .8
               for previous in candidates + recovered):
            continue
        recovered.append(chosen)
    return recovered


def _geometric_object_boxes(image, candidates):
    """Offer edge-defined irregular objects missed by the automatic grid.

    This is deliberately independent of FastSAM: its masks are only allowed
    to fill empty positions *within* a SAM2 carrier. The edge box is a prompt,
    never a returned material or a replacement for a model mask.
    """
    height, width = image.shape[:2]
    gray = cv2.cvtColor(image, cv2.COLOR_RGB2GRAY)
    edges = cv2.Canny(gray, 40, 120)
    closed = cv2.morphologyEx(edges, cv2.MORPH_CLOSE,
        cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3)))
    contours, _ = cv2.findContours(closed, cv2.RETR_EXTERNAL,
                                    cv2.CHAIN_APPROX_SIMPLE)
    proposed = []
    for contour in contours:
        x, y, bw, bh = cv2.boundingRect(contour)
        box_area = bw * bh
        if (min(bw, bh) < 70 or not .025 <= box_area / (width * height) <= .18
                or min(x, y, width - x - bw, height - y - bh) < 8):
            continue
        contour_area = cv2.contourArea(contour)
        if not .2 <= contour_area / box_area <= .78:
            continue
        box = [x, y, x + bw, y + bh]
        if any(_box_coverage(box, item["bbox_xyxy"]) >= .35
               for item in candidates):
            continue
        if any(_box_iou(box, earlier) >= .7 for earlier in proposed):
            continue
        proposed.append(box)
    return sorted(proposed, key=lambda box: -((box[2]-box[0])*(box[3]-box[1])))[:3]


def _prompt_missing_objects(sam_model, image, candidates):
    """Use SAM2 for an uncovered irregular contour, with strict validation."""
    proposals = _geometric_object_boxes(image, candidates)
    if not proposals:
        return []
    predictor = SAM2ImagePredictor(sam_model)
    predictor.set_image(image)
    height, width = image.shape[:2]
    recovered = []
    for box in proposals:
        masks, scores, _ = predictor.predict(
            box=np.asarray(box, dtype=np.float32), multimask_output=True)
        valid = []
        for mask, score in zip(masks, scores):
            mask = mask > 0
            observed = mask_box(mask)
            if observed is None:
                continue
            area = int(mask.sum())
            if (score < .9 or area < .003 * width * height
                    or _box_iou(box, observed) < .65
                    or any(np.count_nonzero(mask & item["segmentation"]) /
                           max(1, min(area, item["area"])) > .35
                           for item in candidates + recovered)):
                continue
            item = {"segmentation": mask, "bbox_xyxy": observed,
                    "area": area, "predicted_iou": float(score),
                    "source_model": "sam2-auto"}
            if not _unbounded_page_backing(item, image):
                valid.append(item)
        if valid:
            recovered.append(max(valid, key=lambda item: item["predicted_iou"]))
    return recovered


def _is_sam_carrier(candidate, children, page_area):
    if candidate["area"] < .16 * page_area:
        return False
    contained = [child for child in children if child is not candidate
        and child["area"] < candidate["area"] * .4
        and inside(child, candidate) >= .7]
    substantial = [child for child in contained
        if child["area"] >= .02 * candidate["area"]]
    return (len(contained) >= 5 or
            (len(substantial) >= 2 and
             sum(child["area"] for child in substantial) >=
             .16 * candidate["area"]))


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
        """SAM2 owns sheet masks; FastSAM fills only unused positions inside them.

        The two models see the same corrected original and may be scheduled
        independently. Geometric contours only generate box prompts for SAM2;
        neither a box nor a FastSAM carrier is ever returned as a sheet mask.
        """
        if sam_model is None:
            raise ValueError("SAM2 Small model is required")
        timings = timings if timings is not None else {}
        started = time.perf_counter()
        def mark(name):
            nonlocal started
            now = time.perf_counter()
            timings[name] = round((now - started) * 1000)
            started = now
        with torch.autocast("cuda", enabled=False) if device == "cuda" else torch.no_grad():
            result = self.fast.predict(cv2.cvtColor(image, cv2.COLOR_RGB2BGR),
                device=0 if device == "cuda" else "cpu", imgsz=1024, conf=.25,
                iou=.9, max_det=500, retina_masks=True, verbose=False)[0]
        raw_fast = _extract_fast_masks(result, image)
        mark("fastSamMs")
        sam_candidates = _sam_auto_candidates(sam_model, image)
        timings["samAutoCount"] = len(sam_candidates)
        mark("samAutoCandidatesMs")
        recovered = _prompt_missing_sheets(sam_model, image, sam_candidates)
        sam_candidates += recovered
        timings["samBoxRecovered"] = len(recovered)
        mark("samSheetRecoveryMs")
        # The second prompt path addresses a missed irregular material, not a
        # FastSAM mask; it is skipped when no uncovered edge contour exists.
        objects = _prompt_missing_objects(sam_model, image, sam_candidates)
        sam_candidates += objects
        timings["samObjectRecovered"] = len(objects)
        mark("samObjectRecoveryMs")
        height, width = image.shape[:2]
        carriers, sam_foreground = [], []
        for candidate in sorted(sam_candidates, key=lambda item: -item["area"]):
            if _is_sam_carrier(candidate, sam_candidates, width * height):
                if not any(overlap_count(candidate, previous) /
                        max(1, min(candidate["area"], previous["area"])) >= .75
                        for previous in carriers):
                    carriers.append(candidate)
            else:
                sam_foreground.append(candidate)
        # A near-complete alternative to a carrier is not another material.
        sam_foreground = [item for item in sam_foreground
            if not any(item["area"] >= .7 * carrier["area"] and
                       inside(item, carrier) >= .9 for carrier in carriers)]
        subregions = [[] for _ in sam_foreground]
        sam_foreground, subregions = _dedupe_materials(sam_foreground, subregions)
        sam_foreground, subregions = _nest_contained_candidates(
            sam_foreground, subregions)
        mark("samSelectionMs")
        fast_fill = []
        if carriers:
            possible = []
            for item in raw_fast:
                if item["area"] < .001 * width * height:
                    continue
                if page_edge_artifact(item, width, height):
                    continue
                if not any(item["area"] < .4 * carrier["area"] and
                           inside(item, carrier) >= .85 for carrier in carriers):
                    continue
                if any(overlap_count(item, existing) /
                       max(1, min(item["area"], existing["area"])) > .15
                       for existing in sam_foreground):
                    continue
                possible.append(item)
            for item in sorted(possible, key=lambda candidate:
                               (-candidate["area"], -candidate["predicted_iou"])):
                if any(overlap_count(item, existing) /
                       max(1, min(item["area"], existing["area"])) > .25
                       for existing in fast_fill):
                    continue
                item["source_model"] = "fastsam"
                fast_fill.append(item)
        items = sam_foreground + fast_fill
        subregions += [[] for _ in fast_fill]
        timings["samCarrierCount"] = len(carriers)
        timings["fastFillCount"] = len(fast_fill)
        timings["samCandidates"] = len(items)
        mark("fastFillSelectionMs")
        return items, [item["segmentation"] for item in carriers[:12]], [[{
            "segmentation": item["segmentation"],
            "subregions": [{"segmentation": mask} for mask in children]}]
            for item, children in zip(items, subregions)], ["sam2-auto"] * min(
                len(carriers), 12)
