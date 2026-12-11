// Inner panels own the gesture only while they can actually scroll. On a
// short list, chaining must remain available to the surrounding page.
const PANELS='.inventory-insight-scroll,.asset-inventory-scroll,.inspector-scroll,'+
  '.match-rec-grid,.project-cover-library-body,.canvas-picker-grid,'+
  '.matching-page [data-match-scroll],[data-scroll-boundary]';

export function installScrollBoundaryPolicy(root){
  if(!root||typeof MutationObserver!=='function')return ()=>{};
  let frame=0,disposed=false;
  const observed=new Set();
  const resize=typeof ResizeObserver==='function'?new ResizeObserver(()=>schedule()):null;
  const update=()=>{
    frame=0;if(disposed)return;
    const panels=[...root.querySelectorAll(PANELS)];
    for(const panel of observed)if(!panel.isConnected||!root.contains(panel)){
      resize?.unobserve(panel);observed.delete(panel);
    }
    for(const panel of panels){
      if(resize&&!observed.has(panel)){observed.add(panel);resize.observe(panel);}
      const overflow=getComputedStyle(panel).overflowY;
      if(overflow!=='auto'&&overflow!=='scroll')continue;
      const scrollable=panel.scrollHeight>panel.clientHeight+1;
      const next=scrollable?'':'auto';
      if(panel.style.overscrollBehaviorY!==next)panel.style.overscrollBehaviorY=next;
    }
  };
  const schedule=()=>{if(!frame&&!disposed)frame=requestAnimationFrame(update);};
  const mutation=new MutationObserver(schedule);
  mutation.observe(root,{childList:true,subtree:true});
  root.addEventListener('load',schedule,true);
  schedule();
  return ()=>{disposed=true;if(frame)cancelAnimationFrame(frame);mutation.disconnect();
    resize?.disconnect();observed.clear();root.removeEventListener('load',schedule,true);};
}
