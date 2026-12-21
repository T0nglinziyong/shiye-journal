"""Offline second-level preview for one explicitly selected, immutable coarse mask.

This module is not called by the automatic worker. It returns a separate set
of suggestions, never a replacement page, and accepts no child as a parent.
"""
import base64
import zlib

import cv2
import numpy as np

from mask_alpha import decode_mask_binary, remove_isolated_noise, soft_mask_alpha
from whole_detector import decode


def _alpha(value, shape):
    expected = int(np.prod(shape))
    stream = zlib.decompressobj()
    raw = stream.decompress(base64.b64decode(value, validate=True), expected + 1)
    if not stream.eof or len(raw) != expected:
        raise ValueError("底纸蒙版尺寸不匹配")
    return np.frombuffer(raw, dtype=np.uint8).reshape(shape)


def crop_parent(image, coarse, index, smart=True):
    h, w = image.shape[:2]
    if (coarse.get('version') != 2 or coarse.get('width') != w or coarse.get('height') != h
            or not 0 <= index < len(coarse['objects'])):
        raise ValueError("请在当前矫正图中选择一张底纸")
    parent = coarse['objects'][index]
    x, y, r, b = parent['bbox_xyxy']
    if not (0 <= x < r <= w and 0 <= y < b <= h):
        raise ValueError("底纸超出原图边界")
    shape = (b-y, r-x)
    if 'maskAlphaZlib' in parent:
        alpha = _alpha(parent['maskAlphaZlib'], shape)
    else:
        alpha = decode_mask_binary(parent, *shape).astype(np.uint8) * 255
    if smart and 'contourDelta' in parent:
        alpha = alpha ^ _alpha(parent['contourDelta'], shape)
    frame = image[y:b, x:r].copy()
    frame[alpha < 128] = 230
    return frame, alpha, (x, y)


def select_children(masks, scores, alpha, offset):
    """Prefer an intact piece to nested print details of similar confidence."""
    h, w = alpha.shape
    inside = alpha >= 128
    candidates = []
    for mask, score in zip(masks, scores, strict=True):
        if not np.isfinite(score) or score < .70:
            continue
        clipped = remove_isolated_noise((mask > 0) & inside)
        area = int(clipped.sum())
        if max(20, .003*w*h) <= area <= .85*w*h:
            candidates.append((score * area**.35, clipped, area))
    taken = np.zeros_like(inside)
    children, accepted = [], []
    for _, mask, area in sorted(candidates, key=lambda row: -row[0]):
        if any(np.count_nonzero(mask & prev) > .5 * min(area, size) for prev, size in accepted):
            continue
        binary = mask & ~taken
        if np.count_nonzero(binary) < max(20, area*.5):
            continue
        x, y, cw, ch = cv2.boundingRect(binary.view(np.uint8))
        roi = np.s_[y:y+ch, x:x+cw]
        # Clip after feathering too. No child should bleed through a hole or
        # overlap any previously accepted child, even by a translucent pixel.
        soft = np.minimum(soft_mask_alpha(binary[roi]), alpha[roi])
        soft[~inside[roi] | taken[roi]] = 0
        taken[roi] |= soft > 0
        accepted.append((mask, area))
        left, top = x+offset[0], y+offset[1]
        children.append(dict(bbox_xyxy=[left, top, left+cw, top+ch],
                             area=int(binary.sum()),
                             maskAlphaZlib=base64.b64encode(zlib.compress(soft.tobytes(), 3)).decode()))
    return children if len(children) >= 2 else []


