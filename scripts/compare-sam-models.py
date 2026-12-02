#!/usr/bin/env python3
"""Compare every raw FastSAM / SAM 2.1 proposal on one paper photograph.

Run with the local SAM environment, for example:
  sam2.1-local/.venv/bin/python scripts/compare-sam-models.py photo.jpg --output output/sam-compare

The output is a self-contained index.html plus local image assets. No selection,
carrier filtering, mask smoothing, or merging is applied to these proposals.
"""

import argparse
import colorsys
import html
import json
import os
from pathlib import Path
import subprocess
import sys
import time

import numpy as np
from PIL import Image, ImageDraw, ImageOps


MODELS = ("fastsam", "sam2-tiny", "sam2-small", "sam2-large")
CHECKPOINTS = {
    "sam2-tiny": ("sam2.1_hiera_tiny.pt", "configs/sam2.1/sam2.1_hiera_t.yaml"),
    "sam2-small": ("sam2.1_hiera_small.pt", "configs/sam2.1/sam2.1_hiera_s.yaml"),
    "sam2-large": ("sam2.1_hiera_large.pt", "configs/sam2.1/sam2.1_hiera_l.yaml"),
}


def mask_box(mask):
    ys, xs = np.nonzero(mask)
    if not len(xs):
        return None
    return [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1]


def tint(index):
    hue = (index * .61803398875) % 1
    return tuple(round(channel * 255) for channel in colorsys.hsv_to_rgb(hue, .72, .9))


def save_proposal(image, mask, confidence, index, folder):
    mask = np.asarray(mask, dtype=bool)
    box = mask_box(mask)
    if box is None:
        return None
    x0, y0, x1, y1 = box
    color = tint(index)
    alpha = np.where(mask[y0:y1, x0:x1], 115, 0).astype(np.uint8)
    overlay = np.empty((y1-y0, x1-x0, 4), dtype=np.uint8)
    overlay[:, :, :3] = color
    overlay[:, :, 3] = alpha
    mask_name = f"mask-{index:04d}.png"
    Image.fromarray(overlay, "RGBA").save(folder / mask_name, optimize=True)

    # The thumbnail includes the entire input so a small mask stays located.
    preview = image.copy().convert("RGBA")
    preview.alpha_composite(Image.fromarray(overlay, "RGBA"), (x0, y0))
    draw = ImageDraw.Draw(preview)
    draw.rectangle((x0, y0, x1 - 1, y1 - 1), outline=(*color, 255), width=3)
    preview.thumbnail((320, 240), Image.Resampling.LANCZOS)
    thumb_name = f"thumb-{index:04d}.webp"
    preview.convert("RGB").save(folder / thumb_name, "WEBP", quality=82, method=4)
    return {"index": index, "bbox": box, "area": int(mask.sum()),
            "confidence": round(float(confidence), 4),
            "mask": f"{folder.name}/{mask_name}", "thumb": f"{folder.name}/{thumb_name}"}


def generate_raw(image, model_name, sam_root, points_per_side, device):
    import torch
    from contextlib import nullcontext

    array = np.asarray(image)
    if model_name == "fastsam":
        import cv2
        from ultralytics import FastSAM
        model = FastSAM(str(sam_root / "checkpoints/FastSAM-s.pt"))
        result = model.predict(cv2.cvtColor(array, cv2.COLOR_RGB2BGR),
                               device=0 if device == "cuda" else "cpu", imgsz=1024,
                               conf=.25, iou=.9, max_det=500, retina_masks=True,
                               verbose=False)[0]
        if result.masks is None:
            return []
        masks = result.masks.data.cpu().numpy() > .5
        scores = result.boxes.conf.cpu().numpy()
        return [(mask, score) for mask, score in zip(masks, scores)]

    sys.path.insert(0, str(sam_root))
    from sam2.automatic_mask_generator import SAM2AutomaticMaskGenerator
    from sam2.build_sam import build_sam2
    checkpoint, config = CHECKPOINTS[model_name]
    model = build_sam2(config, str(sam_root / "checkpoints" / checkpoint),
                       device=device, apply_postprocessing=False)
    generator = SAM2AutomaticMaskGenerator(
        model, points_per_side=points_per_side, points_per_batch=64,
        pred_iou_thresh=.88, stability_score_thresh=.95,
        box_nms_thresh=.7, crop_n_layers=0, min_mask_region_area=0)
    context = torch.autocast("cuda", dtype=torch.bfloat16) if device == "cuda" else nullcontext()
    with torch.inference_mode(), context:
        proposals = generator.generate(array)
    return [(item["segmentation"], item["predicted_iou"]) for item in proposals]


