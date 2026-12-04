"""Persistent, offline SigLIP 2 encoder for private material images."""
import json
import os
import sys

import cv2
import numpy as np
import torch
from PIL import Image
from transformers import AutoModel, AutoProcessor

MODEL_KEY = 'siglip2-base-patch16-384-768-v1'
MODEL_DIR = os.environ['SHIYE_SIGLIP2_MODEL_DIR']
if not torch.cuda.is_available():
    raise RuntimeError('SigLIP 2 image indexing requires CUDA')

processor = AutoProcessor.from_pretrained(MODEL_DIR, local_files_only=True)
model = AutoModel.from_pretrained(MODEL_DIR, local_files_only=True).to(
    device='cuda', dtype=torch.float16).eval()


def material_image(path):
    image = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    if image is None:
        raise ValueError('Material image could not be decoded')
    if image.ndim == 2:
        rgb = cv2.cvtColor(image, cv2.COLOR_GRAY2RGB)
    elif image.shape[2] == 4:
        alpha = image[:, :, 3:4].astype(np.float32) / 255
        bgr = np.uint8(np.clip(image[:, :, :3] * alpha + 255 * (1 - alpha), 0, 255))
        rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    else:
        rgb = cv2.cvtColor(image[:, :, :3], cv2.COLOR_BGR2RGB)
    height, width = rgb.shape[:2]
    scale = 384 / max(height, width)
    resized = cv2.resize(rgb, (max(1, round(width * scale)),
                               max(1, round(height * scale))), interpolation=cv2.INTER_AREA)
    canvas = np.full((384, 384, 3), 255, dtype=np.uint8)
    top = (384 - resized.shape[0]) // 2
    left = (384 - resized.shape[1]) // 2
    canvas[top:top + resized.shape[0], left:left + resized.shape[1]] = resized
    return Image.fromarray(canvas), resized


def appearance(rgb):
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
    return {'labHistogram': histogram,
            'texture': [round(min(1, max(0, value)), 6) for value in texture]}


def encode(entries):
    results = []
    for offset in range(0, len(entries), 2):
        batch = entries[offset:offset + 2]
        decoded = [material_image(item['file']) for item in batch]
        inputs = processor(images=[item[0] for item in decoded], return_tensors='pt')
        inputs = {key: value.to('cuda') for key, value in inputs.items()}
        with torch.inference_mode(), torch.autocast(device_type='cuda', dtype=torch.float16):
            vectors = model.get_image_features(**inputs)
            vectors = torch.nn.functional.normalize(vectors.float(), dim=-1)
        if vectors.ndim != 2 or vectors.shape[1] != 768:
            raise RuntimeError('SigLIP 2 output dimension is not 768')
        for item, (_, rgb), vector in zip(batch, decoded, vectors.cpu()):
            results.append({'assetId': item['assetId'], 'blobId': item['blobId'],
                            'imageHash': item['imageHash'], 'modelKey': MODEL_KEY,
                            'embedding': [round(float(value), 7) for value in vector],
                            'appearance': appearance(rgb),
                            **({'userId': item['userId']} if item.get('userId') else {})})
    return results


print(json.dumps({'ready': True, 'modelKey': MODEL_KEY}), flush=True)
for line in sys.stdin:
    request = None
    try:
        request = json.loads(line)
        entries = request['entries']
        if not isinstance(entries, list) or not 1 <= len(entries) <= 20:
            raise ValueError('Invalid embedding batch')
        response = {'id': request['id'], 'ok': True, 'items': encode(entries)}
    except Exception as error:
        response = {'id': request.get('id') if isinstance(request, dict) else None,
                    'ok': False, 'error': str(error)}
    print(json.dumps(response, separators=(',', ':')), flush=True)
