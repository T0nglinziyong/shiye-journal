import React,{useLayoutEffect,useRef,useState} from 'react';
import {tapeFlatCanvas} from './tape-flat-crop.js';
import {detectTapeRepeat} from './tape-repeat-detection.js';
import {prepareImprint} from './material-postprocess.js';

// Reuse the derived display view across cards and route changes. The original
// PNG stays immutable; the raw image is never painted while a tape loads.
const flatViews=new Map();
let cachedPixels=0;
const maxPixels=8_000_000;
function getFlatView(key){
  const value=flatViews.get(key);
  if(value){flatViews.delete(key);flatViews.set(key,value);}
  return value;
}
function cacheFlatView(key,value){
  const old=flatViews.get(key);
  if(old)cachedPixels-=old.canvas.width*old.canvas.height;
  flatViews.delete(key);flatViews.set(key,value);
  cachedPixels+=value.canvas.width*value.canvas.height;
  while(cachedPixels>maxPixels&&flatViews.size>1){
    const first=flatViews.keys().next().value,removed=flatViews.get(first);
    cachedPixels-=removed.canvas.width*removed.canvas.height;
    flatViews.delete(first);
  }
}
const repeatWindows=new WeakMap();
function tapeRepeatWindow(flat,asset){
  const length=Number(asset.tapeEffectiveLengthMM),start=Number(asset.tapeRepeatStartMM),
    end=Number(asset.tapeRepeatEndMM);
  if(length>0&&end>start){
    const left=Math.max(0,Math.min(flat.width-1,Math.round(flat.width*start/length)));
    return {left,width:Math.max(1,Math.min(flat.width-left,Math.round(flat.width*(end-start)/length)))};
  }
  if(repeatWindows.has(flat))return repeatWindows.get(flat);
  let period=0;
  try{
    const pixels=flat.getContext('2d',{willReadFrequently:true}).getImageData(0,0,flat.width,flat.height);
    period=detectTapeRepeat(pixels.data,pixels.width,pixels.height,'x')?.periodPx||0;
  }catch{}
  const width=Math.max(1,Math.min(flat.width,period||flat.width));
  const window={left:Math.max(0,Math.floor((flat.width-width)/2)),width};
  repeatWindows.set(flat,window);
  return window;
}
function tapeCoverCanvas(flat,asset,mode,zoom=2,offset=0){
  if(mode!=='stack'&&mode!=='loop')return flat;
  const output=document.createElement('canvas'),ctx=output.getContext('2d');
  const {left,width}=tapeRepeatWindow(flat,asset);
  if(mode==='stack'){
    const rowWidth=Math.round(Math.min(800,Math.max(flat.height*4.25,width)));
    output.width=rowWidth*3;
    output.height=flat.height;
    for(let row=0;row<3;row++)for(let x=0;x<rowWidth;x+=width){
      const drawn=Math.min(width,rowWidth-x);
      ctx.drawImage(flat,left,0,drawn,flat.height,row*rowWidth+x,0,drawn,flat.height);
    }
    return output;
  }
  output.width=Math.min(1200,Math.max(300,Math.round(flat.height*6.8/zoom)));
  output.height=flat.height;
  const shift=((offset%width)+width)%width;
  for(let x=shift-width;x<output.width;x+=width)
    ctx.drawImage(flat,left,0,width,flat.height,x,0,width,flat.height);
  return output;
}
function visibleCanvas(image,maxOutput=1440){
  const maxSize=Math.min(512,maxOutput),scale=Math.min(1,maxSize/Math.max(image.naturalWidth,image.naturalHeight));
  const sample=document.createElement('canvas');
  sample.width=Math.max(1,Math.round(image.naturalWidth*scale));
  sample.height=Math.max(1,Math.round(image.naturalHeight*scale));
  const context=sample.getContext('2d',{willReadFrequently:true});
  context.drawImage(image,0,0,sample.width,sample.height);
  const pixels=context.getImageData(0,0,sample.width,sample.height).data;
  let left=sample.width,top=sample.height,right=-1,bottom=-1,sumX=0,sumY=0,weight=0;
  for(let y=0;y<sample.height;y++)for(let x=0;x<sample.width;x++){
    const alpha=pixels[(y*sample.width+x)*4+3];
    if(alpha<24)continue;
    if(x<left)left=x;if(x>right)right=x;
    if(y<top)top=y;if(y>bottom)bottom=y;
    sumX+=x*alpha;sumY+=y*alpha;weight+=alpha;
  }
  if(!weight)return null;
  const cx=sumX/weight,cy=sumY/weight;
  if(left<sample.width*.025&&top<sample.height*.025&&
    right>sample.width*.975&&bottom>sample.height*.975&&
    Math.abs(cx-sample.width/2)<sample.width*.025&&Math.abs(cy-sample.height/2)<sample.height*.025)
    return null;
  const padding=Math.max(2,Math.round(Math.max(right-left,bottom-top)*.025));
  const halfWidth=Math.max(cx-left,right+1-cx)+padding,
    halfHeight=Math.max(cy-top,bottom+1-cy)+padding;
  const outputScale=Math.min(1,maxOutput/Math.max(image.naturalWidth,image.naturalHeight));
  const ratioX=image.naturalWidth*outputScale/sample.width,ratioY=image.naturalHeight*outputScale/sample.height;
  const sx=Math.max(0,Math.floor(left*ratioX)),sy=Math.max(0,Math.floor(top*ratioY));
  const sw=Math.min(image.naturalWidth*outputScale-sx,Math.ceil((right+1)*ratioX)-sx),
    sh=Math.min(image.naturalHeight*outputScale-sy,Math.ceil((bottom+1)*ratioY)-sy);
  const trimmed=document.createElement('canvas');
  trimmed.width=Math.ceil(halfWidth*2*ratioX);trimmed.height=Math.ceil(halfHeight*2*ratioY);
  trimmed.getContext('2d').drawImage(image,
    sx/outputScale,sy/outputScale,sw/outputScale,sh/outputScale,
    Math.round(trimmed.width/2-cx*ratioX+sx),Math.round(trimmed.height/2-cy*ratioY+sy),sw,sh);
  return trimmed;
}
export function TapeAssetImage({asset,src,alt='',loading='lazy',priority=false,onFlatCrop,onDisplayReady,flattenTape=false,viewMode,loopZoom=2}){
  const image=useRef(null),canvas=useRef(null),processed=useRef(null),rows=useRef([]),
    [ready,setReady]=useState(false),[processedReady,setProcessedReady]=useState(false);
  const loopFlat=useRef(null),loopOffset=useRef(0),loopDrag=useRef(null);
  const [loaded,setLoaded]=useState(0);
  const crop=JSON.stringify(asset?.tapeFlatCrop??null),axis=asset?.tapeAxis==='y'?'y':
    asset?.tapeAxis==='x'?'x':Number(asset?.physicalWidthMM)>=Number(asset?.physicalHeightMM)?'x':'y';
  const mode=viewMode|| (flattenTape?'flat':'original');
  const tape=mode!=='original'&&asset?.kind==='tape',straighten=asset?.tapeStraightenRad??null;
  const autoImprint=asset?.kind==='seal'&&mode==='imprint'&&!asset.imprintProcessing?.blobId;
  const centerOriginal=mode==='original';
  const repeatKey=[asset?.tapeEffectiveLengthMM,asset?.tapeRepeatStartMM,asset?.tapeRepeatEndMM].join(':');
  useLayoutEffect(()=>{
    if(!tape)return;
    const original=image.current,view=mode==='stack'?rows.current[0]:canvas.current;
    if(!view)return;
    // Private images replace the placeholder by changing the DOM image src.
    // The React prop stays the placeholder, so caching by `src` can preserve
    // a 1px blank crop even after the real image has loaded.
    const actualSource=original?.currentSrc||original?.src||'';
    if(!original?.complete||original.naturalWidth<=1||original.naturalHeight<=1||
      actualSource.includes('#shiye-image=')){
      setReady(false);
      return;
    }
    const maxSize=priority?1440:480,key=JSON.stringify([actualSource,axis,crop,straighten,maxSize,mode,repeatKey,loopZoom,loopOffset.current]);
    const paint=flat=>{
      if(mode==='stack'){
        for(let i=0;i<3;i++){
          const row=rows.current[i];if(!row)continue;
          const sourceX=Math.round(flat.canvas.width*i/3);
          const sourceWidth=Math.min(flat.canvas.width-sourceX,
            Math.round(flat.canvas.width*(i+1)/3)-sourceX);
          row.width=sourceWidth;row.height=flat.canvas.height;
          row.getContext('2d').drawImage(flat.canvas,sourceX,0,sourceWidth,row.height,
            0,0,sourceWidth,row.height);
        }
      }else{
        view.width=flat.canvas.width;view.height=flat.canvas.height;
        view.getContext('2d').drawImage(flat.canvas,0,0);
      }
      onFlatCrop?.(flat.crop,{width:flat.canvas.width,height:flat.canvas.height});
      onDisplayReady?.(view);
      setReady(true);
    };
    const cached=mode==='loop'?null:getFlatView(key);
    if(cached){paint(cached);return;}
    setReady(false);
    // A 480 px crop is cheap; paint it on the next frame so scrolling or tapping
    // cannot postpone a visible tape preview indefinitely.
    const frame=requestAnimationFrame(()=>{try{
      const reused=mode==='loop'?null:getFlatView(key);
      if(reused){paint(reused);return;}
      const flat=tapeFlatCanvas(original,'x',asset.tapeFlatCrop,
        {maxSize,rotationRad:straighten??(axis==='y'?-Math.PI/2:0)});
      if(!flat)return;
      if(mode==='loop')loopFlat.current=flat.canvas;
      const displayed=tapeCoverCanvas(flat.canvas,asset,mode,loopZoom,loopOffset.current);
      const view={...flat,canvas:displayed};
      if(mode!=='loop')cacheFlatView(key,view);
      paint(view);
    }catch{/* Keep a blank placeholder instead of showing the untrimmed PNG. */}});
    return ()=>cancelAnimationFrame(frame);
  },[src,tape,crop,axis,straighten,loaded,mode,repeatKey,loopZoom]);
  useLayoutEffect(()=>{
    if(!autoImprint&&!centerOriginal){setProcessedReady(false);return;}
    setProcessedReady(false);
    const original=image.current,actualSource=original?.currentSrc||original?.src||'';
    if(!original?.complete||original.naturalWidth<=1||original.naturalHeight<=1||
      actualSource.includes('#shiye-image='))return;
    let cancelled=false;
    const frame=requestAnimationFrame(()=>{
      try{
        let result;
        if(autoImprint){
          const scale=Math.min(1,720/Math.max(original.naturalWidth,original.naturalHeight));
          const sampled=document.createElement('canvas');
          sampled.width=Math.max(1,Math.round(original.naturalWidth*scale));
          sampled.height=Math.max(1,Math.round(original.naturalHeight*scale));
          sampled.getContext('2d').drawImage(original,0,0,sampled.width,sampled.height);
          result=prepareImprint(sampled)?.canvas;
        }else result=visibleCanvas(original,priority?Infinity:480);
        if(cancelled||!result||!processed.current)return;
        processed.current.width=result.width;processed.current.height=result.height;
        processed.current.getContext('2d').drawImage(result,0,0);
        setProcessedReady(true);
      }catch{if(!cancelled)setProcessedReady(false);}
    });
    return ()=>{cancelled=true;cancelAnimationFrame(frame);};
  },[src,loaded,autoImprint,centerOriginal]);
  const moveLoop=event=>{
    if(!loopDrag.current||!loopFlat.current||!canvas.current)return;
    const offset=loopDrag.current.offset+(event.clientX-loopDrag.current.x)*canvas.current.width/
      Math.max(1,canvas.current.getBoundingClientRect().width);
    loopOffset.current=offset;
    const next=tapeCoverCanvas(loopFlat.current,asset,'loop',loopZoom,offset);
    canvas.current.width=next.width;canvas.current.height=next.height;
    canvas.current.getContext('2d').drawImage(next,0,0);
  };
  return <><img ref={image} data-asset-image-id={asset?.id} loading={tape?'eager':priority?'eager':loading}
    fetchPriority={priority?'high':undefined} decoding="async" src={src} alt={alt}
    aria-hidden={tape||undefined} onLoad={event=>{
      if(!tape)onDisplayReady?.(event.currentTarget);
      setLoaded(value=>value+1);
    }}
    style={tape?{position:'absolute',width:1,height:1,opacity:0,pointerEvents:'none'}:
      processedReady?{display:'none'}:undefined}/>
    {(autoImprint||centerOriginal)?<canvas ref={processed}
      className="centered-material-preview" style={processedReady?undefined:{display:'none',visibility:'hidden'}}
      role="img" aria-label={alt}/>:null}
    {tape&&mode==='stack'?<div className="tape-stack-preview" role="img" aria-label={alt}
      style={ready?undefined:{visibility:'hidden'}}>{[0,1,2].map(i=><canvas key={i}
        ref={element=>{rows.current[i]=element;}} className="tape-flat-preview" aria-hidden="true"/>)}</div>:
      tape?<canvas ref={canvas} className="tape-flat-preview" style={ready?undefined:{visibility:'hidden'}}
        role="img" aria-label={alt} onPointerDown={mode==='loop'&&priority?event=>{
          event.preventDefault();loopDrag.current={x:event.clientX,offset:loopOffset.current};
          event.currentTarget.setPointerCapture(event.pointerId);
        }:undefined} onPointerMove={mode==='loop'&&priority?moveLoop:undefined}
        onPointerUp={mode==='loop'&&priority?()=>{loopDrag.current=null;}:undefined}
        onPointerCancel={mode==='loop'&&priority?()=>{loopDrag.current=null;}:undefined}/>:null}</>;
}
