import React,{useEffect,useRef,useState} from 'react';
import {useUnsavedInput} from './unsaved-inputs.js';
import {workCoverDesign} from './work-cover-design.js';
import {IndependentWorkCover} from './react-work-cover.jsx';
import {WorkCoverLibrary} from './react-work-cover-library.jsx';
import {paperPresets,paperPreset,paperDimensions} from './paper-sizes.js';
import {workDisplayMode} from './work-pages.js';
import {useDialogFocus} from './react-utility-dialogs.jsx';

function ProjectInformationDialog({project,onClose,onSave,onDelete,source,defaultSize='a4',creating=false,lockedMode=null,lockedRatio=null}){
  const initialCover=creating?{kind:'preset',id:'linen-sage'}:workCoverDesign(project);
  const [title,setTitle]=useState(creating?'新手帐本':project.title),
    [introduction,setIntroduction]=useState(creating?'':project.introduction||''),
    [coverDesign,setCoverDesign]=useState(initialCover),
    [pageMode,setPageMode]=useState(lockedMode||project?.bookPageMode||'single'),
    [size,setSize]=useState((lockedRatio||defaultSize).startsWith('custom:')?'custom':(lockedRatio||defaultSize)),
    [width,setWidth]=useState(paperDimensions(lockedRatio||defaultSize)?.width||210),
    [height,setHeight]=useState(paperDimensions(lockedRatio||defaultSize)?.height||297),
    [coverFile,setCoverFile]=useState(null),[previewUrl,setPreviewUrl]=useState(''),
    [busy,setBusy]=useState(false),[error,setError]=useState(''),
    [coverPickerOpen,setCoverPickerOpen]=useState(false);
  const dialogPanel=useDialogFocus(onClose,[coverPickerOpen],'panel');
  useEffect(()=>{
    if(!coverFile)return;
    const url=URL.createObjectURL(coverFile);setPreviewUrl(url);
    return ()=>URL.revokeObjectURL(url);
  },[coverFile]);
  const formState=JSON.stringify({title,introduction,coverDesign,coverFile:coverFile?.name||'',size,width,height,pageMode});
  const initial=useRef(formState);
  useUnsavedInput('手帐信息',formState!==initial.current);
  const save=async()=>{
    if(busy)return;
    setBusy(true);setError('');
    try{
      const ratio=lockedRatio||(size==='custom'?`custom:${Number(width)}x${Number(height)}`:size);
      if(creating&&!paperDimensions(ratio))throw Error('纸张尺寸为 50–1000 mm 的整数');
      if(!title.trim())throw Error('请填写手帐名称');
      await onSave({title:title.trim(),introduction:introduction.trim(),coverDesign,coverFile,ratio,mode:pageMode});onClose();
    }
    catch(cause){setError(cause.message||'保存失败');}
    finally{setBusy(false);}
  };
  const upload=event=>{
    const file=event.target.files?.[0];if(!file)return;
    event.target.value='';
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15*1024*1024){
      setError('请选择不超过 15 MB 的 JPG、PNG 或 WebP 图片');return;
    }
    setError('');setCoverFile(file);setCoverDesign({kind:'image',blobId:''});setCoverPickerOpen(false);
  };
  return <div className="cloud-admin-backdrop" onMouseDown={event=>{
    if(event.target===event.currentTarget)onClose();}}>
    {coverPickerOpen?<WorkCoverLibrary dialogRef={dialogPanel} title={title||project?.title||'新手帐本'} design={coverDesign}
      source={source} previewUrl={previewUrl} error={error}
      onBack={()=>{setCoverPickerOpen(false);setError('');}}
      onSelect={id=>{setCoverDesign({kind:'preset',id});setCoverFile(null);setPreviewUrl('');setError('');setCoverPickerOpen(false);}}
      onUpload={upload}/>:<>
    <section ref={dialogPanel} data-press-surface="" tabIndex={-1} className="cloud-admin-panel" role="dialog" aria-modal="true" aria-label={creating?'新建手帐本':'手帐信息'}>
      <div className="dialog-head"><h2>{creating?'新建手帐本':'手帐信息'}</h2>
        <button type="button" id="project-dialog-close" aria-label="取消编辑" onClick={onClose}>取消</button></div>
      <div className="stack">
        {creating?<><label>页面规格（创建后不可更改）<select id="blank-page-mode" value={pageMode} disabled={!!lockedMode} onChange={event=>setPageMode(event.target.value)}><option value="single">单页</option><option value="spread">双页</option></select></label>
          <label>纸张尺寸（创建后不可更改）<select id="blank-paper-size" value={size} disabled={!!lockedRatio} onChange={event=>setSize(event.target.value)}>
          {paperPresets.map(preset=><option key={preset.id} value={preset.id}>{preset.name} · {preset.width} × {preset.height} mm</option>)}
          <option value="custom">自定义尺寸</option></select></label>
          {size==='custom'?<div className="import-custom-size" id="blank-custom-size">
            <label>宽（mm）<input id="blank-custom-width" type="number" min="50" max="1000" value={width} disabled={!!lockedRatio} onChange={event=>setWidth(event.target.value)}/></label>
            <label>高（mm）<input id="blank-custom-height" type="number" min="50" max="1000" value={height} disabled={!!lockedRatio} onChange={event=>setHeight(event.target.value)}/></label>
          </div>:null}</>:<p className="project-paper-size">手帐规格：{workDisplayMode(project)==='spread'?'双页':'单页'} · {paperPreset(project.drafts?.[0]?.pageRatio)?.name||'自定义尺寸'} · {paperDimensions(project.drafts?.[0]?.pageRatio)?.width||'?'} × {paperDimensions(project.drafts?.[0]?.pageRatio)?.height||'?'} mm</p>}
        <label>手帐名称<input id="project-meta-title" value={title}
        onChange={event=>setTitle(event.target.value)}/></label>
        <label>手帐介绍<textarea id="project-meta-introduction" value={introduction}
          maxLength={2000} onChange={event=>setIntroduction(event.target.value)}/></label>
        <div className="project-cover-section"><strong>手帐封面</strong>
          <button type="button" className="project-cover-selected" onClick={()=>setCoverPickerOpen(true)}>
            <IndependentWorkCover design={coverDesign} title={title||project?.title||'新手帐本'}
              source={source} previewUrl={previewUrl}/>
            <span><strong>{coverDesign?.kind==='image'?'我的图片':'当前封面'}</strong>
              <small>按系列浏览封面款式</small></span><b>更换封面 ›</b>
          </button>
        </div>
        <button type="button" className="btn primary" id={creating?'blank-create-confirm':'project-meta-save'} disabled={busy}
          onClick={()=>void save()}>{creating?'新建手帐本':'保存手帐信息'}</button>
        {!creating&&onDelete?<button type="button" className="btn" id="project-meta-delete" disabled={busy}
          onClick={async()=>{
            if(busy||!confirm('将「'+project.title+'」移到最近删除？'))return;
            setBusy(true);setError('');
            try{await onDelete();onClose();}
            catch(cause){setError(cause.message||'删除失败');setBusy(false);}
          }}>删除手帐本</button>:null}
        {error?<p role="alert">{error}</p>:null}
      </div>
    </section>
    </>}
  </div>;
}
export function ProjectMetadataDialog(props){return <ProjectInformationDialog {...props}/>;}
export function NewProjectDialog(props){return <ProjectInformationDialog {...props} creating/>;}
