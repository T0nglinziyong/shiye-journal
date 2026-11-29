"""Match a finished journal photograph against the owner's material library.

Input: PNG page, JSON array [{id, file}] and output path. This produces
proposals only. Inventory is changed exclusively after user confirmation.
"""
import argparse
import json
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


def match_one(source, target, detector, matcher, target_features):
    source_features = detector.detectAndCompute(source, None)
    keys_a, descriptors_a = source_features
    keys_b, descriptors_b = target_features
    if descriptors_a is None or descriptors_b is None or len(descriptors_a) < 4:
        return None
    pairs = matcher.knnMatch(descriptors_a, descriptors_b, k=2)
    good = [first for pair in pairs if len(pair) == 2 for first, second in [pair]
            if first.distance < .72 * second.distance]
    if len(good) < 5:
        return None
    points_a = np.float32([keys_a[p.queryIdx].pt for p in good]).reshape(-1, 1, 2)
    points_b = np.float32([keys_b[p.trainIdx].pt for p in good]).reshape(-1, 1, 2)
    matrix, mask = cv2.findHomography(points_a, points_b, cv2.RANSAC, 5,
                                     maxIters=3000, confidence=.995)
    if matrix is None or mask is None:
        return None
    keep = mask.ravel().astype(bool)
    count = int(keep.sum())
    ratio = count / len(good)
    if count < 5 or ratio < .4:
        return None
    spread = np.ptp(points_a[keep, 0, :], axis=0)
    coverage = float(spread[0] * spread[1] / (source.shape[1] * source.shape[0]))
    if coverage < .015:
        return None
    corners = np.float32([[0, 0], [source.shape[1], 0],
                          [source.shape[1], source.shape[0]], [0, source.shape[0]]])
    quad = cv2.perspectiveTransform(corners[None, :, :], matrix)[0]
    area = abs(float(cv2.contourArea(quad)))
    page_area = target.shape[0] * target.shape[1]
    if not np.isfinite(quad).all() or area < 80 or area > .85 * page_area:
        return None
    if not cv2.isContourConvex(np.int32(quad.reshape(-1, 1, 2))):
        return None
    score = round(count * ratio * min(1, coverage / .12), 2)
    if score < 3:
        return None
    return {"score": score, "inliers": count, "inlierRatio": round(ratio, 3),
            "sourceCoverage": round(coverage, 3),
            "polygon": np.round(quad, 1).tolist(),
            "suggested": count >= 9 and score >= 8 and coverage >= .04}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--page", type=Path, required=True)
    parser.add_argument("--candidates", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    page, original_size, scale = grayscale(args.page)
    detector = cv2.SIFT_create(nfeatures=5000, contrastThreshold=.015)
    matcher = cv2.BFMatcher(cv2.NORM_L2)
    target_features = detector.detectAndCompute(page, None)
    candidates = json.loads(args.candidates.read_text())
    matches = []
    for item in candidates:
        source, _, _ = grayscale(Path(item["file"]), 850)
        result = match_one(source, page, detector, matcher, target_features)
        if result:
            result["assetId"] = item["id"]
            result["polygon"] = [[round(x / scale, 1), round(y / scale, 1)]
                                 for x, y in result["polygon"]]
            matches.append(result)
    matches.sort(key=lambda item: item["score"], reverse=True)
    args.output.write_text(json.dumps({"version": 1, "width": original_size[0],
                                       "height": original_size[1], "matches": matches},
                                      ensure_ascii=False))


if __name__ == "__main__":
    main()
