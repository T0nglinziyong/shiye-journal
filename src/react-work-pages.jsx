import React,{useEffect,useRef,useState} from 'react';
import {DragDropProvider} from '@dnd-kit/react';
import {useSortable,isSortable} from '@dnd-kit/react/sortable';
import {PointerSensor,KeyboardSensor,PointerActivationConstraints,Feedback} from '@dnd-kit/dom';
import {workPages,workOverviewPages,workOverviewGroups,workDisplayMode,compatibleWorkPageTarget,
  spreadHasCrossPageContent,workLeafID,workLinkedPagePairs} from './work-pages.js';
import {renderSceneCanvas,decodeSceneImage} from './scene-renderer.js';
import {craftSceneHash} from './craft-fingerprint.js';
import {paperBackgroundCSS} from './paper-colors.js';
import {useBatchSelectionGesture} from './use-batch-selection-gesture.js';

function PageLeafImage({leaf,loadAsset,cache}){
  // Reordering updates the project timestamp but not the paper itself. Keep
  // its rendered thumbnail for the whole overview session and drag overlay.
  const page=leaf.page,key=page.id+':'+craftSceneHash(page);
  const [preview,setPreview]=useState(()=>cache.current.get(key)||'');
  useEffect(()=>{
    let alive=true;
    const cached=cache.current.get(key);
    if(cached){setPreview(cached);return()=>{alive=false;};}
    void (async()=>{
      try{
        const result=await renderSceneCanvas(page,{
          scale:180/Math.max(page.canvas.width,page.canvas.height),waitForFonts:false,
          loadMaterialImage:async(id,node)=>decodeSceneImage(await loadAsset(id,node))
        });
        if(alive){const image=result.canvas.toDataURL('image/webp',.76);
          cache.current.set(key,image);setPreview(image);}
      }catch{if(alive)setPreview('');}
    })();
    return ()=>{alive=false;};
  },[key,cache]);
  return <span className={`work-page-preview-leaf ${leaf.page.pageMode==='spread'?'spread':''} ${leaf.side==='right'?'right':''}`}
    style={{background:paperBackgroundCSS(page)}}>{preview?<img src={preview} alt=""/>:null}</span>;
}

function PagePreview({page,loadAsset,cache}){
  const width=page.leaves.reduce((sum,leaf)=>sum+leaf.page.canvas.width/
    (leaf.page.pageMode==='spread'?2:1),0);
  return <div className="work-page-preview" style={{aspectRatio:`${width}/${page.page.canvas.height}`}}>
    {page.leaves.map(leaf=><PageLeafImage key={leaf.id} leaf={leaf} loadAsset={loadAsset} cache={cache}/>)}
  </div>;
}

function PageTileView({page,project,loadAsset,cache,selecting,selected,linkedSide,
  tileRef,handleRef,dragging=false,onOpen,onSelect}){
  const label=page.page.title||page.page.name||(page.index===0?'封面':`第 ${page.index+1} 页`);
  return <div ref={tileRef} data-page-id={page.id}
    className={`work-page-tile ${linkedSide?'linked linked-'+linkedSide:''} ${page.leaves.some(leaf=>leaf.draftID===project.activeDraftID&&
      (leaf.side==='page'||leaf.side===(project.activeLeafSide||'left')))?'active':''} ${selected?'selected':''} ${dragging?'dragging':''}`}>
    <button ref={handleRef} type="button" className="work-page-select"
      aria-label={`${selecting?'选择':'打开'}${label}`}
      aria-pressed={selecting?selected:undefined}
      onClick={event=>selecting?onSelect(page.id,event):onOpen(page.id)}>
      <PagePreview page={page} loadAsset={loadAsset} cache={cache}/>
      {linkedSide?<span className="work-page-linked-badge" aria-label="与相邻页面相连">连页 {linkedSide==='left'?'1':'2'}/2</span>:null}
      <span className="work-page-label">{label}</span>
      {selecting?<span className="work-page-check" aria-hidden="true">{selected?'✓':''}</span>:null}
    </button>
  </div>;
}

