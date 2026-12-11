import React,{useRef,useState} from 'react';

const Toggle=({id,label,checked,onChange})=><label className="cutout-toggle">{label}<input id={id} type="checkbox" checked={!!checked} onChange={e=>onChange(e.target.checked)}/></label>;

function MeasureGuide({hostRef,size,axis}){
  const [position,setPosition]=useState({x:27,y:68,angle:0});
  const positionRef=useRef(position),dragRef=useRef(null);
  const update=next=>{positionRef.current=next;setPosition(next);};
  const start=(event,kind)=>{
    event.preventDefault();event.stopPropagation();event.currentTarget.setPointerCapture(event.pointerId);
    const box=hostRef.current.getBoundingClientRect(),current=positionRef.current;
    const origin={x:box.left+box.width*current.x/100,y:box.top+box.height*current.y/100};
    dragRef.current={kind,startX:event.clientX,startY:event.clientY,position:current,origin,
      initialAngle:Math.atan2(event.clientY-origin.y,event.clientX-origin.x)*180/Math.PI};
  };
  const move=event=>{
    const drag=dragRef.current;if(!drag)return;
    if(drag.kind==='rotate')update({...drag.position,angle:drag.position.angle+
      Math.atan2(event.clientY-drag.origin.y,event.clientX-drag.origin.x)*180/Math.PI-drag.initialAngle});
    else{const box=hostRef.current.getBoundingClientRect();update({...drag.position,
      x:Math.max(3,Math.min(96,drag.position.x+(event.clientX-drag.startX)/box.width*100)),
      y:Math.max(4,Math.min(94,drag.position.y+(event.clientY-drag.startY)/box.height*100))});}
  };
  const millimetres=Math.max(1,Number(size?.[axis])||100);
  return <div className="cutout-measure-guide" role="group" aria-label="可拖动、可旋转的尺寸参考标尺"
    style={{left:`${position.x}%`,top:`${position.y}%`,transform:`rotate(${position.angle}deg)`,
      '--measure-tick':`${Math.max(4,Math.min(25,1800/millimetres))}px`}}
    onPointerDown={event=>start(event,'move')} onPointerMove={move}
    onPointerUp={()=>dragRef.current=null} onPointerCancel={()=>dragRef.current=null}>
    <span className="cutout-measure-label">{axis==='width'?'宽':'高'} {millimetres} mm</span>
    <span className="cutout-measure-line"/>
    <span className="cutout-measure-start"/>
    <button type="button" className="cutout-measure-turn" aria-label="拖动旋转标尺"
      onPointerDown={event=>start(event,'rotate')} onPointerMove={move}
      onPointerUp={()=>dragRef.current=null} onPointerCancel={()=>dragRef.current=null}>↻</button>
  </div>;
}

