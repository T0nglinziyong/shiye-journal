import React,{useEffect,useRef,useState} from 'react';
import {materialSources,readSelection} from './material-files.js';
import './material-files.css';

export function MaterialFiles({limit,direct,onClose,onFinish,selection}){
  const [source,setSource]=useState(null),[selected,select]=useState([]);
  const [busy,status]=useState(''),[error,report]=useState('');
  const lifetime=useRef(new AbortController()),active=useRef(null),working=useRef(false);
  useEffect(()=>()=>{lifetime.current.abort();void active.current?.close();},[]);
  async function run(action){
    if(working.current)return;
    working.current=true;report('');
    try{await action(lifetime.current.signal);}
    catch(e){report(e.message||'读取失败，请检查文件。');}
    finally{working.current=false;status('');}
  }
  useEffect(()=>{open(selection.files);},[]);
  async function submit(items,signal,rest=null,ignored=0){
    const rows=await readSelection(items,signal,i=>status('正在准备 '+i+' / '+items.length));
    if(!signal.aborted)await onFinish(rows,rest,ignored);
  }
  function open(files){
    return run(async signal=>{
      status('正在读取文件…');
      const inputs=files;
      const next=await materialSources(inputs);
      if(signal.aborted){await next.close();return;}
      active.current=next;
      const items=selection.indices?.map(i=>next.items[i])??next.items;
      const showPicker=()=>{setSource({...next,items});select(items);};
      if(next.choose&&!selection.indices){showPicker();return;}
      try{await sendBatch(items,signal);}
      catch(e){if(!signal.aborted)showPicker();throw e;}
    });
  }
  function sendBatch(items,signal){
    const next=active.current;
    const indices=items.slice(limit).map(item=>next.items.indexOf(item));
    const rest=indices.length?{files:selection.files,indices,count:indices.length}:null;
    return submit(items.slice(0,limit),signal,rest,selection.indices?0:next.ignored);
  }
  function confirm(){
    return run(signal=>sendBatch(source.items.filter(item=>selected.includes(item)),signal));
  }
  return <div className="cloud-admin-backdrop collection-overlay">
    <section className="cloud-admin-panel material-files" role="dialog" aria-modal="true" aria-label="添加素材"
      onKeyDown={e=>{if(e.key==='Escape')onClose();}}>
      <div className="dialog-head"><h2>{source?(source.items.every(row=>row.preview)?'选择 PDF 页面':'选择素材'):'准备素材'}</h2>
        <button className="btn" autoFocus onClick={onClose}>取消</button></div>
      {source?<><div className="dialog-head"><strong>已选 {selected.length} / {source.items.length}</strong>
        <button className="btn" disabled={!!busy} onClick={()=>select(selected.length?[]:source.items)}>
          {selected.length?'清空选择':'全选'}</button></div>
        {selected.length>limit&&<small>本批先导入 {limit} 项，保存后可继续导入剩余已选项。</small>}
        {!!source.ignored&&<small>已跳过 {source.ignored} 个不支持的文件。</small>}
        <div className="material-file-list">{source.items.map((row,i)=>
          <label key={i}><input type="checkbox" checked={selected.includes(row)}
            disabled={!!busy}
            onChange={e=>select(e.target.checked?[...selected,row]:selected.filter(x=>x!==row))}/>{row.preview&&<PagePreview row={row}/>}{row.name}</label>)}</div>
        <small>{direct?'每张图片或每页 PDF 保存为一件素材。':'每张图片或每页 PDF 单独识别，可在下一步检查抠图。'}</small>
        <div className="dialog-head"><button className="btn" disabled={!!busy} onClick={onClose}>返回</button>
          <button className="btn primary" disabled={!!busy||!selected.length} onClick={confirm}>继续导入</button></div>
      </>:null}
      {busy&&<small role="status">{busy}</small>}{error&&<span role="alert">{error}</span>}
    </section>
  </div>;
}

function PagePreview({row}){
  const ref=useRef(null);
  useEffect(()=>{
    let url,closed=false;
    const img=ref.current;
    const observer=new IntersectionObserver(([entry])=>{
      if(!entry.isIntersecting||closed)return;
      observer.disconnect();
      row.preview().then(blob=>{
        if(!closed)img.src=url=URL.createObjectURL(blob);
      }).catch(()=>{img.hidden=true;});
    });
    observer.observe(img);
    return ()=>{closed=true;observer.disconnect();if(url)URL.revokeObjectURL(url);};
  },[row]);
  return <img ref={ref} width="74" height="84" alt="" style={{objectFit:'contain',flex:'none'}}/>;
}
