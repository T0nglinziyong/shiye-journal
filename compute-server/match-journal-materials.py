"""Reusable SIFT index and geometric verification for physical journal pages.

Indexing reads each material image once. A CloudBase GIN lookup ranks compact
visual words; only returned feature records reach this verifier. No material
image is downloaded during ordinary matching.
"""
import argparse
import base64
import json
import os
import zlib
from pathlib import Path

import cv2
import numpy as np

# The median source among the larger real-material sample is about 129 KiB;
# a shared 64 KiB ceiling is roughly half of that, regardless of source codec.
MAX_FEATURE_POINTS = 500
MAX_INDEX_BYTES = 64 * 1024
IMAGE_EMBEDDING_MODEL_KEY = 'dinov2-vits14-384-v1'


def image_appearance(rgb):
    """Compact Lab color distribution and four coarse texture measurements."""
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB)
    histogram = []
    for channel in cv2.split(lab):
        counts = cv2.calcHist([channel], [0], None, [8], [0, 256]).flatten()
        histogram.extend(np.round(counts / max(1, counts.sum()), 6).tolist())
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    edges = cv2.Canny(gray, 80, 160)
    texture = [float(np.std(gray) / 128), float(np.mean(edges > 0)),
               float(np.mean(np.abs(cv2.Laplacian(gray, cv2.CV_32F))) / 128),
               float(np.std(cv2.GaussianBlur(gray, (9, 9), 0)) / 128)]
    return {"labHistogram": histogram,
            "texture": [round(min(1, max(0, value)), 6) for value in texture]}


def image_embeddings(entries):
    """Encode a material batch on the GPU without downloading model code or weights."""
    root = os.environ.get('SHIYE_DINOV2_ROOT')
    weights = os.environ.get('SHIYE_DINOV2_WEIGHTS')
    if not root or not weights:
        return None
    import torch
    if not torch.cuda.is_available():
        raise RuntimeError('DINOv2 image indexing requires the configured CUDA GPU')
    model = torch.hub.load(root, 'dinov2_vits14', source='local', pretrained=False)
    state = torch.load(weights, map_location='cpu', weights_only=True)
    model.load_state_dict(state.get('state_dict', state), strict=True)
    model = model.cuda().eval()
    means = torch.tensor([.485, .456, .406], device='cuda').view(1, 3, 1, 1)
    stds = torch.tensor([.229, .224, .225], device='cuda').view(1, 3, 1, 1)
    vectors = []
    appearances = []
    for offset in range(0, len(entries), 16):
        batch = []
        for item in entries[offset:offset + 16]:
            image = cv2.imread(str(item['file']), cv2.IMREAD_UNCHANGED)
            if image is None:
                raise ValueError('Image could not be decoded for embedding')
            if image.ndim == 2:
                rgb = cv2.cvtColor(image, cv2.COLOR_GRAY2RGB)
            elif image.shape[2] == 4:
                alpha = image[:, :, 3:4].astype(np.float32) / 255
                bgr = np.uint8(np.clip(image[:, :, :3] * alpha + 255 * (1 - alpha), 0, 255))
                rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            else:
                rgb = cv2.cvtColor(image[:, :, :3], cv2.COLOR_BGR2RGB)
            height, width = rgb.shape[:2]
            scale = 224 / max(height, width)
            resized = cv2.resize(rgb, (max(1, round(width * scale)),
                                       max(1, round(height * scale))), interpolation=cv2.INTER_AREA)
            canvas = np.full((224, 224, 3), 255, dtype=np.uint8)
            top = (224 - resized.shape[0]) // 2
            left = (224 - resized.shape[1]) // 2
            canvas[top:top + resized.shape[0], left:left + resized.shape[1]] = resized
            appearances.append(image_appearance(resized))
            batch.append(torch.from_numpy(canvas).permute(2, 0, 1))
        tensor = torch.stack(batch).to('cuda', non_blocking=True).float().div_(255)
        tensor = (tensor - means) / stds
        with torch.inference_mode(), torch.autocast(device_type='cuda', dtype=torch.float16):
            output = model(tensor)
            output = torch.nn.functional.normalize(output.float(), dim=-1)
        if output.ndim != 2 or output.shape[1] != 384:
            raise RuntimeError('DINOv2 output dimension is not 384')
        vectors.extend([[round(float(value), 7) for value in row] for row in output.cpu()])
    return list(zip(vectors, appearances))


