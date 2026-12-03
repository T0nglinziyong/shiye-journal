import React,{useEffect,useRef,useState} from 'react';
import {workPages} from './work-pages.js';
import {renderSceneCanvas,decodeSceneImage} from './scene-renderer.js';
import {paperBackgroundCSS} from './paper-colors.js';
import {iconMarkup} from './icons.js';

const COVER_STYLES=[
  {name:'米白',color:'#fffaf0',pattern:'plain'},
  {name:'鼠尾草',color:'#dce8d8',pattern:'plain'},
  {name:'雾蓝',color:'#dce8ed',pattern:'plain'},
  {name:'暖粉',color:'#f3e0df',pattern:'plain'},
  {name:'方格',color:'#fffaf0',pattern:'grid'},
  {name:'点阵',color:'#fffaf0',pattern:'dots'}
];

function PagePreview({page,revision,loadAsset}){
  const [preview,setPreview]=useState('');
  useEffect(()=>{
    let alive=true;
    const task=async()=>{
      try{
        const result=await renderSceneCanvas(page,{
          scale:180/Math.max(page.canvas.width,page.canvas.height),waitForFonts:false,
          loadMaterialImage:async(id,node)=>decodeSceneImage(await loadAsset(id,node))
        });
        if(alive)setPreview(result.canvas.toDataURL('image/webp',.76));
      }catch{if(alive)setPreview('');}
    };
    void task();
    return ()=>{alive=false;};
  },[page.id,revision]);
  return <div className="work-page-preview" style={{aspectRatio:`${page.canvas.width}/${page.canvas.height}`,
    background:paperBackgroundCSS(page)}}>
    {preview?<img src={preview} alt=""/>:null}
  </div>;
}

export function WorkPageOverview({project,loadAsset,onAction,onClose}){
  const pages=workPages(project),[menu,setMenu]=useState(null),[target,setTarget]=useState(null),
    [coverStylesOpen,setCoverStylesOpen]=useState(false);
  const touchDrag=useRef(null);
  const move=(id,index)=>{setTarget(null);if(id&&index>=0)onAction('work-page-move',id,index);};
  const touchMove=event=>{
    const drag=touchDrag.current;if(!drag||drag.pointerID!==event.pointerId)return;
    const tile=document.elementFromPoint(event.clientX,event.clientY)?.closest?.('[data-page-id]');
    const index=pages.findIndex(page=>page.id===tile?.dataset.pageId);
    if(index>=0)setTarget(index);
  };
  const touchEnd=event=>{
    const drag=touchDrag.current;if(!drag||drag.pointerID!==event.pointerId)return;
    touchDrag.current=null;
    if(target!==null)move(drag.id,target);
    else setTarget(null);
  };
  return <><button type="button" className="work-pages-scrim" aria-label="关闭页面总览" onClick={onClose}/>
    <aside className="work-pages-panel" aria-label="页面总览">
      <header><div><strong>页面</strong><span>{pages.length} 页</span></div>
        <button type="button" className="work-pages-close" aria-label="关闭页面总览" onClick={onClose}
          dangerouslySetInnerHTML={{__html:iconMarkup('close')}}/></header>
      <div className="work-pages-list">{pages.map((page,index)=><div key={page.id}
        className={`work-page-tile ${page.id===project.activeDraftID?'active':''} ${target===index?'drop-target':''}`}
        data-page-id={page.id} draggable onDragStart={event=>event.dataTransfer.setData('text/plain',page.id)}
        onDragOver={event=>{event.preventDefault();setTarget(index);}}
        onDragLeave={()=>setTarget(null)}
        onDrop={event=>{event.preventDefault();move(event.dataTransfer.getData('text/plain'),index);}}>
        <button type="button" className="work-page-select" aria-label={`打开第 ${index+1} 页`}
          onClick={()=>onAction('work-page-open',page.id)}>
          <PagePreview page={page} revision={project.updatedAt} loadAsset={loadAsset}/>
          <span>{index===0?'封面':`第 ${index+1} 页`}</span>
        </button>
        <div className="work-page-tile-tools">
          <button type="button" className="work-page-drag" aria-label={`拖动第 ${index+1} 页排序`}
            onPointerDown={event=>{if(event.pointerType==='mouse')return;
              touchDrag.current={id:page.id,pointerID:event.pointerId};
              event.currentTarget.setPointerCapture(event.pointerId);}}
            onPointerMove={touchMove} onPointerUp={touchEnd} onPointerCancel={()=>{touchDrag.current=null;setTarget(null);}}>⠿</button>
          <button type="button" className="work-page-more" aria-label={`第 ${index+1} 页操作`}
            aria-expanded={menu===page.id} onClick={()=>setMenu(menu===page.id?null:page.id)}>⋯</button>
        </div>
        {menu===page.id?<div className="work-page-menu">
          <button type="button" disabled={index===0} onClick={()=>{onAction('work-page-set-cover',page.id);setMenu(null);}}>设为封面</button>
          <button type="button" disabled={index===0} onClick={()=>{onAction('work-page-add-before',page.id);setMenu(null);}}>在此页前插入</button>
          <button type="button" onClick={()=>{onAction('work-page-add',page.id);setMenu(null);}}>在此页后插入</button>
          <button type="button" onClick={()=>{onAction('work-page-duplicate',page.id);setMenu(null);}}>复制此页</button>
          <button type="button" disabled={index===0} onClick={()=>{move(page.id,index-1);setMenu(null);}}>上移一页</button>
          <button type="button" disabled={index===pages.length-1} onClick={()=>{move(page.id,index+1);setMenu(null);}}>下移一页</button>
          <button type="button" disabled={pages.length===1} className="danger"
            onClick={()=>{onAction('work-page-delete',page.id);setMenu(null);}}>删除此页</button>
        </div>:null}
      </div>)}</div>
      <footer>{coverStylesOpen?<div className="work-cover-styles" aria-label="封面样式">
        <span>封面样式</span><div>{COVER_STYLES.map(style=><button type="button" key={style.name}
          aria-label={`${style.name}封面`} title={style.name} style={{background:style.color}}
          onClick={()=>{onAction('work-cover-style',pages[0].id,style);setCoverStylesOpen(false);}}>
          {style.pattern==='grid'?'▦':style.pattern==='dots'?'⠿':''}</button>)}</div>
      </div>:null}
      <button type="button" className="btn" onClick={()=>setCoverStylesOpen(!coverStylesOpen)}>
        更换封面样式</button><button type="button" className="btn primary" onClick={()=>onAction('work-page-add',project.activeDraftID)}>
        <span dangerouslySetInnerHTML={{__html:iconMarkup('plus')}}/>新增空白页</button></footer>
    </aside></>;
}
