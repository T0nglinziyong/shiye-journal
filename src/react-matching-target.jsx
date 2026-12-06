import React from 'react';
import {compatibleWorkPageTarget,workPages} from './work-pages.js';
import {paperPreset,paperDimensions} from './paper-sizes.js';

export function MatchingTargetDialog({page,projects,onClose,onChoose,onCreate}){
  const source={id:'matching-temporary',drafts:[page],activeDraftID:page.id,
    pageDraftIDs:[page.id],bookPageMode:page.pageMode};
  const targets=projects.filter(work=>!work.isDraft&&!work.isSnapshot&&
    compatibleWorkPageTarget(source,work)&&workPages(work).length<100);
  const dimensions=paperDimensions(page.pageRatio);
  return <div className="cloud-admin-backdrop" onMouseDown={event=>{
    if(event.target===event.currentTarget)onClose();}}>
    <section className="cloud-admin-panel" role="dialog" aria-modal="true" aria-label="将此页添加至手帐本">
      <div className="dialog-head"><h2>将此页添加至…</h2><button type="button" onClick={onClose}>取消</button></div>
      <p className="muted">{page.pageMode==='spread'?'双页':'单页'} · {paperPreset(page.pageRatio)?.name||'自定义尺寸'} · {dimensions?.width} × {dimensions?.height} mm</p>
      <div className="matching-target-list">
        {targets.map(work=><button type="button" key={work.id} onClick={()=>onChoose(work.id)}>{work.title||'未命名手帐'}</button>)}
        {!targets.length?<p>还没有相同规格的手帐本</p>:null}
      </div>
      <button type="button" className="btn primary" onClick={onCreate}>＋ 新建手帐本</button>
    </section>
  </div>;
}
