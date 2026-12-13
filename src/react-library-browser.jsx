import {FolderCover} from './react-folder-cover.jsx';
import {SeriesCover} from './react-series-cover.jsx';
import {folderSamples} from './library-hierarchy.js';
import React,{useEffect,useRef,useState,useLayoutEffect} from 'react';
import {createPortal} from 'react-dom';
import {isFolder,isGroupTrash,catalogIndex,OUTSIDE,storedSeriesID,resolveLibrarySelection,moveGroups,removalPlan} from './library-hierarchy.js';
import {finishSelection,toggleSelected} from './library-selection-model.js';
import {ReactSelectionTray} from './react-selection-tray.jsx';
import {materialReviewStatus} from './material-classification.js';
import './library-browser.css';

const opts=[['group','分组'],['tree','目录'],['flat','平铺']]
export function Mark({name,size=18}){
 const d={
 sparkle:'M10 5Q10.7 13 18 14Q10.7 14.8 10 22Q9.2 14.8 2 14Q9.2 13 10 5ZM19 1V7M16 4H22',
 back11:'M15 5l-7 7 7 7',
 folderPlus:'M3 18.5V5.8Q3 4 4.8 4H10l2.7 3H20q1.4 0 1.4 1.5v10Q21.4 20 20 20H4.6Q3 20 3 18.5ZM9 13.5h6m-3-3v6',
 seriesPlus:'M2 7l10-5 10 5-10 5zM2 11.8l10 5 1-.5M2 16.6l10 5 1-.5M16 16.6h6M19 13.6v6',
 assetPlus:'M11 21H5a2 2 0 0 1-2-2V5q0-2 2-2h14q2 0 2 2v6M3 16l5-5 4 4 4-5 2 2M16 18h6m-3-3v6M9 7.5a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
 group:'M2.8 7.2h18.4v12.6a1 1 0 0 1-1 1H3.8a1 1 0 0 1-1-1z M2.8 8V4.5a1 1 0 0 1 1-1H10l3 3.7',
 tree:'M4.5 4h5v5h-5z M7 9v10h5 M7 13h5 M13 12h7 M13 19h7',
 flat:'M3.5 3.5h6.4v6.4H3.5z M14.1 3.5h6.4v6.4h-6.4z M3.5 14.1h6.4v6.4H3.5z M14.1 14.1h6.4v6.4h-6.4z',
 inbox:'M3 14l3-10h12l3 10v6H3z M3 14h5l1.5 2.5h5L16 14h5',
 trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
 more:'M4 12h.1m7.9 0h.1m7.9 0h.1',down:'M6 9l6 6 6-6', tick:'M5 12l4.5 4.5L19 7',
 expand:'M7 6l5-4 5 4 M7 18l5 4 5-4 M3 10h18 M3 14h18',
 fold:'M7 2l5 4 5-4 M7 22l5-4 5 4 M3 10h18 M3 14h18', home:'M3 10l9-7 9 7M5 9v12h5v-7h4v7h5V9',
 }
 return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name==='more'?3.4:1.8} strokeLinejoin="round" strokeLinecap="round"><path d={d[name]}/></svg>
}
const paths={
 tree:'M4 4h6v5H4zM7 9v10h6M7 13h9v-3m-3-6h7v6h-7zM13 16h7v6h-7z',
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 slash:'M16 3L8 21',right:'M9 6l6 6-6 6',back:'M21 12H3m8-8-8 8 8 8',plus:'M5 12h14M12 5v14',
 folder:'M3 19V5h7l3 3h8v11z',series:'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
 edit:'M4 20l5-1L21 7l-4-4L5 15zM14 6l4 4',move:'M3 19V5h7l3 3h8v11zM8 13h8m-3-3 3 3-3 3',
 close:'M6 6l12 12M6 18L18 6'
};
export function Icon({name}){return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>;}
const refresh=()=>window.dispatchEvent(new Event('shiye-selection-refresh'));
export function LibraryPath({index,id,special,detail,jump,back,seriesBack=false}){
  const [open,setOpen]=useState(false),anchor=useRef(null),track=useRef(null);
  const [room,setRoom]=useState(150);
  useDismiss(anchor,open,()=>setOpen(false));
  useLayoutEffect(()=>{
    if(!track.current||typeof ResizeObserver==='undefined')return;
    const el=track.current;
    const obs=new ResizeObserver(()=>setRoom(el.clientWidth));
    obs.observe(el);return ()=>obs.disconnect();
  },[]);
  const base={id:null,title:'素材库'};
  const pages=[base,...(special?[{id:'special',title:special}]:index.path(id).map(k=>index.groups.get(k)))];
  if(detail)pages.push(detail);
  const root=pages.length===1,last=pages.at(-1);
  const visible=root?[]:[last];
  let cost=last.title.length*15+20;
  for(let i=pages.length-2;i>0;i--){
    cost+=pages[i].title.length*14+18;
    if(cost>room)break;
    visible.unshift(pages[i]);
  }
  const go=x=>{setOpen(false);if(x!==last)jump(x.id);};
  return <nav className="path7" ref={anchor} aria-label="当前位置">
    {root?<span className="slot8 root-ornament" aria-hidden="true"><Mark name="sparkle" size={19}/></span>:
    <button type="button" className={'slot8 sy-parent'+(detail?' detail-back':'')}
      id={seriesBack?'series-return':undefined} data-act={detail?'detail-back':undefined} data-react-action="true"
      aria-label="上一级" onClick={back||(()=>go(pages.at(-2)))}>
      <span className="detail-link-icon"><Mark name="back11"/></span></button>}
    <button type="button" className="base8" aria-label="素材库首页" aria-current={root?'page':undefined}
      onClick={root?()=>window.scrollTo(0,0):()=>go(base)}><Mark name="home" size={22}/><span>素材库</span></button>
    {!root&&<Icon name="slash"/>}
    <div className="crumb7" ref={track}>
      {visible.map((x,i)=><React.Fragment key={x.id}>
        {!!i&&<Icon name="slash"/>}
        <button className={x===last?'here7':'up7'} title={x.title} aria-current={x===last?'page':undefined}
          onClick={()=>x===last?setOpen(!open):go(x)}><span>{x.title}</span>{x===last&&<Mark name="down" size={13}/>}</button>
      </React.Fragment>)}
    </div>
    {open&&<div className="atlas-pop path-pop">{pages.map((x,i)=>
      <button key={x.id||'root'} style={{paddingLeft:10+Math.min(i,5)*10}} onClick={()=>go(x)}>
        <Mark name={!i?'home':isFolder(x)?'group':x===detail?'flat':'tree'}/><span>{x.title}</span>
        {x===last&&<Mark name="tick"/>}</button>)}</div>}
  </nav>;
}
function useDismiss(ref,active,dismiss){
  useEffect(()=>{
    if(!active)return;
    const close=e=>{if(e.key==='Escape'||!ref.current?.contains(e.target))dismiss();};
    document.addEventListener('pointerdown',close,true);document.addEventListener('keydown',close);
    return ()=>{document.removeEventListener('pointerdown',close,true);document.removeEventListener('keydown',close);};
  },[active,dismiss]);
}

