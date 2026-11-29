import React,{useEffect,useMemo,useState} from 'react';
import {submitJournalMaterialMatch,waitForJournalMaterialMatch,loadJournalMatchPhoto,
  prepareMaterialFeatureIndex} from './cloud-compute-jobs.js';
import {suggestPaperCorners,rectifyA4Frame} from './perspective.js';
import {stockCount} from './material-inventory.js';
import {TapeAssetImage} from './tape-asset-image.jsx';
import './material-match.css';

const pngBlob=canvas=>new Promise((resolve,reject)=>canvas.toBlob(blob=>
  blob?resolve(blob):reject(Error('无法处理手账照片')),'image/png'));

async function correctedPage(file,skipCorrection=false){
  if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type))
    throw Error('请选择 PNG、JPEG 或 WebP 手账照片');
  const bitmap=await createImageBitmap(file);
  try{
    const landscape=bitmap.width>bitmap.height;
    const expectedRatio=landscape?Math.min(2.2,bitmap.width/bitmap.height):
      bitmap.height>bitmap.width*1.5?1.48:bitmap.width/bitmap.height;
    const corners=skipCorrection?null:await suggestPaperCorners(bitmap,expectedRatio).catch(()=>null);
    if(corners){
      const length=(a,b)=>Math.hypot((a.x-b.x)*bitmap.width,(a.y-b.y)*bitmap.height);
      const width=(length(corners[0],corners[1])+length(corners[2],corners[3]))/2;
      const height=(length(corners[0],corners[3])+length(corners[1],corners[2]))/2;
      const ratio=Math.max(.45,Math.min(2.5,width/height));
      const corrected=await rectifyA4Frame(bitmap,corners,1800,ratio);
      return {blob:corrected.blob,correction:'已自动校正页面边缘'};
    }
    const scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    return {blob:await pngBlob(canvas),correction:skipCorrection?'已选择使用原图':
      '未检测到纸张边缘，按原图匹配；可上传扫描校正图'};
  }finally{bitmap.close?.();}
}

