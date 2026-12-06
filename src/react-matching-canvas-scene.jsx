import React,{useEffect,useMemo,useState} from 'react';
import {renderSceneCanvas,decodeSceneImage} from './scene-renderer.js';
import {sceneLayerEntries} from './scene-v2.js';
import {worldBox} from './scene-spatial.js';

export function MatchingCanvasScene({page,loadAsset,selectedID,onSelect,revision=0}){
  const [preview,setPreview]=useState('');
  useEffect(()=>{
    if(!page)return;
    let active=true;
    void renderSceneCanvas(page,{scale:480/Math.max(page.canvas.width,page.canvas.height),
      waitForFonts:false,loadMaterialImage:async(id,node)=>decodeSceneImage(await loadAsset(id,node))})
      .then(result=>{if(active)setPreview(result.canvas.toDataURL('image/webp',.85));})
      .catch(()=>{if(active)setPreview('');});
    return ()=>{active=false;};
  },[page?.id,revision,loadAsset]);
  const nodes=useMemo(()=>sceneLayerEntries(page,{ink:true})
    .filter(entry=>!entry.value.hidden&&!entry.value.isParked)
    .flatMap(entry=>{
      try{const box=worldBox(page,entry.value.id);
        if(!(box.w>0&&box.h>0))return [];
        return [{entry,box}];
      }catch{return [];}
    }),[page,revision]);
  if(!page)return null;
  return <div className="match-canvas-scene" style={{width:page.pageMode==='single'?'50%':'100%'}}>
    {preview?<img className="match-canvas-scene-preview" src={preview} alt="本页画布预览"/>:null}
    {nodes.map(({entry,box})=><button key={entry.value.id} type="button"
      className={`match-canvas-scene-hit ${selectedID===entry.value.id?'active':''}`}
      aria-label={`选择${entry.kind==='material'?'素材':entry.kind==='text'?'文字':entry.kind==='shape'?'图形':'对象'}`}
      style={{left:`${100*box.cx/page.canvas.width}%`,top:`${100*box.cy/page.canvas.height}%`,
        width:`${100*box.w/page.canvas.width}%`,height:`${100*box.h/page.canvas.height}%`,
        transform:`translate(-50%,-50%) rotate(${box.rotation||0}deg)`}}
      onClick={event=>{event.stopPropagation();onSelect(entry);}}/>)}
  </div>;
}