export function LibraryHeader({browser,children}){
  const {index,id,view,review,choosing,state,selection,enter,changeView,dialog,onEditSeries,onAddSeries,pending}=browser;
  const cur=index.groups.get(id),series=cur&&!isFolder(cur);
  const [menu,setMenu]=useState(false),ref=useRef(null);
  useDismiss(ref,menu,()=>setMenu(false));
  const special=pending?'待整理':review?'已选':null;
  const jump=target=>review?browser.leaveReview():browser.onNavigate(pending?'group':view,target,true);
  return <div className={'material-topbar atlas stable'+(selection.selectionMode?' picking':'')}>
    <LibraryPath index={index} id={id} special={special} jump={jump} back={review?browser.leaveReview:!choosing?browser.onLibraryBack:undefined} seriesBack={series&&view==='group'&&!special}/>
    <div className="tools7" ref={ref}>
      {!choosing&&!special&&<button type="button" className="more-btn" aria-label="更多操作" aria-expanded={menu==='more'}
        onClick={()=>setMenu(menu==='more'?false:'more')}><Mark name="more"/></button>}
      {browser.filtered&&!review&&!pending&&!choosing?
        <span className="library-view-trigger filtered-view" title="清空筛选后恢复原视图">
          <Mark name="flat" size={19}/>平铺
        </span>:!pending&&<>
        <button type="button" className="library-view-trigger" aria-label={'切换视图，当前为'+opts.find(([key])=>key===view)?.[1]}
          aria-expanded={menu==='view'} onClick={()=>setMenu(menu==='view'?false:'view')}>
          <Mark name={view} size={19}/>{opts.find(([key])=>key===view)?.[1]}<Mark name="down" size={14}/>
        </button>
        <div className="atlas-pop context11 library-view-menu" role="group" aria-label="切换视图" hidden={menu!=='view'}>
          {opts.map(([key,label])=><button type="button" key={key} data-view={key} disabled={!!choosing&&key==='tree'}
            aria-pressed={view===key} onClick={()=>{setMenu(false);changeView(key);}}>
            <Mark name={key} size={20}/>{label}{view===key&&<Mark name="tick"/>}
          </button>)}
        </div>
      </>}
      <div className="material-topbar-select" onClick={()=>setMenu(false)}>{children}</div>
      {menu==='more'&&!special&&<div role="group" aria-label="当前位置操作" className="atlas-pop context11" onClick={()=>setMenu(false)}>
        {!cur?<><button onClick={()=>enter(null,'pending')}><Mark name="inbox"/>待整理<small>{[...index.materials.values()].filter(a=>materialReviewStatus(a)==='pendingReview').length}</small></button>
          <button onClick={()=>enter(null,'trash')}><Mark name="trash"/>最近删除<small>{state.trash.filter(x=>x.kind==='asset'||isGroupTrash(x)).length}</small></button></>:
          <><button onClick={()=>series?onEditSeries(id):dialog({type:'edit',item:cur})}><Icon name="edit"/>编辑{series?'系列':'文件夹'}信息</button>
          {id!==OUTSIDE&&<button onClick={()=>dialog({type:'move',ids:[id]})}><Icon name="move"/>移动{series?'系列':'文件夹'}</button>}</>}
        {id!==OUTSIDE&&<hr/>}
        {id===OUTSIDE?null:series?<button id="series-add-assets" onClick={()=>onAddSeries(id)}><Mark name="assetPlus"/>添加素材</button>:
          <><button onClick={()=>dialog({type:'edit'})}><Mark name="folderPlus"/>添加文件夹</button>
          <button onClick={()=>onEditSeries(null,id)}><Mark name="seriesPlus"/>添加系列</button></>}
      </div>}
    </div>
  </div>;
}

