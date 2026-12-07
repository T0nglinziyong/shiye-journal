import React,{useEffect,useRef,useState} from 'react';
import {useUnsavedInput} from './unsaved-inputs.js';
import {isTextSlot,resolveTemplateStyle,templatePalette} from '../creative-agent/library/template-elements.js';

const dialogStack=[];
const isolatedNodes=new Map();
let savedBodyOverflow=null;
function isolate(node){
  const entry=isolatedNodes.get(node);
  if(entry){entry.count++;return;}
  isolatedNodes.set(node,{count:1,wasInert:node.inert});
  node.inert=true;
}
function release(node){
  const entry=isolatedNodes.get(node);
  if(!entry)return;
  if(--entry.count)return;
  node.inert=entry.wasInert;
  isolatedNodes.delete(node);
}
const focusable='button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])';
export function useDialogFocus(onClose,deps=[],initialFocus='field'){
  const panel=useRef(null),close=useRef(onClose);
  close.current=onClose;
  useEffect(()=>{
    const node=panel.current,prior=document.activeElement,isolated=[];
    if(!node)return;
    // Isolate siblings along the actual DOM path. This also works when a
    // dialog is opened from the account menu inside the application header.
    for(let current=node;current?.parentElement&&current!==document.body;current=current.parentElement){
      for(const sibling of current.parentElement.children)if(sibling!==current){isolate(sibling);isolated.push(sibling);}
    }
    if(!dialogStack.length)savedBodyOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    dialogStack.push(node);
    const choices=()=>[...node.querySelectorAll(focusable)].filter(item=>!item.inert&&item.getClientRects().length);
    (initialFocus==='panel'?node:node.querySelector('input,textarea,select')||choices()[0]||node)
      .focus({preventScroll:true});
    const onKey=event=>{
      if(dialogStack.at(-1)!==node||event.isComposing||event.key==='Process')return;
      if(event.key==='Escape'){
        event.preventDefault();event.stopPropagation();close.current?.();return;
      }
      if(event.key!=='Tab')return;
      const items=choices();if(!items.length){event.preventDefault();node.focus();return;}
      const first=items[0],last=items.at(-1);
      if(event.shiftKey&&(document.activeElement===first||!node.contains(document.activeElement))){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&(document.activeElement===last||!node.contains(document.activeElement))){event.preventDefault();first.focus();}
    };
    document.addEventListener('keydown',onKey,true);
    return ()=>{
      document.removeEventListener('keydown',onKey,true);
      const at=dialogStack.lastIndexOf(node);if(at>=0)dialogStack.splice(at,1);
      for(const sibling of isolated)release(sibling);
      if(!dialogStack.length){document.body.style.overflow=savedBodyOverflow??'';savedBodyOverflow=null;}
      if(prior?.isConnected&&!prior.inert)queueMicrotask(()=>prior.focus());
    };
  },deps);
  return panel;
}
export function Dialog({title,onClose,children,className='',closeId}){
  const panel=useDialogFocus(onClose);
  return <div className="cloud-admin-backdrop" onMouseDown={event=>{
    if(event.target===event.currentTarget)onClose();}}>
    <section ref={panel} tabIndex={-1} className={`cloud-admin-panel utility-dialog ${className}`} role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" className="dialog-close" id={closeId} aria-label="关闭" onClick={onClose}>×</button>
      {children}
    </section>
  </div>;
}
function TemplateGraphicPreview({slot,palette}){
  const geometry=slot.render.geometry,style=resolveTemplateStyle(slot.render.style||{},palette);
  const fill=style.fill||'none',stroke=style.stroke||'none',strokeWidth=Math.max(.7,(style.strokeWidthMm||0)*3);
  const common={fill,stroke,strokeWidth,vectorEffect:'non-scaling-stroke'};
  const content=geometry.kind==='ellipse'?<ellipse cx="50" cy="50" rx="48" ry="48" {...common}/>:
    geometry.kind==='path'?geometry.paths.map((path,index)=><path key={index} d={path.d} {...common}/>):
    geometry.kind==='stripes'?Array.from({length:9},(_,index)=><path key={index} d={`M ${index*13-20} 100 L ${index*13+80} 0`} {...common}/>):
    geometry.kind==='paperclip'?<path d="M 65 12 L 35 12 Q 15 12 15 32 L 15 78 Q 15 95 33 95 L 70 95 Q 85 95 85 78 L 85 35 Q 85 22 73 22 L 43 22 Q 33 22 33 35 L 33 75 Q 33 82 43 82 L 68 82" {...common}/>:
    <rect x="1" y="1" width="98" height="98" rx={geometry.kind==='bubble'?12:0} {...common}/>;
  return <svg viewBox={(geometry.viewBox||[0,0,100,100]).join(' ')} preserveAspectRatio="none" aria-hidden="true">{content}</svg>;
}
export function ManualLayoutDialog({choices,source,onClose,onChoose}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const slotNames={focal:'主视觉',secondary:'次图',information:'信息区',background:'背景',accent:'点缀',marker:'标记',connector:'连接',divider:'分隔'};
  const choose=async id=>{if(busy)return;setBusy(true);setError('');try{await onChoose(id);onClose();}catch(cause){setError('创建草稿失败：'+cause.message);setBusy(false);}};
  return <Dialog title="从模板开始" onClose={onClose} closeId="manual-layout-cancel" className="manual-layout-dialog">
    <h2>从模板开始</h2>
    <p>根据素材真实尺寸、视觉作用与单页／双页结构推荐新模板。模板会生成可编辑纸张、文字和点缀。</p>
    <div className="manual-layout-choices">{choices.map((item,index)=><button type="button" key={item.id} disabled={busy} className="manual-layout-choice" data-manual-template={item.id} onClick={()=>void choose(item)}>
      {item.template?.type==='new'?<span className="manual-template-preview" aria-hidden="true" style={{aspectRatio:item.template.aspect}}>
        {item.template.elements.map(slot=><span key={slot.id} className={`manual-template-slot ${item.assignments.some(row=>row.slotId===slot.id)?'filled':'missing'}`}
          style={{left:`${slot.box[0]*100}%`,top:`${slot.box[1]*100}%`,width:`${slot.box[2]*100}%`,height:`${slot.box[3]*100}%`}}/>)}</span>:
      item.template?<span className="manual-template-preview" aria-hidden="true">{item.template.elements.filter(slot=>isTextSlot(slot)||item.assignments.some(row=>row.slotId===slot.id)||item.emptySlots.includes(slot.id)||slot.render?.kind==='graphic'&&(!slot.contentFor||item.assignments.some(row=>row.slotId===slot.contentFor))).map(slot=>{
        const assigned=item.assignments.find(row=>row.slotId===slot.id);
        const asset=item.selected.find(row=>row.id===assigned?.alias);
        const graphic=slot.render?.kind==='graphic';
        const width=asset?.physicalWidthMM/item.paper.width||slot.box[2],height=asset?.physicalHeightMM/item.paper.height||slot.box[3];
        return <span key={slot.id} className={`manual-template-slot ${graphic?'graphic':asset?'filled':isTextSlot(slot)?'text':'missing'}`}
          style={{left:`${(slot.box[0]+slot.box[2]/2-width/2)*100}%`,top:`${(slot.box[1]+slot.box[3]/2-height/2)*100}%`,width:`${width*100}%`,height:`${height*100}%`}}>
          {graphic?<TemplateGraphicPreview slot={slot} palette={templatePalette(item.template)}/>:asset?<img src={source?.(asset.blobId)||asset.staticPath||''} alt=""/>:null}</span>;
      })}</span>:<span className="manual-layout-sketch sketch-stage" aria-hidden="true"><i/><i/><i/></span>}
      <span><strong>{item.title}{index===0?' · 最匹配':''}</strong><small>{item.reason||item.description}</small>
        {item.missing?.length?<small>空位：{item.missing.slice(0,3).map(slot=>slotNames[slot.role]||'素材').join('、')}{item.missing.length>3?'等':''}</small>:null}</span>
    </button>)}<button type="button" disabled={busy} className="manual-layout-choice" data-manual-template="stage" onClick={()=>void choose('stage')}><span className="manual-layout-sketch sketch-stage" aria-hidden="true"><i/><i/><i/></span><span><strong>沿用本页摆放</strong><small>保留你刚才拖动的素材位置。</small></span></button><button type="button" disabled={busy} className="manual-layout-choice" data-manual-template="" onClick={()=>void choose(null)}><span className="manual-layout-sketch sketch-blank" aria-hidden="true"/><span><strong>从空画布开始</strong><small>自行安排所有元素。</small></span></button></div>
    {error?<p role="alert">{error}</p>:null}
  </Dialog>;
}
export function HelpDialog({onClose,onExport}){
  const sections=[
    ['开始使用','从素材库导入照片，确认纸张四角与方向，查看每件素材边缘；漏检可手动补框。确认真实尺寸后保存到素材系列。'],
    ['搭配与创作','在素材库选择素材加入本次创作；搭配页可创建独立方案。画布会自动暂存修改，素材原图、用量和真实毫米尺寸不会因为拖放被重写。'],
    ['保存与同步','云端模式下“已暂存”与“已同步”含义不同。断网或版本冲突时，本机待传操作仍需保留。可点击右上同步状态查看并手动重试。'],
    ['备份与恢复','“完整备份”用于迁移整套素材及作品；“待同步应急备份”只保存当前设备未上传的修改。恢复会影响当前资料，请先独立保存现有备份。'],
    ['更新与故障排查','应用打开时会定期检查新版本。发现更新后，点击“立即更新”即可在本机保存完成后切换；关闭应用后再次打开也会自动使用新版本。若识别引擎超时，重新执行该照片识别，无须清理本机数据。'],
    ['隐私','私人原图可能保存在私有云对象存储；启用第三方 AI 时，选中的素材预览和创作请求会发给所选模型服务商。不要分享含私人照片或文字的诊断文件、备份文件。']
  ];
  return <Dialog title="拾页 · 使用说明" onClose={onClose}><h2>拾页 · 使用说明</h2><div className="stack">{sections.map(([heading,description])=><section key={heading}><h3>{heading}</h3><p>{description}</p></section>)}</div>
    <div className="actions"><button type="button" className="btn" onClick={onExport}>导出脱敏运行诊断</button><button type="button" className="btn primary" onClick={onClose}>返回</button></div>
  </Dialog>;
}
export function OfflineImportDialog({onClose,onImport,onFile,onPaste}){
  const [text,setText]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const inputRef=useRef(null);
  useUnsavedInput('待导入的作品 JSON',!!text.trim());
  const paste=async()=>{try{setText(await onPaste());setError('');}catch{inputRef.current?.focus();setError('浏览器未允许读取剪贴板；请在输入框按 Ctrl/⌘+V，或在手机长按选择“粘贴”');}};
  const importText=async()=>{if(busy)return;setBusy(true);setError('');try{await onImport(text);onClose();}catch(cause){setError('导入失败：'+cause.message);setBusy(false);}};
  return <Dialog title="导入网页版 GPT 作品" onClose={onClose}><h2>导入网页版 GPT 作品</h2>
    <p>选择可编辑 JSON 或 PNG／JPEG／WebP 图片快照。可编辑 JSON 会核对格式、指纹和当前素材库，无需登记原始任务；导入后进入作品编辑。</p>
    <textarea ref={inputRef} id="offline-gpt-result" rows="7" value={text} onChange={event=>setText(event.target.value)} placeholder="粘贴完整可编辑 JSON，或仅包含 JSON 的一个代码块"/>
    <div className="actions"><button type="button" className="btn primary" id="offline-import-file" onClick={onFile}>选择作品文件</button>
      <button type="button" className="btn" id="offline-paste-result" onClick={()=>void paste()}>粘贴剪贴板</button>
      <button type="button" className="btn" id="offline-import-text" disabled={busy} onClick={()=>void importText()}>导入复制文本</button></div>
    {error?<p role="alert">{error}</p>:null}
    <small>如果浏览器不允许自动读取剪贴板，点击输入框后在电脑按 Ctrl/⌘+V，或在手机长按输入框选择“粘贴”。</small>
  </Dialog>;
}
export function MaterialPickerDialog({assets,source,onClose,onPick}){
  return <Dialog title="选择素材放入画布" onClose={onClose}><h2>选择素材放入画布</h2>
    <div className="mini-assets">{assets.map(asset=><button type="button" key={asset.id} className="mini-asset" data-pick={asset.id} onClick={()=>{onPick(asset.id);onClose();}}>
      {source(asset.blobId)||asset.staticPath?<img src={source(asset.blobId)||asset.staticPath} alt={asset.title} data-asset-image-id={asset.id}/>:<span>无预览</span>}<span>{asset.title}</span>
    </button>)}</div>
  </Dialog>;
}
export function CreativeJSONDialog({aliases,onClose,onApply}){
  const [text,setText]=useState(''),[result,setResult]=useState('');
  return <Dialog title="导入创作指令" onClose={onClose}><h2>导入创作指令</h2>
    <p>这是本地工具协议的验证入口，不会联系大模型。当前素材编号：{aliases||'请先在搭配页选素材'}</p>
    <label>包含 tools 或 tool_calls 的 JSON<textarea id="creative-source" style={{minHeight:240}} value={text} onChange={event=>setText(event.target.value)} placeholder='{"tools":[{"name":"upsert_text","arguments":{"items":[{"key":"t1","content":"今天的故事……","width":0.5}]}}]}'/></label>
    <p>成功的前序调用会保留；失败调用不会污染画布。物理素材尺寸仍从素材库计算。</p>
    <button type="button" className="btn primary" id="creative-apply" onClick={()=>{try{setResult(onApply(text));}catch(cause){setResult(cause.message);}}}>验证并应用</button>
    <div id="creative-results" style={{whiteSpace:'pre-wrap',marginTop:12}}>{result}</div>
  </Dialog>;
}
