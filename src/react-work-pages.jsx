import React,{useEffect,useRef,useState} from 'react';
import {DndContext,DragOverlay,MouseSensor,TouchSensor,KeyboardSensor,closestCenter,useSensor,useSensors} from '@dnd-kit/core';
import {SortableContext,rectSortingStrategy,sortableKeyboardCoordinates,useSortable} from '@dnd-kit/sortable';
import {CSS} from '@dnd-kit/utilities';
import {workPages} from './work-pages.js';
import {renderSceneCanvas,decodeSceneImage} from './scene-renderer.js';
import {paperBackgroundCSS} from './paper-colors.js';

function PagePreview({page,revision,loadAsset}){
  const [preview,setPreview]=useState('');
  useEffect(()=>{
    let alive=true;
    void (async()=>{
      try{
        const result=await renderSceneCanvas(page,{
          scale:180/Math.max(page.canvas.width,page.canvas.height),waitForFonts:false,
          loadMaterialImage:async(id,node)=>decodeSceneImage(await loadAsset(id,node))
        });
        if(alive)setPreview(result.canvas.toDataURL('image/webp',.76));
      }catch{if(alive)setPreview('');}
    })();
    return ()=>{alive=false;};
  },[page.id,revision]);
  return <div className="work-page-preview" style={{aspectRatio:`${page.canvas.width}/${page.canvas.height}`,
    background:paperBackgroundCSS(page)}}>{preview?<img src={preview} alt=""/>:null}</div>;
}

function PageTile({page,index,project,loadAsset,selecting,selected,onOpen,onSelect}){
  const {attributes,listeners,setNodeRef,transform,transition,isDragging}=useSortable({id:page.id});
  const label=page.title||page.name||(index===0?'封面':`第 ${index+1} 页`);
  return <div ref={setNodeRef} data-page-id={page.id}
    className={`work-page-tile ${page.id===project.activeDraftID?'active':''} ${selected?'selected':''} ${isDragging?'dragging':''}`}
    style={{transform:CSS.Transform.toString(transform),transition}}>
    <button type="button" className="work-page-select" {...attributes} {...listeners}
      aria-label={`${selecting?'选择':'打开'}${label}`}
      aria-pressed={selecting?selected:undefined} onClick={()=>selecting?onSelect(page.id):onOpen(page.id)}>
      <PagePreview page={page} revision={project.updatedAt} loadAsset={loadAsset}/>
      <span className="work-page-label">{label}</span>
      {selecting?<span className="work-page-check" aria-hidden="true">{selected?'✓':''}</span>:null}
    </button>
  </div>;
}

export function WorkPageOverview({project,loadAsset,onAction,onClose}){
  const pages=workPages(project),[selecting,setSelecting]=useState(false),[selected,setSelected]=useState([]),
    [moreOpen,setMoreOpen]=useState(false),[dragging,setDragging]=useState(null);
  const skipClick=useRef(false);
  const sensors=useSensors(
    useSensor(MouseSensor,{activationConstraint:{distance:8}}),
    useSensor(TouchSensor,{activationConstraint:{delay:260,tolerance:8}}),
    useSensor(KeyboardSensor,{coordinateGetter:sortableKeyboardCoordinates})
  );
  const picked=selected.filter(id=>pages.some(page=>page.id===id));
  const only=picked.length===1?picked[0]:null;
  const toggle=id=>setSelected(current=>current.includes(id)?current.filter(value=>value!==id):[...current,id]);
  const act=(action,id,value)=>{setMoreOpen(false);return onAction(action,id,value);};
  const addAfter=pages.at(-1)?.id||project.activeDraftID;
  return <><button type="button" className="work-pages-scrim" aria-label="关闭总览" onClick={onClose}/>
    <aside className="work-pages-panel" aria-label="总览">
      <header><button type="button" className="work-pages-close" aria-label="返回创作页面" onClick={onClose}>⌄</button>
        <div><strong>总览</strong><span>{pages.length} 页</span></div>
        <button type="button" className="work-pages-select-toggle" aria-pressed={selecting}
          onClick={()=>{setSelecting(!selecting);setSelected([]);setMoreOpen(false);}}>{selecting?'完成':'选择'}</button>
      </header>
      <DndContext sensors={sensors} collisionDetection={closestCenter}
        onDragStart={event=>{skipClick.current=true;setDragging(event.active.id);}}
        onDragCancel={()=>{setDragging(null);setTimeout(()=>{skipClick.current=false;},0);}}
        onDragEnd={event=>{
          setDragging(null);
          const from=pages.findIndex(page=>page.id===event.active.id);
          const to=pages.findIndex(page=>page.id===event.over?.id);
          if(from>=0&&to>=0&&from!==to)act('work-page-move',event.active.id,to);
          setTimeout(()=>{skipClick.current=false;},0);
        }}>
        <SortableContext items={pages.map(page=>page.id)} strategy={rectSortingStrategy}>
          <div className="work-pages-list">{pages.map((page,index)=><PageTile key={page.id}
            page={page} index={index} project={project} loadAsset={loadAsset}
            selecting={selecting} selected={picked.includes(page.id)}
            onOpen={id=>{if(!skipClick.current)act('work-page-open',id);}}
            onSelect={id=>{if(!skipClick.current)toggle(id);}}/>)}
            {!selecting?<button type="button" className="work-page-add-tile" aria-label="新增页面"
              onClick={()=>act('work-page-add',addAfter)}>
              <span className="work-page-add-preview" aria-hidden="true">＋</span>
              <span className="work-page-label">新增页面</span>
            </button>:null}
          </div>
        </SortableContext>
        <DragOverlay>{dragging?<div className="work-page-drag-overlay">
          <PagePreview page={pages.find(page=>page.id===dragging)} revision={project.updatedAt} loadAsset={loadAsset}/>
        </div>:null}</DragOverlay>
      </DndContext>
      {selecting?<footer className="work-pages-selection-bar">
        <button type="button" onClick={()=>setSelected(pages.map(page=>page.id))}>全选页面</button>
        <button type="button" disabled={!picked.length} onClick={()=>setSelected([])}>清空选择</button>
        <button type="button" disabled={!picked.length} onClick={()=>act('work-page-export-selected',picked)}>导出所选</button>
        <button type="button" aria-expanded={moreOpen} onClick={()=>setMoreOpen(!moreOpen)}>更多操作</button>
        <button type="button" className="danger" disabled={!picked.length||picked.length===pages.length}
          onClick={async()=>{await act('work-page-delete-selected',picked);setSelected([]);}}>删除页面</button>
        {moreOpen?<div className="work-pages-batch-menu">
          <button type="button" disabled title="即将开放">移动页面</button>
          <button type="button" disabled={!only} onClick={()=>act('work-page-add-before',only)}>在该页前插入</button>
          <button type="button" disabled={!only} onClick={()=>act('work-page-add',only)}>在该页后插入</button>
        </div>:null}
      </footer>:null}
    </aside></>;
}
