import React,{useEffect,useMemo,useState} from 'react';
import {Dialog} from './react-utility-dialogs.jsx';
import {submitJournalMaterialMatch,waitForJournalMaterialMatch,loadJournalMatchPhoto} from './cloud-compute-jobs.js';
import {stockCount} from './material-inventory.js';
import {TapeAssetImage} from './tape-asset-image.jsx';
import './material-match.css';

async function pagePNG(file){
  if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type))
    throw Error('请选择 PNG、JPEG 或 WebP 手账照片');
  const bitmap=await createImageBitmap(file);
  try{
    const scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    return await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('无法处理手账照片')),'image/png'));
  }finally{bitmap.close?.();}
}

export function MaterialMatchDialog({assets,source,accountId,onClose,onConfirm}){
  const [photo,setPhoto]=useState(null),[preview,setPreview]=useState('');
  const [jobId,setJobId]=useState(null),[result,setResult]=useState(null);
  const [selected,setSelected]=useState(new Set()),[busy,setBusy]=useState(false);
  const [status,setStatus]=useState(''),[error,setError]=useState(''),[query,setQuery]=useState('');
  const pendingKey=`shiye:journal-match:${accountId||'local'}`;
  const readPending=()=>{try{return localStorage.getItem(pendingKey);}catch{return null;}};
  const savePending=id=>{try{localStorage.setItem(pendingKey,id);}catch{}}
  const clearPending=()=>{try{localStorage.removeItem(pendingKey);}catch{}}
  useEffect(()=>{if(!photo)return;const url=URL.createObjectURL(photo);setPreview(url);
    return ()=>URL.revokeObjectURL(url);},[photo]);
  const byId=useMemo(()=>new Map(assets.filter(item=>!item.isProjectInternal&&!item.isCreativePreset)
    .map(item=>[item.id,item])),[assets]);
  useEffect(()=>{
    if(!accountId)return;
    const id=readPending();
    if(!id)return;
    const controller=new AbortController();
    setBusy(true);setStatus('正在恢复上次的匹配结果…');
    void Promise.all([loadJournalMatchPhoto(id),waitForJournalMaterialMatch(id,{signal:controller.signal})])
      .then(([file,found])=>{
        if(controller.signal.aborted)return;
        setPhoto(file);setJobId(id);setResult(found);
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
  const visible=assets.filter(item=>byId.has(item.id)&&
    (item.title||'').toLowerCase().includes(query.trim().toLowerCase())).slice(0,100);
  const toggle=id=>setSelected(old=>{const next=new Set(old);next.has(id)?next.delete(id):next.add(id);return next;});
  const start=async()=>{
    if(!photo||busy)return;setBusy(true);setError('');setResult(null);setStatus('正在准备照片…');
    try{
      const png=await pagePNG(photo);
      setStatus('正在上传照片并匹配素材…');
      const id=await submitJournalMaterialMatch(png);setJobId(id);
      savePending(id);
      const found=await waitForJournalMaterialMatch(id,{onStatus:value=>setStatus(value==='running'?'正在匹配素材…':'等待计算服务器…')});
      setResult(found);setSelected(new Set(found.matches.filter(item=>item.suggested&&byId.has(item.assetId))
        .map(item=>item.assetId)));
      setStatus('请核对识别结果，可取消误匹配或补选漏掉的素材');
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
  return <Dialog title="匹配素材" onClose={busy?()=>{}:onClose} className="material-match-dialog">
    <h2>匹配素材</h2>
    <p>上传完成的手账照片，核对实际使用的素材后统一扣减库存。局部裁剪或被遮挡的素材也只扣一次。</p>
    <label className="material-match-upload">选择手账照片
      <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy}
        onChange={event=>{clearPending();setPhoto(event.target.files?.[0]||null);
          setResult(null);setJobId(null);setSelected(new Set());setError('');}}/>
    </label>
    {preview?<div className="material-match-photo"><div><img src={preview} alt="待匹配的手账照片"/>
      {result?<svg viewBox={`0 0 ${result.width} ${result.height}`} preserveAspectRatio="none" aria-label="识别区域">
        {matches.map(item=><polygon key={item.assetId}
          className={selected.has(item.assetId)?'selected':'candidate'}
          points={item.polygon.map(point=>point.join(',')).join(' ')} />)}
      </svg>:null}</div></div>:null}
    {!result?<button type="button" className="btn primary" disabled={!photo||busy} onClick={start}>
      {busy?'正在匹配…':'开始匹配'}</button>:<>
      <h3>识别建议</h3>
      {matches.length?<div className="material-match-list">{matches.map(item=>{
        const asset=byId.get(item.assetId);return <label key={item.assetId} className="material-match-item">
          <input type="checkbox" checked={selected.has(item.assetId)} disabled={busy}
            onChange={()=>toggle(item.assetId)}/>
          {source(asset.blobId)||asset.staticPath?<TapeAssetImage asset={asset}
            src={source(asset.blobId)||asset.staticPath} alt=""/>:null}
          <span><strong>{asset.title}</strong><small>{item.suggested?'较可靠':'请人工确认'} · 库存 {stockCount(asset)}</small></span>
        </label>;})}</div>:<p>没有可靠的自动匹配。可在下方搜索并手动选择实际使用的素材。</p>}
      <h3>补选素材</h3>
      <input type="search" placeholder="按名称搜索素材库" value={query} onChange={event=>setQuery(event.target.value)}/>
      {query.trim()?<div className="material-match-list">{visible.map(asset=><label key={asset.id} className="material-match-item">
        <input type="checkbox" checked={selected.has(asset.id)} disabled={busy} onChange={()=>toggle(asset.id)}/>
        {source(asset.blobId)||asset.staticPath?<TapeAssetImage asset={asset}
          src={source(asset.blobId)||asset.staticPath} alt=""/>:null}
        <span><strong>{asset.title}</strong><small>库存 {stockCount(asset)}</small></span>
      </label>)}</div>:null}
      <button type="button" className="btn primary" disabled={busy||!selected.size} onClick={confirm}>
        确认使用 {selected.size} 件并扣减库存</button>
    </>}
    {status?<p role="status">{status}</p>:null}{error?<p role="alert">{error}</p>:null}
  </Dialog>;
}
