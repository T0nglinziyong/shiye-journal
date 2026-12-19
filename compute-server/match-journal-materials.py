"""Reusable SIFT index and geometric verification for physical journal pages.

Indexing reads each material image once. A CloudBase GIN lookup ranks compact
visual words; only returned feature records reach this verifier. No material
image is downloaded during ordinary matching.
"""
import argparse
import base64
import json
import os
import sys
import time
import zlib
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2
import numpy as np

# The median source among the larger real-material sample is about 129 KiB;
# a shared 64 KiB ceiling is roughly half of that, regardless of source codec.
MAX_FEATURE_POINTS = 500
MAX_INDEX_BYTES = 64 * 1024
VISUAL_WORD_PROJECTIONS = np.random.default_rng(20261129).standard_normal(
    (4, 14, 128), dtype=np.float32)
PAGE_MEMORY_CACHE = OrderedDict()
PAGE_MEMORY_LIMIT = 8


def grayscale(path, longest=1800, image=None):
    if image is None:
        image = cv2.imread(str(path), cv2.IMREAD_UNCHANGED)
    if image is None:
        raise ValueError("Image could not be decoded")
    if image.ndim == 2:
        gray = image
    else:
        if image.shape[2] == 4:
            alpha = image[:, :, 3:4].astype(np.float32) / 255
            color = np.uint8(np.clip(image[:, :, :3] * alpha + 255 * (1 - alpha), 0, 255))
        else:
            color = image[:, :, :3]
        gray = cv2.cvtColor(color, cv2.COLOR_BGR2GRAY)
    h, w = gray.shape
    scale = min(1, longest / max(w, h))
    if scale < 1:
        gray = cv2.resize(gray, (round(w * scale), round(h * scale)), interpolation=cv2.INTER_AREA)
    return gray, (w, h), scale


def visual_words(descriptors, limit=1200, bands=4):
    if descriptors is None or len(descriptors) == 0:
        return []
    # Four stable 14-bit SimHash bands. Fixed seed makes imported material and
    # later page features comparable without a trained vocabulary/model.
    sample = descriptors[:limit].astype(np.float32)
    sample /= np.maximum(np.linalg.norm(sample, axis=1, keepdims=True), 1)
    words = set()
    for band in range(bands):
        signs = (sample @ VISUAL_WORD_PROJECTIONS[band].T) > 0
        packed = signs @ (1 << np.arange(14, dtype=np.int32))
        words.update((band * 16384 + packed).tolist())
    return sorted(words)


