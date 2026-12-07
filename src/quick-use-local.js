import {analysisPixels} from './recognition-raster.js';
import {visionTask} from './vision-runtime.js';

async function templatePixels(blob,asset){
  const bitmap=await createImageBitmap(blob),scale=Math.min(1,360/Math.max(bitmap.width,bitmap.height));
  const width=Math.max(1,Math.round(bitmap.width*scale)),height=Math.max(1,Math.round(bitmap.height*scale));
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  try{
    const ctx=canvas.getContext('2d',{willReadFrequently:true,colorSpace:'srgb'});
    ctx.drawImage(bitmap,0,0,width,height);
    return {assetId:asset.id,width,height,pixels:ctx.getImageData(0,0,width,height).data,
      physicalWidthMM:asset.physicalWidthMM};
  }finally{bitmap.close?.();canvas.width=0;canvas.height=0;}
}

let matchQueue=Promise.resolve();
export function matchQuickUseLocally(source,assets,options={}){
  const result=matchQueue.then(()=>runQuickUseLocalMatch(source,assets,options));
  matchQueue=result.catch(()=>{});
  return result;
}
async function runQuickUseLocalMatch(source,assets,{loadMaterialBlob,onProgress=()=>{},paperWidthMM=0}={}){
  if(!source?.width||!source?.height)throw Error('照片尚未完成本机解码');
  const scale=Math.min(1,1400/Math.max(source.width,source.height));
  const width=Math.max(1,Math.round(source.width*scale)),height=Math.max(1,Math.round(source.height*scale));
  let pixels;
  if(Math.max(source.width,source.height)>2000){
    // Avoid copying a full camera RGBA buffer into the worker just to shrink it.
    const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
    try{const ctx=canvas.getContext('2d',{willReadFrequently:true,colorSpace:'srgb'});
      ctx.drawImage(source,0,0,width,height);
      pixels=ctx.getImageData(0,0,width,height).data;
    }finally{canvas.width=0;canvas.height=0;}
  }else pixels=await analysisPixels(source,{x:0,y:0,w:1,h:1},width,height);
  const started=performance.now();
  await visionTask('quick-match-page',{pixels,width,height});
  const matches=[],missing=[];
  let available=0;
  try{
    for(let offset=0;offset<assets.length;offset+=8){
      const batch=[];
      const local=await Promise.all(assets.slice(offset,offset+8).map(async asset=>{
        try{return {asset,blob:await loadMaterialBlob(asset.blobId,asset)};}
        catch{return {asset,blob:null};}
      }));
      for(const {asset,blob} of local){
        if(!(blob instanceof Blob)||!blob.size){missing.push(asset.id);continue;}
        try{
          const item=await templatePixels(blob,asset);
          if(paperWidthMM>0&&asset.physicalWidthMM>0)
            item.expectedWidth=width*asset.physicalWidthMM/paperWidthMM;
          batch.push(item);available++;
        }catch{missing.push(asset.id);}
      }
      if(batch.length){
        const result=await visionTask('quick-match-batch',{templates:batch});
        matches.push(...result.matches);
      }
      onProgress({completed:Math.min(assets.length,offset+8),total:assets.length,
        available,missing:missing.length,elapsedMs:Math.round(performance.now()-started)});
      await new Promise(resolve=>setTimeout(resolve,0));
    }
  }finally{await visionTask('quick-match-close',{}).catch(()=>{});}
  for(const match of matches){
    const xs=match.polygon.map(point=>point[0]),ys=match.polygon.map(point=>point[1]);
    const box=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
    const competitors=matches.filter(other=>other!==match).map(other=>{
      const ax=other.polygon.map(point=>point[0]),ay=other.polygon.map(point=>point[1]);
      const b=[Math.min(...ax),Math.min(...ay),Math.max(...ax),Math.max(...ay)];
      const shared=Math.max(0,Math.min(box[2],b[2])-Math.max(box[0],b[0]))*
        Math.max(0,Math.min(box[3],b[3])-Math.max(box[1],b[1]));
      const small=Math.min((box[2]-box[0])*(box[3]-box[1]),(b[2]-b[0])*(b[3]-b[1]));
      return shared/Math.max(1,small)>.65?other.score:0;
    });
    match.localMargin=match.score-Math.max(0,...competitors);
  }
  return {version:'local-orb-template-1',width,height,pageColor:[252,250,240],
    matches,regions:[],textBoxes:[],localAvailable:available,localMissing:missing.length,
    localMissingIds:missing,localElapsedMs:Math.round(performance.now()-started)};
}
