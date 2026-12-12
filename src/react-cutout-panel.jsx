import React from 'react';

export function CutoutPanel({state,actions,canvasRef,previewRef}){
  const compare=<button type="button" id="compare-initial" className="cutout-compare-button" disabled={state.busy}
    onContextMenu={event=>event.preventDefault()}
    onPointerDown={event=>{event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId);actions.compare('initial');}}
    onPointerUp={()=>actions.compare(null)} onPointerCancel={()=>actions.compare(null)}
    onKeyDown={event=>{if(event.key===' '||event.key==='Enter'){event.preventDefault();actions.compare('initial');}}}
    onKeyUp={()=>actions.compare(null)}>按住看原结果</button>;
  return <div className="material-editor cutout-modal cutout-v2">
    <header className="cutout-v2-head"><button id="cutout-cancel" disabled={state.busy} onClick={actions.cancel}>取消</button>
      <div><strong>检查抠图</strong></div>
      <div className="cutout-v2-head-actions"><button id="cutout-apply" className="btn primary" disabled={state.busy||state.suggestion} onClick={actions.apply}>应用</button></div></header>
    <div className="cutout-v2-workspace">
      <div className="material-editor-preview cutout-preview cutout-v2-preview" ref={previewRef} data-tool={state.view==='background'?'move':state.tool}
        aria-label={state.view==='background'?'背景照片，直接拖动以移动，双指缩放':'抠图画布，直接拖动以移动，双指缩放'}>
        <canvas id="cutout-canvas" ref={canvasRef}/>
        {state.busy?<span className="cutout-v2-busy" role="status">正在细化边缘…</span>:null}</div>
    </div>
    <div className="cutout-v2-canvasbar"><div className="cutout-v2-compare-actions"><button type="button" disabled={state.busy} className={state.view==='background'?'active':''}
      aria-pressed={state.view==='background'} onClick={()=>actions.view(state.view==='background'?'cutout':'background')}>显示背景</button>
      {compare}</div>
      <div className="cutout-v2-zoom-actions"><button id="cutout-zoom-value" type="button" disabled={state.busy}
        aria-label="适合画面" title="适合画面" onClick={actions.fit}>{Math.round(state.zoom*100)}%</button>
        <button id="cutout-undo" type="button" disabled={!state.history||state.busy} onClick={actions.undo}>撤销</button></div></div>
    <div className="cutout-v2-tools">
      <div className="cutout-v2-toolrow" role="group" aria-label="抠图工具">
        <button data-repair="move" disabled={state.busy} aria-pressed={state.tool==='move'} className={state.tool==='move'?'selected':''} onClick={()=>actions.tool('move')}>移动</button>
        <button data-repair="restore" disabled={state.busy} aria-pressed={state.tool==='restore'} className={state.tool==='restore'?'selected':''} onClick={()=>actions.tool('restore')}>补回</button>
        <button data-repair="erase" disabled={state.busy} aria-pressed={state.tool==='erase'} className={state.tool==='erase'?'selected':''} onClick={()=>actions.tool('erase')}>擦除</button></div>
      <label className="cutout-v2-brush">画笔 <span id="brush-value">{Math.round(state.ratio*100)}%</span>
        <input id="cutout-strength" type="range" min="0.5" max="20" step="0.5" value={state.ratio*100}
          disabled={state.busy} onChange={event=>actions.ratio(Number(event.target.value)/100)}/></label>
      {state.suggestion?<div className="cutout-v2-suggestion">
        <button id="cutout-suggestion-reject" onClick={actions.rejectSuggestion}>取消</button>
        <button id="cutout-suggestion-accept" className="btn primary" onClick={actions.acceptSuggestion}>采用</button></div>:
        <button className="btn primary cutout-v2-refine" id="cutout-rerecognize" disabled={state.busy||!state.canRerecognize}
          onClick={actions.rerecognize}>细化抠图</button>}
      {state.note?<p id="cutout-note" role="status">{state.note}</p>:null}
    </div>
  </div>;
}