export function useLibraryBrowser(props){
  const {state,selection,onNavigate,onBatchAction,onBatchError,onSave}=props;
  const [,redraw]=useState(0),[task,dialog]=useState(null),[preview,setPreview]=useState(null);
  const lastScroll=useRef(0);
  const [receipt,setReceipt]=useState(null);
  useEffect(()=>{
    if(!receipt)return;
    const timer=setTimeout(()=>setReceipt(null),12000);
    return ()=>clearTimeout(timer);
  },[receipt]);
  useEffect(()=>{
    const update=()=>redraw(v=>v+1);
    window.addEventListener('shiye-selection-refresh',update);
    window.addEventListener('shiye-library-refresh',update);
    return ()=>{window.removeEventListener('shiye-selection-refresh',update);window.removeEventListener('shiye-library-refresh',update);};
  },[]);
  const index=catalogIndex(state,selection.locationID);
  const choosing=state.series.find(s=>s.id===state.addingToSeries);
  const pending=state.route==='library'&&selection.libraryTab==='pending'&&!choosing;
  const review=!choosing&&selection.showOnlySelected&&selection.selectionMode==='library';
  const actual=state.route==='library'&&index.groups.has(state.seriesID)?'group':
    state.route==='library'?'flat':selection.libraryView==='tree'?'tree':'group';
  const view=review?preview||actual:actual;
  const location=state.route==='library'&&actual==='group'?state.seriesID:
    state.route==='series'&&actual==='group'&&!isFolder(index.groups.get(selection.locationID))?
      index.parent.get(selection.locationID):selection.locationID;
  const id=pending||review||!index.groups.has(location)?null:location;
  const plan=resolveLibrarySelection(index,selection.selected);
  useLayoutEffect(()=>{
    if(review){lastScroll.current=window.scrollY;setPreview(actual);window.scrollTo(0,0);}
    else if(preview!==null){setPreview(null);window.scrollTo(0,lastScroll.current);}
  },[review]);
  const leaveReview=()=>{selection.showOnlySelected=false;refresh();};
  function enter(target,v=pending?'group':view){
    if(review){selection.showOnlySelected=false;setPreview(null);}
    onNavigate(v,target);
  }
  function changeView(v){
    if(review){setPreview(v);window.scrollTo(0,0);}
    else if(v!==view)enter(id,v);
  }
  function pick(key){
    if(review&&plan.included.has(key)&&!selection.selected.has(key)){
      onBatchError(Error('这件素材已包含在所选文件夹或系列中'));return;
    }
    toggleSelected(selection,key);
    if(!selection.selected.size)selection.showOnlySelected=false;
    refresh();
  }
  async function batch(mode,action,value){
    if(action==='move'||action==='delete'){
      if(selection.selected.has(OUTSIDE))throw Error('请取消选择固定分组“未归入系列”，再移动或删除其他对象');
      dialog({type:plan.mixed?'mixed':action,action,ids:[...selection.selected],batch:true});return;
    }
    if(!plan.included.size)throw Error('所选范围没有素材');
    await onBatchAction(mode,action,value,plan.included);
  }
  function tray(visibleIDs){
    if(choosing||selection.selectionMode!=='library')return null;
    return <ReactSelectionTray selection={selection} mode="asset" plan={plan}
      visibleIDs={review?visibleIDs.filter(x=>selection.selected.has(x)):visibleIDs}
      onAction={batch} onError={onBatchError} inventoryDialogProps={props.inventoryDialogProps}/>;
  }
  async function undo(){
    const groups=[],assets=[];
    for(const [key,from,to] of receipt){
      if(!index.parent.has(key)||index.parent.get(key)!==to||from&&!index.groups.has(from))
        throw Error('位置已变更，无法撤销这次移动');
      if(index.groups.has(key))groups.push(...moveGroups(index,[index.groups.get(key)],from));
      else assets.push({...index.materials.get(key),seriesID:storedSeriesID(from),updatedAt:new Date().toISOString()});
    }
    await onSave({groups,assets});
    setReceipt(null);refresh();
  }
  async function commit(changes){
    await onSave(changes);
    setReceipt(task.type==='move'?[...changes.groups||[],...changes.assets||[]].map(x=>[
      x.id,index.parent.get(x.id),index.groups.has(x.id)?x.folderID:x.seriesID||OUTSIDE]):null);
    if(task.batch)finishSelection(selection);
    dialog(null);
    if(changes.remove?.some(x=>x.id===location)){
      const removed=new Set(changes.remove.map(x=>x.id));
      const to=index.path(location).reverse().find(x=>!removed.has(x))||null;
      onNavigate(actual,to);
    }else refresh();
  }
  return {...props,view,review,choosing,pending,id,index,plan,enter,changeView,leaveReview,pick,tray,dialog,task,commit,
    notice:receipt&&!task&&!selection.selectionMode?<div className="library-receipt" role="status">已移动 {receipt.length} 项
      <button onClick={()=>undo().catch(onBatchError)}>撤销</button>
      <button aria-label="关闭" onClick={()=>setReceipt(null)}><Icon name="close"/></button></div>:null};
}

