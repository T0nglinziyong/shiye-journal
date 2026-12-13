import {estimateInkField,imprintAlpha,tintImprint} from './postprocess/imprint.js';
import {estimateFlatTape} from './postprocess/flat-tape.js';
import {detectTapeRepeat} from './tape-repeat-detection.js';
import {tapeFlatCanvas} from './tape-flat-crop.js';
import {normalizeTapeFlatCrop} from './tape-flat-crop.js';

export const MATERIAL_POSTPROCESS_VERSION=1;
export const materialProcessingSource=asset=>JSON.stringify([
  asset.blobId,asset.imageHash||null,asset.finalMaskBlobId||null,
  asset.processingRecord?.displayRotationDegrees||0
]);

export function mergeMaterialProcessing(asset,type,result,expectedSource){
  if(materialProcessingSource(asset)!==expectedSource)throw Error('素材抠图已改变，请重新打开素材处理');
  const next={...asset,updatedAt:new Date().toISOString()};
  if(type==='imprint')next.imprintProcessing=result;
  else if(type==='tape'){
    Object.assign(next,result);
    if(!asset.tapeProcessing?.confirmed&&!asset.coverView)next.coverView='stack';
  }
  else throw Error('未知素材处理方式');
  return next;
}

const imprintCanvas=()=>typeof document==='undefined'?new OffscreenCanvas(1,1):document.createElement('canvas');

// Generate a transparent stamp at first use. Bound readback memory on mobile.
export async function automaticImprint(image,kindDetail,source){
  const ratio=Math.min(1,2048/Math.max(image.width,image.height));
  if(ratio<1){
    const small=imprintCanvas();
    small.width=Math.max(1,Math.round(image.width*ratio));
    small.height=Math.max(1,Math.round(image.height*ratio));
    small.getContext('2d').drawImage(image,0,0,small.width,small.height);
    image=small;
  }
  const params={mode:['seal.imprint','imprint'].includes(kindDetail)?'alpha':'auto',
    threshold:.16,opacity:1,color:'#ad493a',mirror:false};
  let out=prepareImprint(image,params);
  if(!out&&params.mode==='alpha'){
    params.mode='auto';out=prepareImprint(image,params);
  }
  if(!out)throw Error('未识别到印迹，请在专用素材处理中调整范围');
  const blob=out.canvas.convertToBlob?await out.canvas.convertToBlob({type:'image/png'}):
    await new Promise(resolve=>out.canvas.toBlob(resolve,'image/png'));
  if(!blob?.size)throw Error('无法生成印迹，请重试');
  return {type:'imprint',source,blob,value:{version:MATERIAL_POSTPROCESS_VERSION,source,
    automatic:true,params:{...params,crop:out.crop},mode:out.mode,
    coverage:out.coverage,contentBounds:out.contentBounds}};
}

export function imprintContentBounds(alpha,width,height){
  let left=width,top=height,right=-1,bottom=-1;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    if(alpha[y*width+x]<=32)continue;
    left=Math.min(left,x);top=Math.min(top,y);
    right=Math.max(right,x);bottom=Math.max(bottom,y);
  }
  if(right<left)return null;
  const pad=Math.max(2,Math.round(Math.max(right-left+1,bottom-top+1)*.025));
  return {left:Math.max(0,left-pad),top:Math.max(0,top-pad),
    right:Math.min(width,right+pad+1),bottom:Math.min(height,bottom+pad+1)};
}

export function prepareImprint(image,{mode='auto',threshold=.16,color='#ad493a',opacity=1,
  backgroundRGB,inkRGB,crop={left:0,top:0,right:1,bottom:1},mirror=false}={}){
  const region=normalizeTapeFlatCrop(crop)||{left:0,top:0,right:1,bottom:1};
  const sx=Math.floor(image.width*region.left),sy=Math.floor(image.height*region.top);
  const sw=Math.max(8,Math.ceil(image.width*region.right)-sx),
    sh=Math.max(8,Math.ceil(image.height*region.bottom)-sy);
  const input=imprintCanvas();input.width=sw;input.height=sh;
  const ctx=input.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,sx,sy,sw,sh,0,0,sw,sh);
  const pixels=ctx.getImageData(0,0,sw,sh);
  const model=mode==='alpha'?null:estimateInkField(pixels.data,sw,sh,{mode,backgroundRGB,inkRGB});
  if(mode!=='alpha'&&!model)return null;
  const alpha=mode==='alpha'?Uint8ClampedArray.from({length:sw*sh},(_,index)=>pixels.data[index*4+3]):
    imprintAlpha(model,Number(threshold));
  let active=0;for(const value of alpha)if(value>32)active++;
  const cover=active/alpha.length;
  if(cover<.0002||cover>.88)return null;
  const rgb=color.match(/^#([0-9a-f]{6})$/i)?.[1];
  if(!rgb)throw Error('印泥颜色无效');
  const channels=[0,2,4].map(i=>parseInt(rgb.slice(i,i+2),16));
  const tinted=tintImprint(alpha,channels,opacity);
  const bounds=imprintContentBounds(alpha,sw,sh);
  if(!bounds)return null;
  const output=imprintCanvas();output.width=sw;output.height=sh;
  const out=output.getContext('2d');
  out.putImageData(new ImageData(tinted,sw,sh),0,0);
  let finished=output;
  if(mirror){const flipped=imprintCanvas();flipped.width=sw;flipped.height=sh;
    const paint=flipped.getContext('2d');paint.translate(sw,0);paint.scale(-1,1);paint.drawImage(output,0,0);
    finished=flipped;}
  const trimmed=imprintCanvas();
  trimmed.width=bounds.right-bounds.left;trimmed.height=bounds.bottom-bounds.top;
  const trimmedLeft=mirror?sw-bounds.right:bounds.left;
  trimmed.getContext('2d').drawImage(finished,trimmedLeft,bounds.top,trimmed.width,trimmed.height,
    0,0,trimmed.width,trimmed.height);
  return {canvas:trimmed,coverage:cover,mode:model?.mode||'alpha',crop:region,
    contentBounds:{left:bounds.left/sw,top:bounds.top/sh,right:bounds.right/sw,bottom:bounds.bottom/sh}};
}

export function analyzeTape(image,axis,manualCrop=null,{maxSize=720}={}){
  const source=document.createElement('canvas');
  const scale=Math.min(1,maxSize/Math.max(image.width,image.height));
  source.width=Math.max(1,Math.round(image.width*scale));
  source.height=Math.max(1,Math.round(image.height*scale));
  const ctx=source.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,0,0,source.width,source.height);
  const pixels=ctx.getImageData(0,0,source.width,source.height);
  const angle=estimateFlatTape(pixels.data,source.width,source.height,axis);
  const straight=angle?.rotationRad??(axis==='y'?-Math.PI/2:0);
  const flat=tapeFlatCanvas(image,'x',manualCrop,{maxSize,rotationRad:straight,fillEdges:false});
  if(!flat)return null;
  const result=flat.canvas.getContext('2d',{willReadFrequently:true})
    .getImageData(0,0,flat.canvas.width,flat.canvas.height);
  const repeat=detectTapeRepeat(result.data,result.width,result.height,'x');
  return {canvas:flat.canvas,crop:flat.crop,rotationRad:straight,
    angleReliable:!!angle,repeat};
}
