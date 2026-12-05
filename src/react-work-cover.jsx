import React from 'react';
import {coverPreset,patternImage} from './work-cover-design.js';

function CoverArtwork({kind}){
  const common={fill:'none',stroke:'currentColor',strokeWidth:1.35,strokeLinecap:'round',strokeLinejoin:'round'};
  const art={
    flower:<><path d="M50 89V48M50 53C34 42 33 26 42 24c8-2 11 10 8 23M50 62c12-19 24-25 29-19 5 7-11 17-29 21M50 47c-12-7-15-21-7-27 7-5 13 4 10 15 5-14 16-15 19-8 3 8-8 18-22 20Z"/><path d="M19 92h62"/></>,
    orbit:<><circle cx="50" cy="50" r="28"/><circle cx="50" cy="50" r="18"/><circle cx="50" cy="50" r="7"/><path d="M10 50h80M50 10v80"/></>,
    branch:<><path d="M23 90C52 74 57 56 74 15M51 65C37 50 27 48 22 49c0 9 11 20 25 21M63 45C79 47 84 37 86 29c-8-2-18 2-22 12M34 83C22 75 15 75 12 78c3 8 11 12 19 10"/></>,
    sun:<><circle cx="50" cy="48" r="23"/><path d="M50 8v8M50 80v10M10 48h8M82 48h8M21 19l6 6M73 72l7 7M79 18l-6 6M27 72l-7 7"/></>,
    wave:<><path d="M8 18C27 7 37 31 52 19S77 8 92 19M8 36C27 25 37 49 52 37S77 26 92 37M8 54C27 43 37 67 52 55S77 44 92 55M8 72C27 61 37 85 52 73S77 62 92 73"/></>,
    hills:<><path d="M8 72 32 28 55 63 71 41 92 72M8 72h84M13 80h74"/><circle cx="71" cy="23" r="8"/></>,
    geometry:<><circle cx="67" cy="31" r="24" fill="var(--cover-accent)" stroke="none"/><path d="M7 77 52 32 93 77Z" fill="var(--cover-ink)" stroke="none"/><path d="M30 76 62 45 86 76Z" fill="var(--cover-bg)" stroke="none"/><circle cx="27" cy="30" r="8" fill="var(--cover-ink)" stroke="none"/></>
  };
  return <svg className="work-independent-cover-art" viewBox="0 0 100 100" aria-hidden="true" {...common}>{art[kind]||null}</svg>;
}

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
    {preset.art?<CoverArtwork kind={preset.art}/>:null}
    {preset.showTitle===false?null:<div className="work-independent-cover-frame">
      <span className="work-independent-cover-kicker">拾页 · 手帐本</span>
      <strong className="work-independent-cover-title">{title||'未命名手帐'}</strong>
      <span className="work-independent-cover-rule" aria-hidden="true"/>
      <span className="work-independent-cover-footer">SHIYE JOURNAL</span>
    </div>}
  </div>;
}
