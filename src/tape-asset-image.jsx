import React,{useLayoutEffect,useRef,useState} from 'react';
import {tapeFlatCanvas} from './tape-flat-crop.js';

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
function tapeCoverCanvas(flat,asset,mode,zoom=2,offset=0){
  if(mode!=='stack'&&mode!=='loop')return flat;
  const output=document.createElement('canvas'),ctx=output.getContext('2d');
  if(mode==='stack'){
    output.width=Math.min(2400,Math.max(flat.width,Math.round(flat.height*12.75)));
    output.height=flat.height;
    ctx.drawImage(flat,0,0);
    const length=Number(asset.tapeEffectiveLengthMM),start=Number(asset.tapeRepeatStartMM),
      end=Number(asset.tapeRepeatEndMM),valid=length>0&&end>start;
    const repeatStart=valid?Math.max(0,Math.min(flat.width-1,Math.round(flat.width*start/length))):0;
    const repeatWidth=valid?Math.max(1,Math.min(flat.width-repeatStart,
      Math.round(flat.width*(end-start)/length))):flat.width;
    for(let x=flat.width;x<output.width;x+=repeatWidth){
      const width=Math.min(repeatWidth,output.width-x);
      ctx.drawImage(flat,repeatStart,0,width,flat.height,x,0,width,flat.height);
    }
    return output;
  }
  const length=Number(asset.tapeEffectiveLengthMM),start=Number(asset.tapeRepeatStartMM),
    end=Number(asset.tapeRepeatEndMM);
  if(!(length>0&&end>start))return flat;
  const left=Math.max(0,Math.min(flat.width-1,Math.round(flat.width*start/length))),
    width=Math.max(1,Math.min(flat.width-left,Math.round(flat.width*(end-start)/length)));
  output.width=Math.min(1200,Math.max(300,Math.round(flat.height*6.8/zoom)));
  output.height=flat.height;
  const shift=((offset%width)+width)%width;
  for(let x=shift-width;x<output.width;x+=width)
    ctx.drawImage(flat,left,0,width,flat.height,x,0,width,flat.height);
  return output;
}
export function TapeAssetImage({asset,src,alt='',loading='lazy',priority=false,onFlatCrop,onDisplayReady,flattenTape=false,viewMode,loopZoom=2}){
  const image=useRef(null),canvas=useRef(null),rows=useRef([]),[ready,setReady]=useState(false);
  const loopFlat=useRef(null),loopOffset=useRef(0),loopDrag=useRef(null);
  const [loaded,setLoaded]=useState(0);
  const crop=JSON.stringify(asset?.tapeFlatCrop??null),axis=asset?.tapeAxis==='y'?'y':
    asset?.tapeAxis==='x'?'x':Number(asset?.physicalWidthMM)>=Number(asset?.physicalHeightMM)?'x':'y';
  const mode=viewMode|| (flattenTape?'flat':'original');
  const tape=mode!=='original'&&asset?.kind==='tape',straighten=asset?.tapeStraightenRad??null;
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
      const flat=tapeFlatCanvas(original,straighten===null?axis:'x',asset.tapeFlatCrop,
        {maxSize,rotationRad:straighten??0});
      if(!flat)return;
      if(mode==='loop')loopFlat.current=flat.canvas;
      const displayed=tapeCoverCanvas(flat.canvas,asset,mode,loopZoom,loopOffset.current);
      const view={...flat,canvas:displayed};
      if(mode!=='loop')cacheFlatView(key,view);
      paint(view);
    }catch{/* Keep a blank placeholder instead of showing the untrimmed PNG. */}});
    return ()=>cancelAnimationFrame(frame);
  },[src,tape,crop,axis,straighten,loaded,mode,repeatKey,loopZoom]);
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
    style={tape?{position:'absolute',width:1,height:1,opacity:0,pointerEvents:'none'}:undefined}/>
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
