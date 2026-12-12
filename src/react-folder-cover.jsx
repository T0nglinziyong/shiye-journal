import React,{useMemo,useState} from 'react';
import {createPortal} from 'react-dom';
import {editFolder,folderLayout,folderLayouts,folderSamples} from './library-hierarchy.js';
import {CollectionEditor} from './react-series-editor.jsx';
import {TapeAssetImage} from './tape-asset-image.jsx';
import {useUnsavedInput} from './unsaved-inputs.js';

function Sprig(){
  return <svg className="folder-sprig" viewBox="0 0 80 80" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 68Q39 45 49 26M31 55Q17 49 18 30Q33 36 31 55ZM37 46Q57 31 65 39Q53 54 37 46ZM44 35Q31 27 34 15Q44 19 44 35ZM49 26Q49 12 64 9Q62 22 49 26Z"/>
  </svg>;
}

// Illustrations only appear in the empty editor, never as saved materials.
function Sample({i}){
  return <svg viewBox="0 0 64 64" fill={['#da9075','#78906e','#e3b866','#7796a4'][i]}>
    {i===0?<>{[0,60,120,180,240,300].map(a=><ellipse key={a} cx="32" cy="17" rx="9" ry="14" transform={'rotate('+a+' 32 32)'}/>)}<circle cx="32" cy="32" r="9" fill="#ffda8c"/></>:
      i===1?<path d="M9 49Q0 11 55 6Q57 59 12 52L42 20Z"/>:
      i===2?<path d="m32 3 9 19 21 3-15 15 3 21-18-10-18 10 3-21L2 25l21-3Z"/>:
      <path d="M4 11h56v42H4zM5 15l27 22 27-22-27 15Z" fillRule="evenodd"/>}
  </svg>;
}

export function FolderCover({layout,samples=[],source,preview=false,priority=false}){
  const mode=folderLayout(layout);
  const display=mode==='plain'?[]:(preview&&!samples.length?[null,null,null,null]:samples)
    .slice(0,mode==='single'?1:4);
  return <span className="folder-cover" data-layout={mode} aria-hidden="true">
    <svg className="folder-outline" viewBox="0 0 228 200" preserveAspectRatio="none">
      <path fill="#98af91" d="M0 18Q0 0 18 0H75Q83 0 89 7L100 19H210Q228 19 228 37V182Q228 200 210 200H18Q0 200 0 182Z"/>
      <path fill="#e8ecda" d="M14 44V29Q14 20 25 20H201Q214 20 214 32V44Z"/>
      <path fill="#c1d1b6" d="M0 42Q0 25 17 25H211Q228 25 228 42V182Q228 200 210 200H18Q0 200 0 182Z"/>
      <path stroke="#688162" strokeWidth="3" strokeLinecap="round" d="M19 12H49"/>
    </svg>
    {display.length?<span className="folder-prints" data-count={display.length}>
      {display.map((asset,i)=>{
        const src=asset&&(source(asset.blobId)||asset.staticPath);
        return <span className="folder-print" key={asset?.id??i}>
          {!asset?<Sample i={i}/>:src?<TapeAssetImage asset={asset} src={src} priority={priority} alt="" flattenTape/>:<Sprig/>}
        </span>;
      })}
    </span>:<Sprig/>}
  </span>;
}

export function FolderEditor({browser}){
  const {task:{item},dialog,index,id,commit,source}=browser;
  const [name,setName]=useState(item?.title||''),[note,setNote]=useState(item?.introduction||'');
  const [layout,setLayout]=useState(folderLayout(item?.coverLayout));
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const samples=useMemo(()=>item?folderSamples(index).get(item.id):null,[index,item]);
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
    <div className="folder-layouts" role="group" aria-label="文件夹封面排版">
      <strong>封面排版</strong>
      {folderLayouts.map(([key,label])=><button key={key} type="button" aria-pressed={layout===key}
        onClick={()=>setLayout(key)}>
        <FolderCover layout={key} samples={samples||[]} source={source} preview/>
        <span>{label}</span>
      </button>)}
    </div>
    <p className="collection-hint">{layout==='plain'?'仅显示文件夹底色与叶纹。':
      (samples?.length?'':'示例图案 · ')+(layout==='grid'?'自动选取最多四件素材，优先展示不同系列。':'自动展示一件代表素材。')}</p>
  </CollectionEditor>,document.body);
}