def grayscale(path, longest=1800):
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
    rng = np.random.default_rng(20261129)
    projections = rng.standard_normal((4, 14, 128), dtype=np.float32)
    sample = descriptors[:limit].astype(np.float32)
    sample /= np.maximum(np.linalg.norm(sample, axis=1, keepdims=True), 1)
    words = set()
    for band in range(bands):
        signs = (sample @ projections[band].T) > 0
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


def segmented_regions(path, page_path, expected_size):
    if not path:
        return []
    manifest = json.loads(path.read_text())
    width, height = expected_size
    if (manifest.get('version') != 2 or manifest.get('width') != width or
            manifest.get('height') != height or len(manifest.get('objects', [])) > 250):
        raise ValueError('Segmentation does not share the corrected page')
    page = cv2.imread(str(page_path), cv2.IMREAD_COLOR)
    lab = cv2.cvtColor(page, cv2.COLOR_BGR2LAB)
    gray = cv2.cvtColor(page, cv2.COLOR_BGR2GRAY)
    detector = cv2.SIFT_create(nfeatures=350, contrastThreshold=.015)
    regions = []
    for item in manifest['objects']:
        box = item.get('bbox_xyxy', [])
        if len(box) != 4 or not all(isinstance(v, int) for v in box):
            continue
        x0, y0, x1, y1 = box
        if not (0 <= x0 < x1 <= width and 0 <= y0 < y1 <= height):
            continue
        if not (.001 < item.get('area', 0) / (width * height) < .55):
            continue
        shape = (y1-y0, x1-x0)
        raw = base64.b64decode(item.get('maskBits', ''))
        if len(raw) != (shape[0]*shape[1]+7)//8:
            continue
        mask = np.unpackbits(np.frombuffer(raw, np.uint8), bitorder='little')[:shape[0]*shape[1]].reshape(shape).astype(bool)
        if not mask.any():
            continue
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
        _, descriptors = detector.detectAndCompute(crop, None)
        regions.append({'bbox': box, 'labMedian': median, 'rgbMedian': rgb,
                        'regularShape': 'circle' if circle else None,
                        'ratio': (x1-x0)/(y1-y0),
                        'words': visual_words(descriptors, limit=96)})
    regions.sort(key=lambda item: (item['bbox'][2]-item['bbox'][0])*
                 (item['bbox'][3]-item['bbox'][1]), reverse=True)
    return regions