def contrast_prompts(frame, alpha):
    # When FastSAM only proposes individual wings or printed details, give SAM2
    # a second chance with a box around the surrounding ink. Never output ink
    # components as final masks, or let pixels outside the backing set the level.
    ink = frame.min(axis=2)
    visible = alpha >= 128
    level, _ = cv2.threshold(ink[visible], 0, 255, cv2.THRESH_BINARY_INV | cv2.THRESH_OTSU)
    binary = ((ink <= level) & visible).astype('uint8')
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    binary = cv2.morphologyEx(binary, cv2.MORPH_CLOSE, kernel)
    # An enclosing printed border can surround a whole sheet of independent
    # stickers. Keep inner connected components even if the border is closed.
    stats = cv2.connectedComponentsWithStats(binary, connectivity=8)[2][1:]
    rows = []
    for x, y, w, h, count in sorted(stats, key=lambda r: -r[4]):
        if count < .002 * ink.size or len(rows) >= 40:
            break
        if w*h < .85 * ink.size:
            rows.append((x, y, x+w, y+h, 1.))
    return np.asarray(rows, dtype=np.float32).reshape(-1, 5)


def preview(image, coarse, index, detector, predictor, *, smart=True, device='cuda'):
    """RGB input, borrowed FastSAM detector and SAM2 predictor, page coordinates."""
    import torch

    frame, alpha, offset = crop_parent(image, coarse, index, smart)
    h, w = alpha.shape
    result = dict(parentIndex=index, children=[])
    if not np.any(alpha >= 128) or min(h, w) < 32:
        return result
    pad = max(3, round(.04*max(h, w)))
    padded = cv2.copyMakeBorder(frame, pad, pad, pad, pad, cv2.BORDER_CONSTANT, value=(230,)*3)
    with torch.inference_mode(), torch.autocast('cuda', enabled=False):
        boxes = detector.predict(cv2.cvtColor(padded, cv2.COLOR_RGB2BGR), imgsz=640, conf=.08,
                                 iou=.6, max_det=80, device=device, verbose=False,
                                 quantize=16 if device == 'cuda' else None)[0].boxes
        prompts = boxes.data[:, :5].cpu().float().numpy().copy()
    prompts[:, :4] = np.clip(prompts[:, :4]-pad, 0, [w, h, w, h])
    area = (prompts[:, 2:4]-prompts[:, :2]).prod(1)
    prompts = prompts[(area > 25) & (area < .90*w*h)]
    prompts = np.vstack((prompts, contrast_prompts(frame, alpha)))
    if len(prompts):
        with torch.inference_mode(), torch.autocast('cuda', dtype=torch.bfloat16, enabled=device == 'cuda'):
            try:
                predictor.set_image(frame)
                masks, scores = decode(predictor, prompts, (h, w))
            finally:
                predictor.reset_predictor()
        result['children'] = select_children(masks, scores, alpha, offset)
    return result


def main():
    """Run locally for one user-designated backing. Never overwrite an input."""
    import argparse
    import json
    import os
    import sys
    from pathlib import Path

    parser = argparse.ArgumentParser(description="对已选底纸生成独立子素材预览")
    parser.add_argument('--sam-root', required=True, type=Path)
    parser.add_argument('--image', required=True, type=Path)
    parser.add_argument('--coarse', required=True, type=Path)
    parser.add_argument('--backing', required=True, type=int, help="已确认底纸在粗分割结果中的编号，从 0 开始")
    parser.add_argument('--raw', action='store_true', help="采用原始粗轮廓")
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    sys.path.insert(0, str(args.sam_root.resolve()))
    import torch
    from ultralytics import YOLO
    from sam2.build_sam import build_sam2
    from sam2.sam2_image_predictor import SAM2ImagePredictor

    image = cv2.cvtColor(cv2.imread(str(args.image)), cv2.COLOR_BGR2RGB)
    coarse = json.loads(args.coarse.read_text())
    crop_parent(image, coarse, args.backing, not args.raw)
    device = 'cuda' if torch.cuda.is_available() else 'cpu'
    weights = args.sam_root/'checkpoints'
    model = build_sam2('configs/sam2.1/sam2.1_hiera_s.yaml',
                       str(weights/'sam2.1_hiera_small.pt'), device=device, apply_postprocessing=False)
    detector = YOLO(str(weights/'FastSAM-s.pt'), task='segment')
    result = preview(image, coarse, args.backing, detector, SAM2ImagePredictor(model),
                     smart=not args.raw, device=device)
    with os.fdopen(os.open(args.output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w') as file:
        json.dump(result, file, separators=(',', ':'))


if __name__ == '__main__':
    main()
