"""Small offline sanity check for attribute descriptions against public presets.

This is a diagnostic, not a recommendation-quality benchmark. Run with the
same local SigLIP 2 model used to build the checked-in attribute index.
"""
import json
import os
from pathlib import Path

import torch
from PIL import Image
from transformers import AutoModel, AutoProcessor

ROOT = Path(__file__).resolve().parents[1]
SAMPLES = {
    'color': [('blue-rule-tape.png', 'blue'), ('coral-dot-tape.png', 'coral'),
              ('lavender-star-tape.png', 'purple'), ('forest-botanical-tape.png', 'green')],
    'theme': [('sleepy-cat.png', 'animals'), ('coffee-cup.png', 'cafe'),
              ('daisy-bunch.png', 'plants'), ('travel-postmark.png', 'travel'),
              ('tiny-moon.png', 'sky')],
}


def main():
    index = json.loads((ROOT / 'src/matching-attribute-index.json').read_text())
    model_dir = os.environ['SHIYE_SIGLIP2_MODEL_DIR']
    processor = AutoProcessor.from_pretrained(model_dir, local_files_only=True)
    model = AutoModel.from_pretrained(model_dir, local_files_only=True).eval()
    with torch.inference_mode():
        for attribute, samples in SAMPLES.items():
            options = index['attributes'][attribute]['options']
            variants = {
                'current': [row['description'] for row in options],
                'photo': [f'A photo of {row["description"].lower()}' for row in options],
                'cutout': [f'A scrapbook cutout showing {row["description"].lower()}' for row in options],
                'short': [f'A scrapbook cutout with {row["id"]} colors.' if attribute == 'color'
                          else f'A scrapbook cutout about {row["id"]}.' for row in options],
                'material': [f'A {row["id"]} scrapbook sticker on white paper.' if attribute == 'color'
                             else f'A scrapbook sticker depicting {row["description"].lower()}' for row in options],
            }
            vectors = {}
            for name, phrases in variants.items():
                text = processor(text=phrases, padding=True, return_tensors='pt')
                vectors[name] = torch.nn.functional.normalize(model.get_text_features(**text).float(), dim=-1)
            source = ['current', 'short', 'material'] if attribute == 'color' else ['current', 'cutout', 'material']
            vectors['ensemble'] = torch.nn.functional.normalize(sum(vectors[name] for name in source), dim=-1)
            if attribute == 'color':
                vectors['short_material'] = torch.nn.functional.normalize(vectors['short']+vectors['material'], dim=-1)
            print(attribute)
            ranks = {name: [] for name in vectors}
            for filename, expected in samples:
                image = Image.open(ROOT / 'public/creative-presets' / filename).convert('RGBA')
                image.thumbnail((384, 384))
                canvas = Image.new('RGBA', (384, 384), 'white')
                canvas.alpha_composite(image, ((384-image.width)//2, (384-image.height)//2))
                pixels = processor(images=canvas.convert('RGB'), return_tensors='pt')
                vector = torch.nn.functional.normalize(model.get_image_features(**pixels).float(), dim=-1)
                for name, text_vectors in vectors.items():
                    scores = (vector @ text_vectors.T)[0]
                    ranked = [options[i]['id'] for i in torch.argsort(scores, descending=True).tolist()]
                    ranks[name].append(ranked.index(expected)+1)
            for name, values in ranks.items():
                print(f'  {name}: mean_rank={sum(values)/len(values):.1f} ranks={values}')


if __name__ == '__main__':
    main()
