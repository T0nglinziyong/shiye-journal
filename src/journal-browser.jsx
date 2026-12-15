import {showDialog} from './input-focus.js';
import {popupPlacement} from './popover-placement.js';
import {drawBook} from './book-turn.js';
import React,{useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {renderSceneCanvas,decodeSceneImage} from './scene-renderer.js';
import {iconMarkup} from './icons.js';
import {WorkPageOverview} from './react-work-pages.jsx';
import {craftSceneHash} from './craft-fingerprint.js';

const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function Icon({name}){return <span aria-hidden="true" dangerouslySetInnerHTML={{__html:iconMarkup(name)}}/>;}

export function JournalBrowser({project,projects,pages,initial,entryRect,returnPage,startMode,loadAsset,onExit,onEdit,onAction}){
  const [mode,setMode]=useState(startMode),[index,setIndex]=useState(initial);
  const [menu,setMenu]=useState(null);
  const dialog=useRef(null),canvas=useRef(null),control=useRef(null),edit=useRef(null),latest=useRef(null);
  const back=()=>returnPage?onEdit(returnPage):onExit();
  latest.current={onEdit,onExit,back,index,mode,menu};
  const hashes=pages.map(p=>p.id).join('|');
  const origin=useRef(entryRect);
  const pointed=useRef(pages[initial]?.id);
  useLayoutEffect(()=>{
    const focus=pages.findIndex(p=>p.id===pointed.current);
    const n=focus<0?clamp(index,0,pages.length-1):focus;
    pointed.current=pages[n]?.id;latest.current.index=n;setIndex(n);
    setMenu(null);
    if(mode==='grid')dialog.current?.querySelector('.work-page-tile.active')?.scrollIntoView?.({block:'nearest'});
  },[mode,hashes]);
  useLayoutEffect(()=>{
    const modal=dialog.current;showDialog(modal);
    function key(e){
      // Let the inner dialog handle Escape without closing the reader.
      if(latest.current.menu){e.stopPropagation();return;}
      if(e.target.closest('input,select,textarea,[contenteditable=true]')&&e.key!=='Escape')return;
      e.stopPropagation();
      const v=latest.current;
      if(e.key==='Escape'){e.preventDefault();v.back();return;}
      if(v.mode!=='fan')return;
      const inc={ArrowLeft:-1,ArrowRight:1,PageUp:-1,PageDown:1}[e.key];
      if(inc){e.preventDefault();control.current?.step(inc);}
      if(e.key==='Enter'&&!e.target.closest('button'))edit.current?.(v.index);
    }
    window.addEventListener('keydown',key,true);
    return ()=>{window.removeEventListener('keydown',key,true);modal.close();};
  },[]);
  const cache=useRef(new Map());
  edit.current=target=>{
    if(!pages[target]||dialog.current.dataset.opening)return;
    const node=canvas.current;
    const run=()=>{if(dialog.current?.open)latest.current.onEdit(pages[target].id);};
    if(!node?.animate||matchMedia('(prefers-reduced-motion:reduce)').matches){run();return;}
    dialog.current.dataset.opening='true';
    node.animate([{transform:'scale(1)'},{transform:'scale(1.13)',opacity:.4}],{duration:170,easing:'ease-out'}).finished.then(run,()=>{});
  };
  useLayoutEffect(()=>{
    if(mode!=='fan'||!canvas.current)return;
    const node=canvas.current,images=new Map(),pending=new Set();
    const motion=!matchMedia('(prefers-reduced-motion:reduce)').matches;
    let alive=true,pos=clamp(latest.current.index,0,pages.length-1),target=pos,frame=0,start=null,bounds=[],shown=-1,prev=0;
    const limit=v=>clamp(v,0,pages.length-1);
    let repaint=0,fan=0,opening=1,intro,animation;
    const draw=()=>{bounds=drawBook(node,pos,pages,images,fan,opening);};
    const queueDraw=()=>{if(!repaint)repaint=requestAnimationFrame(()=>{repaint=0;draw();});};
    // Start with the current sheet. Bound concurrent decodes when sweeping
    // through a large book, skipping any page that is no longer nearby.
    const neighbors=[0,1,-1,2,-2,3,-3];
    const pump=()=>{
      for(const k of neighbors){
        if(pending.size>=3)break;
        load(shown+k);
      }
    };
    const load=i=>{
      if(images.has(i)||pending.has(i)||!pages[i])return;
      const page=pages[i],key=page.id+':'+craftSceneHash(page);
      if(cache.current.has(key)){images.set(i,cache.current.get(key));return;}
      pending.add(i);
      renderSceneCanvas(page,{scale:Math.min(2,Math.min(1700,Math.max(850,node.width))/Math.max(page.canvas.width,page.canvas.height)),
        loadMaterialImage:async(id,item)=>decodeSceneImage(await loadAsset(id,item))})
        .then(({canvas:img})=>{
          if(!alive||Math.abs(i-shown)>3)return;
          images.set(i,img);cache.current.set(key,img);
          while(cache.current.size>9)cache.current.delete(cache.current.keys().next().value);
        }).catch(()=>images.set(i,false)).finally(()=>{pending.delete(i);if(alive){pump();queueDraw();}});
    };
    const update=()=>{
      const n=Math.round(pos);
      if(n!==shown){
        shown=n;pointed.current=pages[n]?.id;setIndex(n);
        for(const i of images.keys())if(Math.abs(n-i)>3)images.delete(i);
        pump();
      }
      draw();
    };
    const tick=now=>{
      frame=0;
      const dt=prev?Math.min(40,now-prev):16;prev=now;
      const before=pos;
      if(start)pos=target;
      else if(motion){
        const gap=target-pos;
        // Cruise through intermediate leaves, then brake on the target.
        const delta=gap*(1-Math.exp(-dt/88));
        pos+=clamp(delta,-dt/115,dt/115);
        if(Math.abs(target-pos)<.002)pos=target;
      }else pos=target;
      const speed=Math.abs(pos-before)/dt;
      const width=motion?clamp((speed-.0018)*132,0,1):0;
      fan+=(width-fan)*(1-Math.exp(-dt/(width>fan?44:74)));
      if(fan<.005)fan=0;
      update();
      if(pos!==target||fan>0)frame=requestAnimationFrame(tick);
    };
    function schedule(){
      if(!frame){
        if(performance.now()-prev>110)prev=0;
        frame=requestAnimationFrame(tick);
      }
    }
    function finishIntro(){
      if(opening===1)return;
      cancelAnimationFrame(intro);animation?.cancel();opening=1;draw();
    }
    function go(n){finishIntro();target=limit(n);schedule();}
    function freeze(){
      finishIntro();
      cancelAnimationFrame(frame);frame=0;fan=0;start=null;
      pos=target=Math.round(pos);update();return pos;
    }
    control.current={step:n=>go(Math.round(target)+n),freeze,seek:n=>{
      pos=limit(n);freeze();
    }};
    function resize(){
      const scale=Math.min(2,devicePixelRatio||1);
      node.width=Math.max(1,Math.round(node.clientWidth*scale));
      node.height=Math.max(1,Math.round(node.clientHeight*scale));
      update();
    }
    const observer=new ResizeObserver(resize);observer.observe(node);resize();
    const from=origin.current;
    origin.current=null;
    if(motion&&from?.width&&node.animate){
      const box=node.getBoundingClientRect(),book=bounds[0];
      const x=from.left+from.width/2-box.left-box.width/2;
      const y=from.top+from.height/2-box.top-box.height/2;
      const scale=clamp(from.height*node.height/(box.height*(book.bottom-book.top)),.22,.82);
      const duration=480;
      for(const bar of dialog.current.querySelectorAll(':scope > header,:scope > footer')){
        bar.animate([{opacity:0},{opacity:1}],{duration:320,easing:'ease-out'});
      }
      animation=node.animate([{transform:`translate(${x}px,${y}px) scale(${scale})`,opacity:.2},
        {transform:'none',opacity:1}],{duration,easing:'cubic-bezier(.22,.7,.22,1)'});
      const began=performance.now();
      const open=now=>{
        const t=clamp((now-began)/duration,0,1);
        opening=.04+.96*t*t*(3-2*t);
        draw();
        if(t<1)intro=requestAnimationFrame(open);
      };
      open(began);
    }
    function down(e){
      if(!e.isPrimary||e.button!==0)return;
      finishIntro();target=pos;
      node.setPointerCapture(e.pointerId);
      start={x:e.clientX,y:e.clientY,pos,t:e.timeStamp,last:e.clientX,speed:0,id:e.pointerId,drag:false};
    }
    function move(e){
      if(!start||start.id!==e.pointerId)return;
      if(Math.abs(e.clientX-start.x)<5&&!start.drag)return;
      start.drag=true;
      const step=clamp(node.clientWidth*.46,120,360);
      start.speed=start.speed*.45+.55*(start.last-e.clientX)/Math.max(10,e.timeStamp-start.t)/step;
      start.last=e.clientX;start.t=e.timeStamp;
      target=limit(start.pos+(start.x-e.clientX)/step);schedule();
    }
    function up(e){
      if(!start||start.id!==e.pointerId)return;
      const s=start;start=null;
      if(e.type!=='pointerup'){go(Math.round(pos));return;}
      if(s.drag){
        const drift=e.timeStamp-s.t<85?clamp(s.speed*91,-3.8,3.8):0;
        pos=target;
        go(Math.round(pos+drift));return;
      }
      if(Math.abs(e.clientY-s.y)>12){go(Math.round(pos));return;}
      const rect=node.getBoundingClientRect();
      const x=(e.clientX-rect.left)*node.width/rect.width,y=(e.clientY-rect.top)*node.height/rect.height;
      const hit=bounds.find(b=>x>=b.left&&x<=b.right&&y>=b.top&&y<=b.bottom);
      const overBook=bounds[0]&&y>=bounds[0].top&&y<=bounds[0].bottom;
      const inStack=overBook&&x>=bounds[0].outerLeft&&x<=bounds[0].outerRight;
      if(!inStack&&Math.abs(e.clientX-s.x)<5&&pos===target){latest.current.onExit();return;}
      if(overBook&&Math.abs(pos-shown)<.04&&x<bounds[0].left+(bounds[0].right-bounds[0].left)*.07&&shown>0)go(shown-1);
      else if(overBook&&Math.abs(pos-shown)<.04&&x>bounds[0].right-(bounds[0].right-bounds[0].left)*.07&&shown<pages.length-1)go(shown+1);
      else if(hit?.i===shown&&Math.abs(pos-shown)<.04)edit.current(shown);
      else go(hit?.i??Math.round(pos));
    }
    let wheel=0,reset;
    function scroll(e){
      if(e.ctrlKey||e.metaKey)return;
      e.preventDefault();wheel+=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;
      if(Math.abs(wheel)>38){go(Math.round(target)+Math.sign(wheel));wheel=0;}
      clearTimeout(reset);reset=setTimeout(()=>{wheel=0;},120);
    }
    node.addEventListener('pointerdown',down);node.addEventListener('pointermove',move);
    node.addEventListener('pointerup',up);node.addEventListener('pointercancel',up);node.addEventListener('lostpointercapture',up);
    node.addEventListener('wheel',scroll,{passive:false});
    return ()=>{alive=false;cancelAnimationFrame(intro);animation?.cancel();cancelAnimationFrame(repaint);observer.disconnect();cancelAnimationFrame(frame);clearTimeout(reset);
      node.removeEventListener('pointerdown',down);node.removeEventListener('pointermove',move);
      node.removeEventListener('pointerup',up);node.removeEventListener('pointercancel',up);node.removeEventListener('lostpointercapture',up);
      node.removeEventListener('wheel',scroll);control.current=null;};
  },[mode,hashes]);
  const count=pages.length,cur=clamp(index,0,count-1);
  const act=(action,id,value)=>{
    if(action==='work-page-open')return onEdit(id);
    if(action==='work-page-add')return onEdit(id,true);
    return onAction(action,id,value);
  };
  const show=(kind,anchor)=>{
    const at=control.current?.freeze()??cur;
    if(kind==='add')return onEdit(pages[at].id,true);
    setMenu({kind,id:pages[at].id,anchor});
  };
  function exitOnBlank(e){if(e.target===e.currentTarget)onExit();}
  return createPortal(<dialog ref={dialog} className="journal-reader" aria-label="手帐预览" data-mode={mode}
    onCancel={e=>{e.preventDefault();if(e.target===dialog.current)back();}}>
    <header onClick={exitOnBlank}>
      <button type="button" className="journal-home" onClick={back} aria-label={returnPage?'返回创作':'返回作品'}><Icon name="back"/></button>
      <strong>{project.title}</strong>
      <div className="journal-modes">{[['fan','book','翻阅'],['grid','grid','总览']].map(([id,icon,label])=>
        <button type="button" key={id} aria-pressed={mode===id} onClick={()=>setMode(id)}><Icon name={icon}/>{label}</button>)}</div>
    </header>
    {mode==='fan'?<>
      <canvas className="journal-fan" ref={canvas} aria-label="左右拖动连续翻阅，点当前页开始创作"/>
      <footer onClick={exitOnBlank}>
        <div className="journal-scrub">
          <button type="button" disabled={cur===0} aria-label="上一页" onClick={()=>control.current?.step(-1)}><Icon name="back"/></button>
          <input aria-label="快速翻阅" type="range" value={cur} min={0} max={count-1} disabled={count===1}
            onChange={e=>control.current?.seek(+e.target.value)}/>
          <button type="button" disabled={cur===count-1} aria-label="下一页" onClick={()=>control.current?.step(1)}><Icon name="next"/></button>
        </div>
        <div className="journal-cta">
          <span aria-live="polite">{cur+1} / {count}</span>
          <button type="button" onClick={()=>edit.current(control.current?.freeze()??cur)}><Icon name="pen"/>编辑本页</button>
        </div>
        <div className="reader-buttons" role="group" aria-label="本页操作">
          {[
            ['more','more','更多操作'],['export','share','导出'],['delete','trash','删除本页'],['add','plus','在本页后新增']
          ].map(([key,icon,label])=>
            <button key={key} type="button" aria-label={label} title={label} data-page-action={key}
              disabled={(key==='delete'&&count===1)||(key==='add'&&count>=100)} aria-haspopup={key!=='add'?'dialog':undefined} aria-expanded={key!=='add'?menu?.kind===key:undefined}
              onClick={e=>show(key,e.currentTarget)}>
              <Icon name={icon}/>
            </button>)}
        </div>
      </footer>
      {menu&&pages[cur]?.id===menu.id?<ReaderActions kind={menu.kind} anchor={menu.anchor} pages={pages} at={cur}
        close={()=>setMenu(null)} edit={()=>edit.current(cur)} onAction={onAction}/>:null}
    </>:<WorkPageOverview project={{...project,activeDraftID:pointed.current}} projects={projects} loadAsset={loadAsset}
      onAction={act} onBlank={onExit} onClose={()=>setMode('fan')}/>}
  </dialog>,document.body);
}

function ReaderActions({kind,anchor,pages,at,close,edit,onAction}){
  const node=useRef(null),id=pages[at].id;
  const [all,setAll]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  useLayoutEffect(()=>{
    const box=node.current;
    // A native dialog keeps the reader inert. Pin the arrow to the control
    // even when the shared placement helper nudges the panel away from an edge.
    const position=()=>{
      const rect=anchor.getBoundingClientRect(),center=rect.left+rect.width/2;
      const popupWidth=box.offsetWidth;
      const {left,maxHeight}=popupPlacement({
        anchor:{left:center-popupWidth/2,top:rect.top-14,bottom:innerHeight},
        viewportWidth:innerWidth,viewportHeight:innerHeight,popupWidth,popupHeight:box.offsetHeight
      });
      box.style.left=left+'px';
      box.style.bottom=(innerHeight-rect.top+22)+'px';
      box.style.setProperty('--reader-tip',center-left+'px');
      box.style.setProperty('--reader-max',maxHeight+'px');
    };
    showDialog(box);position();box.focus({preventScroll:true});
    const observer=new ResizeObserver(position);
    observer.observe(anchor);observer.observe(anchor.closest('footer'));
    window.addEventListener('resize',position);
    return ()=>{observer.disconnect();window.removeEventListener('resize',position);box.close();};
  },[anchor]);
  const act=(key,value)=>{close();onAction(key,id,value);};
  async function output(value){
    if(busy)return;
    setBusy(true);setError('');
    try{
      const done=await onAction('work-page-export-selected',all?pages.map(p=>p.id):[id],value);
      if(done)close();
      else setError('未能导出，请检查素材是否已加载后重试。');
    }catch(e){setError(e.message||'未能导出，请重试。');}
    finally{setBusy(false);}
  }
  const title={more:'本页操作',export:'导出',delete:'删除本页'}[kind];
  return <dialog className="reader-actions" data-kind={kind} aria-label={title} ref={node}
    onCancel={e=>{e.stopPropagation();e.preventDefault();if(!busy)close();}}
    onClick={e=>{if(!busy&&e.target===node.current)close();}}>
    <section>
      {kind==='delete'?<>
        <p>删除第 {at+1} 页？<small>{pages[at].pageMode==='spread'?'将删除整个跨页，':''}此操作无法撤销</small></p>
        <div className="reader-confirm">
          <button type="button" onClick={()=>act('work-page-delete',{confirmedPage:id})}>确认删除</button>
        </div>
      </>:kind==='more'?<div className="reader-options">
        <button type="button" onClick={()=>{close();edit();}}>编辑本页</button>
        <button type="button" disabled={pages.length>=100} onClick={()=>act('work-page-duplicate')}>复制到下一页</button>
        <button type="button" disabled={!at} onClick={()=>act('work-page-move',at-1)}>前移一页</button>
        <button type="button" disabled={at===pages.length-1} onClick={()=>act('work-page-move',at+1)}>后移一页</button>
      </div>:<>
        <div className="reader-scope">
          <button type="button" aria-pressed={!all} disabled={busy} onClick={()=>setAll(false)}>当前页</button>
          <button type="button" aria-pressed={all} disabled={busy} onClick={()=>setAll(true)}>整本 · {pages.length} 页</button>
        </div>
        <div className="reader-options">
          {[['image',all&&pages.length>1?'图片（ZIP）':'图片（PNG）'],['pdf','PDF'],
            ['goodnotes','Goodnotes（ZIP）'],['pptx','PowerPoint']].map(([key,label])=>
            <button type="button" key={key} disabled={busy} onClick={()=>output(key)}>
              {label}
            </button>)}
        </div>
        {busy||error?<p role="status">{error||'正在生成文件…'}</p>:null}
      </>}
    </section>
  </dialog>;
}
