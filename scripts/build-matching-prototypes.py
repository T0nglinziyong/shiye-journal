"""Build public text directions for offline, zero-shot scrapbook matching."""
import json
import os
from pathlib import Path
import torch
from transformers import AutoModel, AutoTokenizer

MODEL = 'google/siglip2-base-patch16-384'
FAMILIES = {
    'role': {
        'focal': 'a large central character or main illustration that draws attention',
        'support': 'a secondary illustration of a small object to accompany a larger subject',
        'background': 'a broad decorative paper background with an all-over pattern',
        'information': 'a blank memo sheet or writing label with plenty of empty space',
        'marker': 'a small index tab, number, date or annotation label',
        'connector': 'a long narrow tape strip or horizontal line that separates areas',
        'accent': 'a tiny decorative accent such as a heart, sparkle, sprig or small sticker',
        'emphasis': 'a bold highlight, exclamation mark, pointing hand or arrow',
        'structure': 'a frame, grid, border or layout block organising a page',
        'other': 'a miscellaneous piece of craft material with no specific visual role'
    },
    'content': {
        'people': 'a person, a girl, a boy, a portrait or a human figure',
        'animals': 'animals, pets, insects, fish or birds',
        'plants': 'a plant, flowers, leaves, trees or foliage',
        'nature': 'a natural landscape, mountains, the sky, sea, sun, moon or clouds',
        'places': 'a building, a shop, a street, a city or an architectural scene',
        'food': 'food, fruit, desserts, cakes, coffee or a drink',
        'objects': 'an everyday item, stationery, clothing, furniture or a household object',
        'transport': 'a car, bicycle, train, airplane, ship or other vehicle',
        'culture': 'music, performance, art, paintings, traditional crafts or cultural symbols',
        'written': 'letters, numbers, words, a date, printed text or handwriting',
        'abstract': 'abstract shapes, geometric symbols, stripes or a decorative pattern',
        'none': 'a blank plain surface or plain paper without a depicted subject',
        'other': 'a miscellaneous unidentified motif'
    },
    'layout': {
        'page.full':'a full-page background sheet', 'page.spread':'a wide double page background',
        'local.background':'a small patch of backdrop paper', 'local.text':'a blank background for writing',
        'local.photo':'a paper mat for a photograph', 'strip.horizontal':'a horizontal tape strip',
        'strip.vertical':'a tall narrow vertical strip', 'strip.edge':'a decorative border along an edge',
        'point.center':'a central focal illustration', 'point.corner':'a decorative corner motif',
        'point.free':'a small isolated cutout', 'frame.photo':'a photo frame',
        'frame.text':'a text label with a border', 'frame.content':'a rectangular outline frame',
        'repeat.tile':'a seamless tiled background', 'repeat.join':'a continuously repeating border',
        'repeat.regular':'an evenly spaced repeating pattern', 'overlay.stack':'layered paper collage',
        'overlay.transparent':'translucent decorative film', 'overlay.subject':'a foreground decoration',
        'combine.split':'multiple separate cutout motifs on a sheet', 'combine.join':'matching adjoining pieces',
        'combine.set':'a coordinated group of illustrations', 'other':'a miscellaneous decoration'
    }
}

def build():
    root = Path(__file__).resolve().parents[1]
    previous = json.loads((root/'src/matching-attribute-index.json').read_text())
    for family, group in previous['attributes'].items():
        FAMILIES[family] = {o['id']: o['description'] for o in group['options']}
    source = os.environ.get('SHIYE_SIGLIP2_MODEL_DIR', MODEL)
    tokenizer = AutoTokenizer.from_pretrained(source)
    model = AutoModel.from_pretrained(source, use_safetensors=True).eval()
    output = dict(modelKey=previous['modelKey'], encoder=MODEL,
                  revision=getattr(model.config,'_commit_hash',None), groups={})
    with torch.inference_mode():
        for group, options in FAMILIES.items():
            phrases = [s for desc in options.values() for s in
                       (desc.lower(), 'a scrapbook cutout showing '+desc.lower(), 'a sticker depicting '+desc.lower())]
            tokens = tokenizer(phrases, padding='max_length', truncation=True, max_length=64,return_tensors='pt')
            feat = model.get_text_features(**tokens)
            feat = torch.nn.functional.normalize(feat.float(),dim=-1)
            feat = torch.nn.functional.normalize(feat.reshape(len(options),3,768).mean(1),dim=-1)
            assert torch.isfinite(feat).all()
            output['groups'][group]=dict(ids=list(options),vectors=(feat*100000).round().int().tolist())
    output['scale']=100000
    path=root/'src/matching-text-directions.json'
    path.write_text(json.dumps(output,separators=(',',':'))+'\n')
    print('PUBLIC_INDEX',path.stat().st_size,output['revision'])
    if os.environ.get('PRINT_MODEL_INDEX')=='1':
        import base64, zlib
        data = base64.b64encode(zlib.compress(path.read_bytes(),9)).decode()
        for i in range(0,len(data),5000):
            print('PUBLIC_BLOCK',i,data[i:i+5000])

if __name__=='__main__':
    build()