export function LibraryDialog({browser}){
  const {task,dialog,index,commit,onBatchAction}=browser;
  const {type}=task;
  const [target,setTarget]=useState(task.destination),[query,setQuery]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const cancel=()=>{if(!busy)dialog(null);};
  const {objects,roots,single,included}=resolveLibrarySelection(index,new Set(task.ids||[]));
  const groups=objects.length>0;
  const title=type==='mixed'?'无法一起'+(task.action==='move'?'移动':'删除'):
    type==='move'?groups?'移至文件夹':'移至系列':groups?'删除所选分组？':'删除素材？';
  const button=type==='mixed'?'保留选择':type==='delete'?'移至最近删除':'移到这里';
  const folderCount=objects.filter(isFolder).length;
  let deletion,reason;
  try{
    if(type==='delete'&&groups)deletion=removalPlan(index,objects);
    if(type==='move'&&groups&&target!==undefined)moveGroups(index,roots,target);
  }catch(e){reason=e.message;}
  async function save(){
    if(busy)return;
    setBusy(true);
    try{
      if(task.ids.length!==objects.length+single.length)throw Error('所选内容已改变，请重新选择');
      else if(type==='move'&&groups)await commit({groups:moveGroups(index,roots,target)});
      else if(type==='delete'&&groups)await commit(deletion);
      else if(type==='move'){
        if(!index.groups.has(target)||isFolder(index.groups.get(target)))throw Error('目标系列已移除');
        const assets=single.filter(k=>index.parent.get(k)!==target).map(k=>({
          ...index.materials.get(k),seriesID:storedSeriesID(target),updatedAt:new Date().toISOString()}));
        if(!assets.length)throw Error('已在该系列中');
        await commit({assets});
      }else if(type==='delete'){
        await onBatchAction('asset','delete',null,undefined,true);
        dialog(null);refresh();
      }else dialog(null);
    }catch(e){setError(e.message);}
    finally{setBusy(false);}
  }
  const destinations=[...(groups?[{id:null,title:'素材库'}]:[]),...[...index.groups.values()].filter(x=>isFolder(x)===groups)];
  return createPortal(<div className="cloud-admin-backdrop library-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)cancel();}}>
    <section role="dialog" aria-modal="true" aria-label={title} className="cloud-admin-panel library-dialog" onKeyDown={e=>{if(e.key==='Escape')cancel();}}>
      <h2>{title}</h2>
      <p>{[folderCount&&folderCount+' 个文件夹',objects.length-folderCount&&objects.length-folderCount+' 个系列',single.length&&single.length+' 件素材'].filter(Boolean).join(' · ')}</p>
          {type==='mixed'?<p>文件夹和系列可以一起操作。请取消单独勾选的素材，或只保留素材。</p>:null}
          {type==='move'?<>
            <input type="search" value={query} placeholder={groups?'搜索目标文件夹':'搜索目标系列'} onChange={e=>setQuery(e.target.value)}/>
            <div className="destination-list">{destinations.map(x=>{
              const path=index.path(index.parent.get(x.id)).map(k=>index.groups.get(k).title);
              if(![...path,x.title].join(' ').toLowerCase().includes(query.trim().toLowerCase()))return null;
              const blocked=groups?roots.some(g=>index.path(x.id).includes(g.id)):single.every(k=>index.parent.get(k)===x.id);
              return <button key={x.id||'root'} data-destination={x.id||'root'} disabled={blocked} aria-pressed={target===x.id} onClick={()=>setTarget(x.id)}>
                <Icon name={groups?'folder':'series'}/><span>{x.title}{x.id&&<small>{['素材库',...path].join(' › ')}</small>}</span>{target===x.id&&<Mark name="tick"/>}</button>;
            })}{!destinations.length&&<p>请先添加一个系列</p>}</div></>:null}
          {type==='delete'?<>
            <div className="delete-list">{task.ids.map(k=><div key={k}>{index.groups.get(k)?.title||index.materials.get(k)?.title}</div>)}</div>
            {deletion?.groups.length>0&&<p>{deletion.groups.length} 个未选子项将移至上级。</p>}
            {deletion?.assets.length>0&&<p>{deletion.assets.length} 件素材将移至“未归入系列”。</p>}
            <p>{groups?'保留全部 '+included.size+' 件素材。':'文件夹和系列会保留。'}可从最近删除恢复。</p>
          </>:null}
      {(reason||error)&&<p role="alert">{reason||error}</p>}
      <footer>{type!=='mixed'&&<button className="btn" disabled={busy} onClick={cancel}>取消</button>}
        <button className={'btn '+(type==='delete'?'danger':'primary')} disabled={busy||!!reason||type==='move'&&target===undefined} onClick={save}>{button}</button></footer>
    </section>
  </div>,document.body);
}

