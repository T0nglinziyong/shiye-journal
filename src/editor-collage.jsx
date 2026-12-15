import {showDialog} from './input-focus.js';
import {placeGhost} from './editor-studio.jsx';
import {WorkPageFlip,pageFlipFrames} from './react-work-page-flip.jsx';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {iconMarkup} from './icons.js';
import {renderSceneCanvas,decodeSceneImage} from './scene-renderer.js';

function Glyph({name}){
  return <span aria-hidden="true" dangerouslySetInnerHTML={{__html:iconMarkup(name)}}/>;
}
export function EditorMaterialPanel({inline=false,children,shelf,onPin,onDismiss,page,materials,loadAsset,inactive,onDrop}){
  const panel=useRef(null),handle=useRef(null),gesture=useRef(null),ignore=useRef(false);
  const [expanded,expand]=useState(false);
  const [mobile,setMobile]=useState(innerWidth<700);
  const {pinned}=shelf;
  useLayoutEffect(()=>{
    const node=panel.current;
    // Preserve native momentum scrolling until a long press lifts a material.
    const hold=e=>{if(gesture.current?.ghost&&e.cancelable)e.preventDefault();};
    node.addEventListener('touchmove',hold,{passive:false});
    return ()=>{node.removeEventListener('touchmove',hold);cancel();};
  },[inline,mobile]);
  useEffect(()=>{
    const update=()=>setMobile(innerWidth<700);
    addEventListener('resize',update);
    return ()=>removeEventListener('resize',update);
  },[]);
  useEffect(()=>{
    if(inline)return;
    function outside(e){
      if(!inactive&&!pinned&&!panel.current?.contains(e.target)&&!e.target.closest('[data-studio-match],[data-val="material"],[data-popover-anchor="editor-match"],.collage-match,dialog'))onDismiss();
    }
    function escape(e){
      if(inactive||e.key!=='Escape'||document.querySelector('dialog[open]'))return;
      if(gesture.current)cancel();else onDismiss();
    }
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('keydown',escape);
    return ()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape);};
  },[inactive,pinned,onDismiss]);
  function cancel(){
    const g=gesture.current;
    if(!g)return;
    clearTimeout(g.timer);g.cleanup?.();g.ghost?.remove();panel.current?.classList.remove('dragging');
    gesture.current=null;
  }
  function start(e){
    ignore.current=false;
    const button=e.target.closest('button[data-material-id]:not([data-no-drop])');
    if(!button||!e.isPrimary||e.button!==0||gesture.current)return;
    const g=gesture.current={id:e.pointerId,x:e.clientX,y:e.clientY,touch:e.pointerType==='touch',
      asset:button.dataset.materialId,item:button.dataset.pickerItem};
    button.setPointerCapture(g.id);
    function lift(){
      if(g!==gesture.current||g.scrollOnly)return;
      ignore.current=true;
      const ghost=g.ghost=document.createElement('div');
      ghost.className='collage-ghost';
      document.body.append(ghost);panel.current.classList.add('dragging');
      g.cleanup=placeGhost(ghost,button,page,materials.find(a=>a.id===g.asset),
        g.item?page.items.find(i=>i.id===g.item):null,loadAsset);
      position(g,g.x,g.y);
    }
    g.lift=lift;
    if(g.touch)g.timer=setTimeout(lift,245);
  }
  function position(g,x,y){
    g.ghost.style.left=x+'px';g.ghost.style.top=y+'px';
    g.ghost.classList.toggle('over-paper',!!document.elementFromPoint(x,y)?.closest('#canvas-page'));
  }
  function move(e){
    const g=gesture.current;if(!g||e.pointerId!==g.id)return;
    if(!g.ghost&&Math.hypot(e.clientX-g.x,e.clientY-g.y)>6){
      if(g.touch){g.scrollOnly=true;ignore.current=true;clearTimeout(g.timer);}
      else g.lift();
    }
    if(g.ghost)position(g,e.clientX,e.clientY);
  }
  function end(e){
    const g=gesture.current;if(!g||g.id!==e.pointerId)return;
    const valid=g.ghost&&document.elementFromPoint(e.clientX,e.clientY)?.closest('#canvas-page');
    cancel();
    if(valid){expand(false);onDrop(g.asset,e.clientX,e.clientY,g.item);}
  }
  const content=<div className="swift-popover swift-picker-popover swift-material-picker collage-picker"
    ref={panel} hidden={inactive} role="dialog" aria-label="选择素材" data-pinned={pinned} data-expanded={expanded}
    onContextMenu={e=>e.preventDefault()} onDragStart={e=>e.preventDefault()}
    onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={cancel} onLostPointerCapture={cancel}
    onClickCapture={e=>{if(ignore.current&&e.detail){ignore.current=false;e.preventDefault();e.stopPropagation();}}}>
    <div className="collage-bar">
      <button className="collage-grip" type="button" aria-label={expanded?'收起面板':'展开面板'}
        onPointerDown={e=>{handle.current=e.clientY;e.currentTarget.setPointerCapture(e.pointerId);}}
        onPointerUp={e=>{const dy=e.clientY-handle.current;expand(Math.abs(dy)<12?!expanded:dy<0);}}
        onClick={e=>{if(!e.detail)expand(!expanded);}}/>
      <strong>{shelf.quickMatch?'智能搭配':'素材'}</strong><small>{pinned?'连续添加':'点按添加'} · {mobile?'长按拖放':'拖到纸面'}</small>
      <button type="button" aria-label={pinned?'取消固定':'固定面板'} aria-pressed={pinned} onClick={onPin}>
        <Glyph name="pin"/>{pinned?'已固定':'固定'}</button>
      <button type="button" aria-label="关闭素材" onClick={onDismiss}><Glyph name="close"/></button>
    </div>
    <div className="popover-content">{children}</div>
  </div>;
  return inline?content:createPortal(content,document.body);
}