export function CutoutPanel({state,actions,canvasRef}){
  const [guideVisible,setGuideVisible]=useState(false),[guideAxis,setGuideAxis]=useState('width');
  const previewRef=useRef(null);
  const compare=(kind,label)=><button type="button" id={'compare-'+kind} disabled={state.busy}
    onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);actions.compare(kind);}}
    onPointerUp={()=>actions.compare(null)} onPointerCancel={()=>actions.compare(null)}
    onKeyDown={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();actions.compare(kind);}}}
    onKeyUp={()=>actions.compare(null)}>{label}</button>;
  return <div className="material-editor cutout-modal cutout-v2">
    <header className="cutout-v2-head"><button id="cutout-cancel" disabled={state.busy} onClick={actions.cancel}>取消</button>
      <div><strong>检查素材</strong><small>结果、边缘与尺寸，都在这里确认</small></div>
      <button id="cutout-apply" className="btn primary" disabled={state.busy||!!state.suggestion} onClick={actions.apply}>应用修改</button></header>
    <div className="cutout-v2-workspace"><div className="cutout-v2-view"><div className="cutout-v2-views" role="group" aria-label="预览方式">
      {[["cutout","结果"],["overlay","边缘"],["mask","蒙版"]].map(([id,label])=><button key={id} className={state.view===id?'selected':''} aria-pressed={state.view===id} onClick={()=>actions.view(id)}>{label}</button>)}</div>
      <div className="cutout-v2-zoom"><span id="cutout-zoom-value">{Math.round(state.zoom*100)}%</span><button id="cutout-fit" onClick={actions.fit}>适合画面</button></div></div>
      <div ref={previewRef} className="material-editor-preview cutout-preview cutout-v2-preview" data-tool={state.tool}>
        <canvas id="cutout-canvas" ref={canvasRef} aria-label="抠图画布。双指缩放，拖动画面或涂抹边界"/>
        {guideVisible?<MeasureGuide hostRef={previewRef} size={state.physicalSize} axis={guideAxis}/>:null}
        {state.busy?<span className="cutout-v2-busy" role="status">正在处理边界…</span>:null}</div>
      <div className="cutout-v2-under">{compare('initial','按住对比原抠图')}
        <span>双指或滚轮缩放 · 移动工具可拖动画面</span></div></div>
    <aside className="cutout-controls cutout-v2-tools">
      {state.physicalSize?<section className="cutout-v2-measure"><div className="cutout-v2-toolhead"><strong>素材尺寸</strong>
        <button type="button" className="cutout-measure-toggle" aria-pressed={guideVisible} onClick={()=>setGuideVisible(value=>!value)}>{guideVisible?'隐藏标尺':'显示标尺'}</button></div>
        <p>调整刻度不会缩放画面；标尺可拖动，并拖住末端旋转。</p>
        <div className="cutout-v2-size-fields">{[['width','宽'],['height','高']].map(([key,label])=><label key={key}>{label} <span>mm</span>
          <input type="number" min="1" max="10000" step="0.1" value={state.physicalSize[key]??''}
            placeholder="待标注" onChange={event=>actions.physicalSize(key,event.target.value)}/>
          <input type="range" min="1" max="500" step="1" value={Math.max(1,Math.min(500,Number(state.physicalSize[key])||100))}
            onChange={event=>actions.physicalSize(key,event.target.value)}/></label>)}</div>
        {guideVisible?<div className="cutout-v2-axis" role="group" aria-label="标尺刻度"><button type="button" className={guideAxis==='width'?'selected':''} onClick={()=>setGuideAxis('width')}>宽度刻度</button>
          <button type="button" className={guideAxis==='height'?'selected':''} onClick={()=>setGuideAxis('height')}>高度刻度</button></div>:null}</section>:null}
      <div className="cutout-v2-toolhead"><strong>修补边界</strong><button id="cutout-undo" disabled={!state.history||state.busy} onClick={actions.undo}>撤销</button></div>
      <p>涂抹想保留的部分，擦除多余的部分。画笔不会改变素材的实际大小。</p>
      <div className="cutout-v2-toolrow" role="group" aria-label="画布工具">
        <button data-repair="restore" aria-pressed={state.tool==='restore'} className={state.tool==='restore'?'selected':''} onClick={()=>actions.tool('restore')}>补回</button>
        <button data-repair="erase" aria-pressed={state.tool==='erase'} className={state.tool==='erase'?'selected':''} onClick={()=>actions.tool('erase')}>擦除</button>
        <button data-tool="move" aria-pressed={state.tool==='move'} className={state.tool==='move'?'selected':''} onClick={()=>actions.tool('move')}>移动</button></div>
      <label className="cutout-v2-brush">画笔大小 <b id="brush-value">{Math.round(state.ratio*100)}%</b>
        <input id="cutout-strength" type="range" min="0.5" max="20" step="0.5" value={state.ratio*100} disabled={state.busy} onChange={e=>actions.ratio(Number(e.target.value)/100)}/></label>
      <button className="btn" id="cutout-refine" disabled={!state.lastStroke||state.busy} onClick={actions.refine}>细化刚刚涂抹的边缘</button>
      <div className="cutout-v2-divider"/><strong>自动优化</strong><p>基于当前修补生成建议，比较后再决定是否采用。原边界不会被覆盖。</p>
      {state.suggestion?<div className="cutout-v2-suggestion"><strong>优化建议已生成</strong><div className="cutout-v2-suggestion-actions">
        <button id="cutout-suggestion-before" onClick={()=>actions.suggestionPreview(false)} aria-pressed={!state.previewSuggestion}>修改前</button>
        <button id="cutout-suggestion-after" onClick={()=>actions.suggestionPreview(true)} aria-pressed={state.previewSuggestion}>建议结果</button></div>
        <div className="cutout-v2-suggestion-actions"><button id="cutout-suggestion-reject" onClick={actions.rejectSuggestion}>保留原边界</button>
          <button id="cutout-suggestion-accept" className="btn primary" onClick={actions.acceptSuggestion}>采用建议</button></div></div>:
        <button className="btn primary" id="cutout-rerecognize" disabled={state.busy||!state.canRerecognize} onClick={actions.rerecognize}>根据当前轮廓优化</button>}
      <p id="cutout-note" role="status">{state.note}</p>
      <details className="cutout-advanced cutout-v2-advanced"><summary>更多设置</summary><div className="stack">
        <label>识别方法<select id="cutout-method" value={state.recognition.method} onChange={e=>actions.recognition('method',e.target.value)}>{state.methods.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
        <small>{state.methodDescription}</small>
        <label>处理像素<select id="cutout-pixels" value={state.recognition.pixels} onChange={e=>actions.recognition('pixels',Number(e.target.value))}>{state.pixels.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
        <Toggle id="cutout-pre-light" label="光照校正" checked={state.recognition.preprocess.illumination} onChange={v=>actions.preprocess('illumination',v)}/>
        <Toggle id="cutout-pre-denoise" label="轻度去噪" checked={state.recognition.preprocess.denoise} onChange={v=>actions.preprocess('denoise',v)}/>
        <Toggle id="cutout-pre-contrast" label="局部对比增强" checked={state.recognition.preprocess.localContrast} onChange={v=>actions.preprocess('localContrast',v)}/>
        <Toggle id="cutout-pre-chroma" label="色差边缘增强" checked={state.recognition.preprocess.chromaEdges} onChange={v=>actions.preprocess('chromaEdges',v)}/>
        <Toggle id="cutout-post-fill-holes" label="填充内部空洞" checked={state.post.fillMaskHoles} onChange={v=>actions.post('fillMaskHoles',v)}/>
        <Toggle id="cutout-post-shapes" label="形状规整" checked={state.post.shapeRegularization} onChange={v=>actions.post('shapeRegularization',v)}/>
        <Toggle id="cutout-post-apertures" label="恢复重复孔洞" checked={state.post.apertures} onChange={v=>actions.post('apertures',v)}/>
        <button className="btn" id="cutout-postprocess" disabled={state.busy||!state.canPostprocess||!!state.suggestion} onClick={actions.postprocess}>只做边缘后处理</button>
        <div className="cutout-v2-divider"/><strong>外观</strong>
        <Toggle id="cutout-auto-straighten" label="自动摆正" checked={state.autoStraighten} onChange={actions.autoStraighten}/>
        <label>角度 <b id="rotation-value">{state.rotation.toFixed(1)}°</b><input id="cutout-angle" type="range" min="-180" max="180" step="0.1" value={state.rotation} onChange={e=>actions.angle(Number(e.target.value))}/></label>
        <div className="cutout-v2-suggestion-actions"><button id="cutout-left" onClick={()=>actions.rotate(-90)}>左转 90°</button><button id="cutout-rotate" onClick={()=>actions.rotate(90)}>右转 90°</button></div>
        <button id="cutout-align" onClick={actions.align}>按边缘摆正</button><button id="cutout-original-direction" onClick={actions.originalDirection}>恢复原方向</button>
        <div className="cutout-v2-toolrow">{[['original','原色'],['natural','自然'],['vivid','鲜明']].map(([id,label])=><button key={id} data-appearance={id} className={state.appearance===id?'selected':''} onClick={()=>actions.appearance(id)}>{label}</button>)}</div>
        <label>增强强度 <b id="appearance-value">{Math.round(state.intensity*100)}%</b><input id="cutout-intensity" type="range" min="0" max="100" value={state.intensity*100} disabled={state.appearance==='original'} onChange={e=>actions.intensity(Number(e.target.value)/100)}/></label>
        <button className="btn" id="cutout-reset" disabled={state.busy} onClick={actions.reset}>恢复进入时的状态</button>
      </div></details></aside>
  </div>;
}
