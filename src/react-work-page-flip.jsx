import React,{useLayoutEffect,useRef} from 'react';
import {createBook} from '@openpageflip/core';
import {draft as newDraft} from './domain.js';
import {renderSceneCanvas,decodeSceneImage} from './scene-renderer.js';
import {craftSceneHash} from './craft-fingerprint.js';

const MAX_CACHED_FLIP_PAGES=6;

function emptyNextPage(source){
  const page=newDraft({mode:source.pageMode,ratio:source.pageRatio,style:source.style});
  page.paperColor=source.paperColor;
  page.paperPattern=source.paperPattern;
  page.paperBackground=structuredClone(source.paperBackground||null);
  return page;
}

async function imageOf(page,width,loadAsset,{background=false}={}){
  const result=await renderSceneCanvas(page,{
    scale:width/page.canvas.width,
    loadMaterialImage:async(id,node)=>decodeSceneImage(await loadAsset(id,node)),
    backgroundYield:background?()=>new Promise(resolve=>setTimeout(resolve,0)):undefined
  });
  return result.canvas;
}

function leafImage(canvas,left,spread){
  if(!spread)return canvas.toDataURL('image/webp',.94);
  const leaf=document.createElement('canvas');
  leaf.width=Math.ceil(canvas.width/2);leaf.height=canvas.height;
  leaf.getContext('2d').drawImage(canvas,left?0:canvas.width/2,0,canvas.width/2,canvas.height,
    0,0,leaf.width,leaf.height);
  return leaf.toDataURL('image/webp',.94);
}

async function decodeLeaves(sources){
  await Promise.all(sources.map(async source=>{
    const image=new Image();
    image.src=source;
    try{await image.decode();}catch{/* A failed preview still falls back to the live page. */}
  }));
}

function cachedPage(page,width,loadAsset,cache,{background=false}={}){
  // A spread must have two whole-pixel leaves or the center seam can shimmer.
  const size=page.pageMode==='spread'?Math.max(2,Math.round(width/2)*2):Math.round(width);
  const key=size+':'+craftSceneHash(page);
  const existing=cache?.get(key);
  if(existing){
    cache.delete(key);cache.set(key,existing);
    return existing;
  }
  const pending=imageOf(page,size,loadAsset,{background}).then(async canvas=>{
    const prepared={
      source:page.pageMode==='spread'?null:canvas.toDataURL('image/webp',.94),
      left:page.pageMode==='spread'?leafImage(canvas,true,true):null,
      right:page.pageMode==='spread'?leafImage(canvas,false,true):null,
      width:canvas.width,height:canvas.height
    };
    // Decode while the editor is idle; a cached turn can mount immediately.
    await decodeLeaves(page.pageMode==='spread'?[prepared.left,prepared.right]:[prepared.source]);
    return prepared;
  }).catch(error=>{cache?.delete(key);throw error;});
  if(cache){
    cache.set(key,pending);
    while(cache.size>MAX_CACHED_FLIP_PAGES)cache.delete(cache.keys().next().value);
  }
  return pending;
}

// Prepare the current and neighboring pages after the live canvas paints. A
// pending render is shared with a swipe instead of starting a second render.
export async function warmPageFlipPages(pages,width,loadAsset,cache){
  await Promise.allSettled(pages.filter(Boolean).map(page=>
    cachedPage(page,width,loadAsset,cache,{background:true})));
}

// Only two adjacent logical pages are ever present in a turn. The live Fabric
// canvas stays mounted underneath and is swapped after the animation settles.
export async function pageFlipFrames(from,to,{width,loadAsset,forward=true,cache}={}){
  const target=to||emptyNextPage(from);
  const [first,second]=await Promise.all([
    cachedPage(from,width,loadAsset,cache),cachedPage(target,width,loadAsset,cache)
  ]);
  const spread=from.pageMode==='spread';
  const leaves=spread?
    [first.left,first.right,second.left,second.right]:
    [first.source,second.source];
  return {
    leaves:forward?leaves:spread?[...leaves.slice(2),...leaves.slice(0,2)]:leaves.reverse(),
    spread,width:first.width,height:first.height,forward
  };
}

export function WorkPageFlip({frames,number,total,onDone}){
  const host=useRef(null);
  const finish=useRef(onDone);
  finish.current=onDone;
  useLayoutEffect(()=>{
    const element=host.current;
    if(!element)return;
    let active=true,book,timer;
    try{
      for(const source of frames.leaves){
        const page=document.createElement('div');
        page.className='work-page-flip-leaf';
        const img=document.createElement('img');img.src=source;img.alt='';
        page.append(img);element.append(page);
      }
      book=createBook(element,{
        width:frames.spread?frames.width/2:frames.width,
        height:frames.height,size:'fixed',layout:frames.spread?'spread':'single',
        cover:false,startPage:frames.forward?0:(frames.spread?2:1),
        flipDuration:480,easing:t=>t*t*(3-2*t),autoSize:false,
        click:'off',drag:false,swipe:false,hover:false,shadows:true
      });
      const run=()=>{
        if(!active)return;
        const motion=frames.forward?book.flipNext():book.flipPrev();
        Promise.resolve(motion).then(()=>{if(active)finish.current();},()=>{if(active)finish.current();});
      };
      // Give the browser one painted frame of the starting spread before folding.
      timer=requestAnimationFrame(()=>{timer=requestAnimationFrame(run);});
    }catch{
      if(active)finish.current();
    }
    return ()=>{
      active=false;
      if(timer)cancelAnimationFrame(timer);
      book?.destroy();
    };
  },[frames]);
  return <div className='work-page-flip-overlay' aria-hidden='true'>
    <div ref={host} className='work-page-flip-book' style={{
      width:frames.width,height:frames.height
    }}/>
    <span className='work-page-flip-counter'>{number} / {total}</span>
  </div>;
}
