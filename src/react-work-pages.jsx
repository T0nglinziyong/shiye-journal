import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {DragDropProvider,DragOverlay} from '@dnd-kit/react';
import {useSortable,isSortable} from '@dnd-kit/react/sortable';
import {PointerSensor,KeyboardSensor,PointerActivationConstraints,Feedback} from '@dnd-kit/dom';
import {workPages,workOverviewPages,workOverviewGroups,workDisplayMode,compatibleWorkPageTarget,
  workLeafEntries,workLinkedPagePairs} from './work-pages.js';
import {renderSceneCanvas,decodeSceneImage} from './scene-renderer.js';
import {craftSceneHash} from './craft-fingerprint.js';
import {paperBackgroundCSS} from './paper-colors.js';
import {useBatchSelectionGesture} from './use-batch-selection-gesture.js';
import {selectionMenuWidth,reserveSelectionMenuSpace,selectionSideGeometry} from './selection-side-panels.js';
import {iconMarkup} from './icons.js';
import './selection-menu.css';

function PagePreview({page,loadAsset,cache}){
  // Reordering updates the project timestamp but not the paper itself. Keep
  // its rendered thumbnail for the whole overview session and drag overlay.
  const scene=page.page,key=scene.id+':'+craftSceneHash(scene);
  const [preview,setPreview]=useState(()=>cache.current.get(key)||'');
  useEffect(()=>{
    let alive=true;
    const cached=cache.current.get(key);
    if(cached){setPreview(cached);return()=>{alive=false;};}
    void (async()=>{
      try{
        const result=await renderSceneCanvas(scene,{
          scale:Math.min(480,Math.round((innerWidth<700?188:288)*(devicePixelRatio||1)))/Math.max(scene.canvas.width,scene.canvas.height),waitForFonts:false,
          loadMaterialImage:async(id,node)=>decodeSceneImage(await loadAsset(id,node))
        });
        if(alive){const image=result.canvas.toDataURL('image/webp',.76);
          cache.current.set(key,image);setPreview(image);}
      }catch{if(alive)setPreview('');}
    })();
    return ()=>{alive=false;};
  },[key,cache]);
  return <div className="work-page-preview" style={{aspectRatio:`${scene.canvas.width}/${scene.canvas.height}`,
    '--paper-color':paperBackgroundCSS(scene)}}>{preview?<img src={preview} alt=""/>:null}</div>;
}

function PageTileView({page,project,loadAsset,cache,selecting,selected,linkedSide,
  tileRef,handleRef,dragging=false,dragOrigin=false,previewOnly=false,onOpen,onSelect}){
  const label=page.page.title||page.page.name||`第 ${page.index+1} 页`;
  return <div ref={tileRef} data-page-id={page.id}
    className={`work-page-tile ${linkedSide?'linked linked-'+linkedSide:''} ${page.leaves.some(leaf=>leaf.draftID===project.activeDraftID&&
      (leaf.side==='page'||leaf.side===(project.activeLeafSide||'left')))?'active':''} ${selected?'selected':''} ${dragging?'dragging':''} ${dragOrigin?'linked-drag-origin':''}`}>
    <button ref={handleRef} type="button" className="work-page-select"
      aria-label={`${selecting?'选择':'打开'}${label}`}
      aria-pressed={selecting?selected:undefined}
      onClick={event=>selecting?onSelect(page.id,event):onOpen(page.id)}>
      <PagePreview page={page} loadAsset={loadAsset} cache={cache}/>
      {linkedSide&&!previewOnly?<span className="work-page-linked-badge" aria-label="与相邻页面相连">{linkedSide==='left'?'1':'2'}/2</span>:null}
      {!previewOnly?<span className="work-page-label">{label}</span>:null}
      {selecting?<span className="work-page-check" aria-hidden="true">{selected?'✓':''}</span>:null}
    </button>
  </div>;
}

function PageTile({page,index,project,loadAsset,cache,selecting,selected,linkedSide,
  linkedDragOrigin,onOpen,onSelect}){
  const sortable=useSortable({id:page.id,index,group:'work-pages',disabled:selecting,
    transition:{duration:180,easing:'cubic-bezier(.2,.75,.25,1)',idle:true}});
  return <PageTileView page={page} project={project} loadAsset={loadAsset} cache={cache}
    selecting={selecting} selected={selected} linkedSide={linkedSide} tileRef={sortable.ref} handleRef={sortable.handleRef}
    dragging={sortable.isDragSource} dragOrigin={linkedDragOrigin} onOpen={onOpen} onSelect={onSelect}/>;
}