def worker(args):
    image = Image.open(args.input).convert("RGB")
    folder = args.output / args.worker_model
    folder.mkdir(parents=True, exist_ok=True)
    import torch
    device = "cuda" if torch.cuda.is_available() and not args.cpu else "cpu"
    started = time.perf_counter()
    proposals = generate_raw(image, args.worker_model, args.sam_root, args.points_per_side, device)
    model_seconds = round(time.perf_counter() - started, 2)
    records = []
    for index, (mask, score) in enumerate(proposals, 1):
        record = save_proposal(image, mask, score, index, folder)
        if record:
            records.append(record)
    (folder / "manifest.json").write_text(json.dumps({"model": args.worker_model,
        "device": device, "seconds": model_seconds, "count": len(records),
        "proposals": records}, ensure_ascii=False), encoding="utf-8")
    print(f"{args.worker_model}: {len(records)} raw masks, {model_seconds}s model time")


def render_html(manifest):
    payload = json.dumps(manifest, ensure_ascii=False).replace("<", "\\u003c")
    title = html.escape(manifest["input_name"])
    return f'''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>SAM 原始分割对照 · {title}</title><style>
:root{{font-family:system-ui,-apple-system,"Microsoft YaHei",sans-serif;color:#243126;background:#f6f7f2}}
body{{margin:0}}header{{position:sticky;top:0;z-index:2;background:#f6f7f2ee;backdrop-filter:blur(8px);padding:16px 24px;border-bottom:1px solid #dce2d7}}
h1{{font-size:22px;margin:0 0 6px}}p{{margin:0;color:#667263}}nav{{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}}button{{font:inherit;cursor:pointer;border:1px solid #cbd6c7;border-radius:10px;background:white;padding:9px 13px;color:#334934}}button.active{{background:#506449;color:white}}.filters{{display:flex;align-items:center;gap:8px;margin-top:12px;color:#52624f;font-size:14px}}select{{font:inherit;border:1px solid #cbd6c7;border-radius:8px;background:white;padding:6px;color:#334934}}
main{{padding:18px 24px}}.summary{{margin-bottom:16px;color:#52624f}}.grid{{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}}.card{{text-align:left;padding:8px}}.card img{{width:100%;aspect-ratio:4/3;object-fit:contain;background:#e9ece5;border-radius:6px}}.card span{{display:block;padding:6px 4px 1px;font-size:13px}}
dialog{{width:min(96vw,1050px);max-height:95vh;border:0;border-radius:14px;padding:16px;background:#fff}}dialog::backdrop{{background:#122018ab}}.detail-head{{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}}.stage{{position:relative;width:100%;background:#e9ece5}}.stage img{{position:absolute;height:100%;width:100%;object-fit:contain}}.stage img.mask{{object-fit:fill;height:auto}}.note{{font-size:13px;margin-top:10px}}
</style></head><body><header><h1>SAM 原始分割对照</h1><p>{title} · 蒙版保持模型原样；下面的面积筛选只影响显示</p><nav id="models"></nav><label class="filters">最小面积 <select id="min-area"><option value="0">全部</option><option value="0.2">0.2%</option><option value="0.5">0.5%</option><option value="1" selected>1%（默认）</option><option value="2">2%</option><option value="5">5%</option></select><span>占整张输入照片的比例</span></label></header>
<main><div class="summary" id="summary"></div><div class="grid" id="grid"></div></main>
<dialog id="detail"><div class="detail-head"><strong id="detail-title"></strong><button id="close">关闭</button></div><div class="stage" id="stage"><img id="base" src="input.png" alt="输入照片"><img class="mask" id="mask" alt="蒙版叠加"></div><p class="note" id="metadata"></p></dialog>
<script id="data" type="application/json">{payload}</script><script>
const data=JSON.parse(document.getElementById('data').textContent),nav=document.getElementById('models'),grid=document.getElementById('grid'),summary=document.getElementById('summary'),minArea=document.getElementById('min-area');
const dialog=document.getElementById('detail'),stage=document.getElementById('stage'),mask=document.getElementById('mask');
let currentName;
function show(name){{currentName=name;const model=data.models.find(item=>item.model===name),threshold=Number(minArea.value);nav.replaceChildren();for(const item of data.models){{const b=document.createElement('button');b.textContent=item.model+' · '+(item.count??'失败');b.className=item.model===name?'active':'';b.onclick=()=>show(item.model);nav.append(b)}}
const visible=(model.proposals||[]).filter(item=>item.area/data.width/data.height*100>=threshold);
summary.textContent=model.error?model.error:`显示 ${{visible.length}} / ${{model.count}} 个原始结果 · 模型推理 ${{model.seconds}} 秒 · ${{model.device}} · 点击卡片查看原尺寸位置`;grid.replaceChildren();
for(const item of visible){{const card=document.createElement('button');card.className='card';const img=document.createElement('img');img.loading='lazy';img.src=item.thumb;img.alt=`${{name}} 第 ${{item.index}} 个蒙版`;const text=document.createElement('span');text.textContent=`#${{item.index}} · 面积 ${{(item.area/data.width/data.height*100).toFixed(1)}}% · 分数 ${{item.confidence}}`;card.append(img,text);card.onclick=()=>{{const [x0,y0,x1,y1]=item.bbox;document.getElementById('detail-title').textContent=`${{name}} · 原始蒙版 #${{item.index}}`;document.getElementById('metadata').textContent=`范围 (${{x0}}, ${{y0}})–(${{x1}}, ${{y1}}) · 面积 ${{item.area}} px · 分数 ${{item.confidence}}`;stage.style.aspectRatio=`${{data.width}} / ${{data.height}}`;mask.src=item.mask;mask.style.left=(x0/data.width*100)+'%';mask.style.top=(y0/data.height*100)+'%';mask.style.width=((x1-x0)/data.width*100)+'%';mask.style.height=((y1-y0)/data.height*100)+'%';dialog.showModal()}};grid.append(card)}}}}
minArea.onchange=()=>show(currentName);
document.getElementById('close').onclick=()=>dialog.close();show(data.models[0].model);
</script></body></html>'''


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="纸张照片；会等比缩至最长边 1024 px")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--models", default=",".join(MODELS), help="逗号分隔：" + ", ".join(MODELS))
    parser.add_argument("--sam-root", type=Path, default=Path(os.environ.get("SHIYE_SAM_ROOT", Path(__file__).resolve().parents[2] / "sam2.1-local")))
    parser.add_argument("--points-per-side", type=int, default=16, help="SAM2 自动采样密度，默认 16；32 更全面也更慢")
    parser.add_argument("--cpu", action="store_true")
    parser.add_argument("--worker-model", choices=MODELS, help=argparse.SUPPRESS)
    args = parser.parse_args()
    args.sam_root = args.sam_root.resolve()
    if args.worker_model:
        worker(args)
        return
    if not args.input.is_file() or args.points_per_side < 1:
        parser.error("照片不存在或采样密度无效")
    selected = [name.strip() for name in args.models.split(",")]
    if not selected or len(set(selected)) != len(selected) or any(name not in MODELS for name in selected):
        parser.error("--models 只能包含不重复的已支持模型")
    args.output.mkdir(parents=True, exist_ok=True)
    image = ImageOps.exif_transpose(Image.open(args.input)).convert("RGB")
    image.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
    # Keep identical pixels across models; JPEG compression can change the
    # very edges this comparison is meant to reveal.
    image.save(args.output / "input.png", optimize=True)
    reports = []
    for name in selected:
        checkpoint = "FastSAM-s.pt" if name == "fastsam" else CHECKPOINTS[name][0]
        if not (args.sam_root / "checkpoints" / checkpoint).is_file():
            reports.append({"model": name, "error": f"缺少模型文件：{checkpoint}"})
            continue
        command = [sys.executable, __file__, str(args.output / "input.png"),
                   "--output", str(args.output), "--sam-root", str(args.sam_root),
                   "--points-per-side", str(args.points_per_side), "--worker-model", name]
        if args.cpu:
            command.append("--cpu")
        completed = subprocess.run(command, capture_output=True, text=True, check=False)
        if completed.returncode:
            reports.append({"model": name, "error": (completed.stderr or completed.stdout)[-1500:]})
            print(f"{name}: failed", file=sys.stderr)
        else:
            print(completed.stdout.strip())
            reports.append(json.loads((args.output / name / "manifest.json").read_text(encoding="utf-8")))
    manifest = {"input_name": args.input.name, "width": image.width,
                "height": image.height, "points_per_side": args.points_per_side,
                "models": reports}
    (args.output / "index.html").write_text(render_html(manifest), encoding="utf-8")
    print(f"Open: {args.output.resolve() / 'index.html'}")
    if all(report.get("error") for report in reports):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