def material_summary(path):
    image = cv2.imread(str(path), cv2.IMREAD_UNCHANGED)
    if image is None:
        raise ValueError('Image could not be decoded')
    if image.ndim == 2:
        image = cv2.cvtColor(image, cv2.COLOR_GRAY2BGR)
    alpha = image[:, :, 3] if image.shape[2] == 4 else np.full(image.shape[:2], 255, np.uint8)
    color = image[:, :, :3]
    ratio = min(1, 256 / max(color.shape[:2]))
    if ratio < 1:
        size = (max(1, round(color.shape[1] * ratio)), max(1, round(color.shape[0] * ratio)))
        color = cv2.resize(color, size, interpolation=cv2.INTER_AREA)
        alpha = cv2.resize(alpha, size, interpolation=cv2.INTER_AREA)
    lab = cv2.cvtColor(color, cv2.COLOR_BGR2LAB)
    visible = alpha >= 128
    if not visible.any():
        visible[:] = True
    pixels = lab[visible]
    med = np.median(pixels, axis=0).astype(int).tolist()
    spread = np.median(np.abs(pixels.astype(np.int16) - np.asarray(med)), axis=0).astype(int).tolist()
    histogram = [np.histogram(pixels[:, channel], bins=12, range=(0, 256))[0].tolist()
                 for channel in range(3)]
    # Full coarse colour and alpha shape evidence is kept; only SIFT is budgeted.
    zones = []
    for row in range(3):
        for col in range(3):
            y0, y1 = row * lab.shape[0] // 3, (row + 1) * lab.shape[0] // 3
            x0, x1 = col * lab.shape[1] // 3, (col + 1) * lab.shape[1] // 3
            patch, mask = lab[y0:y1, x0:x1], visible[y0:y1, x0:x1]
            zones.append(np.median(patch[mask], axis=0).astype(int).tolist() if mask.any() else None)
    occupancy = []
    for row in range(8):
        for col in range(8):
            patch = visible[row * visible.shape[0] // 8:(row + 1) * visible.shape[0] // 8,
                            col * visible.shape[1] // 8:(col + 1) * visible.shape[1] // 8]
            occupancy.append(round(float(patch.mean()), 2) if patch.size else 0)
    gray = cv2.cvtColor(color, cv2.COLOR_BGR2GRAY)
    return {"labMedian": med, "labDeviation": spread, "labHistogram": histogram,
            "labZones": zones, "alphaOccupancy": occupancy,
            "visibleFraction": round(float(visible.mean()), 3),
            "gradientStrength": round(float(cv2.Laplacian(gray, cv2.CV_32F).std()), 2)}


def pack_sift(keys, descriptors, count, version=3):
    selected = descriptors[:count]
    if version == 4:
        # Older indexed rows use this compact format; keep decoding compatible.
        quantized = np.digitize(selected, (8, 24, 56)).astype(np.uint8)
        packed = ((quantized[:, 0::4] << 6) | (quantized[:, 1::4] << 4) |
                  (quantized[:, 2::4] << 2) | quantized[:, 3::4])
    else:
        quantized = np.uint8(np.clip(np.rint(selected / 16), 0, 15))
        packed = (quantized[:, 0::2] << 4) | quantized[:, 1::2]
    xy = np.asarray([key.pt for key in keys[:count]], np.float32).reshape(-1, 2)
    # Coordinates retain subpixel accuracy at the 850 px index resolution.
    position = np.clip(np.rint(xy * 16), 0, 65535).astype('<u2')
    scale = np.uint8(np.clip(np.rint([key.size * 4 for key in keys[:count]]), 0, 255))
    angle = np.uint8(np.rint([key.angle * 255 / 360 for key in keys[:count]]))
    raw = position.tobytes() + scale.tobytes() + angle.tobytes() + packed.tobytes()
    return base64.b64encode(zlib.compress(raw, 6)).decode('ascii')


def extract_feature(path, max_features=None):
    if max_features is None:
        max_features = MAX_FEATURE_POINTS
    if not 1 <= max_features <= MAX_FEATURE_POINTS:
        raise ValueError('Feature point limit invalid')
    gray, _, _ = grayscale(path, 850)
    detector = cv2.SIFT_create(nfeatures=max_features, contrastThreshold=.015)
    keys, descriptors = detector.detectAndCompute(gray, None)
    if descriptors is None:
        keys, descriptors = [], np.empty((0, 128), np.float32)
    descriptors = np.uint8(np.clip(np.rint(descriptors), 0, 255))
    order = sorted(range(len(keys)), key=lambda index: -keys[index].response)
    keys = [keys[index] for index in order]
    descriptors = descriptors[order]
    summary = material_summary(path)
    # A highly compressed small source may contain more useful detail than its
    # byte count suggests, so every material receives the same index capacity.
    count = min(max_features, len(keys))
    while True:
        feature = {"version": 3, "indexPolicy": "fixed64k-v1",
                   "width": gray.shape[1], "height": gray.shape[0],
                   "count": count, "sift": pack_sift(keys, descriptors, count, 3),
                   "summary": summary}
        words = visual_words(descriptors[:min(count, 256)], limit=256, bands=3)
        encoded = json.dumps({"feature": feature, "words": words}, separators=(',', ':')).encode()
        if len(encoded) <= MAX_INDEX_BYTES:
            feature['words'] = words
            return feature
        if count == 0:
            raise ValueError('Complete feature summary exceeds the index ceiling')
        count = max(0, count - max(1, count // 8))


def unpack_feature(feature):
    if feature.get('version') not in (3, 4):
        raise ValueError('Unsupported feature version')
    count = feature['count']
    if not isinstance(count, int) or count < 0 or count > 500:
        raise ValueError('Feature point count invalid')
    decoder = zlib.decompressobj()
    raw = decoder.decompress(base64.b64decode(feature['sift']), 100000)
    if decoder.unconsumed_tail or not decoder.eof:
        raise ValueError('Feature payload too large or incomplete')
    version = feature['version']
    if len(raw) != count * (70 if version == 3 else 38):
        raise ValueError('Feature row size mismatch')
    points = np.frombuffer(raw[:count * 4], dtype='<u2').reshape(-1, 2).astype(np.float32) / 16
    packed = np.frombuffer(raw[count * 6:], dtype=np.uint8).reshape(-1, 64 if version == 3 else 32)
    descriptors = np.empty((count, 128), np.float32)
    if version == 3:
        descriptors[:, 0::2] = (packed >> 4) * 16
        descriptors[:, 1::2] = (packed & 15) * 16
    else:
        levels = np.asarray((0, 16, 40, 96), np.float32)
        for offset, shift in enumerate((6, 4, 2, 0)):
            descriptors[:, offset::4] = levels[(packed >> shift) & 3]
    return points, descriptors


def segmented_regions(path, page_path, expected_size, page=None):
    if not path:
        return []
    manifest = json.loads(path.read_text())
    width, height = expected_size
    if (manifest.get('version') != 2 or manifest.get('width') != width or
            manifest.get('height') != height or len(manifest.get('objects', [])) > 250):
        raise ValueError('Segmentation does not share the corrected page')
    if page is None:
        page = cv2.imread(str(page_path), cv2.IMREAD_COLOR)
    lab = cv2.cvtColor(page, cv2.COLOR_BGR2LAB)
    gray = cv2.cvtColor(page, cv2.COLOR_BGR2GRAY)
    def describe(item):
        box = item.get('bbox_xyxy', [])
        if len(box) != 4 or not all(isinstance(v, int) for v in box):
            return None
        x0, y0, x1, y1 = box
        if not (0 <= x0 < x1 <= width and 0 <= y0 < y1 <= height):
            return None
        if not ((.00005 if isinstance(item.get('manualIndex'), int) else .001) <
                item.get('area', 0) / (width * height) <
                (.95 if isinstance(item.get('manualIndex'), int) else .55)):
            return None
        shape = (y1-y0, x1-x0)
        if item.get('manualBox') is True and isinstance(item.get('manualIndex'), int):
            mask = np.ones(shape, dtype=bool)
        elif item.get('maskAlphaZlib'):
            raw = zlib.decompress(base64.b64decode(item['maskAlphaZlib']))
            if len(raw) != shape[0]*shape[1]:
                return None
            mask = np.frombuffer(raw, np.uint8).reshape(shape) >= 128
        else:
            raw = base64.b64decode(item.get('maskBits', ''))
            if len(raw) != (shape[0]*shape[1]+7)//8:
                return None
            mask = np.unpackbits(np.frombuffer(raw, np.uint8), bitorder='little')[:shape[0]*shape[1]].reshape(shape).astype(bool)
        if not mask.any():
            return None
        contour, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_EXTERNAL,
                                      cv2.CHAIN_APPROX_SIMPLE)
        largest = max(contour, key=cv2.contourArea) if contour else None
        perimeter = cv2.arcLength(largest, True) if largest is not None else 0
        circularity = 4 * np.pi * cv2.contourArea(largest) / (perimeter * perimeter) if perimeter else 0
        fill = float(mask.mean())
        pixels = page[y0:y1, x0:x1][mask]
        deviation = np.median(np.abs(pixels.astype(np.float32)-np.median(pixels, axis=0)), axis=0)
        circle = (x0 > 3 and y0 > 3 and x1 < width-3 and y1 < height-3
                  and .72 <= (x1-x0)/(y1-y0) <= 1.38 and .57 <= fill <= .94
                  and circularity >= .69 and len(contour) == 1
                  and float(np.max(deviation)) <= 12)
        median = np.median(lab[y0:y1, x0:x1][mask], axis=0).astype(int).tolist()
        rgb = np.median(page[y0:y1, x0:x1][mask], axis=0).astype(int)[::-1].tolist()
        crop = gray[y0:y1, x0:x1].copy()
        crop[~mask] = 255
        detector = cv2.SIFT_create(nfeatures=350, contrastThreshold=.015)
        _, descriptors = detector.detectAndCompute(crop, None)
        contours, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_CCOMP,
                                       cv2.CHAIN_APPROX_SIMPLE)
        rings = []
        for contour in sorted(contours, key=cv2.contourArea, reverse=True)[:12]:
            if cv2.contourArea(contour) < max(9, item['area']*.001):
                continue
            simplified = cv2.approxPolyDP(contour, 1.5, True).reshape(-1, 2)
            if len(simplified) > 512:
                simplified = cv2.approxPolyDP(contour, 3.0, True).reshape(-1, 2)
            if len(simplified) > 512:
                simplified = simplified[::max(1, len(simplified)//512 + 1)]
            if len(simplified) >= 3:
                rings.append([[int(px+x0), int(py+y0)] for px, py in simplified])
        return {'bbox': box, 'labMedian': median, 'rgbMedian': rgb,
                        'regularShape': 'circle' if circle else None,
                        'ratio': (x1-x0)/(y1-y0),
                        'words': visual_words(descriptors, limit=96, bands=3),
                        'maskContours': rings,
                        **({'manualIndex': item['manualIndex']} if isinstance(item.get('manualIndex'), int) else {})}

    # Each worker owns its detector. Ordered mapping preserves the original
    # order of equally sized proposals and the user's manual box indices.
    objects = manifest['objects']
    if len(objects) >= 8:
        with ThreadPoolExecutor(max_workers=4) as pool:
            regions = list(filter(None, pool.map(describe, objects)))
    else:
        regions = list(filter(None, map(describe, objects)))
    regions.sort(key=lambda item: (0 if 'manualIndex' in item else 1,
        -(item['bbox'][2]-item['bbox'][0])*(item['bbox'][3]-item['bbox'][1])))
    return regions


def colour_tiles(page_path, image=None):
    """Coarse colour evidence for paper hidden by handwriting or stickers.

    A tile is retrieval evidence only. It is never treated as a located item,
    and region-local SIFT must not spend time scanning it again.
    """
    if image is None:
        image = cv2.imread(str(page_path), cv2.IMREAD_COLOR)
    height, width = image.shape[:2]
    scale = min(1, 512/max(height, width))
    sample = cv2.resize(image, (max(1, round(width*scale)),
                                max(1, round(height*scale))),
                        interpolation=cv2.INTER_AREA) if scale < 1 else image
    lab = cv2.cvtColor(sample, cv2.COLOR_BGR2LAB)
    sample_height, sample_width = lab.shape[:2]
    tiles = []
    for row in range(3):
        for col in range(4):
            box = [col*width//4,row*height//3,(col+1)*width//4,(row+1)*height//3]
            x0,y0,x1,y1 = [col*sample_width//4,row*sample_height//3,
                            (col+1)*sample_width//4,(row+1)*sample_height//3]
            pixels = lab[y0:y1,x0:x1].reshape(-1,3)
            median = np.median(pixels,axis=0).astype(int).tolist()
            tiles.append({'bbox':box,'labMedian':median,
                          'ratio':(box[2]-box[0])/(box[3]-box[1]),
                          'searchKind':'colorTile'})
    return tiles


def shortlist_search_regions(regions, limit=20):
    """Cover large, medium and small FastSAM proposals within the DB budget.

    FastSAM often gives several almost identical masks for one sticker. The
    former largest-eight/smallest-eight slice discarded all medium-sized
    stickers, including bottles and cups on dense sheets.
    """
    manual = [region for region in regions if 'manualIndex' in region]
    automatic = [region for region in regions if 'manualIndex' not in region
                 and region.get('searchKind') != 'colorTile']
    budget = max(0, limit-len(manual))
    distinct = []
    for region in automatic:
        x0, y0, x1, y1 = region['bbox']
        current_area = max(1, (x1-x0)*(y1-y0))
        duplicate = False
        for prior in distinct:
            a0, b0, a1, b1 = prior['bbox']
            prior_area = max(1, (a1-a0)*(b1-b0))
            shared = max(0, min(x1,a1)-max(x0,a0))*max(0, min(y1,b1)-max(y0,b0))
            if shared/min(current_area,prior_area) > .85 and \
                    min(current_area,prior_area)/max(current_area,prior_area) > .7:
                duplicate = True
                break
        if not duplicate:
            distinct.append(region)
    if len(distinct) <= budget:
        return manual+distinct
    # FastSAM orders the intact stickers before their interior fragments. On
    # dense sheets, sampling after only eight skips whole bottles and cups
    # (positions 14-18 on the BBQ reference photo) but spends the same DB
    # budget on tiny interior fragments. Reserve two slots for later proposals
    # and fill the rest with the first distinct whole-material regions.
    large_count = max(0, budget-min(2, budget))
    indices = list(range(large_count)) + [large_count+index for index in
        np.linspace(0, len(distinct)-large_count-1,
                    budget-large_count, dtype=int)]
    return manual+[distinct[index] for index in indices]


def merge_region_words(page_words, regions, limit=2400):
    seen = set(page_words)
    sources = [iter(item.get('words', [])) for item in regions
               if item.get('searchKind') != 'colorTile']
    while sources and len(seen) < limit:
        next_sources = []
        for source in sources:
            word = next(source, None)
            if word is not None:
                seen.add(word)
                next_sources.append(source)
            if len(seen) >= limit:
                break
        sources = next_sources
    return sorted(seen)


def rank_segment_candidates(regions, candidates):
    eligible = []
    for item in candidates:
        feature = item['feature']
        color = (feature.get('summary') or {}).get('labMedian')
        if isinstance(color, list) and len(color) == 3:
            eligible.append((item['assetId'], color,
                             feature.get('width', 1)/max(1, feature.get('height', 1))))
    if eligible:
        ids = [item[0] for item in eligible]
        colors = np.asarray([item[1] for item in eligible], dtype=np.float64)
        ratios = np.asarray([item[2] for item in eligible], dtype=np.float64)
        limits = np.asarray((18, 14, 14), dtype=np.float64)
    for region in regions:
        ranked = []
        if eligible:
            distance = np.sqrt(np.sum(((colors - region['labMedian'])/limits)**2, axis=1))
            shape_penalty = np.minimum(1.5,
                np.abs(np.log(np.maximum(.01, region['ratio']/ratios))))
            scores = np.round(1/(1+distance+shape_penalty*.5), 3)
            ranked = [{'assetId': asset_id, 'score': float(score)}
                      for asset_id, score in zip(ids, scores)]
        # Keep every indexed candidate here. Each material still tests only its
        # five best regions below. A global top-five list for a pale paper
        # region can omit the correct material even when SIFT would locate it.
        region['candidates'] = sorted(ranked, key=lambda row: -row['score'])
        region['_candidateScores'] = {row['assetId']: row['score'] for row in ranked}
        region.pop('words', None)
    return regions


def public_match_regions(regions):
    # Ranking keeps the full candidate list for internal SIFT searches. The
    # client only needs a short review list for each region, and rejects more
    # than five candidates per region.
    return [{k: (v[:5] if k == 'candidates' else v)
             for k, v in region.items()
             if k not in ('maskContours', '_candidateScores')}
            for region in regions]


def match_in_regions(feature, page, regions, asset_id, matcher, cache=None,
                     scale=1, force=False):
    found = match_instances_in_regions(feature, page, regions, asset_id, matcher,
                                       cache, scale, force)
    return max(found, key=lambda item: item['score']) if found else None


def ranked_match_regions(regions, asset_id, force=False):
    ranked = []
    for region in regions:
        if region.get('searchKind') == 'colorTile':
            continue
        scores = region.get('_candidateScores')
        score = (scores.get(asset_id, 0) if scores is not None else
                 next((row['score'] for row in region.get('candidates', [])
                       if row['assetId'] == asset_id), 0))
        if force or score >= .3:
            ranked.append((score, region))
    return sorted(ranked, key=lambda row: -row[0])[:6 if force else 8]


def region_crop(page, region, scale):
    x0, y0, x1, y1 = [round(value*scale) for value in region['bbox']]
    margin = max(12, round(max(x1-x0, y1-y0) * .18))
    left, top = max(0, x0-margin), max(0, y0-margin)
    right, bottom = min(page.shape[1], x1+margin), min(page.shape[0], y1+margin)
    crop = page[top:bottom, left:right]
    if crop.shape[0] < 35 or crop.shape[1] < 35:
        return None
    key = (left, top, right, bottom)
    return crop, key, left, top


def cached_region_target(page, region, cache, scale, detector):
    region_data = region_crop(page, region, scale)
    if region_data is None:
        return None
    crop, key, left, top = region_data
    if key not in cache:
        keys, descriptors = detector.detectAndCompute(crop, None)
        cache[key] = (np.asarray([point.pt for point in keys], np.float32)
                      .reshape(-1, 2), descriptors)
    target = cache[key]
    if target[1] is None or len(target[1]) < 4:
        return None
    return crop, target, left, top


def same_location(left, right):
    a = np.asarray(left['polygon'], np.float32)
    b = np.asarray(right['polygon'], np.float32)
    ax0, ay0 = a.min(axis=0)
    ax1, ay1 = a.max(axis=0)
    bx0, by0 = b.min(axis=0)
    bx1, by1 = b.max(axis=0)
    shared = max(0, min(ax1, bx1)-max(ax0, bx0))*max(0, min(ay1, by1)-max(ay0, by0))
    area_a, area_b = (ax1-ax0)*(ay1-ay0), (bx1-bx0)*(by1-by0)
    return shared/max(1, min(area_a, area_b)) >= .7 and \
        min(area_a, area_b)/max(1, max(area_a, area_b)) >= .55


def distinct_locations(results, limit=6):
    distinct = []
    for result in sorted(results, key=lambda item:
                         (not item.get('reviewOnly', False), item['score']), reverse=True):
        if not any(same_location(result, prior) for prior in distinct):
            distinct.append(result)
        if len(distinct) >= limit:
            break
    return distinct


def match_instances_in_regions(feature, page, regions, asset_id, matcher,
                               cache=None, scale=1, force=False,
                               source_features=None):
    """Retry a missed material on a few segmented regions, not on erased text.

    Full-page SIFT has a fixed feature budget. Handwriting and dense cards can
    consume that budget, while a small printed label contributes too few page
    keypoints. A region-local pass restores those points without losing the
    printed lettering on the material itself. Weak but plausible geometry is
    returned for review, never automatic use.
    """
    # Small pale text and blue-on-white paper can fall below the default
    # contrast threshold after the phone-sized page correction. The region is
    # already bounded, so the extra points cost little and preserve geometry.
    detector = cv2.SIFT_create(nfeatures=850, contrastThreshold=.006)
    cache = cache if cache is not None else {}
    source_features = source_features if source_features is not None else unpack_feature(feature)
    if len(source_features[1]) < 4:
        return []
    trials = []
    ranked = ranked_match_regions(regions, asset_id, force)
    # Several copies of one material can occur on the same page. Keep distinct
    # windows instead of returning only the highest scoring placement.
    for index, (_, region) in enumerate(ranked):
        # Dense sheets may have several near-identical colours. Only search
        # the next three proposals when the normal five produced no geometry.
        if not force and index >= 5 and trials:
            break
        result_target = cached_region_target(page, region, cache, scale, detector)
        if result_target is None:
            continue
        crop, target, left, top = result_target
        pairs = matcher.knnMatch(source_features[1], target[1], k=2)
        result = match_one(feature, crop, target, matcher,
                           source_features=source_features, pairs=pairs)
        if not result:
            result = match_one(feature, crop, target, matcher, review=True,
                               source_features=source_features, pairs=pairs)
        if not result:
            continue
        result['polygon'] = [[x+left, y+top] for x, y in result['polygon']]
        trials.append(result)
    return distinct_locations(trials)


def match_one(feature, page, target_features, matcher, review=False,
              source_features=None, pairs=None):
    points_a, descriptors_a = source_features if source_features is not None else unpack_feature(feature)
    keys_b, descriptors_b = target_features
    if len(descriptors_a) < 4 or descriptors_b is None or len(descriptors_b) < 4:
        return None
    if pairs is None:
        pairs = matcher.knnMatch(descriptors_a, descriptors_b, k=2)
    points_b = keys_b if isinstance(keys_b, np.ndarray) else np.asarray([key.pt for key in keys_b], dtype=np.float32)
    if (isinstance(pairs, tuple) and len(pairs) == 2 and
            isinstance(pairs[0], np.ndarray)):
        indices, distances = pairs
        good = np.flatnonzero(distances[:, 0] < (.8 if review else .72) * distances[:, 1])
        if len(good) < 5:
            return None
        matched_a = np.float32(points_a[good]).reshape(-1, 1, 2)
        matched_b = np.float32(points_b[indices[good, 0]]).reshape(-1, 1, 2)
    else:
        good = [first for pair in pairs if len(pair) == 2 for first, second in [pair]
                if first.distance < (.8 if review else .72) * second.distance]
        if len(good) < 5:
            return None
        matched_a = np.float32([points_a[p.queryIdx] for p in good]).reshape(-1, 1, 2)
        matched_b = np.float32([points_b[p.trainIdx] for p in good]).reshape(-1, 1, 2)
    matrix, mask = cv2.findHomography(matched_a, matched_b, cv2.USAC_FAST, 5,
                                     maxIters=1000, confidence=.99)
    if matrix is None or mask is None:
        return None
    keep = mask.ravel().astype(bool)
    count = int(keep.sum())
    ratio = count / len(good)
    if count < 5:
        return None
    spread = np.ptp(matched_a[keep, 0, :], axis=0)
    coverage = float(spread[0] * spread[1] / (feature['width'] * feature['height']))
    if coverage < (.012 if review else .015):
        return None
    # Faint repeated motifs produce ambiguous descriptors even when many
    # independent points agree on a broad, consistent paper transform.
    unique_points = len({tuple(np.rint(point).astype(int))
                         for point in matched_a[keep, 0, :]})
    broad_consensus = (count >= 12 and unique_points >= 10 and ratio >= .3
                       and coverage >= .2)
    if ratio < (.25 if review else .4) and not broad_consensus:
        return None
    corners = np.float32([[0, 0], [feature['width'], 0],
                          [feature['width'], feature['height']], [0, feature['height']]])
    quad = cv2.perspectiveTransform(corners[None, :, :], matrix)[0]
    area = abs(float(cv2.contourArea(quad)))
    page_area = page.shape[0] * page.shape[1]
    if not np.isfinite(quad).all() or area < 80 or area > .85 * page_area:
        return None
    margin_x, margin_y = page.shape[1] * .15, page.shape[0] * .15
    if (np.any(quad[:, 0] < -margin_x) or
            np.any(quad[:, 0] > page.shape[1] + margin_x) or
            np.any(quad[:, 1] < -margin_y) or
            np.any(quad[:, 1] > page.shape[0] + margin_y)):
        return None
    if not cv2.isContourConvex(np.int32(quad.reshape(-1, 1, 2))):
        return None
    score = round(count * ratio * min(1, coverage / .12), 2)
    if score < (1.5 if review else 3):
        return None
    return {"score": score, "inliers": count, "inlierRatio": round(ratio, 3),
            "sourceCoverage": round(coverage, 3),
            "polygon": np.round(quad, 1).tolist(), "reviewOnly": review,
            "suggested": not review and ((count >= 9 and score >= 8 and coverage >= .04)
                         or broad_consensus)}


def located_color_distance(feature, page_bgr, polygon):
    """Compare visible material chroma after mapping the photographed quad back.

    Geometry alone cannot distinguish two prints with identical grayscale
    texture. Ignore most brightness difference so normal lighting changes do
    not veto an otherwise sound SIFT location.
    """
    summary = feature.get('summary') or {}
    expected = summary.get('labMedian')
    if not isinstance(expected, list) or len(expected) != 3:
        return None
    target = np.float32([[0, 0], [127, 0], [127, 127], [0, 127]])
    source = np.float32(polygon)
    if not np.isfinite(source).all():
        return None
    warp = cv2.warpPerspective(page_bgr, cv2.getPerspectiveTransform(source, target),
                               (128, 128), flags=cv2.INTER_LINEAR)
    lab = cv2.cvtColor(warp, cv2.COLOR_BGR2LAB)
    occupancy = summary.get('alphaOccupancy')
    if isinstance(occupancy, list) and len(occupancy) == 64:
        mask = cv2.resize(np.asarray(occupancy, np.float32).reshape(8, 8),
                          (128, 128), interpolation=cv2.INTER_NEAREST) >= .5
    else:
        mask = np.ones((128, 128), dtype=bool)
    if mask.sum() < 128:
        return None
    pixels = lab[mask]
    actual = np.median(pixels, axis=0)
    median_distance = float(np.linalg.norm(actual[1:]-np.asarray(expected)[1:]))
    hist = summary.get('labHistogram')
    histogram_distance = 0.0
    if isinstance(hist, list) and len(hist) == 3:
        channel_distances = []
        for channel in (1, 2):
            reference = np.asarray(hist[channel], dtype=np.float32)
            if len(reference) != 12 or reference.sum() <= 0:
                continue
            observed = np.histogram(pixels[:, channel], bins=12,
                                    range=(0, 256))[0].astype(np.float32)
            reference /= reference.sum()
            observed /= max(1, observed.sum())
            # One-dimensional earth mover's distance retains sparse coloured
            # details even when a white background dominates the median.
            channel_distances.append(np.abs(np.cumsum(reference-observed)).sum() * 256/12)
        if len(channel_distances) == 2:
            histogram_distance = float(np.linalg.norm(channel_distances))
    return round(max(median_distance, histogram_distance), 1)


def main(argv=None):
    phase_started = time.perf_counter()
    timing_ms = {}
    def mark(name, started):
        timing_ms[name] = round((time.perf_counter() - started) * 1000)
        return time.perf_counter()
    parser = argparse.ArgumentParser()
    parser.add_argument('--page', type=Path)
    parser.add_argument('--candidates', type=Path)
    parser.add_argument('--index-manifest', type=Path)
    parser.add_argument('--skip-image-embedding', action='store_true')
    parser.add_argument('--segments', type=Path)
    parser.add_argument('--page-cache', type=Path)
    parser.add_argument('--page-words', action='store_true')
    parser.add_argument('--manual-only', action='store_true')
    parser.add_argument('--gpu-batch', action='store_true')
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args(argv)
    if args.index_manifest:
        entries = json.loads(args.index_manifest.read_text())
        result = []
        valid_entries = []
        for item in entries:
            try:
                feature = extract_feature(Path(item['file']))
            except (ValueError, cv2.error):
                # One damaged source must not prevent the rest of the library
                # from being indexed. A later replacement can be retried.
                continue
            valid_entries.append(item)
            result.append({"assetId": item['assetId'], "blobId": item['blobId'],
                           "imageHash": item['imageHash'], "feature": feature})
            if item.get('userId'):
                result[-1]['userId'] = item['userId']
        for item in result:
            item['words'] = item['feature'].pop('words')
        args.output.write_text(json.dumps(result, separators=(',', ':')))
        return
    if not args.page:
        parser.error('--page is required')
    if args.manual_only and not args.segments:
        parser.error('--manual-only requires --segments')
    memory_key = str(args.page_cache) if args.page_cache else None
    memory_page = PAGE_MEMORY_CACHE.pop(memory_key, None) if args.candidates else None
    if memory_page is not None:
        started = time.perf_counter()
        page = memory_page['gray']
        original_size = memory_page['size']
        scale = memory_page['scale']
        page_color = memory_page['pageColor']
        regions = memory_page['regions']
        target_features = memory_page['features']
        mark('cacheMemory', started)
    elif args.candidates and args.page_cache and args.page_cache.exists():
        started = time.perf_counter()
        with np.load(args.page_cache, allow_pickle=False) as cached:
            page = cached['gray']
            original_size = tuple(int(v) for v in cached['size'])
            scale = float(cached['scale'][0])
            page_color = cached['page_color'].tolist()
            regions = json.loads(cached['regions'].tobytes().decode('utf8'))
            points = cached['points']
            descriptors = cached['descriptors']
            target_features = (points, descriptors if len(descriptors) else None)
        mark('cacheLoad', started)
    else:
        started = time.perf_counter()
        source_image = cv2.imread(str(args.page), cv2.IMREAD_UNCHANGED)
        page, original_size, scale = grayscale(args.page, image=source_image)
        color_page = (cv2.cvtColor(source_image, cv2.COLOR_GRAY2BGR)
                      if source_image.ndim == 2 else source_image[:, :, :3])
        sampled = cv2.resize(color_page, (128, 128), interpolation=cv2.INTER_AREA).reshape(-1,3)
        neutral = sampled[(sampled.mean(axis=1)>180)&
                          ((sampled.max(axis=1)-sampled.min(axis=1))<26)]
        page_color = np.median(neutral if len(neutral)>100 else sampled,
                               axis=0).astype(int)[::-1].tolist()
        started = mark('pageDecode', started)
        regions = segmented_regions(args.segments, args.page, original_size, color_page)
        if not args.manual_only:
            regions.extend(colour_tiles(args.page, color_page))
            started = mark('regions', started)
            detector = cv2.SIFT_create(nfeatures=5000, contrastThreshold=.015)
            target_features = detector.detectAndCompute(page, None)
            started = mark('pageSift', started)
        else:
            target_features = ([], None)
            started = mark('regions', started)
        if args.page_words and args.page_cache:
            keys, descriptors = target_features
            points = np.asarray([key.pt for key in keys], np.float32).reshape(-1, 2)
            np.savez(args.page_cache, gray=page, size=np.asarray(original_size),
                     scale=np.asarray([scale]), page_color=np.asarray(page_color),
                     regions=np.frombuffer(json.dumps(regions).encode('utf8'), np.uint8),
                     points=points,
                     descriptors=descriptors if descriptors is not None else np.empty((0,128),np.float32))
            if memory_key is not None:
                PAGE_MEMORY_CACHE[memory_key] = {'gray': page, 'size': original_size,
                    'scale': scale, 'pageColor': page_color, 'regions': regions,
                    'features': (points, descriptors)}
                PAGE_MEMORY_CACHE.move_to_end(memory_key)
                while len(PAGE_MEMORY_CACHE) > PAGE_MEMORY_LIMIT:
                    PAGE_MEMORY_CACHE.popitem(last=False)
            mark('cacheWrite', started)
    if args.page_words:
        if args.manual_only:
            manual = [{key: item[key] for key in
                       ('manualIndex', 'bbox', 'labMedian', 'ratio', 'words')}
                      for item in regions if 'manualIndex' in item]
            args.output.write_text(json.dumps({'words': [], 'pageColor': page_color,
                                               'regions': [], 'segmentRegionCount': 0,
                                               'manualRegions': manual,
                                               'width': original_size[0],
                                               'height': original_size[1],
                                               'timingMs': {**timing_ms,
                                                   'total': round((time.perf_counter()-phase_started)*1000)}}))
            return
        # Indexed materials have only three SimHash bands. The old fourth page
        # band could never match them and inflated the token join by a third.
        page_words = visual_words(target_features[1], limit=400, bands=3)
        # The database ranks distinct materials per proposed object. Dense
        # sheets need every intact FastSAM object, including small objects
        # proposed after the first 64; reserve twelve page tiles for fallback.
        segment_regions = shortlist_search_regions(regions, limit=180)
        tile_budget = min(12, 192-len(segment_regions))
        all_tiles = [item for item in regions if item.get('searchKind') == 'colorTile']
        tile_regions = [all_tiles[index] for index in np.linspace(
            0, len(all_tiles)-1, min(tile_budget, len(all_tiles)), dtype=int)] if all_tiles else []
        # Texture evidence may come from any FastSAM mask, even when its colour
        # summary did not fit into the 24-region database request. Otherwise
        # medium-sized stickers disappear from both retrieval paths entirely.
        page_words = merge_region_words(page_words, regions)
        timing_ms['total'] = round((time.perf_counter()-phase_started)*1000)
        args.output.write_text(json.dumps({"words": page_words,
                                           "pageColor": page_color,
                                           "regions": [{key: item[key] for key in ('bbox','labMedian','ratio','words') if key in item}
                                                       for item in segment_regions+tile_regions],
                                           "segmentRegionCount": len(segment_regions),
                                           "manualRegions": [{key: item[key] for key in
                                               ('manualIndex','bbox','labMedian','ratio','words')}
                                               for item in segment_regions if 'manualIndex' in item],
                                           "width": original_size[0], "height": original_size[1],
                                           "timingMs": timing_ms}))
        return
    if not args.candidates:
        parser.error('--candidates is required')
    if args.gpu_batch:
        from batched_gpu_matcher import BatchedGpuMatcher
        matcher = BatchedGpuMatcher()
    else:
        matcher = cv2.BFMatcher(cv2.NORM_L2)
    page_bgr = cv2.imread(str(args.page), cv2.IMREAD_COLOR)
    if page_bgr is not None and page_bgr.shape[:2] != page.shape[:2]:
        page_bgr = cv2.resize(page_bgr, (page.shape[1], page.shape[0]),
                              interpolation=cv2.INTER_AREA)
    candidates = json.loads(args.candidates.read_text())
    matches = []
    local_cache = {}
    started = time.perf_counter()
    ranked_regions = rank_segment_candidates(regions, candidates)
    started = mark('regionRank', started)
    prepared = []
    for item in candidates:
        if item['feature'].get('version') not in (3, 4):
            # During the database reindex, old rows may still rank. They are
            # never interpreted with the new compact SIFT decoder.
            continue
        source_features = unpack_feature(item['feature'])
        manual_regions = [region for region in ranked_regions
                          if region.get('manualIndex') in item.get('manualIndices', [])]
        # The database knows which proposal supplied this material's strongest
        # local token evidence. Try that exact box before colour-only ranking;
        # lighting can move the correct pale card below five similar colours.
        retrieval_box = item.get('retrievalBox')
        hinted_regions = [region for region in ranked_regions
                          if retrieval_box is not None and region.get('bbox') == retrieval_box
                          and region.get('searchKind') != 'colorTile'
                          and region not in manual_regions]
        automatic_regions = [region for region in ranked_regions
                             if region not in manual_regions and region not in hinted_regions]
        prepared.append((item, source_features, manual_regions, hinted_regions,
                         automatic_regions))
    if args.gpu_batch:
        # Plan every candidate/window pair before running geometry so each
        # photographed crop and all its material descriptors reach CUDA once.
        requests = []
        detector = cv2.SIFT_create(nfeatures=850, contrastThreshold=.006)
        crop_threads = int(os.environ.get('SHIYE_GPU_CROP_THREADS', '8'))
        if not 1 <= crop_threads <= 8:
            raise ValueError('SIFT crop thread count must be between 1 and 8')
        region_plan = []
        for item, _, manual_regions, hinted_regions, automatic_regions in prepared:
            for selection, force in ((manual_regions, True), (hinted_regions, True),
                                     (automatic_regions, False)):
                region_plan.extend(region for _, region in ranked_match_regions(
                    selection, item['assetId'], force))
        if crop_threads > 1:
            unique_regions = {}
            for region in region_plan:
                region_data = region_crop(page, region, scale)
                if region_data is not None:
                    unique_regions[region_data[1]] = region
            def extract_region(region):
                local_detector = cv2.SIFT_create(nfeatures=850, contrastThreshold=.006)
                return cached_region_target(page, region, local_cache, scale, local_detector)
            with ThreadPoolExecutor(max_workers=crop_threads) as executor:
                list(executor.map(extract_region, unique_regions.values()))
        for item, source_features, manual_regions, hinted_regions, automatic_regions in prepared:
            source = source_features[1]
            if len(source) < 4:
                continue
            if target_features[1] is not None and len(target_features[1]) >= 4:
                requests.append((source, target_features[1]))
            for selection, force in ((manual_regions, True), (hinted_regions, True),
                                     (automatic_regions, False)):
                for _, region in ranked_match_regions(selection, item['assetId'], force):
                    result_target = cached_region_target(page, region, local_cache,
                                                         scale, detector)
                    if result_target is not None:
                        requests.append((source, result_target[1][1]))
        started = mark('cropSift', started)
        matcher.prefetch(requests)
        started = mark('gpuBatchMatch', started)
        timing_ms['gpuPairs'] = matcher.stats['pairs']
        timing_ms['gpuTargets'] = matcher.stats['targets']
        timing_ms['gpuQueries'] = matcher.stats['queries']
    for item, source_features, manual_regions, hinted_regions, automatic_regions in prepared:
        results = []
        result = match_one(item['feature'], page, target_features, matcher,
                           source_features=source_features)
        if result:
            results.append(result)
        if manual_regions:
            results.extend(match_instances_in_regions(item['feature'], page, manual_regions,
                           item['assetId'], matcher, local_cache, scale=scale, force=True,
                           source_features=source_features))
        if hinted_regions:
            results.extend(match_instances_in_regions(item['feature'], page, hinted_regions,
                           item['assetId'], matcher, local_cache, scale=scale, force=True,
                           source_features=source_features))
        if automatic_regions:
            results.extend(match_instances_in_regions(item['feature'], page, automatic_regions,
                           item['assetId'], matcher, local_cache, scale=scale,
                           source_features=source_features))
        for result in distinct_locations(results):
            if page_bgr is not None:
                distance = located_color_distance(item['feature'], page_bgr, result['polygon'])
                if distance is not None:
                    result['colorDistance'] = distance
                    result['colorMismatch'] = distance >= 45
                    if result['colorMismatch']:
                        result['suggested'] = False
            result['assetId'] = item['assetId']
            result['polygon'] = [[round(x / scale, 1), round(y / scale, 1)]
                                 for x, y in result['polygon']]
            matches.append(result)
    started = mark('candidateMatch', started)
    matches.sort(key=lambda item: item['score'], reverse=True)
    manual_masks = [{'manualIndex': region['manualIndex'],
                     'bbox': region['bbox'], 'maskContours': region['maskContours']}
                    for region in regions if 'manualIndex' in region]
    for match in matches:
        xs = [point[0] for point in match['polygon']]
        ys = [point[1] for point in match['polygon']]
        box = (min(xs), min(ys), max(xs), max(ys))
        best = None
        for region in regions:
            if not region.get('maskContours'):
                continue
            rx0, ry0, rx1, ry1 = region['bbox']
            shared = max(0, min(box[2], rx1)-max(box[0], rx0))*\
                     max(0, min(box[3], ry1)-max(box[1], ry0))
            match_area = (box[2]-box[0])*(box[3]-box[1])
            region_area = (rx1-rx0)*(ry1-ry0)
            size_ratio = min(match_area, region_area)/max(1, max(match_area, region_area))
            ratio = shared/max(1, min(match_area, region_area))
            if ratio >= .65 and size_ratio >= .45 and (best is None or ratio > best[0]):
                best = (ratio, region)
        if best:
            match['maskContours'] = best[1]['maskContours']
    mark('attachMasks', started)
    timing_ms['total'] = round((time.perf_counter()-phase_started)*1000)
    args.output.write_text(json.dumps({"version": 1, "width": original_size[0],
                                       "height": original_size[1], "matches": matches,
                                       "pageColor": page_color,
                                       "regions": public_match_regions(ranked_regions),
                                       "manualMasks": manual_masks,
                                       "timingMs": timing_ms},
                                      ensure_ascii=False))


def serve():
    # One process keeps OpenCV, NumPy and CUDA loaded across page preparation,
    # database lookup and geometry verification. Requests are intentionally
    # serialized: the worker already limits jobs and this bounds GPU memory.
    if os.environ.get('SHIYE_MATCH_GPU_BATCH') == '1':
        try:
            from batched_gpu_matcher import BatchedGpuMatcher
            BatchedGpuMatcher()
            import torch
            with torch.inference_mode():
                warm = torch.zeros((32, 128), device='cuda')
                (warm @ warm.T).sum().item()
        except Exception as error:
            print('GPU warmup unavailable:', error, file=sys.stderr, flush=True)
    print(json.dumps({'ready': True}), flush=True)
    for line in sys.stdin:
        request = None
        try:
            request = json.loads(line)
            main(request['args'])
            response = {'id': request['id'], 'ok': True}
        except Exception as error:
            response = {'id': request.get('id') if isinstance(request, dict) else None,
                        'ok': False, 'error': str(error)}
        print(json.dumps(response, separators=(',', ':')), flush=True)


if __name__ == '__main__':
    if sys.argv[1:] == ['--serve']:
        serve()
    else:
        main()
