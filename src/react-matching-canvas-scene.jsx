import React,{useEffect,useMemo,useRef,useState} from 'react';
import {renderSceneCanvas,decodeSceneImage} from './scene-renderer.js';
import {worldBox} from './scene-spatial.js';

// Matching and editing use one Scene page; this is only a lightweight view of it.
export function MatchingCanvasScene({page,loadAsset,selectedID,onSelect,onDeselect,onChange,revision=0}){
  const [preview,setPreview]=useState('');
  const root=useRef(null),gesture=useRef(null);
  useEffect(()=>{
    if(!page)return;
    let active=true;
    const single=page.pageMode==='single';
    const surface=single?{...page,canvas:{...page.canvas,width:page.canvas.width*2}}:page;
    void renderSceneCanvas(surface,{scale:480/Math.max(surface.canvas.width,surface.canvas.height),
      waitForFonts:false,drawBackground:false,includeParked:true,
      loadMaterialImage:async(id,node)=>decodeSceneImage(await loadAsset(id,node))})
      .then(result=>{if(active)setPreview(result.canvas.toDataURL('image/webp',.85));})
      .catch(()=>{if(active)setPreview('');});
    return ()=>{active=false;};
  },[page?.id,revision,loadAsset]);
  const nodes=useMemo(()=>(page?.layers||[])
    .filter(node=>!node.hidden)
    .flatMap(node=>{
      try{const box=worldBox(page,node.id);
        if(!(box.w>0&&box.h>0))return [];
        return [{entry:{kind:node.type,value:node},box}];
      }catch{return [];}
    }),[page,revision]);
  if(!page)return null;
  const surfaceWidth=page.canvas.width*(page.pageMode==='single'?2:1);
  const begin=(event,entry,box,mode)=>{
    if(event.pointerType==='mouse'&&event.button!==0)return;
    event.stopPropagation();event.preventDefault();onSelect(entry);
    const rect=root.current?.getBoundingClientRect();if(!rect)return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const cx=rect.left+box.cx/surfaceWidth*rect.width;
    const cy=rect.top+box.cy/page.canvas.height*rect.height;
    gesture.current={id:entry.value.id,element:event.currentTarget,mode,box,rect,
      x:event.clientX,y:event.clientY,cx,cy,
      radius:Math.max(1,Math.hypot(event.clientX-cx,event.clientY-cy)),
      angle:Math.atan2(event.clientY-cy,event.clientX-cx)};
  };
  const next=(drag,event)=>{
    if(drag.mode==='move')return {x:drag.box.cx+(event.clientX-drag.x)/drag.rect.width*surfaceWidth,
      y:drag.box.cy+(event.clientY-drag.y)/drag.rect.height*page.canvas.height,
      width:drag.box.w,height:drag.box.h,rotation:drag.box.rotation};
    const dx=event.clientX-drag.cx,dy=event.clientY-drag.cy;
    const scale=Math.max(.1,Math.min(10,Math.hypot(dx,dy)/drag.radius));
    return {x:drag.box.cx,y:drag.box.cy,width:drag.box.w*scale,height:drag.box.h*scale,
      rotation:drag.box.rotation+(Math.atan2(dy,dx)-drag.angle)*180/Math.PI};
  };
  const move=event=>{
    const drag=gesture.current;if(!drag||drag.element!==event.currentTarget)return;
    const value=next(drag,event),element=drag.mode==='transform'?drag.element.parentElement:drag.element;
    element.style.left=`${100*value.x/surfaceWidth}%`;
    element.style.top=`${100*value.y/page.canvas.height}%`;
    element.style.width=`${100*value.width/surfaceWidth}%`;
    element.style.height=`${100*value.height/page.canvas.height}%`;
    element.style.transform=`translate(-50%,-50%) rotate(${value.rotation}deg)`;
  };
  const end=event=>{
    const drag=gesture.current;if(!drag||drag.element!==event.currentTarget)return;
    gesture.current=null;
    const value=next(drag,event);
    if(Math.abs(value.x-drag.box.cx)+Math.abs(value.y-drag.box.cy)+
      Math.abs(value.width-drag.box.w)+Math.abs(value.height-drag.box.h)+
      Math.abs(value.rotation-drag.box.rotation)>0.01)onChange(drag.id,value);
  };
  return <div ref={root} className="match-canvas-scene" style={{width:'100%'}}
    onPointerDown={event=>{if(event.target===event.currentTarget)onDeselect?.();}}>
    {preview?<img className="match-canvas-scene-preview" src={preview} alt="本页画布预览"/>:null}
    {nodes.map(({entry,box})=><div key={entry.value.id} role="button" tabIndex={0}
      data-match-node={entry.value.id} data-match-asset={entry.kind==='material'?entry.value.assetID:undefined}
      className={`match-stage-item match-canvas-scene-hit ${selectedID===entry.value.id?'active':''}`}
      aria-label={`选择并移动${entry.kind==='material'?'素材':entry.kind==='text'?'文字':entry.kind==='shape'?'图形':'对象'}`}
      style={{left:`${100*box.cx/surfaceWidth}%`,top:`${100*box.cy/page.canvas.height}%`,
        width:`${100*box.w/surfaceWidth}%`,height:`${100*box.h/page.canvas.height}%`,
        transform:`translate(-50%,-50%) rotate(${box.rotation||0}deg)`}}
      onPointerDown={event=>begin(event,entry,box,'move')} onPointerMove={move}
      onPointerUp={end} onPointerCancel={end}
      onClick={event=>{event.stopPropagation();onSelect(entry);}}
      onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onSelect(entry);}}}>
      {selectedID===entry.value.id?<button type="button" className="match-stage-transform"
        aria-label="等比缩放并旋转对象" title="拖动以等比缩放和旋转"
        onPointerDown={event=>begin(event,entry,box,'transform')} onPointerMove={move}
        onPointerUp={end} onPointerCancel={end} onClick={event=>event.stopPropagation()}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.8 7.4a7.5 7.5 0 1 1-1.4 7.6M5.8 3.8v3.6h3.6"/></svg>
      </button>:null}
    </div>)}
  </div>;
}
