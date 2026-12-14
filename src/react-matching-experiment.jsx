import React,{useEffect,useRef,useState} from 'react';
import {requireCloudUser} from './cloud-session.js';
import {cachedImageVectors} from './image-similarity.js';
import {canRunMatchingExperiment,devOrigin,experimentSnapshot} from './matching-experiment-access.js';

const percent=x=>x==null?'—':(x*100).toFixed(1)+'%';
function Results({data}){
 const {control,current}=data;
 return <>
  <p>个人素材 {data.library} 件 · 待整理 {data.pending} · 已用完且已整理 {data.used}</p>
  <p>可推荐 {data.eligible} 件，其中 {data.indexed} 件有图像向量，{data.profiled} 件有完整推荐特征。</p>
  {data.indexed<data.eligible&&<p>缺少向量的素材使用标签等信息。索引同步后可重跑。</p>}
  {data.profiled<data.indexed&&<p>部分推荐特征尚未同步，本次对这些素材使用基础向量。</p>}
  {!data.queries?<p>需要至少两件可推荐素材。</p>:<>
   <p>共 {data.queries} 轮，每轮取前 {data.k} 件，平均替换 {data.replaced} 件。</p>
   <table style={{width:'100%',fontSize:'inherit',textAlign:'left'}}>
    <thead><tr><th>指标</th><th>原五项</th><th>新六项</th></tr></thead>
    <tbody>{[['平均作用种数','distinctRoles'],['与已选作用不同','differentRole'],
     ['同系列命中率','seriesHit'],['近重复配对占比','nearDuplicates']].map(([label,key])=>
     <tr key={key}><td>{label}</td>{[control,current].map((r,i)=>
      <td key={i}>{key==='distinctRoles'?r[key]:percent(r[key])}</td>)}</tr>)}</tbody>
   </table>
   <p>有同系列候选的轮次 {current.seriesQueries}。近重复按图像余弦大于 0.95 统计，横线表示没有可比样本。</p>
   <strong>逐项移除后平均替换件数</strong>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(110px,1fr))',gap:4}}>
    {Object.entries(data.removed).map(([key,n])=><span key={key}>{key} {n}</span>)}
   </div>
   <p>六项打分与排序耗时中位数 {data.medianScoreMs} ms。结果衡量排序变化，不能代表喜好。</p>
  </>}
 </>;
}

export function MatchingExperiment({state}){
 const id=state.accountId;
 const [allowed,setAllowed]=useState(null);
 const [display,setDisplay]=useState({});
 const active=useRef(null);
 const verify=async()=>canRunMatchingExperiment(globalThis.location?.origin,id,
  await requireCloudUser({withAccount:true}))&&state.accountId===id;
 const stop=()=>{active.current?.worker?.terminate();active.current=null;};
 useEffect(()=>{
  let alive=true;
  if(globalThis.location?.origin===devOrigin&&id){
   verify().then(ok=>{if(alive&&ok)setAllowed(id);}).catch(()=>{});
  }
  return ()=>{alive=false;stop();};
 },[id]);
 if(!id||id!==allowed)return null;
 const run=async()=>{
  stop();
  const task={};
  active.current=task;
  const valid=()=>active.current===task&&state.accountId===id;
  const finish=value=>{if(valid()){stop();setDisplay(value);}};
  const fail=()=>finish({error:'实验未完成，请检查登录状态和本机存储后重试。'});
  setDisplay({busy:true});
  try{
   if(!await verify()||!valid()){fail();return;}
   const assets=state.assets.filter(x=>!x.isProjectInternal&&!x.hidden&&!x.isCreativePreset);
   const vectors=await cachedImageVectors(id,assets);
   if(!valid())return;
   const worker=new Worker(new URL('./matching-experiment.worker.js',import.meta.url),{type:'module'});
   task.worker=worker;
   worker.onerror=fail;
   worker.onmessage=({data})=>{
    if(!valid())return;
    if(data.failed)fail();
    else if(data.result)finish({data:data.result});
    else setDisplay({busy:true,progress:data.progress});
   };
   worker.postMessage(experimentSnapshot(assets,vectors,id));
  }catch{fail();}
 };
 return <details style={{margin:'8px 0',padding:'8px 12px',background:'var(--paper,#faf8f4)',borderRadius:12,fontSize:13,lineHeight:1.65}}>
  <summary style={{cursor:'pointer',fontWeight:600}}>全库搭配实验</summary>
  <p>逐件选取本机已同步的可推荐素材，在 A5 单页上对比五项和六项评分。仅本机计算，不改动本页或素材。</p>
  <button type="button" className="btn" onClick={display.busy?()=>{stop();setDisplay({});}:run}>
   {display.busy?'停止实验':display.data?'重新实验':'开始实验'}</button>
  <span role="status">{display.progress?' '+display.progress.done+' / '+display.progress.total:display.busy?' 正在准备…':display.error||''}</span>
  {display.data&&<Results data={display.data}/>}
 </details>;
}
