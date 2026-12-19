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
  const textPiece=(node?.type==='text'||node?.cutSourceID&&node.children.every(n=>n.type==='text'))&&
    leaves(node).some(n=>n.vectorMask);
  const masked=leaves(node).some(child=>child.vectorMask);
  const cut=leaves(node).some(child=>child.type==='material'&&child.splitParentId&&!child.tapeStrip);
  const set=(key,value)=>onAction('fabric-cut-setting',key,value);
  const preset=preview?.spec.preset;
  const restore=textPiece?()=>onAction('fabric-cut-restore-text'):
    masked?()=>onAction('fabric-cut-reset-mask','all'):
    cut?()=>onAction('fabric-cut-restore'):
    strips.length>1?()=>onAction('fabric-cut-rejoin',strips.map(n=>n.id)):null;
  const angle=settings.lineAngle??0;
  const slider=(label,key,initial,extent=false)=>{
    const value=settings[key]??initial;
    return <label className="fabric-cut-inset">{label}
      <input type="range" disabled={key==='lineX'&&angle%180===0||key==='lineY'&&angle===90} min={extent ? .1:.025} max={extent ? .95:.975} step=".005"
        value={extent ? 1-2*value:value} onChange={e=>set(key,extent ? (1-Number(e.target.value))/2:Number(e.target.value))}/>
      <output>{Math.round((extent?1-2*value:value)*100)}%</output></label>;
  };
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
          onClick={()=>onAction('fabric-cut-step','undo')}>撤销</button>
        <button type="button" disabled={!session||session.index>=session.steps.length-1||!!preview}
          onClick={()=>onAction('fabric-cut-step','redo')}>重做</button>
        <button type="button" disabled={!restore||!!preview} onClick={restore}>恢复</button>
      </div>
      <ol className="cut-guide">
        <li>圈出区域、画线穿过素材，或选下方样式。</li>
        <li>点分区换色。<b>绿色保留</b>，<em>红色{settings.operation==='mask'?'隐藏':'移入备选'}</em>。</li>
        <li>点「应用本次」继续{settings.operation==='mask'?'遮盖':'裁剪'}，「完成」保存。</li>
      </ol>
      <strong className="cut-styles-title">快捷样式</strong>
      <div className="fabric-cut-row fabric-cut-presets" aria-label="快捷裁切">
        {[['window','开窗'],['ellipse','椭圆'],['line','直线']]
          .map(([key,label])=><button key={key} type="button" aria-pressed={key===preset}
          onClick={()=>onAction('fabric-cut-preview',key)}>{label}</button>)}
      </div>
      <div className="cut-adjustments">
        {preset==='window'||preset==='ellipse'?<>
          {slider('宽度','inset',.18,true)}{slider('高度','insetY',.18,true)}
          {slider('左右','offsetX',.5)}{slider('上下','offsetY',.5)}
        </>:preset==='line'?<div className="cut-line-settings">
          <div className="fabric-cut-row" role="group" aria-label="快捷角度">
            {[0,45,90].map(value=><button key={value} type="button" aria-pressed={angle===value}
              onClick={()=>set('lineAngle',value)}>{value}°</button>)}
          </div>
          <label className="fabric-cut-inset">角度
            <input type="range" min="0" max="180" step="1" value={angle}
              onChange={event=>set('lineAngle',Number(event.target.value))}/>
            <output>{angle}°</output></label>
          {slider('左右','lineX',.5)}{slider('上下','lineY',.5)}
        </div>:<span>{preview?'取消预览后可以重新画线':'开窗和椭圆可调大小与位置，直线可调方向与位置。'}</span>}
      </div>
    </div>
    <footer className="cut-confirmation">
      {preview?.error?<p role="alert">{preview.error}</p>:preview?<p className="fabric-cut-preview-status">
        {`绿色保留 ${preview.keepKeys.length} / ${preview.pieces.length} · 红色${settings.operation==='mask'?'隐藏':'放入备选'}`}</p>:
        <p>画线或选择样式后，在画布上预览效果</p>}
      <div className="fabric-cut-row fabric-cut-actions">
        <button type="button" disabled={!preview} onClick={()=>onAction('fabric-cut-cancel')}>取消预览</button>
        <button type="button" className="primary" disabled={!preview?.keepKeys.length} onClick={()=>onAction('fabric-cut-confirm')}>应用本次</button>
      </div>
    </footer>
</section>,tray||document.body);
}
