import React,{useState} from 'react';
import {Dialog} from './react-utility-dialogs.jsx';
import {paperPresets} from './paper-sizes.js';
import {bookAcceptsProject} from './journal-books.js';

export function JournalBookDialog({books,project,onClose,onCreate,onAssign}){
  const current=project?.drafts?.find(page=>page.id===project.activeDraftID)||project?.drafts?.[0];
  const custom=/^custom:(\d+)x(\d+)$/.exec(current?.pageRatio||'');
  const [title,setTitle]=useState(''),[mode,setMode]=useState(current?.pageMode||'single'),
    [size,setSize]=useState(custom?'custom':current?.pageRatio||'a5'),
    [customWidth,setCustomWidth]=useState(custom?Number(custom[1]):210),
    [customHeight,setCustomHeight]=useState(custom?Number(custom[2]):297),
    [busy,setBusy]=useState(false),[error,setError]=useState('');
  const run=async work=>{if(busy)return;setBusy(true);setError('');
    try{await work();onClose();}catch(cause){setError(cause.message||'手账本操作失败');setBusy(false);}};
  const choices=project?books.filter(book=>bookAcceptsProject(book,project)):[];
  return <Dialog title={project?'加入帐本':'新建手账本'} onClose={onClose}>
    <h2>{project?'加入帐本':'新建手账本'}</h2>
    {project?<div className="stack"><p>{project.title}</p>
      {choices.map(book=><button className="btn" key={book.id} disabled={busy}
        onClick={()=>void run(()=>onAssign(project.id,book.id))}>{book.title}{project.bookID===book.id?' · 当前手账本':''}</button>)}
      {!choices.length?<p>暂无纸张规格相同的手账本，可以在下方新建。</p>:null}
      {project.bookID?<button className="btn" disabled={busy}
        onClick={()=>void run(()=>onAssign(project.id,null))}>从手账本移出</button>:null}
    </div>:null}
    <div className="stack journal-book-create"><label>手账本名称<input value={title} maxLength={60}
      onChange={event=>setTitle(event.target.value)} placeholder="例如：秋日手账"/></label>
      <label>页面<select value={mode} onChange={event=>setMode(event.target.value)}>
        <option value="single">单页</option><option value="spread">双页</option></select></label>
      <label>纸张尺寸<select value={size} onChange={event=>setSize(event.target.value)}>
        {paperPresets.map(p=><option key={p.id} value={p.id}>{p.name} · {p.width} × {p.height} mm</option>)}
        <option value="custom">自定义尺寸</option>
      </select></label>
      {size==='custom'?<div className="import-custom-size"><label>宽 mm<input type="number" min="50" max="1000" value={customWidth} onChange={event=>setCustomWidth(event.target.value)}/></label>
        <label>高 mm<input type="number" min="50" max="1000" value={customHeight} onChange={event=>setCustomHeight(event.target.value)}/></label></div>:null}
      {error?<p role="alert">{error}</p>:null}
      <button className="btn primary" disabled={busy||!title.trim()}
        onClick={()=>void run(()=>onCreate({title,pageMode:mode,
          pageRatio:size==='custom'?`custom:${customWidth}x${customHeight}`:size},project?.id))}>新建手账本{project?'并加入作品':''}</button>
    </div>
  </Dialog>;
}
