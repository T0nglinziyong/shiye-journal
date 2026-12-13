import {SeriesArtwork} from './react-series-artwork.jsx';
import {seriesCoverModes,seriesCoverMode} from './series-cover-layout.js';
import React,{useRef,useState} from 'react';
import {useUnsavedInput} from './unsaved-inputs.js';
const publicSite=import.meta.env?.VITE_SHIYE_SITE_MODE==='public';

export function SeriesEditorDialog({series,members,source,onClose,onSave,defaultCoverLayout='auto'}){
  const [title,setTitle]=useState(series?.title||''),[about,setAbout]=useState(series?.introduction||''),
    [styles,setStyles]=useState((series?.styleTags||[]).join('、')),
    [semantics,setSemantics]=useState((series?.semanticTags||[]).join('、')),
    [automatic,setAutomatic]=useState(series?.coverAssetIDs==null),
    [coverLayout,setCoverLayout]=useState(seriesCoverMode(series?.coverLayout??defaultCoverLayout)),
    [layoutModified,setLayoutModified]=useState(false),
    [chosen,setChosen]=useState(()=>series?.coverAssetIDs?.filter(id=>members.some(asset=>asset.id===id))||[]),
    [busy,setBusy]=useState(false),[error,setError]=useState('');
  const formState=JSON.stringify({title,about,styles,semantics,automatic,chosen,coverLayout});
  const initial=useRef(formState);
  useUnsavedInput('系列信息',formState!==initial.current);
  const choose=id=>{
    setAutomatic(false);
    if(chosen.includes(id))setChosen(chosen.filter(item=>item!==id));
    else setChosen([...chosen,id]);
  };
  const save=async()=>{
    if(busy)return;
    if(!title.trim()){setError('请填写系列名称');return;}
    setBusy(true);setError('');
    try{await onSave({title:title.trim(),introduction:about.trim(),
      styleTags:styles,
      semanticTags:semantics,coverLayout:layoutModified||series?.coverLayout!=null?coverLayout:null,
      coverAssetIDs:automatic?null:[...chosen],
      coverAssetID:automatic?null:chosen[0]||null});onClose();}
    catch(cause){setError(cause.message||'保存失败');}
    finally{setBusy(false);}
  };
  return <CollectionEditor kind="series" heading={series?'编辑系列':'新建系列'} busy={busy}
    onClose={onClose} onSave={save} error={error} submit="保存系列">
        <label>系列名称<input id="series-name" readOnly={!!series?.virtual} value={title}
        onChange={event=>setTitle(event.target.value)}/></label>
        <label>系列备注<textarea id="series-about" value={about}
          onChange={event=>setAbout(event.target.value)}/></label>
        {!publicSite&&!series?.virtual?<><label>风格标签<input id="series-style-tags" value={styles}
          onChange={event=>setStyles(event.target.value)}/></label>
        <label>内容标签<input id="series-semantic-tags" value={semantics}
          onChange={event=>setSemantics(event.target.value)}/></label>
        <p>用逗号分隔多个标签，搜索系列时也能找到它们。</p></>:null}
        {(!publicSite||series?.virtual)?<button type="button" className="btn" id="series-auto-cover" onClick={()=>{
          setAutomatic(true);setChosen(members.map(asset=>asset.id));
        }}>使用自动封面</button>:null}
        <label>封面排版<select id="series-cover-layout" aria-label="系列封面排版" value={coverLayout} onChange={event=>{setCoverLayout(event.target.value);setLayoutModified(true);}}>{seriesCoverModes.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
        {members.length>0?<><div className="series-editor-cover"><SeriesArtwork members={automatic?members:chosen.map(id=>members.find(a=>a.id===id)).filter(Boolean)} mode={coverLayout} source={source} priority/></div>
        <p id="series-cover-state">{automatic?`自动封面 · ${members.length} 件`:`已选择 ${chosen.length} 件`}{coverLayout==='grid'&&(automatic?members.length:chosen.length)>9?' · 当前排版显示前九件':''}</p>
        {(!publicSite||series?.virtual)?<div className="mini-assets cover-picker">{members.map(asset=><button type="button"
          className={`mini-asset ${chosen.includes(asset.id)?'selected':''}`} key={asset.id}
          data-cover={asset.id} aria-pressed={chosen.includes(asset.id)} onClick={()=>choose(asset.id)}>
          {source(asset.blobId)||asset.staticPath?<img src={source(asset.blobId)||asset.staticPath}
            data-asset-image-id={asset.id} alt={asset.title}/>:<span>无预览</span>}
          <span>{asset.title}</span>
        </button>)}</div>:null}
        </>:<p className="collection-hint">添加素材后会自动生成封面。</p>}
  </CollectionEditor>;
}

export function CollectionEditor({kind,heading,children,submit,busy,error,onClose,onSave}){
  const cancel=()=>{if(!busy)onClose();};
  return <div className="cloud-admin-backdrop collection-overlay"
    onMouseDown={e=>{if(e.target===e.currentTarget)cancel();}}>
    <section className="cloud-admin-panel series-editor-dialog collection-editor" role="dialog"
      aria-modal="true" aria-label={heading} onKeyDown={e=>{if(e.key==='Escape')cancel();}}>
      <div className="dialog-head"><h2>{heading}</h2>
        <button type="button" className="btn" id={kind+'-cancel'} disabled={busy} onClick={cancel}>取消</button>
      </div>
      <div className="stack collection-fields">{children}</div>
      <footer>
        {error&&<p id={kind+'-error'} role="alert">{error}</p>}
        <button type="button" className="btn primary" id={kind+'-save'} disabled={busy}
          onClick={()=>void onSave()}>{busy?'保存中…':submit}</button>
      </footer>
    </section>
  </div>;
}