export function BookReader({pages,initial,loadAsset,onClose}){
  const dialog=useRef(null),paper=useRef(null),swipe=useRef(null);
  const [index,setIndex]=useState(initial),[quiet,setQuiet]=useState(false);
  const [status,setStatus]=useState(''),page=pages[index];
  const [flip,showFlip]=useState(null),cache=useRef(new Map()),busy=useRef(false);
  const nav=useRef(null);
  async function turn(step){
    const target=index+step;
    if(!pages[target]||busy.current)return;
    const rect=paper.current.getBoundingClientRect();
    if(!rect.width||window.matchMedia('(prefers-reduced-motion: reduce)').matches){setIndex(target);return;}
    busy.current=true;
    try{
      const frames=await pageFlipFrames(page,pages[target],{width:rect.width,height:rect.height,
        displayMode:page.pageMode,loadAsset,forward:step>0,cache:cache.current});
      if(!paper.current)return;
      showFlip({frames:{...frames,duration:560},target});
    }catch{busy.current=false;setIndex(target);}
  }
  nav.current=turn;
  useLayoutEffect(()=>{
    const modal=dialog.current;showDialog(modal);
    const key=e=>{
      e.stopPropagation();
      if(['ArrowLeft','PageUp'].includes(e.key))nav.current(-1);
      if(['ArrowRight','PageDown'].includes(e.key))nav.current(1);
      if(e.key==='Escape'){e.preventDefault();onClose();}
    };
    window.addEventListener('keydown',key,true);
    return ()=>{window.removeEventListener('keydown',key,true);modal.close();};
  },[]);
  useEffect(()=>{
    let disposed=false;
    if(!paper.current.childElementCount)setStatus('正在载入…');
    renderSceneCanvas(page,{scale:Math.min(3,2400/Math.max(page.canvas.width,page.canvas.height)),
      loadMaterialImage:async(id,item)=>decodeSceneImage(await loadAsset(id,item))})
      .then(({canvas})=>{if(!disposed){paper.current.replaceChildren(canvas);setStatus('');busy.current=false;showFlip(null);}})
      .catch(()=>{if(!disposed){busy.current=false;showFlip(null);paper.current.replaceChildren();setStatus('本页暂时无法显示，请返回编辑检查素材');}});
    return ()=>{disposed=true;};
  },[page,loadAsset]);
  return createPortal(<dialog className="collage-reader" ref={dialog} aria-label="沉浸预览"
    onCancel={onClose} data-quiet={quiet}>
    <div className="reader-desk" onPointerDown={e=>{swipe.current=e.clientX;e.currentTarget.setPointerCapture(e.pointerId);}}
      onPointerUp={e=>{if(swipe.current==null)return;const dx=e.clientX-swipe.current;swipe.current=null;
        if(Math.abs(dx)>48)turn(dx<0?1:-1);else if(Math.abs(dx)<10)setQuiet(!quiet);}}
      onPointerCancel={()=>{swipe.current=null;}}>
      <div ref={paper} className="reader-paper" data-book={page.pageMode}/>
      {status?<span role="status">{status}</span>:null}
    </div>
    {flip?<WorkPageFlip frames={flip.frames} number={index+1} total={pages.length}
      onDone={()=>setIndex(flip.target)}/>:null}
    <button type="button" className="reader-exit"  onClick={onClose}><Glyph name="back"/>返回编辑</button>
    <nav><button type="button" aria-label="上一页" disabled={!index} onClick={()=>turn(-1)}><Glyph name="back"/></button>
      <span aria-live="polite">{index+1} / {pages.length}</span>
      <button type="button" aria-label="下一页" disabled={index===pages.length-1} onClick={()=>turn(1)}><Glyph name="next"/></button>
    </nav>
  </dialog>,document.body);
}