// Long press leaves scrolling and ordinary clicks alone until the drag is armed.
export function useGroupDrag(browser){
  const session=useRef(null),suppress=useRef(0);
  const [drag,setDrag]=useState(null);
  const {index,selection,plan,dialog,review}=browser;
  function stop(){
    const s=session.current;
    if(!s)return;
    clearTimeout(s.timer);
    if(s.armed)suppress.current=Date.now()+450;
    s.cleanup();session.current=null;setDrag(null);
  }
  useEffect(()=>()=>stop(),[]);
  function start(e){
    const el=e.target.closest('[data-group-id]');
    if(!el||browser.choosing||review||e.button!==0||e.target.closest('.twist,.node-pick,.entry-open')||session.current)return;
    const id=el.dataset.groupId;
    const s={id,x:e.clientX,y:e.clientY,armed:false};
    session.current=s;
    const move=ev=>{
      if(ev.pointerId!==e.pointerId)return;
      if(!s.armed){if(Math.hypot(ev.clientX-s.x,ev.clientY-s.y)>8)stop();return;}
      if(id===OUTSIDE)return;
      if(!s.moved&&Math.hypot(ev.clientX-s.x,ev.clientY-s.y)<8)return;
      s.moved=true;
      ev.preventDefault();
      const target=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('[data-group-id]')?.dataset.groupId;
      s.target=target!==id&&isFolder(index.groups.get(target))?target:null;
      setDrag({id,cover:s.cover,target:s.target,x:ev.clientX,y:ev.clientY});
      if(ev.clientY<85||ev.clientY>innerHeight-100)window.scrollBy(0,ev.clientY<85?-15:15);
    };
    const end=ev=>{
      if(ev.pointerId!==e.pointerId)return;
      stop();
      if(!s.armed)return;
      if(!s.moved){
        const item=index.groups.get(id);
        if(isFolder(item))dialog({type:'edit',item});
        else browser.onEditSeries(id);
        return;
      }
      if(!s.target)return;
      const batch=selection.selected.has(id);
      dialog({type:batch&&plan.mixed?'mixed':'move',action:'move',destination:s.target,
        ids:batch?[...selection.selected]:[id],batch});
    };
    const touch=ev=>{if(s.armed&&ev.cancelable)ev.preventDefault();};
    const resetTouch=ev=>{if(s.armed||ev.touches.length>1)stop();};
    s.cleanup=()=>{
      window.removeEventListener('pointermove',move);
      window.removeEventListener('touchmove',touch);
      window.removeEventListener('pointerup',end);
      window.removeEventListener('pointercancel',stop);
      window.removeEventListener('blur',stop);
      window.removeEventListener('pagehide',stop);
      document.removeEventListener('visibilitychange',stop);
      window.removeEventListener('touchstart',resetTouch,true);
      window.removeEventListener('touchcancel',stop);
    };
    window.addEventListener('pointermove',move);
    window.addEventListener('touchmove',touch,{passive:false});
    window.addEventListener('pointerup',end);
    window.addEventListener('pointercancel',stop);
    window.addEventListener('blur',stop);
    window.addEventListener('pagehide',stop);
    document.addEventListener('visibilitychange',stop);
    window.addEventListener('touchstart',resetTouch,true);
    window.addEventListener('touchcancel',stop);
    s.timer=setTimeout(()=>{
      s.armed=true;
      const group=index.groups.get(id),{state,source,seriesCovers}=browser;
      const props={source,account:state.accountId,defaultCoverLayout:state.preferences.seriesCoverLayout,priority:true};
      s.cover=isFolder(group)?<FolderCover {...props} layout={group.coverLayout} samples={folderSamples(index).get(id)}/>:
        <SeriesCover {...props} series={group} seriesCovers={seriesCovers} assets={index.members.get(id)||[]}/>;
      setDrag({id,x:s.x,y:s.y,cover:s.cover});
    },430);
  }
  return {target:drag?.target,ghost:drag&&createPortal(<div className={'library-drag'+(drag.target?' over':'')} aria-hidden="true" style={{left:drag.x,top:drag.y}}>
    {drag.cover}<strong>{index.groups.get(drag.id)?.title}</strong></div>,document.body),
    events:{onPointerDown:start,onDragStart:e=>e.preventDefault(),onContextMenu:e=>{if(session.current)e.preventDefault();},
      onClickCapture:e=>{if(Date.now()<suppress.current){e.preventDefault();e.stopPropagation();}}}};
}
