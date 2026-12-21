"""Whole stationery detection on a rectified RGB page, sharing resident SAM2."""
from pathlib import Path
import time

import cv2
import numpy as np


def bounds(masks):
    boxes = np.array([cv2.boundingRect(m) for m in masks], float).reshape(-1, 4)
    boxes[:, 2:] += boxes[:, :2]
    return boxes


def connectivity(mask):
    x, y, w, h = cv2.boundingRect(mask)
    if not w * h:
        return 0.
    contours, _ = cv2.findContours(mask[y:y+h, x:x+w], cv2.RETR_EXTERNAL,
                                  cv2.CHAIN_APPROX_SIMPLE)
    areas = list(map(cv2.contourArea, contours))
    return max(areas, default=0.) / max(1., sum(areas))


def select(masks, scores, shape):
    """Rank conflicts only. A low-quality large mask cannot suppress a good one."""
    boxes = bounds(masks)
    size = (boxes[:, 2:] - boxes[:, :2]).prod(1)
    frac = size / np.prod(shape)
    connected = np.array([connectivity(m) for m in masks])
    priority = scores * np.sqrt(frac) * (1 - frac)**1.5 * np.sqrt(connected)
    chosen = []
    for j in np.argsort(-priority, kind='stable'):
        if not scores[j] >= .30 or not size[j]:
            continue
        if chosen:
            extent = (np.minimum(boxes[j, 2:], boxes[chosen, 2:]) -
                      np.maximum(boxes[j, :2], boxes[chosen, :2]))
            if (np.maximum(0, extent).prod(1) >= .65 * np.minimum(size[j], size[chosen])).any():
                continue
        chosen.append(int(j))
    return chosen


def decode(predictor, prompts, shape):
    masks, strength = [], []
    for i in range(0, len(prompts), 12):
        high, quality, low = predictor.predict(box=prompts[i:i+12, :4].copy(),
                                               multimask_output=False, return_logits=True)
        masks.extend((high.reshape(-1, *shape) > 0).astype('uint8'))
        low = low.reshape(-1, 256, 256)
        stable = (low > 1).sum((1, 2)) / np.maximum(1, (low > -1).sum((1, 2)))
        strength.extend(stable * quality.flatten().clip(0, 1))
    boxes = bounds(masks)
    extent = np.minimum(prompts[:, 2:4], boxes[:, 2:]) - np.maximum(prompts[:, :2], boxes[:, :2])
    overlap = np.maximum(0, extent).prod(1)
    union = ((boxes[:, 2:] - boxes[:, :2]).prod(1) +
             (prompts[:, 2:4] - prompts[:, :2]).prod(1) - overlap)
    return masks, np.sqrt(prompts[:, 4] * overlap / np.maximum(1, union)) * np.asarray(strength)


def segment_prompts(predictor, image, prompts, *, retain=False):
    if not len(prompts):
        return []
    h, w = image.shape[:2]
    try:
        predictor.set_image(image)
        masks, scores = decode(predictor, prompts, (h, w))
        retry = np.flatnonzero((prompts[:, 4] >= .30) & (scores < .30))
        if len(retry):
            wider = prompts[retry].copy()
            delta = .04 * (wider[:, 2:4] - wider[:, :2])
            wider[:, :4] = np.clip(wider[:, :4] + np.c_[-delta, delta], 0, [w, h, w, h])
            alternatives, quality = decode(predictor, wider, (h, w))
            for k, j in enumerate(retry):
                if quality[k] > scores[j]:
                    masks[j], scores[j] = alternatives[k], quality[k]
        return [masks[j] for j in select(masks, scores, (h, w))]
    finally:
        if not retain:
            predictor.reset_predictor()


class WholeDetector:
    def __init__(self, weights, device):
        from ultralytics import YOLO
        if not Path(weights).is_file():
            raise FileNotFoundError("未找到拾页整件检测权重")
        self.model = YOLO(str(weights))
        if self.model.task != 'detect' or len(self.model.names) != 1:
            raise ValueError("整件检测权重类型不匹配")
        self.device = device
        self.version = Path(weights).stem

    def proposals(self, image):
        import torch
        bgr = cv2.cvtColor(image, cv2.COLOR_RGB2BGR)
        # Do not inherit SAM's bfloat16 autocast inside the FP16 detector.
        with torch.autocast('cuda', enabled=False):
            return np.vstack([
                self.model.predict(bgr, imgsz=size, device=self.device, conf=threshold,
                                   iou=.65, max_det=250, verbose=False,
                                   quantize=16 if self.device == 'cuda' else None)[0].boxes.data[:, :5].cpu().float().numpy()
                for size, threshold in [(512, .07), (1152, .025)]])

    def segment(self, image, predictor, timing, *, retain=False):
        h, w = image.shape[:2]
        scale = min(1., 1024 / max(h, w))
        page = (cv2.resize(image, (max(1, round(w*scale)), max(1, round(h*scale))),
                           interpolation=cv2.INTER_AREA) if scale < 1 else image)
        start = time.perf_counter()
        prompts = self.proposals(page)
        mid = time.perf_counter()
        masks = segment_prompts(predictor, page, prompts, retain=retain)
        timing.update(wholeDetectionMs=round((mid-start)*1000), wholeCandidates=len(prompts),
                      wholeSamMs=round((time.perf_counter()-mid)*1000))
        # Scale only accepted masks back to the original page. Keep one at a time.
        def groups():
            for mask in masks:
                if scale < 1:
                    mask = cv2.resize(mask, (w, h), interpolation=cv2.INTER_NEAREST_EXACT)
                yield [{"segmentation": mask.astype(bool)}]
        return groups()
