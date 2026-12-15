import React,{useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';

export function useMobileEditor(){
  const [mobile,setMobile]=useState(innerWidth<700);
  useLayoutEffect(()=>{
    const resize=()=>setMobile(innerWidth<700);
    addEventListener('resize',resize);
    return ()=>removeEventListener('resize',resize);
  },[]);
  return mobile;
}

const cap=()=>Math.max(110,Math.min(innerHeight-254,Math.round(innerHeight*.69)));
const limit=h=>Math.round(Math.max(110,Math.min(cap(),h)));
export function WorkbenchTray({mobile,onHost}){
  const [height,setHeight]=useState(()=>limit(innerHeight*.39));
  const drag=useRef(null);
  useLayoutEffect(()=>{
    const resize=()=>setHeight(limit);
    addEventListener('resize',resize);
    return ()=>removeEventListener('resize',resize);
  },[]);
  const cycle=()=>setHeight(height<innerHeight*.3?limit(innerHeight*.39):height<cap()-10?cap():110);
  return createPortal(<section className="journal-tray" data-docked={!mobile} aria-label="工具面板" style={mobile?{height}:undefined}>
    {mobile?<button type="button" className="journal-grip" aria-label="拖动调节面板高度"
      onPointerDown={e=>{
        if(!e.isPrimary||e.button!==0)return;
        drag.current={y:e.clientY,height,id:e.pointerId};e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e=>{
        const d=drag.current;
        if(d?.id===e.pointerId)setHeight(limit(d.height+d.y-e.clientY));
      }}
      onPointerUp={e=>{
        if(drag.current?.id===e.pointerId&&Math.abs(e.clientY-drag.current.y)<4)cycle();
        drag.current=null;
      }}
      onLostPointerCapture={()=>{drag.current=null;}}
      onClick={e=>{if(!e.detail)cycle();}}
      onKeyDown={e=>{
        if(!['ArrowDown','ArrowUp'].includes(e.key))return;
        e.preventDefault();setHeight(limit(height+(e.key==='ArrowUp'?40:-40)));
      }}/>:null}
    <div ref={onHost} className="tray-content"/>
  </section>,document.body);
}
