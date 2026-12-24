import React,{useEffect,useRef,useState} from 'react';
import {downloadMaterial,materialSources,readSelection} from './material-files.js';
import './material-files.css';

export function MaterialFiles({limit,direct,onClose,onFinish,continuation}){
  const [source,setSource]=useState(null),[selected,select]=useState([]),[link,setLink]=useState('');
  const [manual,setManual]=useState(false);
  const [busy,status]=useState(''),[error,report]=useState('');
  const input=useRef(),lifetime=useRef(new AbortController()),active=useRef(null),working=useRef(false);
  useEffect(()=>()=>{lifetime.current.abort();void active.current?.close();},[]);
  async function run(action){
    if(working.current)return;
    working.current=true;report('');
    try{await action(lifetime.current.signal);}
    catch(e){report(e.name==='TypeError'?'链接无法直接读取，请保存文件后上传。':e.message||'读取失败，请检查文件。');}
    finally{working.current=false;status('');}
  }
  useEffect(()=>{if(continuation)open(continuation.files,continuation.offset);},[]);
  async function submit(items,signal,rest=null,ignored=0){
    const rows=await readSelection(items,signal,i=>status('正在准备 '+i+' / '+items.length));
    if(!signal.aborted)await onFinish(rows,rest,ignored);
  }
  function open(files,offset=0){
    return run(async signal=>{
      status('正在读取文件…');
      const inputs=files||[await downloadMaterial(link,signal)];
      const next=await materialSources(inputs);
      if(signal.aborted){await next.close();return;}
      active.current=next;
      const remaining=next.items.slice(offset),batch=remaining.slice(0,limit);
      if(!remaining.length)throw Error('没有剩余素材。');
      const showPicker=()=>{setSource({...next,items:remaining});select(batch);};
      if(manual){showPicker();return;}
      const rest=remaining.length>limit?{files:inputs,offset:offset+limit,count:remaining.length-limit}:null;
      try{await submit(batch,signal,rest,offset?0:next.ignored);}
      catch(e){if(!signal.aborted)showPicker();throw e;}
    });
  }
  function reset(){
    void active.current?.close();active.current=null;setSource(null);select([]);report('');
  }
  function confirm(){
    return run(signal=>submit(source.items.filter(item=>selected.includes(item)),signal));
  }
  return <div className="cloud-admin-backdrop collection-overlay">
    <section className="cloud-admin-panel material-files" role="dialog" aria-modal="true" aria-label="文件与链接"
      onKeyDown={e=>{if(e.key==='Escape')onClose();}}
      onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!source&&e.dataTransfer.files.length)open([...e.dataTransfer.files]);}}
      onPaste={e=>{if(!source&&e.clipboardData.files.length){e.preventDefault();open([...e.clipboardData.files]);}}}>
      <div className="dialog-head"><h2>{source?'选择素材':'文件与链接'}</h2>
        <button className="btn" autoFocus onClick={onClose}>取消</button></div>
      {source?<><div className="dialog-head"><strong>已选 {selected.length} / {limit}</strong>
        <button className="btn" disabled={!!busy} onClick={()=>select(selected.length?[]:source.items.slice(0,limit))}>
          {selected.length?'清空选择':source.items.length>limit?'选前 '+limit+' 项':'全选'}</button></div>
        {!!source.ignored&&<small>已跳过 {source.ignored} 个不支持的文件。</small>}
        <div className="material-file-list">{source.items.map((row,i)=>
          <label key={i}><input type="checkbox" checked={selected.includes(row)}
            disabled={!!busy||(!selected.includes(row)&&selected.length>=limit)}
            onChange={e=>select(e.target.checked?[...selected,row]:selected.filter(x=>x!==row))}/>{row.name}</label>)}</div>
        <small>{direct?'每张图片或每页 PDF 保存为一件素材。':'每张图片或每页 PDF 单独识别，可在下一步检查抠图。'}</small>
        <div className="dialog-head"><button className="btn" disabled={!!busy} onClick={reset}>重新选择</button>
          <button className="btn primary" disabled={!!busy||!selected.length} onClick={confirm}>继续导入</button></div>
      </>:<>
        <input hidden ref={input} type="file" multiple accept=".pdf,.zip,.png,.jpg,.jpeg,.webp,.gif,.avif,.bmp,application/pdf,application/zip"
          onChange={e=>{const files=[...e.target.files];e.target.value='';if(files.length)open(files);}}/>
        <button className="btn primary" disabled={!!busy} onClick={()=>input.current.click()}>选择文件</button>
        <small>支持图片、多页 PDF 和图片 ZIP 包。可拖入或粘贴图片。默认全部导入，超过 {limit} 项分批处理。文件合计不超过 64 MB，动图保留静态画面。</small>
        <label className="material-manual"><input type="checkbox" disabled={!!busy} checked={manual} onChange={e=>setManual(e.target.checked)}/>手动选择页面或图片</label>
        <label>文件直链<input type="url" value={link} onChange={e=>setLink(e.target.value)} placeholder="粘贴 https:// 链接"/></label>
        <small>小红书、淘宝等分享页请先保存图片或截图，再选取或粘贴。</small>
        <button className="btn" disabled={!!busy||!link.trim()} onClick={()=>open()}>读取链接</button>
      </>}
      {busy&&<small role="status">{busy}</small>}{error&&<span role="alert">{error}</span>}
    </section>
  </div>;
}
