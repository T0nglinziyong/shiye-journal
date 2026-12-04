import {useEffect,useRef} from 'react';

// A horizontal brush selects a range; the browser keeps ownership of vertical scrolling.
export function useBatchSelectionGesture({enabled,ids,selected,onChange,selector='[data-id]',scroll='page'}){
  const container=useRef(null),gesture=useRef(null),anchor=useRef(null),skipClick=useRef(0),listeners=useRef(null);
  const latest=useRef(null);
  latest.current={enabled,ids,selected,onChange,selector,scroll};
  useEffect(()=>{if(!enabled)anchor.current=null;},[enabled]);
  useEffect(()=>()=>{if(gesture.current?.frame)cancelAnimationFrame(gesture.current.frame);
    if(listeners.current){window.removeEventListener('pointermove',listeners.current.move);
      window.removeEventListener('pointerup',listeners.current.stop);
      window.removeEventListener('pointercancel',listeners.current.stop);}
  },[]);
  const indexAt=(x,y)=>{
    const root=container.current;if(!root)return -1;
    const cards=[...root.querySelectorAll(latest.current.selector)];
    const hit=document.elementFromPoint(x,y)?.closest?.(latest.current.selector);
    if(hit&&root.contains(hit))return cards.indexOf(hit);
    let best=-1,distance=Infinity;
    cards.forEach((card,index)=>{const r=card.getBoundingClientRect();
      const dx=Math.max(0,r.left-x,x-r.right),dy=Math.max(0,r.top-y,y-r.bottom);
      const value=dx*dx+dy*dy;if(value<distance){best=index;distance=value;}});
    return best;
  };
  const apply=()=>{
    const state=gesture.current;if(!state?.active)return;
    const end=indexAt(state.x,state.y),{ids,onChange}=latest.current;
    if(end<0||end===state.last)return;
    state.last=end;
    const range=ids.slice(Math.min(state.start,end),Math.max(state.start,end)+1);
    onChange(new Set([...state.base,...range]));
  };
  const autoScroll=()=>{
    const state=gesture.current;if(!state?.active)return;
    const root=container.current;
    const page=latest.current.scroll==='page';
    const box=page?{top:0,bottom:window.innerHeight}:root?.getBoundingClientRect();
    if(!box)return;
    const edge=56,top=Math.max(0,box.top+edge-state.y),bottom=Math.max(0,state.y-(box.bottom-edge));
    const delta=top?-(8+Math.min(28,top/edge*28)):bottom?8+Math.min(28,bottom/edge*28):0;
    if(delta){if(page)window.scrollBy(0,delta);else root.scrollTop+=delta;apply();
      state.frame=requestAnimationFrame(autoScroll);
    }else state.frame=0;
  };
  const stop=event=>{
    const state=gesture.current;if(!state||event?.pointerId!==undefined&&event.pointerId!==state.pointerId)return;
    if(state.frame)cancelAnimationFrame(state.frame);
    if(state.active)skipClick.current=Date.now()+120;
    gesture.current=null;
    if(listeners.current){window.removeEventListener('pointermove',listeners.current.move);
      window.removeEventListener('pointerup',listeners.current.stop);
      window.removeEventListener('pointercancel',listeners.current.stop);listeners.current=null;}
  };
  const move=event=>{
    const state=gesture.current;if(!state||event.pointerId!==state.pointerId)return;
    state.x=event.clientX;state.y=event.clientY;
    const dx=Math.abs(state.x-state.startX),dy=Math.abs(state.y-state.startY);
    if(!state.active){if(dy>10&&dy>dx*1.1){stop(event);return;}
      if(dx<12||dx<dy*1.2)return;
      state.active=true;anchor.current=state.start;
    }
    event.preventDefault();apply();
    if(!state.frame)state.frame=requestAnimationFrame(autoScroll);
  };
  const onPointerDownCapture=event=>{
    const {enabled,ids,selected,selector}=latest.current;
    if(!enabled||event.button!==0||event.shiftKey)return;
    skipClick.current=0;
    const card=event.target.closest?.(selector);
    if(!card||!container.current?.contains(card)||event.target.closest?.('[data-no-batch-brush]'))return;
    const index=ids.indexOf(card.dataset.selectId||card.dataset.id||card.dataset.pageId);
    if(index<0)return;
    gesture.current={pointerId:event.pointerId,start:index,last:-1,
      x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY,
      base:new Set(selected),active:false,frame:0};
    window.addEventListener('pointermove',move,{passive:false});
    window.addEventListener('pointerup',stop);
    window.addEventListener('pointercancel',stop);
    listeners.current={move,stop};
  };
  const onClickCapture=event=>{
    const {enabled,ids,selected,onChange,selector}=latest.current;
    if(!enabled)return;
    if(event.detail>0&&Date.now()<skipClick.current){event.preventDefault();event.stopPropagation();
      skipClick.current=0;return;}
    if(!event.shiftKey)return;
    const card=event.target.closest?.(selector);
    if(!card||!container.current?.contains(card))return;
    const index=ids.indexOf(card.dataset.selectId||card.dataset.id||card.dataset.pageId);
    if(index<0||anchor.current===null)return;
    event.preventDefault();event.stopPropagation();
    const range=ids.slice(Math.min(anchor.current,index),Math.max(anchor.current,index)+1);
    onChange(new Set([...selected,...range]));
  };
  const onClick=event=>{
    if(!latest.current.enabled||event.shiftKey)return;
    const card=event.target.closest?.(latest.current.selector);
    if(card&&container.current?.contains(card))anchor.current=latest.current.ids.indexOf(
      card.dataset.selectId||card.dataset.id||card.dataset.pageId);
  };
  return {ref:container,onPointerDownCapture,onClickCapture,onClick};
}
