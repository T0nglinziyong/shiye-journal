import React,{useEffect,useRef,useState} from 'react';
import {analyzeTape,materialProcessingSource,prepareImprint,MATERIAL_POSTPROCESS_VERSION} from './material-postprocess.js';
import {tapeDimensions} from './tape-strip.js';
import {tapeFlatCanvas} from './tape-flat-crop.js';
import {rotateForAnalysis} from './postprocess/flat-tape.js';
import {useUnsavedInput} from './unsaved-inputs.js';
import './material-postprocess.css';

const full={left:0,top:0,right:1,bottom:1};
const cropFields=[['left','左边'],['right','右边'],['top','上边'],['bottom','下边']];
const percent=value=>Math.round(value*100);

export function MaterialPostprocessDialog({asset,source,onClose,onSave}){
  const initialTool=asset.imprintProcessing?.confirmed?'imprint':
    asset.kind==='tape'?'tape':'imprint';
  const defaultStampMode=asset.kind==='seal'&&asset.kindDetail==='imprint'?'alpha':'auto';
  const [tool,setTool]=useState(initialTool);
  const [stamp,setStamp]=useState(()=>({mode:defaultStampMode,threshold:.16,color:'#282320',opacity:1,
    crop:full,mirror:false,...asset.imprintProcessing?.params}));
  const [tape,setTape]=useState(()=>({axis:asset.tapeAxis||
    (Number(asset.physicalWidthMM)>=Number(asset.physicalHeightMM)?'x':'y'),
    crop:asset.tapeFlatCrop||full,manual:!!asset.tapeFlatCrop,
    rotationRad:asset.tapeStraightenRad??null,
    effectiveLengthMM:asset.tapeEffectiveLengthMM??null,
    mode:asset.tapeRepeatMode==='repeatablePattern'?'repeat':
      asset.tapeRepeatMode==='stretch'?'stretch':'sample',
    start:asset.tapeRepeatStartMM??0,
    end:asset.tapeRepeatEndMM??asset.tapeRepeatPeriodMM??'',
    checked:asset.tapeRepeatMode==='repeatablePattern'}));
  const [view,setView]=useState('result'),[pick,setPick]=useState(null);
  const [syncKind,setSyncKind]=useState(false);
  const [preview,setPreview]=useState(''),[suggestion,setSuggestion]=useState(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const [sourceImage,setSourceImage]=useState(null),[previewStatus,setPreviewStatus]=useState('');
  const run=useRef(0),imageRef=useRef(null),sourceRevision=useRef(materialProcessingSource(asset));
  const dirty=JSON.stringify(stamp)!==JSON.stringify({mode:defaultStampMode,threshold:.16,color:'#282320',opacity:1,
    crop:full,mirror:false,...asset.imprintProcessing?.params})||
    JSON.stringify(tape)!==JSON.stringify({axis:asset.tapeAxis||
      (Number(asset.physicalWidthMM)>=Number(asset.physicalHeightMM)?'x':'y'),
      crop:asset.tapeFlatCrop||full,manual:!!asset.tapeFlatCrop,
      rotationRad:asset.tapeStraightenRad??null,effectiveLengthMM:asset.tapeEffectiveLengthMM??null,
      mode:asset.tapeRepeatMode==='repeatablePattern'?'repeat':asset.tapeRepeatMode==='stretch'?'stretch':'sample',
      start:asset.tapeRepeatStartMM??0,end:asset.tapeRepeatEndMM??asset.tapeRepeatPeriodMM??'',
      checked:asset.tapeRepeatMode==='repeatablePattern'});
  useUnsavedInput('素材处理',dirty);
  useEffect(()=>{const image=new Image();image.src=source;
    image.decode().then(()=>{setSourceImage(image);
      if(asset.kind==='tape'&&!asset.tapeFlatCrop&&!asset.tapeProcessing){
        try{const result=analyzeTape(image,tape.axis,null);
          if(result)setTape(old=>({...old,crop:result.crop,manual:true,
            rotationRad:result.rotationRad}));}
        catch{/* The user can still keep the photographed segment. */}
      }
    }).catch(()=>setError('素材原图无法解码'));
    return ()=>{run.current++;};},[source]);
  const originalLength=(()=>{try{return tapeDimensions({...asset,tapeAxis:tape.axis}).lengthMM;}catch{return 0;}})();
  const effectiveLength=Number(tape.effectiveLengthMM)||originalLength;
  useEffect(()=>{
    if(!sourceImage)return;
    const current=++run.current;
    setPreviewStatus('正在准备预览…');
    const timer=setTimeout(()=>{if(run.current!==current)return;
      try{
        if(tool==='imprint'){
          const sample=document.createElement('canvas'),scale=Math.min(1,720/Math.max(sourceImage.width,sourceImage.height));
          sample.width=Math.max(8,Math.round(sourceImage.width*scale));
          sample.height=Math.max(8,Math.round(sourceImage.height*scale));
          sample.getContext('2d').drawImage(sourceImage,0,0,sample.width,sample.height);
          const result=prepareImprint(sample,stamp);
          setPreview(result?.canvas.toDataURL('image/png')||'');
          setPreviewStatus(result?`已提取${percent(result.coverage/1)}% 的图案区域`:'未找到可靠图案，请收紧范围或手动取色');
        }else{
          let canvas;
          if(tape.rotationRad===null&&tape.manual){
            const legacy=tapeFlatCanvas(sourceImage,tape.axis,tape.crop,
              {maxSize:720,fillEdges:false})?.canvas;
            canvas=tape.axis==='y'&&legacy?rotateForAnalysis(legacy,-Math.PI/2):legacy;
          }else{
            const result=tape.rotationRad===null&&!tape.manual?
              analyzeTape(sourceImage,tape.axis,null):
              tapeFlatCanvas(sourceImage,'x',tape.manual?tape.crop:null,
                {maxSize:720,rotationRad:tape.rotationRad??0,fillEdges:false});
            canvas=result?.canvas;
          }
          setPreview(canvas?.toDataURL('image/png')||'');
          setPreviewStatus(canvas?`有效纹理 ${canvas.width} × ${canvas.height} px`:'无法读取胶带纹理');
        }
      }catch(cause){setPreview('');setPreviewStatus(cause.message||'预览失败');}
    },100);
    return ()=>{clearTimeout(timer);};
  },[sourceImage,tool,stamp,tape.axis,tape.crop,tape.manual,tape.rotationRad]);
  const reset=()=>{setError('');setView('result');setPick(null);
    if(tool==='imprint')setStamp({mode:defaultStampMode,threshold:.16,color:'#282320',opacity:1,crop:full,mirror:false});
    else setTape({axis:tape.axis,crop:full,manual:false,rotationRad:null,
      effectiveLengthMM:originalLength,mode:'sample',start:0,end:'',checked:false});};
  const setCrop=(value,key,n)=>{
    const raw=Math.min(100,Math.max(0,Number(n)))/100;
    const next={...value.crop,[key]:raw};
    if(next.right-next.left<.02||next.bottom-next.top<.02)return value;
    return {...value,crop:next,manual:true};
  };
  const cropControls=(value,setValue)=><div className="postprocess-crop-grid">
    {cropFields.map(([key,label])=><label key={key}>{label}<input type="range" min="0" max="100"
      value={percent(value.crop[key])} onChange={event=>setValue(old=>setCrop(old,key,event.target.value))}/>
      <output>{percent(value.crop[key])}%</output></label>)}
  </div>;
  const sampleAt=event=>{
    if(!pick||!sourceImage)return;
    const rect=event.currentTarget.getBoundingClientRect(),w=sourceImage.width,h=sourceImage.height,
      scale=Math.min(rect.width/w,rect.height/h),left=(rect.width-w*scale)/2,top=(rect.height-h*scale)/2,
      x=Math.floor((event.clientX-rect.left-left)/scale),y=Math.floor((event.clientY-rect.top-top)/scale);
    if(x<0||y<0||x>=w||y>=h)return;
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(sourceImage,0,0);
    const values=[[],[],[]];
    for(let py=Math.max(0,y-2);py<=Math.min(h-1,y+2);py++)for(let px=Math.max(0,x-2);px<=Math.min(w-1,x+2);px++){
      const data=ctx.getImageData(px,py,1,1).data;if(data[3]<128)continue;
      for(let c=0;c<3;c++)values[c].push(data[c]);}
    if(!values[0].length){setError('透明区域不能取色');return;}
    const rgb=values.map(channel=>channel.sort((a,b)=>a-b)[Math.floor(channel.length/2)]);
    setStamp(old=>({...old,mode:'sample',[pick]:rgb}));setPick(null);setError('');
  };
  const recognize=()=>{
    if(!sourceImage)return;
    try{const result=analyzeTape(sourceImage,tape.axis,null);
      if(!result){setError('胶带边缘不连续，请手动保留实拍段');return;}
      setTape(old=>({...old,rotationRad:result.rotationRad,crop:result.crop,manual:true}));
      setSuggestion(result.repeat?{...result.repeat,width:result.canvas.width}:null);
      setError(result.repeat?'请检查接缝，再采用周期建议':'未找到可靠的重复纹样，可只用实拍段');
    }catch(cause){setError(cause.message||'纹样识别失败');}
  };
  const acceptSuggestion=()=>{if(!suggestion||!(effectiveLength>0))return;
    const end=effectiveLength*suggestion.periodPx/suggestion.width;
    setTape(old=>({...old,mode:'repeat',start:0,end:Number(end.toFixed(2)),checked:true}));
    setError('请对照预览检查接缝，再确认保存');};
  const confirm=async()=>{if(busy)return;setBusy(true);setError('');
    try{
      if(!sourceImage)throw Error('素材原图尚未准备好');
      if(tool==='imprint'){
        const result=prepareImprint(sourceImage,stamp);
        if(!result)throw Error('无法从当前范围可靠提取印迹，请调整范围或取色');
        const blob=await new Promise((resolve,reject)=>result.canvas.toBlob(
          value=>value?.size?resolve(value):reject(Error('印迹图片生成失败')),'image/png'));
        await onSave({type:'imprint',source:sourceRevision.current,blob,
          value:{version:MATERIAL_POSTPROCESS_VERSION,source:sourceRevision.current,
            params:stamp,coverage:result.coverage,mode:result.mode,contentBounds:result.contentBounds,confirmed:true,
            confirmedAt:new Date().toISOString()}});
      }else{
        if(!(effectiveLength>0))throw Error('请先在素材信息中确认胶带尺寸');
        if(tape.mode==='repeat'&&!tape.checked)throw Error('请先确认图案确实可以重复');
        const start=Number(tape.start),end=Number(tape.end);
        if(tape.mode==='repeat'&&(!Number.isFinite(start)||!Number.isFinite(end)||
          start<0||end<=start||end>effectiveLength))throw Error('重复区间须在有效纹理长度内');
        await onSave({type:'tape',source:sourceRevision.current,value:{
          tapeAxis:tape.axis,tapeStraightenRad:tape.rotationRad,
          tapeFlatCrop:tape.manual?tape.crop:null,tapeEffectiveLengthMM:effectiveLength,
          tapeRepeatMode:tape.mode==='repeat'?'repeatablePattern':
            tape.mode==='stretch'?'stretch':'singleStrip',
          tapeRepeatStartMM:tape.mode==='repeat'?start:null,
          tapeRepeatEndMM:tape.mode==='repeat'?end:null,
          tapeRepeatPeriodMM:tape.mode==='repeat'?end-start:null,
          syncKind,
          tapeProcessing:{version:MATERIAL_POSTPROCESS_VERSION,source:sourceRevision.current,
            confirmed:true,confirmedAt:new Date().toISOString()}}});
      }
      onClose();
    }catch(cause){setError(cause.message||'处理结果未保存');}
    finally{setBusy(false);}
  };
  return <div className="cloud-admin-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}>
    <section className="cloud-admin-panel material-postprocess" role="dialog" aria-modal="true" aria-label="素材处理">
      <header className="postprocess-head"><h2>素材处理</h2><span>{asset.title}</span></header>
      <div className="postprocess-body"><div className="postprocess-visual">
        <div className="postprocess-image" role="img" aria-label={tool==='imprint'?'印迹预览':'平铺纹理预览'}
          onClick={sampleAt} style={{cursor:pick?'crosshair':undefined}}>
          <img ref={imageRef} src={tool==='imprint'&&(view==='source'||pick)?source:preview||source} alt=""/>
        </div><div className="postprocess-view-tools">
          {tool==='imprint'?<><button type="button" aria-pressed={view==='result'} onClick={()=>setView('result')}>印迹</button>
            <button type="button" aria-pressed={view==='source'} onClick={()=>setView('source')}>原素材</button></>:null}
          <small role="status">{pick?'在原素材上点选颜色':previewStatus}</small>
        </div>
      </div><div className="postprocess-settings">
        <div className="postprocess-tabs" role="tablist" aria-label="处理工具">
          <button type="button" role="tab" aria-selected={tool==='imprint'} onClick={()=>{setTool('imprint');setView('result');}}>印章图案</button>
          <button type="button" role="tab" aria-selected={tool==='tape'} onClick={()=>setTool('tape')}>平铺胶带</button>
        </div>
        {tool==='imprint'?<div className="postprocess-fields">
          <label>图案识别<select value={stamp.mode} onChange={event=>setStamp(old=>({...old,mode:event.target.value}))}>
            <option value="auto">自动</option><option value="dark">深色图案</option>
            <option value="light">浅色图案</option><option value="color">按颜色区分</option>
            <option value="sample">手动取色</option><option value="alpha">直接使用透明区域</option></select></label>
          {stamp.mode==='sample'?<div className="postprocess-pick"><button type="button" onClick={()=>setPick('backgroundRGB')}>点选底色</button>
            <button type="button" onClick={()=>setPick('inkRGB')}>点选图案色</button></div>:null}
          <label>底纹抑制 <output>{percent(stamp.threshold)}%</output><input type="range" min=".03" max=".45" step=".01"
            value={stamp.threshold} onChange={event=>setStamp(old=>({...old,threshold:Number(event.target.value)}))}/></label>
          <label>印泥颜色<input type="color" value={stamp.color} onChange={event=>setStamp(old=>({...old,color:event.target.value}))}/></label>
          <label>浓淡 <output>{percent(stamp.opacity)}%</output><input type="range" min=".1" max="1" step=".05"
            value={stamp.opacity} onChange={event=>setStamp(old=>({...old,opacity:Number(event.target.value)}))}/></label>
          <label className="postprocess-check">镜像图案<input type="checkbox" checked={stamp.mirror}
            onChange={event=>setStamp(old=>({...old,mirror:event.target.checked}))}/></label>
          <details><summary>裁去图案外的区域</summary>{cropControls(stamp,setStamp)}</details>
        </div>:<div className="postprocess-fields">
          {asset.kind!=='tape'?<label className="postprocess-check">同时将素材类型设为胶带
            <input type="checkbox" checked={syncKind} onChange={event=>setSyncKind(event.target.checked)}/></label>:null}
          <label>长度方向<select value={tape.axis} onChange={event=>{setTape(old=>({...old,axis:event.target.value,
            rotationRad:null,crop:full,manual:false}));setSuggestion(null);}}>
            <option value="x">横向</option><option value="y">纵向</option></select></label>
          <button type="button" className="btn" onClick={recognize}>重新识别方向与重复区域</button>
          <details><summary>有效纹理范围</summary>{cropControls(tape,setTape)}</details>
          <label>有效实拍长度（mm）<input type="number" min=".1" step=".1" value={tape.effectiveLengthMM??originalLength}
            onChange={event=>setTape(old=>({...old,effectiveLengthMM:event.target.value}))}/></label>
          <label>铺贴方式<select value={tape.mode} onChange={event=>setTape(old=>({...old,mode:event.target.value,
            checked:event.target.value==='repeat'?old.checked:false}))}>
            <option value="sample">仅用实拍段</option><option value="repeat">重复图案</option>
            <option value="stretch">拉伸图案</option></select></label>
          {suggestion?<button type="button" className="btn" onClick={acceptSuggestion}>
            采用建议周期 · {Math.round(suggestion.confidence*100)}%</button>:null}
          {tape.mode==='repeat'?<><label className="postprocess-check">确认纹样可重复<input type="checkbox"
            checked={tape.checked} onChange={event=>setTape(old=>({...old,checked:event.target.checked}))}/></label>
            <div className="postprocess-repeat"><label>起点（mm）<input type="number" min="0" max={effectiveLength} step=".1"
              value={tape.start} onChange={event=>setTape(old=>({...old,start:event.target.value}))}/></label>
              <label>终点（mm）<input type="number" min=".1" max={effectiveLength} step=".1"
                value={tape.end} onChange={event=>setTape(old=>({...old,end:event.target.value}))}/></label></div></>:null}
        </div>}
        {error?<p className="postprocess-error" role="alert">{error}</p>:null}
      </div></div>
      <footer className="postprocess-actions"><button type="button" className="btn" onClick={onClose}>取消</button>
        <button type="button" className="btn" onClick={reset}>重置</button>
        <button type="button" className="btn primary" disabled={busy||!sourceImage} onClick={()=>void confirm()}>
          {busy?'正在保存…':'确认处理'}</button></footer>
    </section>
  </div>;
}
