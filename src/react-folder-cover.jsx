import React,{useMemo,useState} from 'react';
import {createPortal} from 'react-dom';
import {editFolder,folderLayout,folderLayouts,folderSamples} from './library-hierarchy.js';
import {CollectionEditor} from './react-series-editor.jsx';
import {SeriesCover} from './react-series-cover.jsx';
import {seriesCovers} from './library-model.js';
import {useUnsavedInput} from './unsaved-inputs.js';

function Sprig(){
  return <svg className="folder-sprig" viewBox="0 0 80 80" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 68Q39 45 49 26M31 55Q17 49 18 30Q33 36 31 55ZM37 46Q57 31 65 39Q53 54 37 46ZM44 35Q31 27 34 15Q44 19 44 35ZM49 26Q49 12 64 9Q62 22 49 26Z"/>
  </svg>;
}

export function FolderCover({assetRank,layout,samples=[],defaultCoverLayout,account,source,priority=false}){
  const mode=folderLayout(layout);
  const display=mode==='plain'?[]:mode==='single'?samples.slice(0,1):samples.slice(0,4);
  return <div className="folder-cover" data-layout={mode} aria-hidden="true">
    <svg className="folder-outline" viewBox="0 0 228 200" preserveAspectRatio="none">
      <path fill="#98af91" d="M0 18Q0 0 18 0H75Q83 0 89 7L100 19H210Q228 19 228 37V182Q228 200 210 200H18Q0 200 0 182Z"/>
      <path fill="#e8ecda" d="M14 44V29Q14 20 25 20H201Q214 20 214 32V44Z"/>
      <path fill="#c1d1b6" d="M0 42Q0 25 17 25H211Q228 25 228 42V182Q228 200 210 200H18Q0 200 0 182Z"/>
      <path stroke="#688162" strokeWidth="3" strokeLinecap="round" d="M19 12H49"/>
    </svg>
    {mode==='plain'?<Sprig/>:<div className="folder-prints" data-count={display.length}>
      {display.map(({series,assets})=><SeriesCover assetRank={assetRank} key={series.id} className="folder-tile"
        series={series} assets={assets} seriesCovers={seriesCovers} account={account}
        defaultCoverLayout={defaultCoverLayout} source={source} priority={priority}/>)}
      {mode==='auto'&&Array.from({length:4-display.length},(_,i)=>
        <span className="folder-empty-slot" key={'empty:'+i}/>)}
      {mode==='single'&&!display.length&&<span className="folder-empty-slot"/>}
    </div>}
  </div>;
}

export function FolderEditor({browser}){
  const {task:{item},dialog,index,id,commit,source}=browser;
  const [name,setName]=useState(item?.title||''),[note,setNote]=useState(item?.introduction||'');
  const [layout,setLayout]=useState(folderLayout(item?.coverLayout));
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const samples=useMemo(()=>item?folderSamples(index).get(item.id):[],[index,item]);
  useUnsavedInput('文件夹信息',name!==(item?.title||'')||note!==(item?.introduction||'')||layout!==folderLayout(item?.coverLayout));
  async function save(){
    if(busy)return;
    setBusy(true);
    try{
      const folder=editFolder(index,{id:item?.id,folderID:id,title:name,introduction:note,coverLayout:layout});
      await commit({groups:[folder]});
    }catch(e){setError(e.message);setBusy(false);}
  }
  return createPortal(<CollectionEditor kind="folder" heading={item?'编辑文件夹':'新建文件夹'}
    busy={busy} error={error} onClose={()=>dialog(null)} submit="保存文件夹" onSave={save}>
    <label>文件夹名称<input id="folder-name" maxLength={64} value={name} onChange={e=>setName(e.target.value)}/></label>
    <label>文件夹备注<textarea id="folder-about" rows={2} maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/></label>
    <label>封面排版<select id="folder-cover-layout" value={layout} onChange={e=>setLayout(e.target.value)}>
      {folderLayouts.map(([key,label])=><option key={key} value={key}>{label}</option>)}
    </select></label>
    <div className="folder-editor-preview"><FolderCover layout={layout} samples={samples} account={browser.state.accountId} defaultCoverLayout={browser.state.preferences.seriesCoverLayout} source={source}/></div>
    <p className="collection-hint">{layout==='plain'?'仅显示文件夹底色与叶纹。':!samples?.length?
      '添加系列和素材后会自动生成封面。':layout==='single'?'展示一个系列的封面。':
      `展示 ${samples.length} 个系列封面，优先使用当前层级的系列。`}</p>
  </CollectionEditor>,document.body);
}
