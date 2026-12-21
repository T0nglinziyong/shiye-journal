"""Resident SAM 2.1 worker for corrected, compact A4 input images.

One JSON job per stdin line, one JSON reply per stdout line. Keeping PyTorch
and the model resident avoids cold Python startup on every phone request.
"""

import argparse
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
import sys
import time
import traceback
from pathlib import Path

import numpy as np
import cv2
from PIL import Image
import torch
from manual_prompt_policy import select_manual_prompt_prediction
from manual_carrier import whole_carrier_in_manual_box
from mask_refinement_policy import refine_from_rough_mask


def preprocess_image(image, options):
    if not isinstance(options, dict) or any(type(options.get(name)) is not bool for name in
        ("illumination", "denoise", "localContrast")):
        raise ValueError("Invalid preprocessing options")
    if not any(options.values()):
        return image
    height, width = image.shape[:2]
    lab = cv2.cvtColor(image, cv2.COLOR_RGB2LAB)
    light = lab[:, :, 0]
    denoised = (cv2.GaussianBlur(light, (3, 3), 0, borderType=cv2.BORDER_REPLICATE)
                if options["denoise"] else light)
    if options["illumination"]:
        scale = min(1, 128 / max(width, height))
        small = cv2.resize(denoised, (max(1, round(width * scale)),
                                      max(1, round(height * scale))), interpolation=cv2.INTER_AREA)
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (21, 21))
        background = cv2.morphologyEx(small, cv2.MORPH_CLOSE, kernel)
        blurred = cv2.GaussianBlur(background, (15, 15), 0)
        field = cv2.resize(blurred, (width, height), interpolation=cv2.INTER_LINEAR)
        samples = blurred.ravel()
        reference = int(np.partition(samples, int(len(samples) * .9))[int(len(samples) * .9)]) or 1
        gain = np.clip(reference / np.maximum(field.astype(np.float32), 1), .9, 1.35)
        normalized = np.minimum(255, np.floor(denoised.astype(np.float32) * gain + .5)).astype(np.uint8)
    else:
        normalized = denoised.copy()
    if options["localContrast"]:
        normalized = cv2.createCLAHE(clipLimit=1.12, tileGridSize=(8, 8)).apply(normalized)
    lab[:, :, 0] = normalized
    return cv2.cvtColor(lab, cv2.COLOR_LAB2RGB)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--sam-root", type=Path, required=True)
    args = parser.parse_args()
    root = args.sam_root.resolve()
    sys.path.insert(0, str(root))
    from sam2.automatic_mask_generator import SAM2AutomaticMaskGenerator
    from sam2.build_sam import build_sam2
    from sam2.sam2_image_predictor import SAM2ImagePredictor
    from proposal_policy import largest_connected_component, select_proposals
    from carrier_policy import (find_composite_carriers, inside,
                                page_edge_artifact, merge_groups)
    from fastsam_hybrid import FastSamHybrid, physical_split_sources
    from mask_alpha import encode_mask_alpha, remove_isolated_noise, pack_whole_mask
    from electronic_materials import segment_electronic
    from smart_contour import finish_page
    from fast_split import page_splits
    contour_pool = ThreadPoolExecutor(max_workers=2)

    models = {
        "tiny": ("sam2.1_hiera_tiny.pt", "configs/sam2.1/sam2.1_hiera_t.yaml"),
        "small": ("sam2.1_hiera_small.pt", "configs/sam2.1/sam2.1_hiera_s.yaml"),
        "large": ("sam2.1_hiera_large.pt", "configs/sam2.1/sam2.1_hiera_l.yaml"),
    }
    cv2.setNumThreads(2)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    cache = {}
    fast_hybrid = None
    prompt_cache = OrderedDict()
    # A "ready" daemon must already have the common models in GPU memory.
    # Previously the first user's job paid for checkpoint loading and CUDA
    # initialization even though the Node worker had been running for hours.
    small_checkpoint, small_config = models["small"]
    cache["small"] = build_sam2(small_config,
        str(root / "checkpoints" / small_checkpoint),
        device=device, apply_postprocessing=False)
    fast_hybrid = FastSamHybrid(root / "checkpoints" / "FastSAM-s.pt")
    whole = None
    weights = os.getenv("SHIYE_WHOLE_WEIGHTS")
    if weights:
        from whole_detector import WholeDetector
        whole = WholeDetector(weights, device)
    # Only the whole-page route needs separate FastSAM sources. Manual prompts,
    # matching and the legacy hybrid already have their own processing paths.
    split_pool = (ThreadPoolExecutor(max_workers=1) if whole is not None and
                  os.getenv("SHIYE_FAST_SPLIT", "1") != "0" else None)
    if device == "cuda":
        sample = np.full((724, 1024, 3), 245, dtype=np.uint8)
        with torch.inference_mode():
            if whole is not None:
                whole.proposals(sample)
                whole.proposals(sample.transpose(1, 0, 2).copy())
            fast_hybrid.fast.predict(cv2.cvtColor(sample, cv2.COLOR_RGB2BGR),
                device=0, imgsz=1024, conf=.25, iou=.9, max_det=500,
                retina_masks=True, verbose=False)
            with torch.autocast(device_type="cuda", dtype=torch.bfloat16):
                warm_predictor = SAM2ImagePredictor(cache["small"])
                warm_predictor.set_image(sample)
                warm_predictor.reset_predictor()
        torch.cuda.synchronize()
    print(json.dumps({"ready": True, "whole": whole.version if whole else None}), flush=True)

    def execute(job):
        nonlocal fast_hybrid
        started = time.perf_counter()
        model_size = job["model"]
        if model_size == "fastsam-match":
            source = Path(job["input"])
            output = Path(job["output"])
            image = np.asarray(Image.open(source).convert("RGB"))
            height, width = image.shape[:2]
            if min(width, height) < 32 or width * height > 4_000_000:
                raise ValueError("FastSAM match image size is out of bounds")
            timings = {}
            with torch.inference_mode():
                manifest = fast_hybrid.match_proposals(image, device, timings)
            output.mkdir(parents=True, exist_ok=True)
            (output / "result.json").write_text(json.dumps(manifest))
            return {"objects": len(manifest["objects"]),
                    "milliseconds": round((time.perf_counter() - started) * 1000),
                    "timing": timings}
        hybrid = model_size == "fastsam-sam2-small"
        if hybrid:
            model_size = "small"
        if model_size not in models:
            raise ValueError("Unsupported SAM model")
        checkpoint, config = models[model_size]
        source = Path(job["input"])
        output = Path(job["output"])
        source_bytes = source.read_bytes() if job.get("box") is not None else None
        source_image = Image.open(source)
        material_scope = job.get("scope") in ("material", "material-foreground", "material-detect-all", "material-refine")
        material_prompt = job.get("scope") == "material" and job.get("box") is not None
        refine_prompt = job.get("scope") == "material-refine"
        if job.get("scope") not in (None, "material", "material-foreground", "material-detect-all", "material-refine", "match") or (job.get("scope") == "material" and not material_prompt) or (job.get("scope") == "match" and job.get("box") is None) or (job.get("scope") in ("material-foreground", "material-detect-all") and job.get("box") is not None) or (refine_prompt and (job.get("box") is None or not job.get("mask"))):
            raise ValueError("Invalid material segmentation method or box")
        if material_scope:
            rgba = source_image.convert("RGBA")
            background = Image.new("RGBA", rgba.size, "white")
            image = np.array(Image.alpha_composite(background, rgba).convert("RGB"), copy=True)
        else:
            image = np.array(source_image.convert("RGB"), copy=True)
        height, width = image.shape[:2]
        digital_items = (segment_electronic(image)
            if hybrid and job.get("electronicCutout") is True and not material_scope
            and job.get("box") is None else None)
        if min(width, height) < (32 if material_scope else 600) or width * height > (4_000_000 if material_scope else 20_000_000):
            raise ValueError("SAM image size is out of bounds")
        ratio = width / height
        if not material_scope and job.get("scope") != "match" and digital_items is None and min(abs(ratio - 297 / 210), abs(ratio - 210 / 297)) > .05:
            raise ValueError("Input is not a corrected A4 page")
        if model_size not in cache:
            cache[model_size] = build_sam2(config, str(root / "checkpoints" / checkpoint),
                                           device=device, apply_postprocessing=False)
        model = cache.get(model_size)
        preprocessing = job.get("preprocessing", {"illumination": False,
            "denoise": False, "localContrast": False})
        use_whole = (whole is not None and hybrid and digital_items is None
                     and job.get("scope") is None and job.get("box") is None)
        model_image = image if digital_items is not None or use_whole else preprocess_image(image, preprocessing)
        context = torch.autocast(device_type="cuda", dtype=torch.bfloat16) if device == "cuda" else torch.no_grad()
        materials = output / "materials"
        materials.mkdir(parents=True, exist_ok=True)
        background_masks = []
        background_models = []
        subregion_masks = []
        hybrid_timings = {}
        with torch.inference_mode(), context:
            if refine_prompt:
                box = job["box"]
                rough = np.asarray(Image.open(job["mask"]).convert("L"), dtype=np.uint8)
                if rough.shape != (height, width):
                    raise ValueError("Rough mask size does not match source image")
                key = (model_size, hashlib.sha256(source_bytes).digest(),
                       tuple(preprocessing[name] for name in ("illumination", "denoise", "localContrast")))
                predictor = prompt_cache.get(key)
                if predictor is None:
                    predictor = SAM2ImagePredictor(model)
                    predictor.set_image(model_image)
                    prompt_cache[key] = predictor
                    if len(prompt_cache) > 2:
                        _, evicted = prompt_cache.popitem(last=False)
                        evicted.reset_predictor()
                else:
                    prompt_cache.move_to_end(key)
                mask, soft_logits, score = refine_from_rough_mask(predictor.predict, rough, box)
                mask &= np.asarray(rgba)[:, :, 3] >= 128
                groups = [[{"segmentation": mask, "soft_logits": soft_logits,
                            "predicted_iou": score, "source_file": "refined-mask"}]] if np.any(mask) else []
            elif job.get("box") is not None:
                box = job["box"]
                if len(box) != 4 or not (0 <= box[0] < box[2] <= width and 0 <= box[1] < box[3] <= height):
                    raise ValueError("Invalid SAM box")
                with ThreadPoolExecutor(max_workers=1) as carrier_pool:
                    carrier_future = carrier_pool.submit(whole_carrier_in_manual_box, image, box)
                    # Reuse encoded SAM features for later edits on this page.
                    # GrabCut works on CPU while SAM encodes and predicts on GPU.
                    key = (model_size, hashlib.sha256(source_bytes).digest(),
                           tuple(preprocessing[name] for name in ("illumination", "denoise", "localContrast")))
                    predictor = prompt_cache.get(key)
                    if predictor is None:
                        predictor = SAM2ImagePredictor(model)
                        predictor.set_image(model_image)
                        prompt_cache[key] = predictor
                        if len(prompt_cache) > 2:
                            _, evicted = prompt_cache.popitem(last=False)
                            evicted.reset_predictor()
                    else:
                        prompt_cache.move_to_end(key)
                    mask, soft_logits, score = select_manual_prompt_prediction(
                        predictor.predict, box, image, largest_connected_component,
                        carrier_future=carrier_future)
                if material_scope:
                    mask &= np.asarray(rgba)[:, :, 3] >= 128
                    mask, _, _ = largest_connected_component(mask)
                candidates = [{"segmentation": mask, "soft_logits": soft_logits,
                               "predicted_iou": score,
                               "container_id": None, "source_file": "prompt"}]
                groups = [candidates] if np.any(mask) else []
            elif digital_items is not None:
                groups = [[item] for item in digital_items]
                hybrid_timings["electronicCPU"] = True
                hybrid_timings["electronicCandidates"] = len(digital_items)
            elif use_whole:
                refine = (split_pool is not None and job.get("fastSplit", True)
                          and max(image.shape[:2]) <= 1024 and device == "cuda"
                          and job.get("refineSplit", os.getenv("SHIYE_REFINE_SPLIT", "1") != "0"))
                page_predictor = SAM2ImagePredictor(model)
                groups = whole.segment(image, page_predictor, hybrid_timings, retain=refine)
            elif hybrid:
                if fast_hybrid is None:
                    fast_hybrid = FastSamHybrid(root / "checkpoints" / "FastSAM-s.pt")
                items, background_masks, subregion_masks, background_models = fast_hybrid.segment(
                    image, model, device, refinement_image=model_image,
                    timings=hybrid_timings)
                groups = [[item] for item in items]
            else:
                points = int(job["pointsPerSide"])
                crops = int(job["cropNLayers"])
                granularity = job["granularity"]
                if points not in (8, 12, 16, 24, 32) or crops not in (0, 1, 2) or granularity not in ("coarse", "balanced", "fine"):
                    raise ValueError("Invalid SAM automatic parameters")
                generator = SAM2AutomaticMaskGenerator(model, points_per_side=points,
                    points_per_batch=128, pred_iou_thresh=.70, stability_score_thresh=.90,
                    crop_n_layers=crops, crop_n_points_downscale_factor=1,
                    min_mask_region_area=0)
                raw = generator.generate(model_image)
                selected, _ = select_proposals(raw, (width, height), "fine", 200)
                candidates = []
                for index, item in enumerate(selected):
                    mask = item["segmentation"]
                    ys, xs = np.nonzero(mask)
                    if not len(xs):
                        continue
                    candidates.append({"segmentation": mask,
                        "bbox_xyxy": [int(xs.min()), int(ys.min()), int(xs.max() + 1), int(ys.max() + 1)],
                        "bbox": [int(xs.min()), int(ys.min()), int(xs.max() + 1 - xs.min()), int(ys.max() + 1 - ys.min())],
                        "area": int(mask.sum()), "predicted_iou": item["predicted_iou"],
                        "stability_score": item["stability_score"], "point_coords": item["point_coords"],
                        "crop_box": item["crop_box"], "source_file": f"object-{index+1:03d}.png"})
                carriers = find_composite_carriers(candidates, image)
                # Preserve the underlying paper/card proposals for interactive
                # grouping. A union of foreground cutouts alone leaves the
                # shared background transparent, which is not one material.
                background_masks = [carrier["segmentation"] for carrier, _ in carriers[:12]]
                carrier_ids = {id(candidate): f"container-{index+1:02d}"
                               for index, (candidate, _) in enumerate(carriers)}
                pools = {None: []}
                for carrier_id in carrier_ids.values():
                    pools[carrier_id] = []
                for candidate in candidates:
                    if id(candidate) in carrier_ids or page_edge_artifact(candidate, width, height):
                        continue
                    matches = [(carrier_ids[id(carrier)], carrier["area"])
                               for carrier, _ in carriers if inside(candidate, carrier) >= .7]
                    container_id = min(matches, key=lambda pair: pair[1])[0] if matches else None
                    pools[container_id].append(candidate)
                filtered = []
                for container_id, pool in pools.items():
                    if not pool:
                        continue
                    local, _ = select_proposals(pool, (width, height), granularity, 500)
                    for item in local:
                        item["container_id"] = container_id
                    filtered.extend(local)
                groups = merge_groups(filtered, width, height)
                groups.sort(key=lambda group: (group[0]["container_id"] or "",
                    min(item["bbox_xyxy"][1] for item in group),
                    min(item["bbox_xyxy"][0] for item in group)))
            def packed_object(mask, logits=None):
                if hybrid and digital_items is None:
                    mask = remove_isolated_noise(mask)
                if material_scope:
                    mask = mask & (np.asarray(rgba)[:, :, 3] >= 128)
                ys, xs = np.nonzero(mask)
                if not len(xs):
                    return None
                x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max() + 1), int(ys.max() + 1)
                item = {"bbox_xyxy": [x0, y0, x1, y1], "area": int(mask.sum()),
                        "maskAlphaZlib": encode_mask_alpha(mask[y0:y1, x0:x1],
                            logits[y0:y1, x0:x1] if logits is not None else None)}
                if material_scope:
                    # Source-relative contours retain holes and are used by the
                    # same physical cut validator as manual editable cutouts.
                    contours, hierarchy = cv2.findContours(mask.astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
                    geometry = []
                    def ring(index):
                        points = cv2.approxPolyDP(contours[index], .65, True).reshape(-1, 2)
                        if len(points) < 3 or abs(cv2.contourArea(points)) < 2:
                            return None
                        if len(points) > 1023:
                            raise ValueError("Segmentation contour is too complex")
                        result = [[float(x) / width, float(y) / height] for x, y in points]
                        return result + [result[0]]
                    if hierarchy is not None:
                        for index, relation in enumerate(hierarchy[0]):
                            if relation[3] != -1:
                                continue
                            outer = ring(index)
                            if outer is None:
                                continue
                            polygon = [outer]
                            child = relation[2]
                            while child != -1:
                                hole = ring(child)
                                if hole is not None:
                                    polygon.append(hole)
                                child = hierarchy[0][child][0]
                            geometry.append(polygon)
                    item["geometry"] = geometry
                return item
            def packed_subregion(node):
                packed = packed_object(node["segmentation"])
                if packed is None:
                    return None
                children = [child for source in node.get("subregions", [])
                            if (child := packed_subregion(source))]
                if children:
                    packed["subregions"] = children
                return packed
            packing_started = time.perf_counter()
            objects = []
            for group_index, group in enumerate(groups):
                if use_whole:
                    item = pack_whole_mask(group[0]["segmentation"])
                    if item:
                        objects.append(item)
                    continue
                mask = np.zeros((height, width), dtype=bool)
                for member in group:
                    mask |= member["segmentation"]
                split_sources = (physical_split_sources(mask, subregion_masks[group_index])
                    if hybrid and group_index < len(subregion_masks)
                    and not group[0].get("complete_sheet") else [])
                if split_sources:
                    objects.extend(packed for child in split_sources
                        if (packed := packed_subregion(child)))
                    continue
                item = packed_object(mask, group[0].get("soft_logits") if len(group)==1 else None)
                if item:
                    if hybrid and group_index < len(subregion_masks):
                        # Keep the full source tree. A SAM2 inverse group may
                        # contain a directly detected sheet, its pieces, and
                        # finer FastSAM candidates at successive levels.
                        children = [
                            packed for child in subregion_masks[group_index]
                            if (packed := packed_subregion(child))]
                        if children:
                            item["subregions"] = children
                        if children and group[0].get("defer_split_sources"):
                            item["deferSplitSources"] = True
                    elif not hybrid and 1 < len(group) <= 12:
                        item["subregions"] = [packed for member in group
                            if (packed := packed_object(member["segmentation"]))]
                    objects.append(item)
            backgrounds = []
            for index, mask in enumerate(background_masks):
                item = packed_object(mask)
                if item:
                    if index < len(background_models):
                        item["carrierModel"] = background_models[index]
                    backgrounds.append(item)
            hybrid_timings["packingMs"] = round((time.perf_counter() - packing_started) * 1000)
        if len(objects) > 250:
            raise ValueError("Too many SAM materials")
        manifest = {"version": 2, "width": width, "height": height,
                    "model": "fastsam-sam2-small" if hybrid and job.get("box") is None else "sam2-" + model_size,
                    "objects": objects}
        if job.get("scope") is None and job.get("box") is None:
            # Exact, cleaned bounds are ready before contour fitting and JSON
            # encoding. Send coordinates only, never masks, over the local pipe.
            if job.get("earlyOrientation") and 0 < len(objects) <= 250:
                print(json.dumps({"id": job["id"], "orientationBoxes": [
                    item["bbox_xyxy"] for item in objects]}), flush=True)
            # Overlap FastSAM with CPU contour fitting and direction proposals.
            # It reads only the raw masks and boxes, never the changing contour data.
            split = None
            if use_whole and split_pool and objects and job.get("fastSplit", True):
                split = split_pool.submit(page_splits, image, objects, fast_hybrid.fast, device,
                                          page_predictor if refine else None, hybrid_timings, contour_pool)
            contour_start = time.perf_counter()
            finish_page(image, objects, contour_pool, digital=digital_items is not None)
            hybrid_timings["contourMs"] = round((time.perf_counter()-contour_start)*1000)
            if split is not None:
                wait_start = time.perf_counter()
                try:
                    sources = split.result()
                except Exception:
                    # Optional suggestions must never invalidate an otherwise usable page.
                    hybrid_timings["fastSplitFailed"] = True
                    traceback.print_exc(file=sys.stderr)
                else:
                    for i, children in sources.items():
                        objects[i].update(subregions=children, deferSplitSources=True)
                    hybrid_timings["fastSplitGroups"] = len(sources)
                    hybrid_timings["fastSplitChildren"] = sum(map(len, sources.values()))
                hybrid_timings["fastSplitWaitMs"] = round((time.perf_counter()-wait_start)*1000)
        if use_whole:
            manifest["detector"] = whole.version
        if backgrounds:
            manifest["backgrounds"] = backgrounds
        (materials / "result.json").write_text(json.dumps(manifest))
        return {"objects": len(objects), "milliseconds": round((time.perf_counter() - started) * 1000),
                "timing": hybrid_timings if hybrid else None}

    for line in sys.stdin:
        request = None
        try:
            request = json.loads(line)
            response = {"id": request["id"], "ok": True, **execute(request)}
        except Exception as error:
            traceback.print_exc(file=sys.stderr)
            response = {"id": request.get("id") if isinstance(request, dict) else None,
                        "ok": False, "error": str(error)[:300]}
        print(json.dumps(response), flush=True)


if __name__ == "__main__":
    main()
