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
    const resize=()=>{finish();setHeight(limit);};
    addEventListener('resize',resize);
    return ()=>{removeEventListener('resize',resize);finish();};
  },[]);
  // Translate a fixed-height surface while tracking the finger. Fabric should
  // only refit the paper when the user commits the new height.
  function finish(e){
    const d=drag.current;
    if(!d||(e&&d.id!==e.pointerId))return;
    drag.current=null;
    cancelAnimationFrame(d.frame);
    const commit=e?.type==='pointerup';
    const next=commit&&d.moved?limit(d.height+d.y-e.clientY):d.height;
    d.panel.style.transform='';
    d.panel.style.height=next+'px';
    delete d.panel.dataset.resizing;
    if(commit){
      if(!d.moved)cycle();
      else setHeight(next);
    }
    if(d.moved)d.panel.dispatchEvent(new Event('tray-settled'));
  }
  const cycle=()=>setHeight(height<innerHeight*.3?limit(innerHeight*.39):height<cap()-10?cap():110);
  return createPortal(<section className="journal-tray" data-docked={!mobile} aria-label="工具面板" style={mobile?{height}:undefined}>
    {mobile?<button type="button" className="journal-grip" aria-label="拖动调节面板高度"
      onPointerDown={e=>{
        if(!e.isPrimary||e.button!==0)return;
        const panel=e.currentTarget.parentElement;
        drag.current={panel,y:e.clientY,height,id:e.pointerId,max:cap()};
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e=>{
        const d=drag.current;
        if(d?.id!==e.pointerId)return;
        if(!d.moved){
          if(Math.abs(e.clientY-d.y)<4)return;
          d.moved=true;
          d.panel.dataset.resizing='true';
          d.panel.style.height=d.max+'px';
        }
        d.next=limit(d.height+d.y-e.clientY);
        if(!d.frame)d.frame=requestAnimationFrame(()=>{
          d.frame=0;
          d.panel.style.transform='translate3d(0,'+(d.max-d.next)+'px,0)';
        });
      }}
      onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}
      onClick={e=>{if(!e.detail)cycle();}}
      onKeyDown={e=>{
        if(!['ArrowDown','ArrowUp'].includes(e.key))return;
        e.preventDefault();setHeight(limit(height+(e.key==='ArrowUp'?40:-40)));
      }}/>:null}
    <div ref={onHost} className="tray-content"/>
  </section>,document.body);
}
