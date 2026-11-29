"""Reusable SIFT index and geometric verification for physical journal pages.

Indexing reads each material image once. A CloudBase GIN lookup ranks compact
visual words; only returned feature records reach this verifier. No material
image is downloaded during ordinary matching.
"""
import argparse
import base64
import json
import zlib
from pathlib import Path

import cv2
import numpy as np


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


def visual_words(descriptors, limit=1200):
    if descriptors is None or len(descriptors) == 0:
        return []
    # Four stable 14-bit SimHash bands. Fixed seed makes imported material and
    # later page features comparable without a trained vocabulary/model.
    rng = np.random.default_rng(20261129)
    projections = rng.standard_normal((4, 14, 128), dtype=np.float32)
    sample = descriptors[:limit].astype(np.float32)
    sample /= np.maximum(np.linalg.norm(sample, axis=1, keepdims=True), 1)
    words = set()
    for band in range(4):
        signs = (sample @ projections[band].T) > 0
        packed = signs @ (1 << np.arange(14, dtype=np.int32))
        words.update((band * 16384 + packed).tolist())
    return sorted(words)


def extract_feature(path, max_features=350):
    gray, original, scale = grayscale(path, 850)
    detector = cv2.SIFT_create(nfeatures=max_features, contrastThreshold=.015)
    keys, descriptors = detector.detectAndCompute(gray, None)
    if descriptors is None:
        keys, descriptors = [], np.empty((0, 128), np.uint8)
    descriptors = np.uint8(np.clip(np.rint(descriptors), 0, 255))
    points = np.asarray([key.pt for key in keys], dtype=np.float32).reshape(-1, 2)
    packed = base64.b64encode(zlib.compress(descriptors.tobytes(), 6)).decode('ascii')
    return {"version": 2, "width": gray.shape[1], "height": gray.shape[0],
            "points": np.round(points, 2).tolist(), "descriptors": packed,
            "words": visual_words(descriptors)}


def unpack_feature(feature):
    if feature.get('version') != 2:
        raise ValueError('Unsupported feature version')
    points = np.asarray(feature['points'], dtype=np.float32).reshape(-1, 2)
    decoder = zlib.decompressobj()
    raw = decoder.decompress(base64.b64decode(feature['descriptors']), 100000)
    if decoder.unconsumed_tail or not decoder.eof:
        raise ValueError('Feature payload too large or incomplete')
    descriptors = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 128).astype(np.float32)
    if len(points) != len(descriptors) or len(points) > 500:
        raise ValueError('Feature row size mismatch')
    return points, descriptors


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
    points_b = np.asarray([key.pt for key in keys_b], dtype=np.float32)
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
    parser.add_argument('--page-words', action='store_true')
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    if args.index_manifest:
        entries = json.loads(args.index_manifest.read_text())
        result = []
        for item in entries:
            try:
                feature = extract_feature(Path(item['file']))
            except (ValueError, cv2.error):
                # One damaged source must not prevent the rest of the library
                # from being indexed. A later replacement can be retried.
                continue
            result.append({"assetId": item['assetId'], "blobId": item['blobId'],
                           "imageHash": item['imageHash'], "feature": feature})
        for item in result:
            item['words'] = item['feature'].pop('words')
        args.output.write_text(json.dumps(result, separators=(',', ':')))
        return
    if not args.page:
        parser.error('--page is required')
    page, original_size, scale = grayscale(args.page)
    detector = cv2.SIFT_create(nfeatures=5000, contrastThreshold=.015)
    target_features = detector.detectAndCompute(page, None)
    if args.page_words:
        args.output.write_text(json.dumps({"words": visual_words(target_features[1]),
                                           "width": original_size[0], "height": original_size[1]}))
        return
    if not args.candidates:
        parser.error('--candidates is required')
    matcher = cv2.BFMatcher(cv2.NORM_L2)
    candidates = json.loads(args.candidates.read_text())
    matches = []
    for item in candidates:
        result = match_one(item['feature'], page, target_features, matcher)
        if result:
            result['assetId'] = item['assetId']
            result['polygon'] = [[round(x / scale, 1), round(y / scale, 1)]
                                 for x, y in result['polygon']]
            matches.append(result)
    matches.sort(key=lambda item: item['score'], reverse=True)
    args.output.write_text(json.dumps({"version": 1, "width": original_size[0],
                                       "height": original_size[1], "matches": matches},
                                      ensure_ascii=False))


if __name__ == '__main__':
    main()
