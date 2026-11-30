"""Resident material orientation inference on the corrected page."""

import base64
import json
import os
import sys
import traceback
import math
from pathlib import Path

os.environ.setdefault("PADDLE_PDX_MODEL_SOURCE", "BOS")
os.environ.setdefault("PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK", "True")

import numpy as np
import cv2
from PIL import Image
from paddleocr import DocImgOrientationClassification
from rapidocr import RapidOCR
from rightwayup import Orienter

from orientation_policy import choose_orientation


ocr = RapidOCR(params={"EngineConfig.onnxruntime.use_cuda": True,
                       "Global.log_level": "error"})
text_direction = DocImgOrientationClassification(
    model_name="PP-LCNet_x1_0_doc_ori", device="gpu:0", engine="onnxruntime")
image_direction = Orienter(tier="fast", device="cpu", precision="int8",
                           abstain="strict", threads=2)
print(json.dumps({"ready": True}), flush=True)


def text_locations(image):
    result = ocr(image)
    places = []
    for box, content, confidence in zip(result.boxes if result.boxes is not None else [],
                                        result.txts if result.txts is not None else [],
                                        result.scores if result.scores is not None else []):
        if confidence < .8 or sum(ch.isalnum() for ch in content) < 2:
            continue
        xy = np.asarray(box, dtype=np.float32)
        places.append((float(xy[:, 0].mean()), float(xy[:, 1].mean())))
    return places


def text_boxes(image):
    """Text is a page layer, not a new inventory material."""
    result = ocr(image)
    boxes = []
    for quad, content, confidence in zip(result.boxes if result.boxes is not None else [],
                                         result.txts if result.txts is not None else [],
                                         result.scores if result.scores is not None else []):
        if confidence < .48 or not content.strip():
            continue
        xy = np.asarray(quad, dtype=np.float32)
        x0, y0, x1, y1 = [round(float(value)) for value in
                          (xy[:, 0].min(), xy[:, 1].min(), xy[:, 0].max(), xy[:, 1].max())]
        crop = image[max(0,y0):min(image.shape[0],y1),max(0,x0):min(image.shape[1],x1)]
        paths = []
        ink_color = '#262824'
        if crop.size and x1-x0 >= 4 and y1-y0 >= 4:
            gray = cv2.cvtColor(crop, cv2.COLOR_RGB2GRAY)
            binary = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
                                           cv2.THRESH_BINARY_INV, 25, 15)
            pixels = crop[(binary > 0) & (gray < 175)]
            if len(pixels) >= 8:
                colour = np.median(pixels, axis=0).astype(np.uint8)
                ink_color = '#' + ''.join(f'{int(channel):02x}' for channel in colour)
            contours, _ = cv2.findContours(binary, cv2.RETR_CCOMP,
                                           cv2.CHAIN_APPROX_SIMPLE)
            for contour in contours:
                if cv2.contourArea(contour) < 2.5 or cv2.contourArea(contour) > crop.shape[0]*crop.shape[1]*.4:
                    continue
                simplified = cv2.approxPolyDP(contour, 1.15, True).reshape(-1, 2)
                if len(simplified) < 3:
                    continue
                paths.append([[round(float(x)/crop.shape[1], 4),
                               round(float(y)/crop.shape[0], 4)] for x,y in simplified])
                if len(paths) >= 120:
                    break
        boxes.append({"bbox": [x0,y0,x1,y1],
                      "text": content.strip()[:180], "confidence": round(float(confidence), 3),
                      "vectorPaths": paths, "inkColor": ink_color})
    return boxes[:300]


def run(job):
    image = np.asarray(Image.open(job["input"]).convert("RGB"))
    manifest_path = Path(job["manifest"])
    manifest = json.loads(manifest_path.read_text())
    if manifest["width"] != image.shape[1] or manifest["height"] != image.shape[0]:
        raise ValueError("Orientation page size mismatch")
    objects = manifest["objects"]
    if not isinstance(objects, list) or len(objects) > 250:
        raise ValueError("Invalid orientation object count")
    locations = job.get("locations")
    if locations is None:
        locations = text_locations(image)
    elif (not isinstance(locations, list) or len(locations) > 2000 or
          any(not isinstance(point, list) or len(point) != 2 or
              any(not isinstance(value, (int, float)) or not math.isfinite(value)
                  for value in point) for point in locations)):
        raise ValueError("Invalid prepared OCR locations")
    for item in objects:
        x0, y0, x1, y1 = item["bbox_xyxy"]
        if not (0 <= x0 < x1 <= image.shape[1] and 0 <= y0 < y1 <= image.shape[0]):
            raise ValueError("Invalid orientation object bounds")
        crop = image[y0:y1, x0:x1]
        packed = np.frombuffer(base64.b64decode(item["maskBits"]), dtype=np.uint8)
        mask = np.unpackbits(packed, bitorder="little")[:(y1-y0)*(x1-x0)].reshape(y1-y0, x1-x0)
        text_count = sum(x0 <= x < x1 and y0 <= y < y1 and
                         bool(mask[int(y)-y0, int(x)-x0]) for x, y in locations)
        ocr_angle, ocr_confidence = 0, 0.0
        if text_count:
            result = next(iter(text_direction.predict(crop, batch_size=1)))
            ocr_angle = int(result["label_names"][0])
            ocr_confidence = float(result["scores"][0])
        right = image_direction.predict(crop)
        chosen = choose_orientation(text_count, ocr_angle, ocr_confidence,
                                    right.angle_cw, right.confidence, right.abstain)
        if chosen:
            item["orientation"] = chosen
    manifest_path.write_text(json.dumps(manifest, separators=(",", ":")))
    return {"objects": len(objects), "textLocations": len(locations)}


for line in sys.stdin:
    request = None
    try:
        request = json.loads(line)
        if request.get("stage") == "analyze":
            image = np.asarray(Image.open(request["input"]).convert("RGB"))
            response = {"id": request["id"], "ok": True, "textBoxes": text_boxes(image)}
        elif request.get("stage") == "prepare":
            image = np.asarray(Image.open(request["input"]).convert("RGB"))
            locations = text_locations(image)
            response = {"id": request["id"], "ok": True, "locations": locations}
        else:
            response = {"id": request["id"], "ok": True, **run(request)}
    except Exception as error:
        traceback.print_exc(file=sys.stderr)
        response = {"id": request.get("id") if isinstance(request, dict) else None,
                    "ok": False, "error": str(error)[:300]}
    print(json.dumps(response), flush=True)