function PageTile({page,index,project,loadAsset,cache,selecting,selected,onOpen,onSelect}){
  const sortable=useSortable({id:page.id,index,group:'work-pages',disabled:selecting,
    transition:{duration:180,easing:'cubic-bezier(.2,.75,.25,1)',idle:true}});
  return <PageTileView page={page} project={project} loadAsset={loadAsset} cache={cache}
    selecting={selecting} selected={selected} tileRef={sortable.ref} handleRef={sortable.handleRef}
    dragging={sortable.isDragSource} onOpen={onOpen} onSelect={onSelect}/>;
}

function LinkedPagePair({group,index,project,loadAsset,cache,selecting,selected,onOpen,onSelect}){
  const sortable=useSortable({id:group.id,index,group:'work-pages',disabled:selecting,
    transition:{duration:180,easing:'cubic-bezier(.2,.75,.25,1)',idle:true}});
  return <div ref={sortable.ref} className={`work-page-pair ${sortable.isDragSource?'dragging':''}`}
    data-page-pair={group.id}>
    {group.pages.map(page=><PageTileView key={page.id} page={page}
      project={project} loadAsset={loadAsset} cache={cache} selecting={selecting}
      selected={selected.includes(page.id)} linkedSide={page.side}
      onOpen={onOpen} onSelect={onSelect}/>)}
    {!selecting?<button ref={sortable.handleRef} type="button" className="work-page-pair-handle"
      aria-label="长按移动这组连页" title="长按移动这组连页">⠿</button>:null}
  </div>;
}

