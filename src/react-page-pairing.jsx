import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {showDialog} from './input-focus.js';
import {localDeviceRecords} from './local-device-records.js';
import {matchingVectorsForState} from './matching-view.js';
import {passportCredit,passportLayouts} from './passport-layouts.js';
import {buildPairing,personalPrefix,saveArrangement} from './page-pairing.js';
import {paperPreset} from './paper-sizes.js';
import './page-pairing.css';

function Sheet({children,close,label,small=false}){
 const ref=useRef();
 useLayoutEffect(()=>{const dialog=ref.current;showDialog(dialog);return ()=>dialog.close();},[]);
 return createPortal(<dialog ref={ref} className={'pair-sheet'+(small?' pair-small':'')} aria-label={label}
   onCancel={e=>{e.preventDefault();close();}}>{children}</dialog>,document.body);
}

export function SaveArrangement({state,page,close,saved}){
 const [title,setTitle]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const account=state.accountId||'browser';
 async function submit(e){
  e.preventDefault();
  if(busy)return;
  setBusy(true);
  try{
   const record=saveArrangement(page,state.assets,title);
   await localDeviceRecords.put(account,record);
   saved(record);close();
  }catch(err){setError(err.message);setBusy(false);}
 }
 return <Sheet label="存为我的模板" small close={close}><form onSubmit={submit}>
   <header><button type="button" onClick={close}>取消</button><h2>存为我的模板</h2>
    <button className="btn primary" disabled={busy||!title.trim()}>保存</button></header>
   <input value={title} aria-label="模板名称" onChange={e=>setTitle(e.target.value)} maxLength={36} placeholder="给这页排版起个名字"/>
   <p>只在本机当前账号保存排版，不保存照片和正文。可在「搭配 · 我的模板」中复用。</p>
   {error?<p role="alert">{error}</p>:null}
 </form></Sheet>;
}

