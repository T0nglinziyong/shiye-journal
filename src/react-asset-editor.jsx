import React,{useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {materialRoles,materialKindDetails,materialKinds,contentCategories,
  layoutFitGroups} from './material-taxonomy.js';
import {useUnsavedInput} from './unsaved-inputs.js';
import {materialReviewStatus} from './material-classification.js';
import {visibleImageBounds,materialPreviewGeometry} from './material-preview-geometry.js';
import {MaterialDialogHeader} from './react-material-dialog-header.jsx';

const tabNames=['基本信息','尺寸与角度','分类与标签'];
const publicSite=import.meta.env?.VITE_SHIYE_SITE_MODE==='public';

export function AssetEditorDialog({asset,series,used,src,onClose,onSave}){
  const [tab,setTab]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [reviewStatusTouched,setReviewStatusTouched]=useState(false);
  const [imageRatio,setImageRatio]=useState(null);
  const previewRef=useRef(null),[previewSize,setPreviewSize]=useState({width:0,height:0});
  const controlsRef=useRef(null);
  const [visibleBounds,setVisibleBounds]=useState(null);
  const [lockRatio,setLockRatio]=useState(true);
  const [form,setForm]=useState({title:asset.title,description:asset.description||'',
    nonConsumable:asset.nonConsumable===true,
    templateUseNotes:asset.templateUseNotes||'',kind:asset.kind,kindDetail:asset.kindDetail||'',
    role:asset.role,secondaryRoles:asset.secondaryRoles||[],contentCategories:asset.contentCategories||[],
    layoutFits:asset.layoutFits||[],width:asset.physicalWidthMM??'',height:asset.physicalHeightMM??'',
    rotation:asset.processingRecord?.displayRotationDegrees??0,
    contentTags:(asset.contentTags||[]).join('、'),themeTags:(asset.themeTags||[]).join('、'),
    styleTags:(asset.styleTags||[]).join('、'),colorTags:(asset.colorTags||[]).join('、'),
    materialTags:(asset.materialTags||[]).join('、'),moodTags:(asset.moodTags||[]).join('、'),
    tags:(asset.tags||[]).join('、'),
    seriesID:asset.seriesID||'',reviewStatus:materialReviewStatus(asset),
    usageStatus:used?'used':'unused'});
  const initial=useRef(JSON.stringify(form));
  useUnsavedInput('素材信息',JSON.stringify(form)!==initial.current);
  useLayoutEffect(()=>{if(controlsRef.current)controlsRef.current.scrollTop=0;},[tab]);
  useEffect(()=>{
    const preview=previewRef.current;if(!preview)return;
    const resize=()=>setPreviewSize({width:preview.clientWidth,height:preview.clientHeight});
    resize();const observer=new ResizeObserver(resize);observer.observe(preview);
    return ()=>observer.disconnect();
  },[]);
  const displayReady=useCallback(element=>{
    if((element.naturalWidth||element.width)<=1)return;
    const bounds=visibleImageBounds(element);
    if(bounds){setVisibleBounds(bounds);setImageRatio(bounds.visibleWidth/bounds.visibleHeight);}
  },[]);
  const set=(key,value)=>setForm(old=>key==='kind'?{...old,kind:value,
    kindDetail:'',...(value==='seal'&&old.kind!=='seal'?{nonConsumable:true,nonConsumableTouched:false}:{})}:
    {...old,[key]:value,...(key==='nonConsumable'?{nonConsumableTouched:true}:{})});
  const setMeasured=(key,value)=>setForm(old=>{
    const ratio=Number(old.width)>0&&Number(old.height)>0?Number(old.width)/Number(old.height):imageRatio;
    const paired=lockRatio&&ratio>0&&Number(value)>0
      ?String(Math.round((key==='width'?Number(value)/ratio:Number(value)*ratio)*10)/10):null;
    return {...old,[key]:value,...(paired?{[key==='width'?'height':'width']:paired}:{})};
  });
  const previewRotation=Number(form.rotation)-(Number(asset.processingRecord?.displayRotationDegrees)||0);
  const geometry=materialPreviewGeometry(visibleBounds,previewSize.width,previewSize.height,
    Number.isFinite(previewRotation)?previewRotation:0,form.width,form.height);
  const field=(label,key,type='text')=><label key={key}>{label}<input id={`asset-${key}`} type={type}
    value={form[key]} onChange={event=>set(key,event.target.value)}/></label>;
  const select=(label,key,choices)=><label key={key}>{label}<select id={`asset-${key}`}
    value={form[key]} onChange={event=>{if(key==='reviewStatus')setReviewStatusTouched(true);set(key,event.target.value);}}>
    {choices.map(([value,name])=><option key={value} value={value}>{name}</option>)}</select></label>;
  const multiple=(label,key,options)=>{
    const selected=key==='roles'?[...new Set([form.role,...form.secondaryRoles].filter(Boolean))]:
      key==='layoutFits'?layoutFitGroups.filter(([id, ,members])=>
        form.layoutFits.includes(id)||members.some(value=>form.layoutFits.includes(value))).map(([id])=>id):form[key];
    return <details className="material-multi-field" key={key}><summary>{label}<span>{selected.length?`${selected.length} 项`:'未选择'}</span></summary><div>
      {options.map(([id,name])=><label key={id}><input type="checkbox" checked={selected.includes(id)}
        disabled={key==='roles'&&selected.length===1&&selected.includes(id)}
        onChange={event=>key==='roles'?setForm(old=>{
          const current=[...new Set([old.role,...old.secondaryRoles].filter(Boolean))];
          const next=event.target.checked?[...current,id]:current.filter(value=>value!==id);
          return next.length?{...old,role:next[0],secondaryRoles:next.slice(1)}:old;
        }):key==='layoutFits'?setForm(old=>{
          const members=layoutFitGroups.find(([group])=>group===id)?.[2]||[];
          const kept=old.layoutFits.filter(value=>value!==id&&!members.includes(value));
          return {...old,layoutFits:event.target.checked?[...kept,id]:kept};
        }):set(key,event.target.checked?[...form[key],id]:form[key].filter(value=>value!==id))}/>{name}</label>)}
    </div></details>;
  };
  const submit=async()=>{
    if(busy)return;setBusy(true);setError('');
    try{const values={...form,reviewStatusTouched};
      if(publicSite)delete values.usageStatus;
      await onSave(values);onClose();}
    catch(cause){setError(cause.message||'保存失败');}
    finally{setBusy(false);}
  };
  return <div className="cloud-admin-backdrop" onMouseDown={event=>{
    if(event.target===event.currentTarget)onClose();}}>
    <section className="cloud-admin-panel material-editor-dialog" role="dialog" aria-modal="true" aria-label="编辑素材">
      <MaterialDialogHeader title="编辑素材" cancelId="asset-dialog-close" applyId="save-asset"
        onCancel={onClose} onApply={()=>void submit()} applyDisabled={busy}/>
      <div className="material-editor"><div className="material-editor-preview asset-size-preview" ref={previewRef}>
        <div className="asset-size-preview-art" style={{
          width:geometry?.visibleWidth,height:geometry?.visibleHeight,
          left:`calc(50% + ${geometry?.artOffsetX||0}px)`,
          top:`calc(50% + ${geometry?.artOffsetY||0}px)`,
          '--image-width':`${geometry?.imageWidth||0}px`,
          '--image-height':`${geometry?.imageHeight||0}px`,
          '--image-left':`${geometry?.imageLeft||0}px`,
          '--image-top':`${geometry?.imageTop||0}px`,
          transform:`translate(-50%, -50%) rotate(${Number.isFinite(previewRotation)?previewRotation:0}deg)`}}>
        {src?<img src={src} alt={asset.title} onLoad={event=>displayReady(event.currentTarget)}/>:<span>无预览</span>}
        </div>
        <div className="asset-size-ruler-x" aria-hidden={tab!==1||!geometry} style={geometry?{
          left:geometry.rulerX.left,top:geometry.rulerX.top,width:geometry.rulerX.width,
          '--size-x-tick':`${geometry.rulerX.tick}px`}:undefined}><span>0</span><span>{form.width?`${Math.round(Number(form.width)/2)} mm`:'—'}</span><span>{form.width?`${form.width} mm`:'待标注'}</span></div>
        <div className="asset-size-ruler-y" aria-hidden={tab!==1||!geometry} style={geometry?{
          left:geometry.rulerY.left,top:geometry.rulerY.top,height:geometry.rulerY.height,
          '--size-y-tick':`${geometry.rulerY.tick}px`}:undefined}><span>0</span><span>{form.height?`${Math.round(Number(form.height)/2)}`:'—'}</span><span>{form.height?`${form.height} mm`:'待标注'}</span></div>
      </div><div className="cutout-tabs asset-editor-tabs" role="tablist" aria-label="素材信息分类">
          {tabNames.map((name,index)=><button type="button" role="tab" key={name}
            className={tab===index?'selected':''} aria-selected={tab===index}
            onClick={()=>setTab(index)}>{name}</button>)}
      </div><div className="material-editor-controls" ref={controlsRef}>
        <div className="stack material-info-panel" hidden={tab!==0}>
          {field('名称','title')}
          <label className="material-consumable-field"><span>非耗材</span>
            <input id="asset-non-consumable" type="checkbox" checked={form.nonConsumable}
              onChange={event=>set('nonConsumable',event.target.checked)}/>
            <small>确认后，消耗记录仍计入使用数量，余量保持等于入库数量。</small></label>
          <label>详细描述<textarea id="asset-description" rows="3" maxLength="500"
            value={form.description} onChange={event=>set('description',event.target.value)}/></label>
          {!publicSite?<label>替换与裁切说明<textarea id="asset-template-use-notes" rows="3" maxLength="300"
            placeholder="例如：人物轮廓应完整保留；右侧有留白可写字；背景为连续纹样，可裁切。"
            value={form.templateUseNotes} onChange={event=>set('templateUseNotes',event.target.value)}/></label>:null}
          {select('素材类型','kind',materialKinds)}
          {form.kind==='other'?null:select('具体类型','kindDetail',[['','待细分'],...materialKindDetails.filter(([, ,parent])=>parent===form.kind)])}
          {multiple('画面作用','roles',materialRoles)}
          {multiple('内容类别','contentCategories',contentCategories)}
          {!publicSite?multiple('版面适配','layoutFits',layoutFitGroups):null}
          {select('所属系列','seriesID',[['','不归入系列'],...series.map(item=>[item.id,item.title])])}
        </div>
        <div className="stack material-info-panel" hidden={tab!==1}>
          <div className="material-size-ruler" aria-label="素材尺寸可视化调整">
            <div className="material-size-row"><label htmlFor="asset-width">宽度</label>
              <div className="material-size-number"><input id="asset-width" type="number" min="0.1" max="10000" step="0.1" value={form.width}
                onChange={event=>setMeasured('width',event.target.value)}/><span>mm</span></div>
              <input aria-label="滑动调整宽度" type="range" min="5" max={Math.max(500,Math.ceil(Number(form.width||0)/100)*100)} step="1"
                value={Math.max(5,Number(form.width)||100)} onChange={event=>setMeasured('width',event.target.value)}/></div>
            <div className="material-size-row"><label htmlFor="asset-height">高度</label>
              <div className="material-size-number"><input id="asset-height" type="number" min="0.1" max="10000" step="0.1" value={form.height}
                onChange={event=>setMeasured('height',event.target.value)}/><span>mm</span></div>
              <input aria-label="滑动调整高度" type="range" min="5" max={Math.max(500,Math.ceil(Number(form.height||0)/100)*100)} step="1"
                value={Math.max(5,Number(form.height)||100)} onChange={event=>setMeasured('height',event.target.value)}/></div>
            <div className="material-size-row"><label htmlFor="asset-rotation">角度</label>
              <div className="material-size-number"><input id="asset-rotation" type="number" min="-180" max="180" step="0.1" value={form.rotation}
                onChange={event=>set('rotation',event.target.value)}/><span>°</span></div>
              <input aria-label="滑动调整角度" type="range" min="-180" max="180" step="1"
                value={Number(form.rotation)||0} onChange={event=>set('rotation',event.target.value)}/></div>
            <label className="material-size-ratio"><input type="checkbox" checked={lockRatio}
              onChange={event=>setLockRatio(event.target.checked)}/> 锁定宽高比</label>
          </div>
        </div>
        <div className="stack material-info-panel" hidden={tab!==2}>
          <div className="material-tag-fields">
            {field('内容标签','contentTags')}{field('主题与场景','themeTags')}
            {field('风格表现','styleTags')}{field('色彩标签','colorTags')}
            {field('材质与质感','materialTags')}{field('情绪与氛围','moodTags')}
            {field('其他标签','tags')}
          </div>
          {!publicSite?<>{select('整理状态','reviewStatus',[['ready','已整理'],['pendingReview','待检查']])}
            {select('使用状态','usageStatus',[['unused','未使用'],['used','已使用']])}</>:null}
        </div>
        <p id="asset-save-error" role="alert">{error}</p>
      </div></div>
    </section>
  </div>;
}
