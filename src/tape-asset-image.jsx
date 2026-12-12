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
function tapeCoverCanvas(flat,asset,mode){
  if(mode!=='stack'&&mode!=='loop')return flat;
  const output=document.createElement('canvas'),ctx=output.getContext('2d');
  if(mode==='stack'){
    const rowWidth=Math.min(1200,Math.max(1,Math.round(flat.height*4.25)));
    const gap=Math.max(5,Math.round(flat.height*.13));
    output.width=rowWidth;
    output.height=flat.height*3+gap*2;
    for(let row=0;row<3;row++){
      let sourceX=(row*rowWidth)%flat.width,destinationX=0;
      while(destinationX<rowWidth){
        const piece=Math.min(flat.width-sourceX,rowWidth-destinationX);
        ctx.drawImage(flat,sourceX,0,piece,flat.height,
          destinationX,row*(flat.height+gap),piece,flat.height);
        destinationX+=piece;
        sourceX=0;
      }
    }
    return output;
  }
  const length=Number(asset.tapeEffectiveLengthMM),start=Number(asset.tapeRepeatStartMM),
    end=Number(asset.tapeRepeatEndMM);
  if(!(length>0&&end>start))return flat;
  const left=Math.max(0,Math.min(flat.width-1,Math.round(flat.width*start/length))),
    width=Math.max(1,Math.min(flat.width-left,Math.round(flat.width*(end-start)/length)));
  output.width=Math.min(1200,Math.max(flat.width,width*3));output.height=flat.height;
  for(let x=0;x<output.width;x+=width)ctx.drawImage(flat,left,0,width,flat.height,x,0,width,flat.height);
  return output;
}
export function TapeAssetImage({asset,src,alt='',loading='lazy',priority=false,onFlatCrop,onDisplayReady,flattenTape=false,viewMode}){
  const image=useRef(null),canvas=useRef(null),[ready,setReady]=useState(false);
  const [loaded,setLoaded]=useState(0);
  const crop=JSON.stringify(asset?.tapeFlatCrop??null),axis=asset?.tapeAxis==='y'?'y':
    asset?.tapeAxis==='x'?'x':Number(asset?.physicalWidthMM)>=Number(asset?.physicalHeightMM)?'x':'y';
  const mode=viewMode|| (flattenTape?'flat':'original');
  const tape=mode!=='original'&&asset?.kind==='tape',straighten=asset?.tapeStraightenRad??null;
  const repeatKey=[asset?.tapeEffectiveLengthMM,asset?.tapeRepeatStartMM,asset?.tapeRepeatEndMM].join(':');
  useLayoutEffect(()=>{
    if(!tape)return;
    const original=image.current,view=canvas.current;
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
    const maxSize=priority?640:480,key=JSON.stringify([actualSource,axis,crop,straighten,maxSize,mode,repeatKey]);
    const paint=flat=>{
      view.width=flat.canvas.width;view.height=flat.canvas.height;
      view.getContext('2d').drawImage(flat.canvas,0,0);
      onFlatCrop?.(flat.crop,{width:view.width,height:view.height});
      onDisplayReady?.(view);
      setReady(true);
    };
    const cached=getFlatView(key);
    if(cached){paint(cached);return;}
    setReady(false);
    // A 480 px crop is cheap; paint it on the next frame so scrolling or tapping
    // cannot postpone a visible tape preview indefinitely.
    const frame=requestAnimationFrame(()=>{try{
      const reused=getFlatView(key);
      if(reused){paint(reused);return;}
      const flat=tapeFlatCanvas(original,straighten===null?axis:'x',asset.tapeFlatCrop,
        {maxSize,rotationRad:straighten??0});
      if(!flat)return;
      const displayed=tapeCoverCanvas(flat.canvas,asset,mode);
      const view={...flat,canvas:displayed};
      cacheFlatView(key,view);paint(view);
    }catch{/* Keep a blank placeholder instead of showing the untrimmed PNG. */}});
    return ()=>cancelAnimationFrame(frame);
  },[src,tape,crop,axis,straighten,loaded,mode,repeatKey]);
  return <><img ref={image} data-asset-image-id={asset?.id} loading={tape?'eager':priority?'eager':loading}
    fetchPriority={priority?'high':undefined} decoding="async" src={src} alt={alt}
    aria-hidden={tape||undefined} onLoad={event=>{
      if(!tape)onDisplayReady?.(event.currentTarget);
      setLoaded(value=>value+1);
    }}
    style={tape?{position:'absolute',width:1,height:1,opacity:0,pointerEvents:'none'}:undefined}/>
    {tape?<canvas ref={canvas} className="tape-flat-preview" style={ready?undefined:{visibility:'hidden'}}
      role="img" aria-label={alt}/>:null}</>;
}