function Diagram({template}){
 const vertical=template.vertical;
 const H=vertical?176:125,W=template.aspect?H*template.aspect:vertical?125:176;
 return <svg className="pair-diagram" viewBox={'0 0 '+W+' '+H} aria-hidden="true">
  <rect width={W} height={H} rx="2" fill="#fffcf5"/>
  {template.personal?null:<path d={vertical?'M0 88H125':'M88 0V125'} stroke="#c7bfae" strokeDasharray="2 2" strokeWidth=".65"/>}
  {template.slots.map(([x,y,w,h,r,role,shape],i)=><g key={i} transform={`translate(${W*x} ${H*y}) rotate(${r})`}
   fill={{m:'#628370',b:'#d5c9ac',w:'#946147',a:'#d59b77',t:'#b9bb8c',s:'#87a5a1'}[role]} opacity=".84">
    {shape==='ellipse'?<ellipse rx={w*W/2} ry={h*H/2}/>:shape==='custom'&&template.id==='passport-12'?
     <path d={`M0 ${-h*H/2} L${w*W/2} ${h*H/2} h${-w*W}Z`}/>:
     <rect x={-w*W/2} y={-h*H/2} width={w*W} height={h*H} rx={shape==='custom'?Math.min(w*W,h*H)*.4:1.4}/>}
  </g>)}
  {template.writing.map(([x,y,w,h,r,rows=3],i)=><g key={i} transform={`translate(${W*x} ${H*y}) rotate(${r})`}>
   {Array.from({length:rows},(_,j)=><path key={j} d={`M${-W*w*.36} ${H*h*(j-(rows-1)/2)*.78/(rows+1)}h${W*w*.72}`} stroke="#8c8a7e" strokeWidth=".65"/>)}</g>)}
 </svg>;
}
function Preview({session,result,template,detail=false}){
 const [cover,setCover]=useState(null),[retry,setRetry]=useState(0);
 useEffect(()=>{
  let live=true;
  if(result)session.coverURL({project:{id:result.previewID,arrangementPreview:true,drafts:[result.page],activeDraftID:result.page.id}})
   .then(url=>{if(live)setCover({result,url});}).catch(()=>{if(live)setCover({result,url:null});});
  return ()=>{live=false;};
 },[result,session,retry]);
 if(!result)return <Diagram template={template}/>;
 if(cover?.result!==result)return <span className="pair-loading" role="status">正在试排…</span>;
 return cover.url?<img alt={template.title+'试排'} src={cover.url}/>:detail?<button className="btn" onClick={()=>{setCover(null);setRetry(v=>v+1);}}>重新加载预览</button>:<span>点开重试</span>;
}
function Tabs({choices,value,change,label}){
 return <div className="pair-tabs" aria-label={label} role="group">{choices.map(([id,name])=>
  <button type="button" key={id} aria-pressed={id===value} onClick={()=>change(id)}>{name}</button>)}</div>;
}
function Studio({state,page,session,source,close,apply}){
 const [tab,setTab]=useState('best'),[mine,setMine]=useState([]),[selected,setSelected]=useState(null);
 const [pins,setPins]=useState([]),[mode,setMode]=useState('arrange'),[seed,setSeed]=useState(0);
 const [avoid,setAvoid]=useState([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[saving,setSaving]=useState(false);
 const owner=state.accountId||'browser',scroll=useRef(),[batch,setBatch]=useState(0);
 const [initial]=useState(()=>({revision:state.matchCanvasRevision,account:owner,page,signature:JSON.stringify(page.layers)}));
 const byID=useMemo(()=>new Map(state.assets.map(a=>[a.id,a])),[state.assets]);
 const sources=page.layers.filter(n=>n.type==='material'&&!n.hidden&&!n.isParked&&byID.has(n.assetID));
 useEffect(()=>{
  let live=true;
  localDeviceRecords.list(owner,personalPrefix).then(records=>{
   if(live)setMine(records.sort((a,b)=>b.createdAt-a.createdAt));
  }).catch(()=>{if(live)setError('无法读取本机模板');});
  return ()=>{live=false;};
 },[owner]);
 const [pending,setPending]=useState(true),[model,setModel]=useState(null);
 useEffect(()=>{
  setPending(true);setError('');
  const timer=setTimeout(()=>{
   try{
    const engine=buildPairing({page,assets:state.assets,records:state.inventoryRecords,vectors:matchingVectorsForState(state),
     coreIDs:state.coreIDs,excluded:state.excludedAssetIDs,pins,mode,seed,avoid,styles:state.matchStyles,purposes:state.matchPurposes,intent:state.matchIntent});
    const ranked=engine.choices();
    setModel({engine,ranked});
   }catch(e){setModel(null);setError(e.message);}
   setPending(false);
  },20);
  return ()=>clearTimeout(timer);
 },[page,pins,mode,seed,state,avoid]);
 const best=useMemo(()=>model?.ranked.filter(p=>!p.missingMain&&(p.added||mode==='arrange'&&p.entries.some(e=>!e.fixed)||mode!=='replace'&&p.shapes.length>0))||[],[model,mode]);
 const current=useMemo(()=>{
  if(!model||!selected)return null;
  return selected.personal?model.engine.choices([selected])[0]:model.ranked.find(p=>p.template.id===selected.id);
 },[model,selected]);
 const results=useMemo(()=>{
  const cards=current?[current]:tab==='best'?best.slice(batch,batch+4):[];
  return cards.map(plan=>{
   const usable=plan.added>0||mode==='arrange'&&plan.entries.some(e=>!e.fixed)||mode!=='replace'&&plan.shapes.length>0;
   return {plan,result:usable?{...model.engine.realize(plan),previewID:crypto.randomUUID()}:null};
  });
 },[model,current,tab,best,batch,mode]);
 const result=results[0]?.result;
 const reset=()=>{setBatch(0);setError('');};
 const open=t=>{setSelected(t);setError('');if(scroll.current)scroll.current.scrollTop=0;};
 const choose=next=>{reset();setTab(next);open(null);};
 const remove=async()=>{
  if(!confirm('删除这个本机模板？已经制作的手帐不会改变。'))return;
  try{await localDeviceRecords.delete(owner,selected.id);setMine(list=>list.filter(t=>t.id!==selected.id));open(null);}
  catch(e){setError(e.message);}
 };
 const commit=async()=>{
  if(busy||!result||pending)return;
  if(result.removed&&!confirm('将换下 '+result.removed+' 件未锁定素材，素材库不受影响。继续？'))return;
  setBusy(true);
  try{await apply(initial,result);close();}catch(e){setError(e.message);setBusy(false);}
 };
 const intro=mode==='fill'?'现有对象保持原位，只在空位添素材。':mode==='replace'?'保留锁定的对象，重新选择其余素材。':'保留已选素材，按真实尺寸调整位置。';
 const title=selected?.title||'模板搭配';
 return <Sheet label="模板搭配" close={()=>{if(!busy)close();}}>
  <header><button disabled={busy} onClick={()=>selected?open(null):close()}>{selected?'‹ 返回':'取消'}</button>
    <h2>{title}</h2>{selected?<button className="btn primary" onClick={commit} disabled={busy||!result||pending}>{busy?'应用中':'应用'}</button>:
    <button onClick={()=>setSaving(true)} disabled={!page.layers.length}>存模板</button>}</header>
  <div className="pair-scroll" ref={scroll}>
   {!selected?<Tabs label="选择模板" choices={[[ 'best','为你推荐'],['all','全部版式'],['mine','我的模板']]} value={tab} change={choose}/>:null}
   {selected||tab==='best'?<>
    <div className="pair-meta"><b>{paperPreset(page.pageRatio)?.name||'自定尺寸'} · {page.pageMode==='spread'?'双页':'单页'}</b>
     {selected?<button disabled={!result?.newIDs.length||pending} onClick={()=>{setAvoid(result.newIDs);setSeed(s=>s+1);}}>换一组素材</button>:
      best.length>4?<button onClick={()=>setBatch(b=>b+4>=best.length?0:b+4)}>换一批</button>:null}</div>
    {sources.length?<><Tabs label="安排素材" choices={[[ 'arrange','重新排版'],['fill','只补空位'],['replace','换未锁定项']]} value={mode}
     change={m=>{setMode(m);reset();}}/>
    <p>{intro}</p>
    {mode!=='fill'?<div className="pair-pins"><span>锁定位置</span>{sources.map(n=>{
     const a=byID.get(n.assetID),fixed=!!(n.locked||n.isLocked||n.splitParentId||n.cropRect||n.materialMask||n.vectorMask||n.layoutConstraint);
     return <button aria-label={'锁定 '+a.title} title={a.title} key={n.id} disabled={fixed} aria-pressed={fixed||pins.includes(n.id)}
      onClick={()=>{reset();setPins(list=>list.includes(n.id)?list.filter(id=>id!==n.id):[...list,n.id]);}}>
       <img alt="" src={a.staticPath||source(a.blobId)}/></button>;
    })}</div>:null}</>:null}
    {pending?<p role="status">正在挑选合适的素材…</p>:selected?
     <><div className="pair-large"><Preview detail session={session} result={result} template={selected}/></div>
       {result?<div className="pair-meta"><b>新增 {result.newIDs.length} 件素材{result.shapeCount?` · ${result.shapeCount} 个图形`:''}</b><span>{current.missingMain?'缺少合适的主体':current.missing?'留空 '+current.missing+' 处':'已排好'}</span></div>:
        <p>暂无合适的素材，请更换版式、调整纸张或先添加素材。</p>}
       {result?<div className="pair-strip">{result.newIDs.map(id=>byID.get(id)).filter(Boolean).map(a=>
        <span key={a.id}><img alt="" src={a.staticPath||source(a.blobId)}/>{a.title}</span>)}</div>:null}
       {selected.personal?<button className="pair-delete" onClick={remove}>删除本机模板</button>:
        <div className="pair-ref"><Diagram template={selected}/><div><b>原版式 · 第 {selected.sheet} 页第 {selected.position} 式</b>
         <p>{selected.description}</p><p>{current?'等比适配 '+Math.round(current.width*page.physicalPageHeightMM/page.canvas.height)+' × '+Math.round(current.height*page.physicalPageHeightMM/page.canvas.height)+' mm。':''}素材保留实物尺寸。{result?.rules?'横线可在画布中编辑。':''}</p></div></div>}
      </>:results.length?<div className="pair-grid">{results.map(({plan,result:r})=>
       <button key={plan.template.id} onClick={()=>open(plan.template)}><div><Preview session={session} template={plan.template} result={r}/></div>
        <b>{plan.template.title}</b><small>新增 {plan.added} 件{plan.shapes.length?` · ${plan.shapes.length} 个图形`:''}</small></button>)}</div>:
      <div className="pair-empty"><p>{page.layers.length?'没有合适的组合，试试其他排版方式。':'先在素材架选一件喜欢的素材，或浏览全部版式。'}</p>
       <button className="btn" onClick={()=>choose('all')}>浏览全部版式</button></div>}
   </>:<>
    <div className="pair-meta"><b>{tab==='all'?'护照本拼贴排版公式合集':'保存在此设备'}</b><span>{tab==='all'?passportLayouts.length:mine.length} 个</span></div>
    {tab==='mine'&&!mine.length?<div className="pair-empty"><p>在画布的「更多」中选择「存为我的模板」，下次就能换一批素材继续用。</p></div>:null}
    <div className="pair-grid pair-library">{(tab==='all'?passportLayouts:mine).map(t=>
     <button key={t.id} onClick={()=>open(t)}><div><Diagram template={t}/></div><b>{t.title}</b>
      <small>{t.slots.length} 处</small></button>)}</div>
   </>}
   {error?<p role="alert">{error}</p>:null}
  </div>
  {(selected?!selected.personal:tab!=='mine')?<footer>《护照本拼贴排版公式合集》<br/>{passportCredit}</footer>:null}
  {saving?<SaveArrangement state={state} page={page} close={()=>setSaving(false)} saved={record=>{setMine(list=>[record,...list]);choose('mine');}}/>:null}
 </Sheet>;
}

export function PagePairing({state,page,session,source,apply}){
 const [open,setOpen]=useState(false);
 return <><button type="button" className="pair-trigger" disabled={!page} onClick={()=>setOpen(true)}>
  <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <rect x="2" y="3" width="16" height="14" rx="2"/><path d="M9 3v14m0-8h9"/></svg>模板搭配</button>
   {open&&page?<Studio key={state.accountId} {...{state,page,session,source,apply}} close={()=>setOpen(false)}/>:null}</>;
}
