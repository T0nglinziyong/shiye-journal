import React from 'react';
import {createPortal} from 'react-dom';
import {findSceneNode} from './scene-v2.js';
import {Grip,ScenePanelHeader} from './editor-studio.jsx';

export function FabricCutPanel({tray,state,draft,onAction}){

  const settings={operation:'split',scope:'object',inset:.18,...state.cutSettings};
  const preview=state.cutPreview,node=findSceneNode(draft,state.selected),session=state.cutSession;
  const leaves=current=>current?.type==='group'?current.children.flatMap(leaves):current?[current]:[];
  const tape=leaves(node).find(n=>n.tapeStrip&&n.splitParentId);
  const strips=tape?draft.items.filter(n=>n.tapeStrip&&n.splitParentId===tape.splitParentId&&
    n.assetID===tape.assetID&&n.materialUnitIndex===tape.materialUnitIndex&&n.x===tape.x&&n.y===tape.y):[];
  const masked=leaves(node).some(child=>child.vectorMask);
  const cut=leaves(node).some(child=>child.type==='material'&&child.splitParentId&&!child.tapeStrip);
  const set=(key,value)=>onAction('fabric-cut-setting',key,value);
  if(state.tool!=='scissors')return null;
  return createPortal(<section className="fabric-cut-panel floating-scene-panel" aria-label="剪刀与局部显示"
    ><Grip label="剪刀"/>
    <ScenePanelHeader title="剪切" finishLabel="完成剪刀操作"
      onDiscard={()=>onAction('fabric-cut-discard')} onFinish={()=>onAction('fabric-cut-finish')}/>
    <div className="fabric-cut-body">

      <div className="fabric-cut-row studio-tabs" role="group" aria-label="裁剪或蒙版">
        {[['split','裁剪'],['mask','蒙版']].map(([key,title])=><button key={key} type="button"
          disabled={key==='mask'&&!node} aria-pressed={settings.operation===key}
          onClick={()=>set('operation',key)}>{title}</button>)}
      </div>
      <div className="fabric-cut-row fabric-cut-session-actions">
        <button type="button" disabled={session?.index===0&&!preview}
          onClick={()=>onAction('fabric-cut-step','undo')}>撤销一步</button>
        <button type="button" disabled={!session||session.index>=session.steps.length-1||!!preview}
          onClick={()=>onAction('fabric-cut-step','redo')}>重做一步</button>
      </div>
      <div className="fabric-cut-row">
        {strips.length>1?<button type="button" onClick={()=>onAction('fabric-cut-rejoin',strips.map(n=>n.id))}>拼回胶带</button>:null}
        {masked?<button type="button" onClick={()=>onAction('fabric-cut-reset-mask','all')}>恢复蒙版</button>:null}
        {cut?<button type="button" onClick={()=>onAction('fabric-cut-restore')}>恢复裁剪</button>:null}
      </div>
      <div className="fabric-cut-row fabric-cut-presets" aria-label="快捷裁切">
        {[['window','开窗'],['ellipse','椭圆'],['edge','剪边']]
          .map(([key,label])=><button key={key} type="button"
          onClick={()=>onAction('fabric-cut-preview',key)}>{label}</button>)}
      </div>
      <label className="fabric-cut-inset">快捷样式宽度 · {Math.round(settings.inset*100)}% <input type="range" min="0.025" max="0.45" step="any"
        value={settings.inset} onChange={event=>set('inset',Number(event.target.value))}/></label>
      {preview?.failed?<><p role="status">{preview.failed}</p>
        <div className="fabric-cut-row">
          <button type="button" onClick={()=>onAction('fabric-cut-retry','extend')}>延长切线</button>
          {preview.spec.pathType==='loop'?<button type="button" onClick={()=>onAction('fabric-cut-retry','shrink')}>缩小圈选</button>:
            <button type="button" onClick={()=>onAction('fabric-cut-retry','loop')}>闭合路径</button>}
          <button type="button" onClick={()=>onAction('fabric-cut-cancel')}>取消预览</button>
        </div></>:preview?<><p className="fabric-cut-preview-status">
        {`绿色保留 ${preview.keepKeys.length} / ${preview.pieces.length} · 红色${settings.operation==='mask'?'隐藏':'放入备选'}，点按切换`}</p>
        <div className="fabric-cut-row fabric-cut-actions"><button type="button" onClick={()=>onAction('fabric-cut-cancel')}>取消预览</button>
        <button type="button" className="primary" disabled={!preview.keepKeys.length} onClick={()=>onAction('fabric-cut-confirm')}>应用本次</button></div></>:null}
    </div>
</section>,tray||document.body);
}
