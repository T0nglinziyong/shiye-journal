import React from 'react';
import {WORK_COVER_COLLECTIONS,WORK_COVER_PRESETS} from './work-cover-design.js';
import {IndependentWorkCover} from './react-work-cover.jsx';

export function WorkCoverLibrary({dialogRef,title,design,source,previewUrl,onSelect,onBack,onUpload,error}){
  return <section ref={dialogRef} tabIndex={-1} className="cloud-admin-panel project-cover-library" role="dialog" aria-modal="true" aria-label="选择手帐封面">
    <header className="project-cover-library-head">
      <button type="button" className="project-cover-library-back" onClick={onBack}>‹ 返回</button>
      <h2>选择封面</h2><span aria-hidden="true"/>
    </header>
    <p className="project-cover-library-intro">按喜欢的风格挑选，封面不会占用手帐页面。</p>
    <div className="project-cover-library-body">
      {WORK_COVER_COLLECTIONS.map(collection=><section className="project-cover-collection" aria-label={collection.name} key={collection.id}>
        <div className="project-cover-collection-head"><h3>{collection.name}</h3><p>{collection.description}</p></div>
        <div className="project-cover-row" role="group" aria-label={`${collection.name}封面款式`}>
          {WORK_COVER_PRESETS.filter(preset=>preset.collection===collection.id).map(preset=><button type="button" key={preset.id}
            className="project-cover-choice" data-cover-id={preset.id}
            aria-pressed={design?.kind==='preset'&&design.id===preset.id}
            onClick={()=>onSelect(preset.id)}>
            <IndependentWorkCover design={{kind:'preset',id:preset.id}} title={title} source={source}/>
            <span>{preset.name}</span>
          </button>)}
        </div>
      </section>)}
      <section className="project-cover-collection" aria-label="我的封面">
        <div className="project-cover-collection-head"><h3>我的封面</h3><p>使用自己的图片</p></div>
        <div className="project-cover-row project-cover-custom-row">
          <label className="project-cover-upload-card">
            <span className="project-cover-upload-art" aria-hidden="true">＋</span>
            <span>上传图片</span>
            <input id="project-cover-upload" type="file" accept="image/jpeg,image/png,image/webp" onChange={onUpload}/>
          </label>
          {design?.kind==='image'?<button type="button" className="project-cover-choice" aria-pressed="true" onClick={onBack}>
            <IndependentWorkCover design={design} title={title} source={source} previewUrl={previewUrl}/><span>当前图片</span>
          </button>:null}
        </div>
        <small className="project-cover-upload-note">支持 JPG、PNG、WebP，最大 15 MB</small>
      </section>
    </div>
    {error?<p className="project-cover-library-error" role="alert">{error}</p>:null}
  </section>;
}