export function WorkPageOverview({project,projects=[],loadAsset,onAction,onClose,onBlank}){
  const pages=workOverviewPages(project),groups=workOverviewGroups(project),
    [selecting,setSelecting]=useState(false),[selected,setSelected]=useState([]),
    [moreOpen,setMoreOpen]=useState(false),[moveOpen,setMoveOpen]=useState(false),
    [exportOpen,setExportOpen]=useState(false),[menuLayout,setMenuLayout]=useState(null),
    [sideLayout,setSideLayout]=useState(null),[viewport,setViewport]=useState(0),
    [draggingPair,setDraggingPair]=useState(null),
    [showOnlySelected,setShowOnlySelected]=useState(false);
  const skipClick=useRef(false),previewCache=useRef(new Map()),moreAnchor=useRef(null),
    exportAnchor=useRef(null),menuRef=useRef(null),sideRef=useRef(null);
  const sensors=useRef([PointerSensor.configure({activationConstraints:event=>
    event.pointerType==='touch'?[new PointerActivationConstraints.Delay({value:220,tolerance:8})]:
      [new PointerActivationConstraints.Distance({value:6})]}),KeyboardSensor]).current;
  const linkedPairs=workLinkedPagePairs(project);
  const linkedByID=new Map(linkedPairs.flatMap(([left,right])=>[[left,[left,right]],[right,[left,right]]]));
  const normalizeSelection=values=>{
    const next=new Set(values);
    for(const id of values)for(const partner of linkedByID.get(id)||[])next.add(partner);
    return [...next];
  };
  const picked=selected.filter(id=>pages.some(page=>page.id===id));
  const only=picked.length===1?picked[0]:null;
  const selectPage=id=>setSelected(current=>{
    const pair=linkedByID.get(id)||[id];
    return current.includes(id)?current.filter(value=>!pair.includes(value)):
      normalizeSelection([...current,...pair]);
  });
  const shownPages=showOnlySelected?pages.filter(page=>picked.includes(page.id)):pages;
  const shownGroups=showOnlySelected?groups.filter(group=>group.pages.some(page=>picked.includes(page.id))):groups;
  const pickedLeaves=picked.flatMap(id=>pages.find(page=>page.id===id)?.leaves.map(leaf=>leaf.id)||[]);
  const moveTargets=projects.filter(work=>compatibleWorkPageTarget(project,work)&&
    workLeafEntries(work).length+pickedLeaves.length<=100);
  const incompleteCrossing=linkedPairs.some(([left,right])=>
    pickedLeaves.includes(left)!==pickedLeaves.includes(right));
  const selectionBrush=useBatchSelectionGesture({enabled:selecting,ids:shownPages.map(page=>page.id),
    selected:new Set(selected),onChange:next=>setSelected(normalizeSelection(next)),selector:'[data-page-id]',scroll:'container'});
  const act=(action,id,value)=>{setMoreOpen(false);setMoveOpen(false);setExportOpen(false);return onAction(action,id,value);};
  const menuActive=moreOpen||exportOpen,anchor=exportOpen?exportAnchor:moreAnchor;
  useEffect(()=>{
    if(!menuActive)return;
    const dismiss=event=>{
      if(anchor.current?.contains(event.target)||menuRef.current?.contains(event.target)||
        sideRef.current?.contains(event.target))return;
      setMoreOpen(false);setMoveOpen(false);setExportOpen(false);
    };
    const key=event=>{if(event.key==='Escape'){dismiss(event);anchor.current?.focus();}};
    const reposition=()=>setViewport(value=>value+1);
    document.addEventListener('pointerdown',dismiss,true);document.addEventListener('keydown',key);
    window.addEventListener('resize',reposition);window.addEventListener('scroll',reposition,true);
    return()=>{document.removeEventListener('pointerdown',dismiss,true);document.removeEventListener('keydown',key);
      window.removeEventListener('resize',reposition);window.removeEventListener('scroll',reposition,true);};
  },[menuActive,exportOpen]);
  useLayoutEffect(()=>{
    if(!menuActive||!anchor.current||!menuRef.current)return;
    const rect=anchor.current.getBoundingClientRect(),width=selectionMenuWidth(innerWidth),
      height=menuRef.current.getBoundingClientRect().height;
    const natural=Math.max(12,Math.min(rect.left,innerWidth-width-12));
    const left=reserveSelectionMenuSpace({left:natural,width,viewportWidth:innerWidth}).left;
    setMenuLayout({left:Math.round(left),top:Math.round(Math.max(12,rect.top-height-8)),width});
  },[menuActive,exportOpen,viewport]);
  useLayoutEffect(()=>{
    if(!moreOpen||!moveOpen||!menuRef.current||!sideRef.current)return;
    const rect=menuRef.current.getBoundingClientRect();
    const geometry=selectionSideGeometry({viewportWidth:innerWidth,viewportHeight:innerHeight,
      menu:{left:rect.left,right:rect.right,top:rect.top,width:rect.width,height:rect.height},
      panelHeight:sideRef.current.scrollHeight});
    setSideLayout({left:Math.round(geometry.panelLeft),top:Math.round(geometry.top),
      width:Math.round(geometry.panelWidth),maxHeight:Math.round(geometry.maxHeight)});
  },[moreOpen,moveOpen,menuLayout,viewport,moveTargets.length]);
  const addAfter=pages.at(-1)?.id||project.activeDraftID;
  return <><button type="button" className="work-pages-scrim" aria-label="关闭总览" onClick={onClose}/>
    <aside className={`work-pages-panel ${selecting?'selecting':''}`} aria-label="总览"
      data-page-mode={pages[0]?.page.pageMode}
      style={{'--reader-ratio':pages.length?pages[0].page.canvas.width/pages[0].page.canvas.height:1}}>
      <header><button type="button" className="work-pages-close" aria-label="返回创作页面" onClick={onClose}>返回</button>
        <div><strong>总览</strong><span>{pages.length} 页</span></div>
        <button type="button" className="work-pages-select-toggle" aria-pressed={selecting}
          onClick={()=>{setSelecting(!selecting);setSelected([]);setShowOnlySelected(false);setMoreOpen(false);setMoveOpen(false);setExportOpen(false);}}>{selecting?'完成':'选择'}</button>
      </header>
      <DragDropProvider sensors={sensors} plugins={defaults=>[...defaults,Feedback.configure({dropAnimation:null})]}
        onDragStart={event=>{
          skipClick.current=true;
          const source=event.operation.source,
            group=groups.find(item=>item.linked&&item.pages.some(page=>page.id===source?.id));
          const node=source?.element,rect=node?.getBoundingClientRect();
          setDraggingPair(group&&rect?{group,sourceID:source.id,width:rect.width,
            gap:parseFloat(getComputedStyle(node.parentElement).columnGap)||12}:null);
        }}
        onDragEnd={event=>{
          const source=event.operation.source;
          if(!event.canceled&&isSortable(source)&&source.initialIndex!==source.index){
            const fromGroup=shownGroups.find(group=>group.pages.some(page=>page.id===source.id));
            const targetPage=shownPages[Math.max(0,Math.min(shownPages.length-1,source.index))];
            const targetGroup=shownGroups.find(group=>group.pages.some(page=>page.id===targetPage?.id));
            const targetIndex=shownGroups.indexOf(targetGroup);
            if(fromGroup&&targetGroup&&fromGroup!==targetGroup)
              act('work-page-move-overview',fromGroup.id,targetIndex);
          }
          setDraggingPair(null);setTimeout(()=>{skipClick.current=false;},0);
        }}>
          <div {...selectionBrush} className="work-pages-list"
            onClick={e=>{if(!selecting&&!skipClick.current&&e.target===e.currentTarget)onBlank?.();}}>{shownPages.map((page,index)=>
              <PageTile key={page.id} page={page} index={index} project={project}
                loadAsset={loadAsset} cache={previewCache} selecting={selecting}
                selected={picked.includes(page.id)} linkedSide={linkedByID.has(page.id)?
                  linkedByID.get(page.id)[0]===page.id?'left':'right':null}
                linkedDragOrigin={!!draggingPair?.group.pages.some(item=>item.id===page.id)}
                onOpen={id=>{if(!skipClick.current)act('work-page-open',id);}}
                onSelect={id=>{if(!skipClick.current)selectPage(id);}}/>)}
            {!selecting?<button type="button" className="work-page-add-tile" aria-label="新增页面"
              onClick={()=>act('work-page-add',addAfter)}>
              <span className="work-page-add-preview" aria-hidden="true">＋</span>
              <span className="work-page-label">新增页面</span>
            </button>:null}
          </div>
          <DragOverlay className="work-page-linked-overlay" dropAnimation={null}
            disabled={!draggingPair}>
            {draggingPair?<div className="work-page-linked-overlay-pages" style={{
              '--linked-width':`${draggingPair.width}px`,
              '--linked-gap':`${draggingPair.gap}px`,
              marginLeft:draggingPair.group.pages[1].id===draggingPair.sourceID?
                `calc(-1 * (${draggingPair.width}px + ${draggingPair.gap}px))`:0}}>
              {draggingPair.group.pages.map(page=><PageTileView key={page.id} page={page}
                project={project} loadAsset={loadAsset} cache={previewCache}
                linkedSide={linkedByID.get(page.id)?.[0]===page.id?'left':'right'}
                selecting={false} selected={false} previewOnly
                onOpen={()=>{}} onSelect={()=>{}}/>)}</div>:null}
          </DragOverlay>
      </DragDropProvider>
      {selecting?<footer className="swift-tray manage library-management-tray work-pages-selection-bar">
        <strong>本次选中 {picked.length} 页</strong>
        {incompleteCrossing?<p className="work-pages-crossing-note">跨页素材所在的左右两页需要一起移动或删除</p>:null}
        <button type="button" className="btn" onClick={()=>setSelected(pages.map(page=>page.id))}>全选页面</button>
        <button type="button" className="btn" disabled={!picked.length} onClick={()=>{setSelected([]);setShowOnlySelected(false);}}>清空选择</button>
        <button type="button" className="btn" disabled={!picked.length} onClick={()=>setShowOnlySelected(value=>!value)}>{showOnlySelected?'查看全部':'查看所选'}</button>
        <button type="button" className="btn" ref={exportAnchor} disabled={!picked.length}
          aria-expanded={exportOpen} onClick={()=>{setExportOpen(!exportOpen);setMoreOpen(false);setMoveOpen(false);}}>导出页面</button>
        <button type="button" className="btn" ref={moreAnchor} aria-expanded={moreOpen}
          onClick={()=>{setMoreOpen(!moreOpen);setMoveOpen(false);setExportOpen(false);}}>更多操作</button>
        <button type="button" className="btn danger" disabled={!picked.length||picked.length===pages.length||incompleteCrossing}
          onClick={async()=>{await act('work-page-delete-selected',pickedLeaves);setSelected([]);setShowOnlySelected(false);}}>
          <span aria-hidden="true" dangerouslySetInnerHTML={{__html:iconMarkup('trash')}}/>删除页面</button>
      </footer>:null}
    </aside>
    {menuActive?createPortal(<>
      <section ref={menuRef} className={`swift-popover swift-menu selection-more-menu ${moveOpen?'selection-side-open':''}`}
        role="menu" aria-label={exportOpen?'导出页面':'更多操作'} style={{position:'fixed',
          left:menuLayout?.left??-1000,top:menuLayout?.top??-1000,
          width:menuLayout?.width??selectionMenuWidth(innerWidth)}}>
        <h3>{exportOpen?'导出页面':'更多操作'}</h3><div className="popover-content">
          {exportOpen?<>
            <button type="button" onClick={()=>act('work-page-export-selected',pickedLeaves,'pdf')}><span className="selection-action-label">PDF</span></button>
            <button type="button" onClick={()=>act('work-page-export-selected',pickedLeaves,'image')}><span className="selection-action-label">图像（ZIP）</span></button>
            <button type="button" onClick={()=>act('work-page-export-selected',pickedLeaves,'goodnotes')}><span className="selection-action-label">Goodnotes（ZIP）</span></button>
            <button type="button" onClick={()=>act('work-page-export-selected',pickedLeaves,'pptx')}><span className="selection-action-label">PowerPoint（PPTX）</span></button>
          </>:<>
            <button type="button" data-expanded-submenu="" aria-expanded={moveOpen}
              disabled={!picked.length||picked.length===pages.length||incompleteCrossing}
              onClick={()=>setMoveOpen(value=>!value)}><span className="selection-action-label">移至其他作品</span><span className="selection-action-chevron"> ›</span></button>
            <button type="button" disabled={!only} onClick={()=>act('work-page-add-before',only)}><span className="selection-action-label">在该页前插入</span></button>
            <button type="button" disabled={!only} onClick={()=>act('work-page-add',only)}><span className="selection-action-label">在该页后插入</span></button>
          </>}
        </div>
      </section>
      {moveOpen?createPortal(<section ref={sideRef} className="selection-submenu selection-side-panel"
        role="menu" aria-label="移至其他作品" style={{left:sideLayout?.left??-1000,
          top:sideLayout?.top??-1000,width:sideLayout?.width??180,
          maxHeight:sideLayout?.maxHeight??360}}>
        <div className="selection-side-heading">移至其他作品</div>
        <div className="selection-side-list">{moveTargets.length?moveTargets.map(work=><button type="button" key={work.id}
          onClick={async()=>{await act('work-page-move-to-work',pickedLeaves,work.id);setSelected([]);setShowOnlySelected(false);}}>
          {work.title||'未命名手账'}</button>):<p>没有相同纸张尺寸的作品</p>}</div>
      </section>,document.querySelector('.journal-reader')||document.body):null}
    </>,document.querySelector('.journal-reader')||document.body):null}</>;
}
