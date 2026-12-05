import React from 'react';
import {coverPreset,patternImage} from './work-cover-design.js';

export function IndependentWorkCover({design,title,source,previewUrl='',className=''}){
  if(design?.kind==='image')return <img className={`work-reference work-independent-image ${className}`}
    src={previewUrl||(design.blobId?source?.(design.blobId):'')} alt={`${title}的自定义封面`}
    loading="lazy" decoding="async"/>;
  const preset=coverPreset(design?.id);
  if(!preset)return null;
  const style={'--cover-bg':preset.background,'--cover-ink':preset.ink,
    '--cover-accent':preset.accent,
    '--cover-pattern':preset.pattern?patternImage(preset.pattern,preset.accent):'none'};
  return <div className={`work-independent-cover cover-layout-${preset.layout} ${className}`}
    style={style} role="img" aria-label={`${title}：${preset.name}封面`}>
    <div className="work-independent-cover-pattern" aria-hidden="true"/>
    <div className="work-independent-cover-frame">
      <span className="work-independent-cover-kicker">拾页 · 手帐本</span>
      <strong className="work-independent-cover-title">{title||'未命名手帐'}</strong>
      <span className="work-independent-cover-rule" aria-hidden="true"/>
      <span className="work-independent-cover-footer">SHIYE JOURNAL</span>
    </div>
  </div>;
}
