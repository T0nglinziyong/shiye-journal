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
        ('red', '红', 'A predominantly red and crimson color palette.'),
        ('coral', '珊瑚', 'A warm coral red and salmon color palette.'),
        ('pink', '粉', 'A soft rose pink and blush color palette.'),
        ('orange', '橙', 'A tangerine orange color palette.'),
        ('yellow', '黄', 'A bright lemon yellow color palette.'),
        ('gold', '金', 'A warm golden yellow and ochre color palette.'),
        ('green', '绿', 'A leaf green and forest green color palette.'),
        ('mint', '薄荷绿', 'A light mint green color palette.'),
        ('teal', '青', 'A turquoise teal and cyan color palette.'),
        ('blue', '蓝', 'A sky blue and ocean blue color palette.'),
        ('navy', '深蓝', 'A deep navy blue color palette.'),
        ('purple', '紫', 'A violet purple and lilac color palette.'),
        ('brown', '棕', 'A chocolate brown and earthy color palette.'),
        ('beige', '米色', 'A beige, ivory and cream color palette.'),
        ('gray', '灰', 'A muted gray and silver color palette.'),
        ('black', '黑', 'A predominantly black color palette.'),
        ('white', '白', 'A predominantly white color palette.'),
        ('pastel', '浅淡', 'Soft pastel colors with low saturation and gentle contrast.'),
        ('vivid', '鲜明', 'Bright saturated colors with bold contrast.'),
        ('earth', '大地', 'Muted earth tones, olive, ochre and terracotta.'),
        ('monochrome', '单色', 'A monochromatic palette using different shades of one hue.'),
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
        ('plants', '植物', 'Plants, leaves, flowers and botanical gardens.'),
        ('animals', '动物', 'Animals, pets, birds and insects.'),
        ('landscape', '风景', 'Mountains, forests, countryside and scenic landscapes.'),
        ('sea', '海洋', 'Ocean, beaches, shells and marine life.'),
        ('sky', '天空', 'Sky, clouds, moon, stars and astronomy.'),
        ('food', '食物', 'Food, desserts, cooking and meals.'),
        ('cafe', '咖啡茶饮', 'Coffee, tea, cafes and cozy drinks.'),
        ('home', '居家', 'Home, rooms, furniture and domestic life.'),
        ('daily', '日常', 'Ordinary daily life, routines and small moments.'),
        ('reading', '阅读', 'Reading books, libraries and literary stories.'),
        ('writing', '书写', 'Writing notes, letters, journals and typography.'),
        ('study', '学习', 'Studying, school, lessons and stationery.'),
        ('work', '工作计划', 'Work, schedules, plans, checklists and productivity.'),
        ('celebration', '庆祝', 'Celebrations, birthdays, parties and gifts.'),
        ('holiday', '节日', 'Seasonal holidays and festive decorations.'),
        ('spring', '春', 'Spring blossoms and the spring season.'),
        ('summer', '夏', 'Summer sunshine and the summer season.'),
        ('autumn', '秋', 'Autumn leaves and the autumn season.'),
        ('winter', '冬', 'Winter snow and the winter season.'),
        ('love', '爱情', 'Love, romance, hearts and couples.'),
        ('friends', '友情', 'Friends, friendship and shared memories.'),
        ('family', '家庭', 'Family, children and family memories.'),
        ('music', '音乐', 'Music, instruments, concerts and songs.'),
        ('film', '电影', 'Movies, cinema and photography.'),
        ('city', '城市', 'Cities, streets, buildings and architecture.'),
        ('portrait', '人物', 'People portraits fashion and personal stories.'),
        ('fashion', '穿搭', 'Clothing, outfits, fashion and accessories.'),
        ('sports', '运动', 'Sports, exercise and active recreation.'),
        ('art', '艺术', 'Art, drawing, painting and crafts.'),
    ],
}


def main():
    processor = AutoProcessor.from_pretrained(MODEL, local_files_only=True)
    device = 'cuda' if torch.cuda.is_available() else 'cpu'
    model = AutoModel.from_pretrained(MODEL, local_files_only=True).to(
        device=device, dtype=torch.float16 if device == 'cuda' else torch.float32).eval()
    ranks = {'color': 16, 'theme': 20}
    result = {'modelKey': 'siglip2-base-patch16-384-768-v1', 'rank': ranks, 'attributes': {}}
    for name, options in ATTRIBUTES.items():
        prompt_sets = []
        for option_id, _, description in options:
            if name == 'color':
                prompt_sets.append([f'A scrapbook cutout with {option_id} colors.',
                                    f'A {option_id} scrapbook sticker on white paper.'])
            elif name == 'theme':
                prompt_sets.append([description,
                                    f'A scrapbook cutout showing {description.lower()}',
                                    f'A scrapbook sticker depicting {description.lower()}'])
            else:
                prompt_sets.append([description])
        phrases = [phrase for group in prompt_sets for phrase in group]
        inputs = processor(text=phrases, padding=True, return_tensors='pt')
        inputs = {key: value.to(device) for key, value in inputs.items()}
        with torch.inference_mode():
            vectors = model.get_text_features(**inputs).float().cpu().numpy()
        vectors /= np.maximum(np.linalg.norm(vectors, axis=1, keepdims=True), 1e-9)
        offsets = np.cumsum([0, *map(len, prompt_sets)])
        vectors = np.stack([vectors[offsets[i]:offsets[i+1]].mean(axis=0)
                            for i in range(len(prompt_sets))])
        vectors /= np.maximum(np.linalg.norm(vectors, axis=1, keepdims=True), 1e-9)
        # Centering removes the shared photographic prompt component. The
        # remaining right singular vectors span attribute variations.
        centered = vectors - vectors.mean(axis=0, keepdims=True)
        _, _, vh = np.linalg.svd(centered, full_matrices=False)
        basis = vh[:min(ranks.get(name, 6), len(options)-1)]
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