export function MaterialMatchPage({assets,source,accountId,onClose,onConfirm}){
  const [photo,setPhoto]=useState(null),[preview,setPreview]=useState('');
  const [originalFile,setOriginalFile]=useState(null);
  const [jobId,setJobId]=useState(null),[result,setResult]=useState(null);
  const [selected,setSelected]=useState(new Set()),[busy,setBusy]=useState(false);
  const [status,setStatus]=useState(''),[error,setError]=useState(''),[query,setQuery]=useState('');
  const [correction,setCorrection]=useState('');
  const [showMore,setShowMore]=useState(false);
  const [indexReady,setIndexReady]=useState(false),[indexStatus,setIndexStatus]=useState('');
  const [indexAttempt,setIndexAttempt]=useState(0);
  const pendingKey=`shiye:journal-match:${accountId||'local'}`;
  const readPending=()=>{try{return localStorage.getItem(pendingKey);}catch{return null;}};
  const savePending=id=>{try{localStorage.setItem(pendingKey,id);}catch{}};
  const clearPending=()=>{try{localStorage.removeItem(pendingKey);}catch{}};
  useEffect(()=>{if(!photo){setPreview('');return;}
    const url=URL.createObjectURL(photo);setPreview(url);
    return ()=>URL.revokeObjectURL(url);},[photo]);
  const byId=useMemo(()=>new Map(assets.filter(item=>!item.isProjectInternal&&!item.isCreativePreset)
    .map(item=>[item.id,item])),[assets]);
  useEffect(()=>{
    if(!accountId){setIndexStatus('请先登录以检索云端素材');return;}
    let cancelled=false;
    setIndexReady(false);setIndexStatus('正在检查素材特征索引…');
    void prepareMaterialFeatureIndex({onProgress:message=>{if(!cancelled)setIndexStatus(message);}})
      .then(()=>{if(!cancelled){setIndexReady(true);setIndexStatus('素材索引已就绪');}})
      .catch(cause=>{if(!cancelled)setIndexStatus(cause?.message||'素材索引准备失败');});
    return ()=>{cancelled=true;};
  },[accountId,indexAttempt]);
  useEffect(()=>{
    if(!accountId)return;
    const id=readPending();if(!id)return;
    const controller=new AbortController();
    setBusy(true);setStatus('正在恢复上次的匹配结果…');
    void Promise.all([loadJournalMatchPhoto(id),waitForJournalMaterialMatch(id,{signal:controller.signal})])
      .then(([file,found])=>{
        if(controller.signal.aborted)return;
        setPhoto(file);setJobId(id);setResult(found);setCorrection('已恢复上次的校正页面');
        setSelected(new Set(found.matches.filter(item=>item.suggested&&byId.has(item.assetId))
          .map(item=>item.assetId)));
        setStatus('已恢复匹配结果，请核对后确认');
      }).catch(cause=>{
        if(controller.signal.aborted)return;
        clearPending();setStatus('');setError(cause?.message||'上次匹配已过期，请重新上传');
      }).finally(()=>{if(!controller.signal.aborted)setBusy(false);});
    return ()=>controller.abort();
  },[accountId]);
  const matches=(result?.matches||[]).filter(item=>byId.has(item.assetId));
  const reliable=matches.filter(item=>item.suggested);
  const uncertain=matches.filter(item=>!item.suggested);
  const visible=assets.filter(item=>byId.has(item.id)&&
    (item.title||'').toLowerCase().includes(query.trim().toLowerCase())).slice(0,100);
  const toggle=id=>setSelected(old=>{const next=new Set(old);next.has(id)?next.delete(id):next.add(id);return next;});
  const choose=async(file,skipCorrection=false)=>{
    clearPending();setPhoto(null);setResult(null);setJobId(null);setSelected(new Set());setShowMore(false);
    setOriginalFile(file);setError('');setStatus('正在校正页面…');setBusy(true);
    try{const next=await correctedPage(file,skipCorrection);setPhoto(next.blob);setCorrection(next.correction);
      setStatus('页面已准备好，可以开始匹配');}
    catch(cause){setError(cause?.message||'照片处理失败');setStatus('');}
    finally{setBusy(false);}
  };
  const start=async()=>{
    if(!photo||busy||!indexReady)return;setBusy(true);setError('');setResult(null);setStatus('正在上传校正图…');
    try{
      const id=await submitJournalMaterialMatch(photo);setJobId(id);savePending(id);
      const found=await waitForJournalMaterialMatch(id,{onStatus:value=>
        setStatus(value==='running'?'正在通过数据库检索相似素材并标注位置…':'正在提取手账特征…')});
      setResult(found);setSelected(new Set(found.matches.filter(item=>item.suggested&&byId.has(item.assetId))
        .map(item=>item.assetId)));
      setStatus('请核对结果；不确定的候选不会自动扣库存');
    }catch(cause){setError(cause?.message||'匹配失败');setStatus('');}
    finally{setBusy(false);}
  };
  const confirm=async()=>{
    if(busy||!jobId||!result)return;
    if(!selected.size){setError('请先选择本次实际使用的素材');return;}
    setBusy(true);setError('');
    try{await onConfirm([...selected],jobId);clearPending();onClose();}
    catch(cause){setError(cause?.message||'库存更新失败');}
    finally{setBusy(false);}
  };
  const card=(item,uncertainCandidate=false)=>{
    const asset=byId.get(item.assetId);
    return <label key={item.assetId} className={`material-match-item ${uncertainCandidate?'uncertain':''}`}>
      <input type="checkbox" checked={selected.has(item.assetId)} disabled={busy}
        onChange={()=>toggle(item.assetId)}/>
      {source(asset.blobId)||asset.staticPath?<TapeAssetImage asset={asset}
        src={source(asset.blobId)||asset.staticPath} alt=""/>:null}
      <span><strong>{asset.title}</strong><small>{uncertainCandidate?'数据库特征匹配，位置待确认':'已识别'} · 库存 {stockCount(asset)}</small></span>
    </label>;
  };
  return <section className="material-match-page">
    <header className="material-match-heading"><button type="button" className="btn" onClick={onClose}>‹ 返回素材库</button>
      <div><small>FROM YOUR PAGES TO YOUR MATERIALS</small><h1>匹配素材</h1>
        <p>上传完成的手账，核对实际用过的素材后统一扣减库存。</p></div></header>
    <div className="material-match-columns">
      <section className="material-match-panel"><div className="material-match-panel-title"><h2>手账页面</h2>
        <label className="btn material-match-upload">{photo?'更换照片':'选择照片'}
          <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy}
            onChange={event=>{const file=event.target.files?.[0];if(file)void choose(file);event.target.value='';}}/>
        </label></div>
        {preview?<><div className="material-match-photo"><div><img src={preview} alt="校正后的手账页面"/>
          {result?<svg viewBox={`0 0 ${result.width} ${result.height}`} preserveAspectRatio="none" aria-label="识别区域">
            {matches.filter(item=>item.polygon).map(item=><polygon key={item.assetId}
              className={item.suggested?'reliable':'candidate'}
              points={item.polygon.map(point=>point.join(',')).join(' ')}/>)}
          </svg>:null}</div></div><div className="material-match-correction">{correction}
            {originalFile?<button type="button" disabled={busy} onClick={()=>void choose(originalFile,correction!=='已选择使用原图')}>
              {correction==='已选择使用原图'?'重新自动校正':'使用原图'}</button>:null}</div></>:
          <div className="material-match-empty">上传手账照片或扫描校正图<br/><small>这里将展示校正后的页面和识别位置</small></div>}
        <p className="material-match-status">{indexStatus}
          {!indexReady&&indexStatus.includes('失败')?<button type="button" onClick={()=>setIndexAttempt(value=>value+1)}>重试</button>:null}
        </p>
        {!result?<button type="button" className="btn primary material-match-start" disabled={!photo||busy||!indexReady} onClick={start}>
          {busy?'正在处理…':indexReady?'开始匹配':'等待素材索引'}</button>:null}
      </section>
      <section className="material-match-panel material-match-results"><h2>匹配结果</h2>
        {!result?<div className="material-match-empty compact">完成匹配后，已识别素材和待确认候选会同时显示在这里。</div>:<>
          <div className="material-match-group"><h3>已识别素材 <span>{reliable.length}</span></h3>
            {reliable.length?<div className="material-match-list">{reliable.map(item=>card(item))}</div>:<p>暂无高可信匹配。</p>}</div>
          <div className="material-match-group"><h3>待确认候选 <span>{uncertain.length}</span></h3>
            {uncertain.length?<><div className="material-match-list">{uncertain.slice(0,showMore?uncertain.length:8).map(item=>card(item,true))}</div>
              {uncertain.length>8?<button className="material-match-more" type="button" onClick={()=>setShowMore(value=>!value)}>
                {showMore?'收起候选':`查看其余 ${uncertain.length-8} 件候选`}</button>:null}</>:<p>暂无待确认候选。</p>}</div>
          <div className="material-match-group"><h3>补选素材</h3>
            <input type="search" placeholder="搜索素材库" value={query} onChange={event=>setQuery(event.target.value)}/>
            {query.trim()?<div className="material-match-list">{visible.map(asset=>card({assetId:asset.id},true))}</div>:null}</div>
          <button type="button" className="btn primary material-match-confirm" disabled={busy||!selected.size} onClick={confirm}>
            确认使用 {selected.size} 件并扣减库存</button>
        </>}
        {status?<p role="status" className="material-match-status">{status}</p>:null}
        {error?<p role="alert" className="material-match-error">{error}</p>:null}
      </section>
    </div>
  </section>;
}