def colour_tiles(page_path):
    """Coarse colour evidence for paper hidden by handwriting or stickers.

    A tile is retrieval evidence only. It is never treated as a located item,
    and region-local SIFT must not spend time scanning it again.
    """
    image = cv2.imread(str(page_path), cv2.IMREAD_COLOR)
    lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
    height, width = lab.shape[:2]
    tiles = []
    for row in range(3):
        for col in range(4):
            box = [col*width//4,row*height//3,(col+1)*width//4,(row+1)*height//3]
            x0,y0,x1,y1 = box
            pixels = lab[y0:y1,x0:x1].reshape(-1,3)
            median = np.median(pixels,axis=0).astype(int).tolist()
            if median[0] < 150:
                continue
            tiles.append({'bbox':box,'labMedian':median,'ratio':(x1-x0)/(y1-y0),
                          'searchKind':'colorTile'})
    return tiles


def rank_segment_candidates(regions, candidates):
    for region in regions:
        ranked = []
        for item in candidates:
            feature = item['feature']
            summary = feature.get('summary') or {}
            color = summary.get('labMedian')
            if not isinstance(color, list) or len(color) != 3:
                continue
            distance = sum(((a-b)/limit)**2 for a,b,limit in zip(region['labMedian'],color,(18,14,14)))**.5
            ratio = feature.get('width', 1)/max(1,feature.get('height', 1))
            shape_penalty = min(1.5, abs(np.log(max(.01, region['ratio']/ratio))))
            score = round(1/(1+distance+shape_penalty*.5), 3)
            ranked.append({'assetId': item['assetId'], 'score': score})
        region['candidates'] = sorted(ranked, key=lambda row: -row['score'])[:5]
        region.pop('words', None)
    return regions


def match_in_regions(feature, page, regions, asset_id, matcher, cache=None):
    """Retry a missed material on a few segmented regions, not on erased text.

    Full-page SIFT has a fixed feature budget. Handwriting and dense cards can
    consume that budget, while a small printed label contributes too few page
    keypoints. A region-local pass restores those points without losing the
    printed lettering on the material itself. The same homography checks apply.
    """
    detector = cv2.SIFT_create(nfeatures=850, contrastThreshold=.012)
    cache = cache if cache is not None else {}
    trials = []
    for region in regions:
        if region.get('searchKind') == 'colorTile':
            continue
        if not any(row['assetId'] == asset_id and row['score'] >= .4
                   for row in region.get('candidates', [])[:5]):
            continue
        x0, y0, x1, y1 = region['bbox']
        margin = max(8, round(max(x1-x0, y1-y0) * .1))
        left, top = max(0, x0-margin), max(0, y0-margin)
        right, bottom = min(page.shape[1], x1+margin), min(page.shape[0], y1+margin)
        crop = page[top:bottom, left:right]
        if crop.shape[0] < 35 or crop.shape[1] < 35:
            continue
        key = (left, top, right, bottom)
        if key not in cache:
            cache[key] = detector.detectAndCompute(crop, None)
        result = match_one(feature, crop, cache[key], matcher)
        if not result:
            continue
        result['polygon'] = [[x+left, y+top] for x, y in result['polygon']]
        trials.append(result)
    return max(trials, key=lambda item: item['score']) if trials else None


def match_one(feature, page, target_features, matcher):
    points_a, descriptors_a = unpack_feature(feature)
    keys_b, descriptors_b = target_features
    if len(descriptors_a) < 4 or descriptors_b is None or len(descriptors_b) < 4:
        return None
    pairs = matcher.knnMatch(descriptors_a, descriptors_b, k=2)
    good = [first for pair in pairs if len(pair) == 2 for first, second in [pair]
            if first.distance < .72 * second.distance]
    if len(good) < 5:
        return None
    points_b = keys_b if isinstance(keys_b, np.ndarray) else np.asarray([key.pt for key in keys_b], dtype=np.float32)
    matched_a = np.float32([points_a[p.queryIdx] for p in good]).reshape(-1, 1, 2)
    matched_b = np.float32([points_b[p.trainIdx] for p in good]).reshape(-1, 1, 2)
    matrix, mask = cv2.findHomography(matched_a, matched_b, cv2.RANSAC, 5,
                                     maxIters=3000, confidence=.995)
    if matrix is None or mask is None:
        return None
    keep = mask.ravel().astype(bool)
    count = int(keep.sum())
    ratio = count / len(good)
    if count < 5:
        return None
    spread = np.ptp(matched_a[keep, 0, :], axis=0)
    coverage = float(spread[0] * spread[1] / (feature['width'] * feature['height']))
    if coverage < .015:
        return None
    # Faint repeated motifs produce ambiguous descriptors even when many
    # independent points agree on a broad, consistent paper transform.
    unique_points = len({tuple(np.rint(point).astype(int))
                         for point in matched_a[keep, 0, :]})
    broad_consensus = (count >= 12 and unique_points >= 10 and ratio >= .3
                       and coverage >= .2)
    if ratio < .4 and not broad_consensus:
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
    if score < 3:
        return None
    return {"score": score, "inliers": count, "inlierRatio": round(ratio, 3),
            "sourceCoverage": round(coverage, 3),
            "polygon": np.round(quad, 1).tolist(),
            "suggested": (count >= 9 and score >= 8 and coverage >= .04)
                         or broad_consensus}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--page', type=Path)
    parser.add_argument('--candidates', type=Path)
    parser.add_argument('--index-manifest', type=Path)
    parser.add_argument('--skip-image-embedding', action='store_true')
    parser.add_argument('--segments', type=Path)
    parser.add_argument('--page-cache', type=Path)
    parser.add_argument('--page-words', action='store_true')
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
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
        embeddings = None if args.skip_image_embedding or not valid_entries else image_embeddings(valid_entries)
        if embeddings is not None:
            for item, (vector, appearance) in zip(result, embeddings):
                item.update(imageEmbedding=vector, imageAppearance=appearance,
                            imageEmbeddingModelKey=IMAGE_EMBEDDING_MODEL_KEY)
        for item in result:
            item['words'] = item['feature'].pop('words')
        args.output.write_text(json.dumps(result, separators=(',', ':')))
        return
    if not args.page:
        parser.error('--page is required')
    if args.candidates and args.page_cache and args.page_cache.exists():
        with np.load(args.page_cache, allow_pickle=False) as cached:
            page = cached['gray']
            original_size = tuple(int(v) for v in cached['size'])
            scale = float(cached['scale'][0])
            page_color = cached['page_color'].tolist()
            regions = json.loads(cached['regions'].tobytes().decode('utf8'))
            points = cached['points']
            descriptors = cached['descriptors']
            target_features = (points, descriptors if len(descriptors) else None)
    else:
        page, original_size, scale = grayscale(args.page)
        color_page = cv2.imread(str(args.page), cv2.IMREAD_COLOR)
        sampled = cv2.resize(color_page, (128, 128), interpolation=cv2.INTER_AREA).reshape(-1,3)
        neutral = sampled[(sampled.mean(axis=1)>180)&
                          ((sampled.max(axis=1)-sampled.min(axis=1))<26)]
        page_color = np.median(neutral if len(neutral)>100 else sampled,
                               axis=0).astype(int)[::-1].tolist()
        regions = segmented_regions(args.segments, args.page, original_size)
        regions.extend(colour_tiles(args.page))
        detector = cv2.SIFT_create(nfeatures=5000, contrastThreshold=.015)
        target_features = detector.detectAndCompute(page, None)
        if args.page_words and args.page_cache:
            keys, descriptors = target_features
            points = np.asarray([key.pt for key in keys], np.float32).reshape(-1, 2)
            np.savez(args.page_cache, gray=page, size=np.asarray(original_size),
                     scale=np.asarray([scale]), page_color=np.asarray(page_color),
                     regions=np.frombuffer(json.dumps(regions).encode('utf8'), np.uint8),
                     points=points,
                     descriptors=descriptors if descriptors is not None else np.empty((0,128),np.float32))
    if args.page_words:
        page_words = visual_words(target_features[1])
        if regions:
            # Region words remove neighbouring handwriting/background while
            # retaining a single bounded database lookup for the whole page.
            page_words = sorted(set(page_words).union(*[set(item.get('words', [])) for item in regions]))[:6000]
        segment_regions = [item for item in regions if item.get('searchKind') != 'colorTile'][:12]
        tile_regions = [item for item in regions if item.get('searchKind') == 'colorTile'][:12]
        args.output.write_text(json.dumps({"words": page_words,
                                           "pageColor": page_color,
                                           "regions": [{key: item[key] for key in ('bbox','labMedian','ratio')}
                                                       for item in segment_regions+tile_regions],
                                           "segmentRegionCount": len(segment_regions),
                                           "width": original_size[0], "height": original_size[1]}))
        return
    if not args.candidates:
        parser.error('--candidates is required')
    matcher = cv2.BFMatcher(cv2.NORM_L2)
    candidates = json.loads(args.candidates.read_text())
    matches = []
    local_cache = {}
    ranked_regions = rank_segment_candidates(regions, candidates)
    for item in candidates:
        if item['feature'].get('version') not in (3, 4):
            # During the database reindex, old rows may still rank. They are
            # never interpreted with the new compact SIFT decoder.
            continue
        result = match_one(item['feature'], page, target_features, matcher)
        if not result and ranked_regions:
            result = match_in_regions(item['feature'], page, ranked_regions,
                                      item['assetId'], matcher, local_cache)
        if result:
            result['assetId'] = item['assetId']
            result['polygon'] = [[round(x / scale, 1), round(y / scale, 1)]
                                 for x, y in result['polygon']]
            matches.append(result)
    matches.sort(key=lambda item: item['score'], reverse=True)
    args.output.write_text(json.dumps({"version": 1, "width": original_size[0],
                                       "height": original_size[1], "matches": matches,
                                       "pageColor": page_color,
                                       "regions": ranked_regions},
                                      ensure_ascii=False))


if __name__ == '__main__':
    main()
