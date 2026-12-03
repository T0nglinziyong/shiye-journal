import React,{useLayoutEffect,useRef} from 'react';
import {createBook} from '@openpageflip/core';
import {draft as newDraft} from './domain.js';
import {renderSceneCanvas,decodeSceneImage} from './scene-renderer.js';

function emptyNextPage(source){
  const page=newDraft({mode:source.pageMode,ratio:source.pageRatio,style:source.style});
  page.paperColor=source.paperColor;
  page.paperPattern=source.paperPattern;
  page.paperBackground=structuredClone(source.paperBackground||null);
  return page;
}

async function imageOf(page,width,loadAsset){
  const result=await renderSceneCanvas(page,{
    scale:width/page.canvas.width,
    loadMaterialImage:async(id,node)=>decodeSceneImage(await loadAsset(id,node))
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

// Only two adjacent logical pages are ever present in a turn. The live Fabric
// canvas stays mounted underneath and is swapped after the animation settles.
export async function pageFlipFrames(from,to,{width,loadAsset,forward=true}={}){
  const target=to||emptyNextPage(from);
  const [first,second]=await Promise.all([
    imageOf(from,width,loadAsset),imageOf(target,width,loadAsset)
  ]);
  const spread=from.pageMode==='spread';
  const leaves=spread?
    [leafImage(first,true,true),leafImage(first,false,true),
      leafImage(second,true,true),leafImage(second,false,true)]:
    [leafImage(first,false,false),leafImage(second,false,false)];
  // The overlay is mounted only after its first frame can paint. Otherwise a
  // freshly decoded data URL may briefly reveal the empty book background.
  await decodeLeaves(leaves);
  return {
    leaves:forward?leaves:spread?[...leaves.slice(2),...leaves.slice(0,2)]:leaves.reverse(),
    spread,width,height:Math.round(first.height),forward
  };
}

export function WorkPageFlip({frames,number,total,onDone,settling=false}){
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
    {!settling?<span className='work-page-flip-counter'>{number} / {total}</span>:null}
  </div>;
}