export function WorkPageOverview({project,projects=[],loadAsset,onAction,onClose}){
  const pages=workOverviewPages(project),groups=workOverviewGroups(project),
    [selecting,setSelecting]=useState(false),[selected,setSelected]=useState([]),
    [moreOpen,setMoreOpen]=useState(false),[moveOpen,setMoveOpen]=useState(false),
    [exportOpen,setExportOpen]=useState(false),
    [showOnlySelected,setShowOnlySelected]=useState(false);
  const skipClick=useRef(false),previewCache=useRef(new Map());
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
  const moveTargets=projects.filter(work=>!work.isDraftNotebook&&compatibleWorkPageTarget(project,work)&&
    workPages(work).length+picked.length<=100);
  const pickedLeaves=picked.flatMap(id=>pages.find(page=>page.id===id)?.leaves.map(leaf=>leaf.id)||[]);
  const incompleteCrossing=workPages(project).some(page=>page.pageMode==='spread'&&
    spreadHasCrossPageContent(page)&&
    pickedLeaves.includes(workLeafID(page,'left'))!==pickedLeaves.includes(workLeafID(page,'right')));
  const selectionBrush=useBatchSelectionGesture({enabled:selecting,ids:shownPages.map(page=>page.id),
    selected:new Set(selected),onChange:next=>setSelected(normalizeSelection(next)),selector:'[data-page-id]',scroll:'container'});
  const act=(action,id,value)=>{setMoreOpen(false);setMoveOpen(false);setExportOpen(false);return onAction(action,id,value);};
  const addAfter=pages.at(-1)?.id||project.activeDraftID;
  return <><button type="button" className="work-pages-scrim" aria-label="关闭总览" onClick={onClose}/>
    <aside className={`work-pages-panel ${selecting?'selecting':''}`} aria-label="总览">
      <header><button type="button" className="work-pages-close" aria-label="返回创作页面" onClick={onClose}>返回</button>
        <div><strong>总览</strong><span>{pages.length} 页</span></div>
        <div className="work-display-switch" role="group" aria-label="页面展示方式">
          <button type="button" aria-pressed={workDisplayMode(project)==='single'}
            onClick={()=>{setSelected([]);setShowOnlySelected(false);act('work-display-mode','single');}}>单页</button>
          <button type="button" aria-pressed={workDisplayMode(project)==='spread'}
            onClick={()=>{setSelected([]);setShowOnlySelected(false);act('work-display-mode','spread');}}>双页</button>
        </div>
        <button type="button" className="work-pages-select-toggle" aria-pressed={selecting}
          onClick={()=>{setSelecting(!selecting);setSelected([]);setShowOnlySelected(false);setMoreOpen(false);setMoveOpen(false);setExportOpen(false);}}>{selecting?'完成':'选择'}</button>
      </header>
      <DragDropProvider sensors={sensors} plugins={defaults=>[...defaults,Feedback.configure({dropAnimation:null})]}
        onDragStart={()=>{skipClick.current=true;}}
        onDragEnd={event=>{
          const source=event.operation.source;
          if(!event.canceled&&isSortable(source)&&source.initialIndex!==source.index)
            act('work-page-move-overview',source.id,source.index);
          setTimeout(()=>{skipClick.current=false;},0);
        }}>
          <div {...selectionBrush} className="work-pages-list">{shownGroups.map((group,index)=>
            group.linked?<LinkedPagePair key={group.id} group={group} index={index}
              project={project} loadAsset={loadAsset} cache={previewCache} selecting={selecting}
              selected={picked} onOpen={id=>{if(!skipClick.current)act('work-page-open',id);}}
              onSelect={id=>{if(!skipClick.current)selectPage(id);}}/>:
              <PageTile key={group.id} page={group.pages[0]} index={index} project={project}
                loadAsset={loadAsset} cache={previewCache} selecting={selecting}
                selected={picked.includes(group.id)}
                onOpen={id=>{if(!skipClick.current)act('work-page-open',id);}}
                onSelect={id=>{if(!skipClick.current)selectPage(id);}}/>)}
            {!selecting?<button type="button" className="work-page-add-tile" aria-label="新增页面"
              onClick={()=>act('work-page-add',addAfter)}>
              <span className="work-page-add-preview" aria-hidden="true">＋</span>
              <span className="work-page-label">新增页面</span>
            </button>:null}
          </div>
      </DragDropProvider>
      {selecting?<footer className="work-pages-selection-bar">
        {incompleteCrossing?<p className="work-pages-crossing-note">跨页素材所在的左右两页需要一起移动或删除</p>:null}
        <button type="button" onClick={()=>setSelected(pages.map(page=>page.id))}>全选页面</button>
        <button type="button" disabled={!picked.length} onClick={()=>{setSelected([]);setShowOnlySelected(false);}}>清空选择</button>
        <button type="button" disabled={!picked.length} onClick={()=>setShowOnlySelected(value=>!value)}>{showOnlySelected?'查看全部':'查看所选'}</button>
        <div className="work-pages-export-wrap"><button type="button" disabled={!picked.length}
          aria-expanded={exportOpen} onClick={()=>{setExportOpen(!exportOpen);setMoreOpen(false);setMoveOpen(false);}}>导出页面</button>
          {exportOpen?<div className="work-pages-batch-menu" role="menu">
            <button type="button" onClick={()=>act('work-page-export-selected',pickedLeaves,'pdf')}>PDF</button>
            <button type="button" onClick={()=>act('work-page-export-selected',pickedLeaves,'image')}>图像（ZIP）</button>
            <button type="button" onClick={()=>act('work-page-export-selected',pickedLeaves,'goodnotes')}>导入 Goodnotes（PDF）</button>
          </div>:null}</div>
        <div className="work-pages-more-wrap"><button type="button" aria-expanded={moreOpen||moveOpen}
          onClick={()=>{setMoreOpen(!moreOpen);setMoveOpen(false);setExportOpen(false);}}>更多操作</button>
          {moveOpen?<div className="work-pages-batch-menu work-pages-move-list" role="dialog" aria-label="移动页面到作品">
            <strong>移动到作品末尾</strong>
            {moveTargets.length?moveTargets.map(work=><button type="button" key={work.id}
              onClick={async()=>{await act('work-page-move-to-work',pickedLeaves,work.id);setSelected([]);setShowOnlySelected(false);}}>
              {work.title||'未命名手账'}</button>):<p>没有相同纸张尺寸的作品</p>}
            <button type="button" onClick={()=>setMoveOpen(false)}>返回</button>
          </div>:null}
          {moreOpen?<div className="work-pages-batch-menu">
            <button type="button" disabled={!picked.length||picked.length===pages.length||incompleteCrossing}
              onClick={()=>{setMoreOpen(false);setMoveOpen(true);}}>移至其他作品</button>
            <button type="button" disabled={!only} onClick={()=>act('work-page-add-before',only)}>在该页前插入</button>
            <button type="button" disabled={!only} onClick={()=>act('work-page-add',only)}>在该页后插入</button>
          </div>:null}</div>
        <button type="button" className="danger" disabled={!picked.length||picked.length===pages.length||incompleteCrossing}
          onClick={async()=>{await act('work-page-delete-selected',pickedLeaves);setSelected([]);setShowOnlySelected(false);}}>删除页面</button>
      </footer>:null}
    </aside></>;
}
