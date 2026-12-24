import React,{useEffect,useRef,useState} from 'react';
import {materialSources,readSelection} from './material-files.js';
import {MaterialDialogHeader} from './react-material-dialog-header.jsx';
import './material-files.css';

export function MaterialFiles({limit,onClose,onFinish,selection}){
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
  const pages=source?.items.every(row=>row.page);
  const single=selection.files.length===1;
  const all=source&&selected.length===source.items.length;
  return <div className="cloud-admin-backdrop collection-overlay">
    <section className="cloud-admin-panel material-files" role="dialog" aria-modal="true" aria-label="添加素材"
      onKeyDown={e=>{if(e.key==='Escape')onClose();}}>
      <div className="material-editor-dialog material-files-header">
        <MaterialDialogHeader title={source?(pages?'选择 PDF 页面':'选择素材'):'准备素材'}
          onCancel={onClose} onApply={confirm} applyDisabled={!!busy||!selected.length} applyLabel="完成" focusCancel/>
      </div>
      {source?<>{single&&<small className="material-document">{selection.files[0].name}</small>}
        <div className="material-file-actions">
          <strong>已选 {selected.length} / {source.items.length}</strong>
          <button disabled={!!busy||all} onClick={()=>select(source.items)}>全选</button>
          <button disabled={!!busy||!selected.length} onClick={()=>select([])}>清空</button>
        </div>
        {!!source.ignored&&<small>已跳过 {source.ignored} 个不支持的文件。</small>}
        <div className="material-file-list page-grid">{source.items.map((row,i)=>
          <label key={i} title={row.name}><input type="checkbox" checked={selected.includes(row)}
            disabled={!!busy} aria-label={row.name}
            onChange={e=>select(e.target.checked?[...selected,row]:selected.filter(x=>x!==row))}/>
            <PagePreview row={row}/>
            <span>{single&&pages?'第 '+row.page+' 页':row.name.split('/').pop()}</span></label>)}</div>
        {selected.length>limit&&<small>本批导入 {limit} 项，保存后可继续导入剩余 {selected.length-limit} 项。</small>}
      </>:null}
      {busy&&<small role="status">{busy}</small>}{error&&<span role="alert">{error}</span>}
    </section>
  </div>;
}

// Bound peak memory on mobile. Only visible artwork is decompressed, and
// offscreen work waiting in the queue can be skipped before decoding.
let previewQueue=Promise.resolve();
function PagePreview({row}){
  const ref=useRef(null);
  useEffect(()=>{
    let url,closed=false,visible=false,pending=false;
    const img=ref.current;
    const observer=new IntersectionObserver(([entry])=>{
      if(closed)return;
      visible=entry.isIntersecting;
      if(!visible||pending)return;
      pending=true;
      previewQueue=previewQueue.then(async()=>{
        if(closed||!visible){pending=false;return;}
        observer.disconnect();
        const blob=await row.preview();
        if(!closed)img.src=url=URL.createObjectURL(blob);
      }).catch(()=>{if(!closed)img.alt='无法预览';});
    },{rootMargin:'120px'});
    observer.observe(img);
    return ()=>{closed=true;observer.disconnect();if(url)URL.revokeObjectURL(url);};
  },[row]);
  return <img ref={ref} width="74" height="84" alt="" style={{objectFit:'contain',flex:'none'}}/>;
}
