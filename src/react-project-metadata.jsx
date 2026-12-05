import React,{useEffect,useRef,useState} from 'react';
import {useUnsavedInput} from './unsaved-inputs.js';
import {WORK_COVER_PRESETS,workCoverDesign} from './work-cover-design.js';
import {IndependentWorkCover} from './react-work-cover.jsx';

export function ProjectMetadataDialog({project,onClose,onSave,source}){
  const [title,setTitle]=useState(project.title),
    [introduction,setIntroduction]=useState(project.introduction||''),
    [coverDesign,setCoverDesign]=useState(workCoverDesign(project)),
    [coverFile,setCoverFile]=useState(null),[previewUrl,setPreviewUrl]=useState(''),
    [busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>{
    if(!coverFile)return;
    const url=URL.createObjectURL(coverFile);setPreviewUrl(url);
    return ()=>URL.revokeObjectURL(url);
  },[coverFile]);
  const formState=JSON.stringify({title,introduction,coverDesign,coverFile:coverFile?.name||''});
  const initial=useRef(formState);
  useUnsavedInput('作品信息',formState!==initial.current);
  const save=async()=>{
    if(busy)return;
    setBusy(true);setError('');
    try{await onSave({title:title.trim(),introduction:introduction.trim(),coverDesign,coverFile});onClose();}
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
        <div className="project-cover-section"><strong>手帐封面</strong>
          <p>封面独立保存；更换封面不会修改手帐页面。</p>
          <div className="project-cover-picker" role="group" aria-label="选择封面款式">
            {WORK_COVER_PRESETS.map(preset=><button type="button" key={preset.id}
              className="project-cover-choice" data-cover-id={preset.id}
              aria-pressed={coverDesign?.kind==='preset'&&coverDesign.id===preset.id}
              onClick={()=>{setCoverDesign({kind:'preset',id:preset.id});setCoverFile(null);setPreviewUrl('');}}>
              <IndependentWorkCover design={{kind:'preset',id:preset.id}}
                title={title||project.title} source={source}/><span>{preset.name}</span>
            </button>)}
            {coverDesign?.kind==='image'?<button type="button" className="project-cover-choice"
              aria-pressed="true" onClick={()=>{}}>
              <IndependentWorkCover design={coverDesign} title={title||project.title}
                source={source} previewUrl={previewUrl}/><span>我的图片</span>
            </button>:null}
          </div>
          <label className="project-cover-upload">上传自己的封面图片
            <small>自动缩小保存，支持 JPG、PNG、WebP</small>
            <input id="project-cover-upload" type="file" accept="image/jpeg,image/png,image/webp"
              onChange={event=>{
                const file=event.target.files?.[0];if(!file)return;
                if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15*1024*1024){
                  setError('请选择不超过 15 MB 的 JPG、PNG 或 WebP 图片');return;
                }
                setError('');setCoverFile(file);setCoverDesign({kind:'image',blobId:''});
              }}/>
          </label>
        </div>
        <button type="button" className="btn primary" id="project-meta-save" disabled={busy}
          onClick={()=>void save()}>保存作品信息</button>
        {error?<p role="alert">{error}</p>:null}
      </div>
    </section>
  </div>;
}
