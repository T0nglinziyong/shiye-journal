"""Build deterministic Collascope-style SigLIP 2 attribute bases offline.

Run on the compute host with SHIYE_SIGLIP2_MODEL_DIR and the existing CUDA
Python environment. The output contains only public phrases and vectors.
"""
import json
import os
from pathlib import Path

import numpy as np
import torch
from transformers import AutoModel, AutoProcessor

ROOT = Path(__file__).resolve().parents[1]
MODEL = os.environ['SHIYE_SIGLIP2_MODEL_DIR']
ATTRIBUTES = {
    'color': [
        ('warm', '暖色', 'Warm reds, oranges and golden yellow create a cheerful, cozy palette.'),
        ('cool', '冷色', 'Cool blues, greens and violet create a calm, airy palette.'),
        ('pastel', '浅淡', 'Soft pastel colors with low saturation and gentle contrast.'),
        ('vivid', '鲜明', 'Bright saturated colors and bold high contrast.'),
        ('neutral', '中性', 'Cream, beige, gray, black and white neutral colors.'),
        ('earth', '大地', 'Earthy brown, olive, ochre and muted terracotta colors.'),
        ('monochrome', '单色', 'A monochromatic palette with shades of one color.'),
    ],
    'shape': [
        ('round', '圆润', 'Rounded circles, ovals and soft curved silhouettes.'),
        ('angular', '方正', 'Rectangles, squares, straight edges and geometric corners.'),
        ('organic', '自然', 'Irregular organic contours resembling leaves and flowers.'),
        ('linear', '细长', 'Long narrow strips, lines and elongated shapes.'),
        ('compact', '紧凑', 'Small compact motifs and clustered silhouettes.'),
        ('open', '留白', 'Open airy shapes with generous empty space.'),
    ],
    'style': [
        ('photographic', '摄影', 'Realistic photographic image with natural light and detail.'),
        ('illustrated', '插画', 'Hand drawn illustration with expressive ink or colored outlines.'),
        ('vintage', '复古', 'Aged vintage print with worn paper and nostalgic typography.'),
        ('minimal', '极简', 'Minimal clean graphic design with simple forms and restrained detail.'),
        ('editorial', '杂志', 'Editorial magazine graphics with typographic composition.'),
        ('stationery', '文具', 'Cute stationery style with printed paper and neat decorative details.'),
    ],
    'texture': [
        ('paper', '纸感', 'Matte paper fibers and tactile printed paper surface.'),
        ('transparent', '通透', 'Transparent translucent material with light passing through.'),
        ('smooth', '平滑', 'Smooth flat digital artwork with a clean even surface.'),
        ('rough', '粗糙', 'Rough grainy distressed surface with visible texture.'),
        ('glossy', '光泽', 'Glossy reflective finish with bright highlights.'),
    ],
    'mood': [
        ('calm', '宁静', 'Quiet peaceful gentle atmosphere.'),
        ('playful', '活泼', 'Playful lively cheerful atmosphere.'),
        ('romantic', '浪漫', 'Dreamy romantic tender atmosphere.'),
        ('nostalgic', '怀旧', 'Nostalgic warm old memory atmosphere.'),
        ('dramatic', '强烈', 'Dramatic striking energetic atmosphere.'),
        ('natural', '自然', 'Fresh botanical outdoors atmosphere.'),
    ],
    'theme': [
        ('travel', '旅行', 'Travel journey tickets maps and destinations.'),
        ('nature', '自然', 'Nature plants flowers landscapes and animals.'),
        ('daily', '日常', 'Daily life food home and personal memories.'),
        ('celebration', '庆祝', 'Celebration parties gifts and festive occasions.'),
        ('writing', '文字', 'Writing notes books letters and typography.'),
        ('portrait', '人物', 'People portraits fashion and personal stories.'),
    ],
}


def main():
    processor = AutoProcessor.from_pretrained(MODEL, local_files_only=True)
    device = 'cuda' if torch.cuda.is_available() else 'cpu'
    model = AutoModel.from_pretrained(MODEL, local_files_only=True).to(
        device=device, dtype=torch.float16 if device == 'cuda' else torch.float32).eval()
    result = {'modelKey': 'siglip2-base-patch16-384-768-v1', 'rank': 6, 'attributes': {}}
    for name, options in ATTRIBUTES.items():
        phrases = [phrase for _, _, phrase in options]
        inputs = processor(text=phrases, padding=True, return_tensors='pt')
        inputs = {key: value.to(device) for key, value in inputs.items()}
        with torch.inference_mode():
            vectors = model.get_text_features(**inputs).float().cpu().numpy()
        vectors /= np.maximum(np.linalg.norm(vectors, axis=1, keepdims=True), 1e-9)
        # Centering removes the shared photographic prompt component. The
        # remaining right singular vectors span attribute variations.
        centered = vectors - vectors.mean(axis=0, keepdims=True)
        _, _, vh = np.linalg.svd(centered, full_matrices=False)
        basis = vh[:min(6, len(options)-1)]
        coordinates = vectors @ basis.T
        result['attributes'][name] = {
            'basis': np.round(basis, 7).tolist(),
            'options': [
                {'id': option_id, 'label': label, 'description': description,
                 'vector': np.round(coordinates[index], 7).tolist()}
                for index, (option_id, label, description) in enumerate(options)
            ],
        }
    target = ROOT / 'src' / 'matching-attribute-index.json'
    target.write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(target)


if __name__ == '__main__':
    main()
