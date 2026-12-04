import React,{useRef,useState} from 'react';
import {useUnsavedInput} from './unsaved-inputs.js';

export function ProjectMetadataDialog({project,onClose,onSave}){
  const [title,setTitle]=useState(project.title),
    [introduction,setIntroduction]=useState(project.introduction||''),
    [busy,setBusy]=useState(false),[error,setError]=useState('');
  const formState=JSON.stringify({title,introduction});
  const initial=useRef(formState);
  useUnsavedInput('作品信息',formState!==initial.current);
  const save=async()=>{
    if(busy)return;
    setBusy(true);setError('');
    try{await onSave({title:title.trim(),introduction:introduction.trim()});onClose();}
    catch(cause){setError(cause.message||'保存失败');}
    finally{setBusy(false);}
  };
  return <div className="cloud-admin-backdrop" onMouseDown={event=>{
    if(event.target===event.currentTarget)onClose();}}>
    <section className="cloud-admin-panel" role="dialog" aria-modal="true" aria-label="作品信息">
      <div className="dialog-head"><h2>作品信息</h2>
        <button type="button" id="project-dialog-close" aria-label="取消编辑" onClick={onClose}>取消</button></div>
      <div className="stack"><label>作品名称<input id="project-meta-title" value={title}
        onChange={event=>setTitle(event.target.value)}/></label>
        <label>作品介绍<textarea id="project-meta-introduction" value={introduction}
          maxLength={2000} onChange={event=>setIntroduction(event.target.value)}/></label>
        <button type="button" className="btn primary" id="project-meta-save" disabled={busy}
          onClick={()=>void save()}>保存作品信息</button>
        {error?<p role="alert">{error}</p>:null}
      </div>
    </section>
  </div>;
}
