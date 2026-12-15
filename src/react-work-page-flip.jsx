import React,{useLayoutEffect,useRef} from 'react';
import {createBook} from '@openpageflip/core';
import {draft as newDraft} from './domain.js';
import {renderSceneCanvas,decodeSceneImage} from './scene-renderer.js';
import {craftSceneHash} from './craft-fingerprint.js';

const MAX_CACHED_FLIP_PAGES=6;

function emptyNextPage(source){
  const page=newDraft({mode:source.pageMode==='spread'?'spread':'single',ratio:source.pageRatio,style:source.style});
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
  if(!spread)return canvas.toDataURL('image/png');
  const leaf=document.createElement('canvas');
  leaf.width=Math.ceil(canvas.width/2);leaf.height=canvas.height;
  leaf.getContext('2d').drawImage(canvas,left?0:canvas.width/2,0,canvas.width/2,canvas.height,
    0,0,leaf.width,leaf.height);
  return leaf.toDataURL('image/png');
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
      source:page.pageMode==='spread'?null:canvas.toDataURL('image/png'),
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
  const pending=pages.filter(Boolean).flatMap(view=>{
    const entry=viewOf(view),leafWidth=entry.leaves[0]?.page.pageMode==='spread'?width/2:width;
    return entry.leaves.map(leaf=>cachedPage(leaf.page,
      leaf.page.pageMode==='spread'?leafWidth*2:leafWidth,
      loadAsset,cache,{background:true}));
  });
  await Promise.allSettled(pending);
}

function viewOf(value){
  if(value?.leaves)return value;
  if(value?.pageMode==='spread')return {leaves:[{page:value,side:'left'},
    {page:value,side:'right'}]};
  return {leaves:[{page:value,side:'page'}]};
}

async function viewLeafImages(view,leafWidth,loadAsset,cache){
  const result=[];
  for(const leaf of view.leaves){
    const prepared=await cachedPage(leaf.page,
      leaf.page.pageMode==='spread'?leafWidth*2:leafWidth,loadAsset,cache);
    if(leaf.side==='page'&&leaf.page.pageMode==='spread')result.push(prepared.left,prepared.right);
    else result.push(leaf.side==='left'?prepared.left:leaf.side==='right'?prepared.right:prepared.source);
  }
  return result;
}

function blankLeaf(width,height){
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(width));
  canvas.height=Math.max(1,Math.round(height));
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fcfaf0';ctx.fillRect(0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/png');
}

// Only two adjacent logical pages are ever present in a turn. The live Fabric
// canvas stays mounted underneath and is swapped after the animation settles.
export async function pageFlipFrames(from,to,{width,height:displayHeight,loadAsset,forward=true,cache,displayMode}={}){
  const source=viewOf(from),target=to?viewOf(to):viewOf(emptyNextPage(source.leaves[0].page));
  const spread=displayMode?displayMode==='spread':source.leaves.length===2;
  const leafWidth=spread?width/2:width;
  const [first,second]=await Promise.all([
    viewLeafImages(source,leafWidth,loadAsset,cache),
    viewLeafImages(target,leafWidth,loadAsset,cache)
  ]);
  const height=displayHeight??Math.round(leafWidth*source.leaves[0].page.canvas.height/
    (source.leaves[0].page.canvas.width/(source.leaves[0].page.pageMode==='spread'?2:1)));
  const blank=spread?blankLeaf(leafWidth,height):null;
  const leaves=spread?[first[0],first[1]||blank,second[0],second[1]||blank]:
    [first[0],second[0]];
  return {
    leaves:forward?leaves:spread?[...leaves.slice(2),...leaves.slice(0,2)]:leaves.reverse(),
    spread,width,height,forward
  };
}

export function WorkPageFlip({frames,number,total,onDone,onTouchStart,onTouchMove,onTouchEnd,onTouchCancel}){
  const host=useRef(null);
  const finish=useRef(onDone);
  finish.current=onDone;
  useLayoutEffect(()=>{
    const element=host.current;
    if(!element)return;
    let active=true,book,timer,watchdog,ended=false;
    const done=()=>{if(active&&!ended){ended=true;clearTimeout(watchdog);finish.current();}};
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
        flipDuration:frames.duration||320,easing:t=>t*t*(3-2*t),autoSize:false,
        click:'off',drag:false,swipe:false,hover:false,shadows:true
      });
      const run=()=>{
        if(!active)return;
        const motion=frames.forward?book.flipNext():book.flipPrev();
        // Some mobile browsers never settle the animation promise when a new
        // flip interrupts it. Always release the overlay after the turn.
        watchdog=setTimeout(done,(frames.duration||320)+450);
        Promise.resolve(motion).then(done,done);
      };
      // The decoded source image is already visible under the book. One frame
      // is enough to lay out the page before starting the next turn.
      timer=requestAnimationFrame(run);
    }catch{
      done();
    }
    return ()=>{
      active=false;
      if(timer)cancelAnimationFrame(timer);
      clearTimeout(watchdog);
      book?.destroy();
    };
  },[frames]);
  const start=frames.forward?0:frames.spread?2:1;
  return <div className='work-page-flip-overlay' aria-hidden='true'
    onTouchStart={onTouchStart} onTouchMove={onTouchMove}
    onTouchEnd={onTouchEnd} onTouchCancel={onTouchCancel}>
    <div className='work-page-flip-underlay' style={{width:frames.width,height:frames.height}}>
      {frames.leaves.slice(start,start+(frames.spread?2:1)).map((src,index)=><img
        key={index} src={src} alt="" draggable="false"/>)}
    </div>
    <div ref={host} className='work-page-flip-book' style={{
      width:frames.width,height:frames.height
    }}/>
    <span className='work-page-flip-counter'>{number} / {total}</span>
  </div>;
}
