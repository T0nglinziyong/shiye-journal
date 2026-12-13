import {confirmedImprint} from './creation-material.js';
import {journalSelectableFonts} from './journal-font-catalog.js';
import {journalFontPresets} from './journal-fonts.js';
import {PaintEffectsPanel} from './react-text-effects.jsx';
import {NewLetteringForm} from './react-editor-lettering.jsx';
import {materialPreviewKey} from './material-paint.js';
import React,{useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {materialKinds} from './material-taxonomy.js';
import {createPortal} from 'react-dom';
import {popupPlacement} from './popover-placement.js';
import {commonShapes,advancedShapes,configureShape,shapeThumbnailSVG} from './editor-tools-model.js';
import {primitive} from './domain.js';
import {iconMarkup} from './icons.js';
import {adjacentFontSize} from './canvas-control-behavior.js';
import {mountPieceThumbnail} from './material-piece-thumbnail.js';
import {sceneLayerEntries} from './scene-v2.js';
import {TapeAssetImage} from './tape-asset-image.jsx';
import {materialSizeLabel} from './material-size-label.js';
import {materialOnVisiblePage,standbyMaterialRows} from './material-standby.js';
import {searchAssets} from './asset-query.js';
import {paperColorFor} from './paper-colors.js';
import {DragDropProvider} from '@dnd-kit/react';
import {useSortable,isSortable} from '@dnd-kit/react/sortable';
import {PointerSensor,KeyboardSensor,PointerActivationConstraints,Feedback} from '@dnd-kit/dom';

const toolIcons={select:'cursor',pen:'pen',eraser:'eraser',highlighter:'marker',lasso:'lasso',text:'text',shape:'shape',material:'material',tape:'tape',layers:'layers',paper:'paper'};
const labels={select:'选择',pen:'笔',eraser:'橡皮擦',highlighter:'荧光笔',lasso:'套索选择',tape:'胶带',text:'文字',shape:'图形',material:'素材',layers:'图层',paper:'画布背景'};
const shapeLabels=new Map([...commonShapes,...advancedShapes]);
const shapeLabel=kind=>kind==='vector'?'自定义图形':shapeLabels.get(kind==='rect'?'rectangle':kind)||'图形';
const palette=['#171717','#555555','#989898','#ffffff','#e33b45','#fb8795','#ff9c21','#e8d432','#159b73','#57bd4b','#167ad9','#264d9c','#853aaf','#955969'];
const slotDefaults={pen:{width:[.3,.5,1],color:['#171717','#2b5245','#167ad9']},highlighter:{width:[1,2,4],color:['#fb8795','#f5cf45','#57bd4b']},eraser:{width:[2,4,8]}};

function ReactPopover({anchor,title,className='',width=360,height=440,picker=false,onClose,children}){
  const [position,setPosition]=useState(null);
  useLayoutEffect(()=>{
    let retry=0,attempts=0;
    const place=()=>{
      // The editor can refresh its tool buttons while the menu is opening.
      // Reanchor to the corresponding live control instead of dropping it.
      const live=anchor?.isConnected?anchor:
        anchor?.dataset.val?document.querySelector(`.swift-editor-toolbar [data-val="${anchor.dataset.val}"]`):
        anchor?.dataset.popoverAnchor?document.querySelector(`.swift-editor-toolbar [data-popover-anchor="${anchor.dataset.popoverAnchor}"]`):null;
      if(!live){
        if(++attempts<10)retry=requestAnimationFrame(place);
        else onClose();
        return;
      }
      attempts=0;
      const next=popupPlacement({anchor:live.getBoundingClientRect(),
        viewportWidth:innerWidth,viewportHeight:innerHeight,
        popupWidth:width,popupHeight:height,picker});
      setPosition(previous=>previous&&Object.keys(next).every(key=>previous[key]===next[key])?previous:next);
    };
    place();
    addEventListener('resize',place);
    addEventListener('scroll',place,true);
    return ()=>{cancelAnimationFrame(retry);removeEventListener('resize',place);removeEventListener('scroll',place,true);};
  },[anchor,width,height,picker,onClose]);
  useEffect(()=>{
    const key=event=>{if(event.key==='Escape'){event.preventDefault();onClose();}};
    let closing=false;
    const outside=event=>{
      if(!event.target.closest?.('.swift-popover,.swift-editor-toolbar,.swift-editor-head')&&
        !anchor?.contains(event.target)){
        if(className.includes('swift-layer-popover')&&event.target.closest?.('.page-wrap')){
          // Dismissing the layer tree must not turn the same tap into a blank
          // canvas selection event and lose the layer chosen in the tree.
          // The page-wrap also includes the gray margin around the paper;
          // its pan/tap handler receives releases there too.
          event.preventDefault();event.stopImmediatePropagation();
          if(closing)return;
          closing=true;
          const pointerID=event.pointerId;
          const firstTouch=event.changedTouches?.[0];
          const dismissPoint={x:firstTouch?.clientX??event.clientX,y:firstTouch?.clientY??event.clientY};
          window.dispatchEvent(new CustomEvent('shiye:layer-popover-dismiss',{
            detail:dismissPoint}));
          let touchID=firstTouch?.identifier;
          let timer;
          const finish=()=>{clearTimeout(timer);
            removeEventListener('pointerup',swallow,true);
            removeEventListener('pointercancel',swallow,true);
            removeEventListener('pointerdown',nextGesture,true);
            removeEventListener('touchstart',swallowTouch,true);
            removeEventListener('touchend',swallowTouch,true);
            removeEventListener('touchcancel',swallowTouch,true);
            removeEventListener('click',swallowClick,true);};
          const nextGesture=next=>{if(pointerID!==undefined&&next.pointerId!==pointerID)finish();};
          const swallow=next=>{if(next.pointerId!==pointerID)return;
            next.preventDefault();next.stopImmediatePropagation();
            if(next.type==='pointercancel')finish();};
          const swallowTouch=next=>{
            const touch=[...next.changedTouches].find(item=>touchID===undefined||item.identifier===touchID);
            if(!touch)return;
            touchID=touch.identifier;
            next.preventDefault();next.stopImmediatePropagation();
          };
          const swallowClick=next=>{
            // A touch may never synthesize a click. Do not consume a later
            // toolbar click just because the layer dismissal left this guard.
            const sameTap=Math.hypot(next.clientX-dismissPoint.x,next.clientY-dismissPoint.y)<24;
            if(sameTap){next.preventDefault();next.stopImmediatePropagation();}
            finish();
          };
          addEventListener('pointerup',swallow,true);
          addEventListener('pointercancel',swallow,true);
          addEventListener('pointerdown',nextGesture,true);
          addEventListener('touchstart',swallowTouch,{capture:true,passive:false});
          addEventListener('touchend',swallowTouch,{capture:true,passive:false});
          addEventListener('touchcancel',swallowTouch,{capture:true,passive:false});
          addEventListener('click',swallowClick,true);
          timer=setTimeout(finish,700);
        }
        onClose();
      }
    };
    addEventListener('keydown',key);addEventListener('pointerdown',outside,true);
    addEventListener('touchstart',outside,{capture:true,passive:false});
    return ()=>{removeEventListener('keydown',key);removeEventListener('pointerdown',outside,true);
      removeEventListener('touchstart',outside,true);};
  },[anchor,onClose,className]);
  return createPortal(<div className={`swift-popover ${className}`} role={className.includes('swift-menu')?'menu':'dialog'} aria-label={title}
    style={position?{left:position.left,top:position.top,width:position.width,maxHeight:position.maxHeight}:
      {visibility:'hidden',left:0,top:0,width}}>
    <h3>{title}</h3><div className="popover-content">{children}</div>
  </div>,document.body);
}

function ShapePicker({draft,onPick}){
  const [tab,setTab]=useState('common');
  const picked=useRef(false);
  const choices=tab==='used'?(draft.layers||[]).filter(node=>node.type==='shape'&&!node.hidden)
    .map(node=>[node.id,shapeLabel(node.kind),node]):
    tab==='advanced'?advancedShapes:commonShapes;
  return <><div className="swift-segments">
    {[['used','已使用图形'],['common','基础图形'],['advanced','高级图形']].map(([id,label])=><button key={id}
      className={tab===id?'selected':''} onClick={()=>setTab(id)}>{label}</button>)}
  </div><div className="canvas-picker-grid">{choices.length?choices.map(([id,label,copy])=>{
    const sample=copy||configureShape(primitive(id,draft),id);
    const image='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(shapeThumbnailSVG(sample));
    return <button key={id} type="button" data-shape-kind={copy?'used':id}
      onClick={event=>{event.stopPropagation();if(picked.current)return;
        picked.current=true;onPick(copy||id);}}>
      <img src={image} alt=""/><span>{label}</span></button>;
  }):<p>这一页还没有图形。</p>}</div></>;
}

export function MaterialPieceImage({asset,item,source}){
  const card=useRef(null),piece=!!item&&(!!item.cropRect||!!item.materialMask||!!item.vectorMask||
    !!item.tapeStrip||!!item.splitParentId||
    !!(item.sourceBlobId&&item.sourceBlobId!==asset?.blobId)||
    !!(item.sourceStaticPath&&item.sourceStaticPath!==asset?.staticPath));
  const sourceID=item?.sourceBlobId||asset?.blobId;
  const src=item?.sourceBlobId?(source(item.sourceBlobId)||item.sourceStaticPath):item?.sourceStaticPath||(sourceID&&source(sourceID))||asset?.staticPath;
  const geometry=piece?materialPreviewKey(item):'';
  useEffect(()=>{
    if(!card.current||!src||!piece)return;
    return mountPieceThumbnail(card.current,item);
  },[src,item?.id,geometry,piece]);
  return <div ref={card} className="material-piece-image" data-piece-id={item?.id}>
    {src?(piece?<img src={src} data-asset-image-id={asset?.id} loading="lazy" decoding="async" alt="" style={{visibility:'hidden'}}/>:
      <TapeAssetImage asset={asset} src={src} viewMode={!item&&asset.kind==='tape'?'flat':asset.kind==='seal'&&!item?'imprint':undefined} alt=""/>):<span>无预览</span>}
  </div>;
}

function MaterialPicker({draft,materials,series,source,onPick,visibleSide}){
  const [tab,setTab]=useState(draft.items.some(item=>!item.isParked&&materialOnVisiblePage(draft,item,visibleSide))?'used':'all');
  const [query,setQuery]=useState(''),[group,setGroup]=useState('all');
  const [kind,setKind]=useState('all'),[shown,setShown]=useState(40);
  const byID=useMemo(()=>new Map(materials.map(asset=>[asset.id,asset])),[materials]);
  const ranked=useMemo(()=>new Map(searchAssets(materials,query,{series})
    .map((asset,index)=>[asset.id,index])),[materials,query,series]);
  const matches=asset=>!!asset&&
    (group==='all'||(group==='none'?!asset.seriesID:asset.seriesID===group))&&
    (kind==='all'||asset.kind===kind)&&
    (!query||ranked.has(asset.id));
  const rows=useMemo(()=>{
    let list;
    if(tab==='standby')list=standbyMaterialRows(draft,materials,visibleSide)
      .filter(row=>matches(row.asset));
    else if(tab==='used')list=draft.items.filter(item=>!item.isParked&&materialOnVisiblePage(draft,item,visibleSide))
      .map(item=>({asset:byID.get(item.assetID),item})).filter(row=>matches(row.asset));
    else list=materials.filter(asset=>!asset.isProjectInternal&&matches(asset))
      .map(asset=>({asset}));
    if(query)list.sort((a,b)=>ranked.get(a.asset.id)-ranked.get(b.asset.id));
    else if(tab==='all')list.sort((a,b)=>Date.parse(b.asset.createdAt||0)-Date.parse(a.asset.createdAt||0));
    return list;
  },[tab,draft.items,materials,byID,group,kind,query,ranked,visibleSide]);
  useEffect(()=>setShown(40),[tab,query,group,kind]);
  return <><div className="swift-segments">
    {[['used','本页使用'],['standby','本页备选'],['all','所有素材']].map(([id,label])=><button
      key={id} type="button" className={tab===id?'selected':''} onClick={()=>setTab(id)}>{label}</button>)}
  </div><input className="canvas-material-search" type="search" value={query}
    onChange={event=>setQuery(event.target.value)} placeholder="搜索素材" aria-label="搜索可用素材"/>
    <div className="canvas-material-filters">
    <select aria-label="选择系列" value={group} onChange={event=>setGroup(event.target.value)}>
      <option value="all">全部系列</option><option value="none">系列外</option>
      {series.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}
    </select><select aria-label="过滤素材类型" value={kind} onChange={event=>setKind(event.target.value)}>
      {[['all','全部类型'],...materialKinds].map(([id,label])=><option key={id} value={id}>{label}</option>)}
    </select></div>
    <div className="canvas-picker-grid" onScroll={event=>{
      const node=event.currentTarget;
      if(node.scrollHeight-node.scrollTop-node.clientHeight<150)setShown(count=>Math.min(rows.length,count+40));
    }}>{rows.slice(0,shown).map(({asset,item})=>{
      const stamp=asset.kind==='seal'&&(!item||item.imprintPlacement);
      const imprint=stamp&&!item&&confirmedImprint(asset);
      return <button type="button" key={item?.id||asset.id} data-material-id={asset.id}
        data-imprint-id={stamp?asset.id:undefined} data-picker-item={item?.id}
        onClick={()=>onPick(asset.id,item?.id)}>
        {imprint?<span className="material-piece-image"><img src={source(imprint.blobId)}
          alt=""/></span>:<MaterialPieceImage asset={asset} item={item} source={source}/>}
        <span>{asset.title}
          {item?.splitParentId?' · 裁片 '+((item.splitPartIndex??0)+1):''}
          {materialSizeLabel(asset,item)?<small className="picker-material-size">{materialSizeLabel(asset,item)}</small>:null}</span></button>;
    })}
    </div>{!rows.length?<p>没有符合条件的素材</p>:rows.length>shown?<small>下滑继续显示 · 共 {rows.length} 件</small>:null}</>;
}

function TapePicker({materials,series,source,onPick}){
  const [query,setQuery]=useState(''),[shown,setShown]=useState(40);
  const rows=useMemo(()=>{const list=searchAssets(materials.filter(asset=>asset.kind==='tape'&&
    !asset.isProjectInternal),query,{series});
    if(!query)list.sort((a,b)=>Date.parse(b.createdAt||0)-Date.parse(a.createdAt||0));
    return list;},[materials,query,series]);
  useEffect(()=>setShown(40),[query]);
  return <><input className="canvas-material-search" type="search" value={query}
    onChange={event=>setQuery(event.target.value)} placeholder="搜索胶带" aria-label="搜索胶带"/>
    <div className="canvas-picker-grid" onScroll={event=>{
      const node=event.currentTarget;
      if(node.scrollHeight-node.scrollTop-node.clientHeight<150)
        setShown(count=>Math.min(rows.length,count+40));
    }}>{rows.slice(0,shown).map(asset=><button type="button" key={asset.id}
      data-tape-id={asset.id} onClick={()=>onPick(asset.id)}>
      <MaterialPieceImage asset={asset} source={source}/><span>{asset.title}
        {materialSizeLabel(asset)?<small className="picker-material-size">{materialSizeLabel(asset)}</small>:null}</span>
    </button>)}</div>
    {!rows.length?<p>没有符合条件的胶带</p>:rows.length>shown?<small>下滑继续显示 · 共 {rows.length} 件</small>:null}
  </>;
}

function SortableLayerBranch({id,index,group,locked,children}){
  const sortable=useSortable({id,index,group,type:'scene-layer',accept:'scene-layer',
    disabled:{draggable:locked},transition:{duration:170,easing:'cubic-bezier(.2,.75,.25,1)',idle:true}});
  return <div ref={sortable.ref} className={`scene-layer-branch ${sortable.isDragSource?'dragging':''} ${sortable.isDropTarget?'drop-target':''}`}>
    {children(sortable.handleRef)}
  </div>;
}

function LayerTree({draft,state,materials,onAction,collapsed,setCollapsed}){
  const [multi,setMulti]=useState(false);
  const dragSensors=useRef([PointerSensor.configure({activationConstraints:event=>
    event.pointerType==='touch'?[new PointerActivationConstraints.Delay({value:170,tolerance:8})]:
      [new PointerActivationConstraints.Distance({value:5})]}),KeyboardSensor]).current;
  const touchTimes=useRef(new WeakMap());
  const touchActivate=(event,action)=>{
    if(event.pointerType!=='touch')return;
    event.preventDefault();touchTimes.current.set(event.currentTarget,Date.now());action(event);
  };
  const clickActivate=(event,action)=>{
    if(Date.now()-(touchTimes.current.get(event.currentTarget)||0)<1000)return;
    action(event);
  };
  const names=useMemo(()=>new Map(materials.map(asset=>[asset.id,asset.title])),[materials]);
  const selected=new Set([...(state.multiSelected||[]),state.selected].filter(Boolean));
  const countInk=nodes=>(nodes||[]).reduce((count,node)=>count+(node.type==='ink'?1:0)+
    (node.type==='group'?countInk(node.children):0),0);
  const listed=node=>!node.isParked&&
    (node.type!=='group'||(node.children||[]).some(listed));
  const listedLayers=draft.layers.filter(listed);
  const inkCount=countInk(listedLayers);
  // Non-material offcuts still need a recovery entry; material offcuts live in
  // the standby tab of the material picker, outside the editable layer tree.
  const parkedOther=sceneLayerEntries(draft,{hidden:true,ink:true})
    .filter(entry=>entry.value.isParked&&entry.kind!=='material');
  const label=node=>node.type==='group'?node.name||'未命名组合':
    node.type==='material'?names.get(node.assetID)||'素材':node.type==='text'?node.content?.slice(0,27)||'文字':
    node.type==='ink'?'手写笔迹':shapeLabel(node.kind);
  const ordered=nodes=>[...(nodes||[])].filter(listed).sort((a,b)=>(b.zIndex??0)-(a.zIndex??0));
  const groupNodes=group=>group==='root'?listedLayers:
    sceneLayerEntries(draft,{hidden:true,ink:true}).find(entry=>entry.value.id===group)?.value.children||[];
  const visit=(nodes,level=1,group='root')=>ordered(nodes).map((node,index)=>{
    const locked=!!(node.locked||node.isLocked);
    const hidden=!!(node.hidden||node.isHidden||node.isParked);
    const open=node.type==='group'&&!collapsed.has(node.id);
    const toggle=()=>setCollapsed(previous=>{
      const next=new Set(previous);
      if(next.has(node.id))next.delete(node.id);
      else next.add(node.id);
      return next;
    });
    const operate=operation=>onAction('fabric-layer-operation',{id:node.id,operation});
    const glyph=node.type==='group'?'▧':node.type==='material'?'▱':node.type==='text'?'Aa':node.type==='ink'?'✎':'◇';
    return <SortableLayerBranch key={node.id} id={node.id} index={index} group={group} locked={locked}>{handleRef=><>
      <div className={`canvas-layer-row scene-layer-node ${selected.has(node.id)?'selected':''}`}
        data-scene-node={node.id} role="treeitem" aria-level={level}
        aria-expanded={node.type==='group'?open:undefined}>
        <button className="scene-layer-expand" type="button" disabled={node.type!=='group'}
          aria-label={open?'折叠组合':'展开组合'} aria-expanded={node.type==='group'?open:undefined}
          onPointerUp={event=>touchActivate(event,toggle)}
          onClick={event=>clickActivate(event,toggle)}>{node.type==='group'?(open?'▾':'▸'):''}</button>
        <button className="scene-layer-pick" data-layer-pick type="button" aria-current={selected.has(node.id)}
          onPointerUp={event=>touchActivate(event,()=>onAction('fabric-layer-select',{id:node.id,add:multi}))}
          onClick={event=>clickActivate(event,()=>onAction('fabric-layer-select',{id:node.id,add:multi||event.shiftKey||event.ctrlKey||event.metaKey}))}>
          <span className="scene-layer-symbol">{glyph}</span><span>{label(node)}</span></button>
        <button className="scene-layer-small" type="button" aria-label={locked?'解锁':'锁定'}
          onClick={()=>operate('lock')} dangerouslySetInnerHTML={{__html:iconMarkup(locked?'lock':'unlock')}}/>
        <button className="scene-layer-small" type="button" aria-label={hidden?'显示':'隐藏'}
          disabled={locked} onClick={()=>operate('visibility')}
          dangerouslySetInnerHTML={{__html:iconMarkup(hidden?'eyeOff':'eye')}}/>
        <button ref={handleRef} className="scene-layer-grip" type="button" aria-label={`拖动图层 ${label(node)}`}
          disabled={locked}><span aria-hidden="true" className="scene-layer-grip-mark"/></button>
      </div>{node.type==='group'&&open?<div className="scene-layer-children" role="group">{visit(node.children||[],level+1,node.id)}</div>:null}
    </>}</SortableLayerBranch>;
  });
  return <div className="swift-layer-popover scene-layer-tree-popover">
    <div className="scene-layer-tree-toolbar">
      <button type="button" className="btn mini" aria-pressed={multi}
        onPointerUp={event=>touchActivate(event,()=>setMulti(value=>!value))}
        onClick={event=>clickActivate(event,()=>setMulti(value=>!value))}>{multi?'✓ 多选中':'多选'}</button>
      <button type="button" className="btn mini" disabled={selected.size<2}
        onPointerUp={event=>touchActivate(event,()=>onAction('fabric-group-selection'))}
        onClick={event=>clickActivate(event,()=>onAction('fabric-group-selection'))}>组合所选</button>
      <button type="button" className="btn mini" disabled={!listedLayers.some(node=>node.type==='group')}
        onPointerUp={event=>touchActivate(event,()=>onAction('fabric-ungroup-selection'))}
        onClick={event=>clickActivate(event,()=>onAction('fabric-ungroup-selection'))}>取消组合</button>
    </div><DragDropProvider sensors={dragSensors} plugins={defaults=>[...defaults,Feedback.configure({dropAnimation:null})]} onDragEnd={event=>{
      if(event.canceled||!isSortable(event.operation.source))return;
      const {source}=event.operation;
      if(source.initialGroup===source.group&&source.initialIndex===source.index)return;
      const siblings=ordered(groupNodes(source.group)).filter(item=>item.id!==source.id);
      const destination=Math.max(0,Math.min(source.index,siblings.length));
      const target=siblings[destination]||siblings.at(-1);
      if(target)onAction('fabric-layer-operation',{id:source.id,operation:'move',targetID:target.id,
        relation:destination>=siblings.length?'after':'before'});
      else if(source.group!=='root')onAction('fabric-layer-operation',{id:source.id,operation:'move',
        targetID:source.group,relation:'inside'});
    }}><div className="canvas-layer-list scene-layer-tree" role="tree" aria-label="可编辑场景递归图层树">
      {visit(listedLayers)}</div></DragDropProvider>{parkedOther.length?<div className="scene-layer-parked" aria-label="备选非素材对象">
      <strong>备选对象 · {parkedOther.length} 件</strong>
      {parkedOther.map(entry=><button key={entry.value.id} type="button"
        data-parked-piece-id={entry.value.id}
        onClick={()=>onAction('fabric-unpark',entry.value.id)}>
        放回 {label(entry.value)}</button>)}
    </div>:null}<p className="scene-layer-tree-status" role="status">
        {listedLayers.length} 个顶层图层 · 拖动把手改变层级
        {inkCount?` · 笔迹 ${inkCount} 笔（可在此选择）`:''}</p>
  </div>;
}

function FontSizeInput({value,onCommit}){
  const [input,setInput]=useState(String(Math.round(value||40)));
  useEffect(()=>setInput(String(Math.round(value||40))),[value]);
  const commit=raw=>{
    const number=Number(raw);
    if(raw.trim()&&Number.isFinite(number)&&number>=5&&number<=400)onCommit(number);
    else setInput(String(Math.round(value||40)));
  };
  return <input type="number" aria-label="字号" min="5" max="400" step="1" value={input}
    onChange={event=>setInput(event.target.value)} onBlur={event=>commit(event.currentTarget.value)}
    onKeyDown={event=>{if(event.key==='Enter')event.currentTarget.blur();}}/>;
}

export function FabricEditorToolbar({state,draft,materials,source,selected,visibleSide,onInspectorChange,onAction}){
  const [menu,setMenu]=useState(null);
  const [collapsedLayers,setCollapsedLayers]=useState(()=>new Set());
  const close=useCallback(()=>setMenu(null),[]);
  const open=(kind,event)=>{
    const anchor=event.currentTarget;
    const nextTool=['paper','layers','material'].includes(kind)?'select':kind;
    if(['shape','tape'].includes(kind)&&state.tool===kind){
      close();onAction('fabric-tool',null,'select');return;
    }
    // With a single usable roll, dismissing the picker by starting a
    // stroke on the page must not leave a tape tool with no active asset.
    const rolls=kind==='tape'?materials.filter(a=>a.kind==='tape'&&!a.isProjectInternal):[];
    if(!state.inspectorSession&&!state.cutSession&&rolls.length===1&&rolls[0].physicalWidthMM>0&&rolls[0].physicalHeightMM>0)
      onAction('fabric-start-tape',rolls[0].id);
    else if(state.tool!==nextTool)onAction('fabric-tool',null,nextTool);
    setMenu(previous=>previous?.kind===kind?null:{kind,anchor});
  };
  const toggleMenu=(kind,event)=>{
    const anchor=event.currentTarget;
    setMenu(previous=>previous?.kind===kind?null:{kind,anchor});
  };
  const choose=(action,id)=>{close();onAction(action,id);};
  const tools=state.canvasTools||{};
  const setting=(name,value)=>onAction('fabric-tool-setting',name,value);
  const slotValue=(mode,kind,index)=>tools[`fabric${mode[0].toUpperCase()+mode.slice(1)}${kind==='width'?'WidthsMM':'Colors'}`]?.[index]??slotDefaults[mode][kind][index];
  const slotIndex=(mode,kind)=>tools[`fabric${mode[0].toUpperCase()+mode.slice(1)}${kind==='width'?'WidthSlot':'ColorSlot'}`]??1;
  const selectSlot=(mode,kind,index)=>onAction('fabric-tool-slot',{mode,kind,index});
  const editSlot=(mode,kind,index,value)=>onAction('fabric-tool-slot',{mode,kind,index,value});
  const toggleSlot=(mode,kind,index,event)=>{
    if(slotIndex(mode,kind)===index){
      const anchor=event.currentTarget;
      setMenu(previous=>previous?.kind===`slot-${kind}`&&previous.mode===mode&&previous.index===index?
        null:{kind:`slot-${kind}`,mode,index,anchor});
    }
    else {close();selectSlot(mode,kind,index);}
  };
  const activeTool=state.tool;
  const selectedNode=selected?.value;
  const selectedKind=selected?.kind;
  const editObject=(id,value)=>onInspectorChange(id,value);
  const textMode=selectedKind==='text'||activeTool==='text';
  const text=selectedKind==='text'?selectedNode:state.textDefaults||{style:'hand',fontSize:40,color:'#30463d',alignment:'left'};
  const textProperty=(key,value)=>onAction('fabric-text-property',key,value);
  const shapeProperty=(key,value)=>onAction('fabric-shape-property',key,value);
  const arrangeButton=<button type="button" data-popover-anchor="arrange"
    onClick={event=>setMenu(previous=>previous?.kind==='arrange'?null:{kind:'arrange',anchor:event.currentTarget})}>排列</button>;
  return <><div className="swift-editor-toolbar" aria-label="创作工具">
    <div className="editor-tools">{Object.keys(toolIcons).map(kind=><button key={kind} type="button"
      className={`btn ${state.tool===kind?'primary':''}`} data-val={kind} data-act="tool"
      data-react-action="true" aria-label={labels[kind]} aria-pressed={state.tool===kind}
      onClick={event=>['shape','material','tape','layers','paper'].includes(kind)?open(kind,event):
        state.tool===kind&&['pen','eraser','highlighter','lasso'].includes(kind)?
          toggleMenu(kind,event):
          (close(),onAction('fabric-tool',null,kind))} dangerouslySetInnerHTML={{__html:iconMarkup(toolIcons[kind])}}/>)}</div>
    <div className="canvas-context-tools" aria-label="当前工具选项" key={selectedNode?.tapeStrip?'strip:'+selectedNode.id:'options'}>
      {state.tool==='lasso'&&(state.multiSelected||[]).length?<><span>已套选 {state.multiSelected.length} 项</span>
        {state.multiSelected.length>1?arrangeButton:null}
        <button type="button" onClick={()=>onAction('fabric-clear-selection')}>清空选择</button></>:
      (state.multiSelected||[]).length>1?<><span>已选 {state.multiSelected.length} 项</span>
        {arrangeButton}
        <button type="button" onClick={()=>onAction('fabric-group-selection')}>组合移动</button>
        <button type="button" onClick={()=>onAction('fabric-clear-selection')}>清空选择</button></>:
      ['pen','highlighter','eraser'].includes(activeTool)?<>
        {slotDefaults[activeTool].width.map((_,index)=>{
          const width=Number(slotValue(activeTool,'width',index));
          return <button key={'w'+index} type="button" className={`${activeTool==='eraser'?'eraser-size':'stroke-width'} ${slotIndex(activeTool,'width')===index?'active':''}`}
            aria-label={`${activeTool==='eraser'?'橡皮大小':'笔画粗细'} ${width.toFixed(1)} mm`}
            title={slotIndex(activeTool,'width')===index?'再次点击可修改粗细':''}
            onClick={event=>toggleSlot(activeTool,'width',index,event)}>
            {activeTool==='eraser'?<span style={{fontSize:Math.min(30,14+width*2)}}>○</span>:<span style={{height:Math.max(2,Math.min(20,width*4))}}/>}
          </button>;
        })}
        {activeTool!=='eraser'?slotDefaults[activeTool].color.map((_,index)=><button key={'c'+index}
          type="button" className={`ink-color ${slotIndex(activeTool,'color')===index?'active':''}`}
          style={{backgroundColor:slotValue(activeTool,'color',index)}}
          aria-label={`笔画颜色 ${slotValue(activeTool,'color',index)}`}
          title={slotIndex(activeTool,'color')===index?'再次点击可修改颜色':''}
          onClick={event=>toggleSlot(activeTool,'color',index,event)}/>):null}
      </>:textMode?<>
        <div className="canvas-text-format"><select aria-label="字体" value={text.fontName?'font:'+text.fontName:text.style||'hand'} onChange={event=>event.target.value.startsWith('font:')?textProperty('fontName',event.target.value.slice(5)):textProperty('style',event.target.value)}>
          {journalFontPresets.map(([id,label])=><option key={id} value={id}>{label}</option>)}
          {journalSelectableFonts.map(font=><option key={font.family} value={'font:'+font.family}>{font.label}</option>)}
          {text.fontName&&!journalSelectableFonts.some(font=>font.family===text.fontName)?<option value={'font:'+text.fontName}>{text.fontName}</option>:null}
        </select><div className="canvas-font-size-stepper" aria-label="调整字号">
          <button type="button" className="font-step" aria-label="减小字号" onClick={()=>textProperty('fontSize',adjacentFontSize(text.fontSize,-1))}>‹</button>
          <FontSizeInput key={selectedNode?.id||'new-text'} value={text.fontSize||40}
            onCommit={value=>textProperty('fontSize',value)}/>
          <button type="button" className="font-step" aria-label="增大字号" onClick={()=>textProperty('fontSize',adjacentFontSize(text.fontSize,1))}>›</button>
        </div></div><button type="button" aria-label="段落设置" data-popover-anchor="text-paragraph" onClick={event=>setMenu({kind:'text-paragraph',anchor:event.currentTarget})}>☷</button>
        <input type="color" aria-label="文字颜色" value={text.color||'#30463d'}
          onChange={event=>textProperty('color',event.target.value)}/>
        <button type="button" aria-label="文字样式" data-popover-anchor="text-style" onClick={event=>setMenu({kind:'text-style',anchor:event.currentTarget})}>Aa</button>
        <button type="button" data-popover-anchor="lettering" onClick={event=>setMenu({kind:'lettering',anchor:event.currentTarget})}>艺术标题</button>

      </>:selectedKind==='shape'?<>
        {!selectedNode.vectorLayers?<><label className="shape-quick-color">填充<input type="color" aria-label="填充颜色"
          value={selectedNode.fill||'#ffffff'} onChange={event=>shapeProperty('fill',event.target.value)}/></label>
        <label className="shape-quick-color">描边<input type="color" aria-label="描边颜色"
          value={selectedNode.stroke||'#547da4'} onChange={event=>shapeProperty('stroke',event.target.value)}/></label>
        <select className="shape-quick-select" aria-label="描边粗细" value={selectedNode.lineWidth??2}
          onChange={event=>shapeProperty('lineWidth',Number(event.target.value))}>
          {[...new Set([0,1,2,3,4,6,8,12,16,24,30,selectedNode.lineWidth??2])].sort((a,b)=>a-b).map(value=><option key={value} value={value}>线 {value}</option>)}
        </select></>:null}
        <select className="shape-quick-select" aria-label="图形整体不透明度"
          value={Math.round((selectedNode.opacity??1)*100)}
          onChange={event=>shapeProperty('opacity',Number(event.target.value)/100)}>
          {[...new Set([0,25,50,75,100,Math.round((selectedNode.opacity??1)*100)])].sort((a,b)=>a-b).map(value=><option key={value} value={value}>{value}%</option>)}
        </select>
        <button type="button" className="shape-detail-quick" onClick={()=>onAction('fabric-inspector-open')}>更多设置</button>
      </>:selectedNode?selectedKind==='material'?<>
        <button type="button" onClick={()=>onAction('fabric-inspector-open')}>☷ 素材操作</button>
        {selectedNode.tapeStrip?<>
          <label className="tape-length-field"><span>长度</span><input type="number" inputMode="decimal" min="2" max="10000"
            aria-label="胶带长度（毫米）" step="0.01" key={selectedNode.id+':'+selectedNode.tapeStrip.pathLengthMM}
            defaultValue={Number(selectedNode.tapeStrip.pathLengthMM.toFixed(2))}
            onKeyDown={event=>{if(event.key==='Enter')event.currentTarget.blur();}}
            onBlur={event=>{const el=event.currentTarget;
              if(el.value!==el.defaultValue){editObject('inspector-tape-length',el.value);el.value=el.defaultValue;}
            }}/><span>mm</span></label>
          <button type="button" onClick={()=>onAction('fabric-tape-redraw')}>重画路径</button>
        </>:null}
      </>:null:
      activeTool==='shape'?<span className="canvas-tool-hint">选择图形，或再次点击左侧图形退出</span>:
      activeTool==='lasso'?<button type="button" data-popover-anchor="lasso-quick" onClick={event=>setMenu({kind:'lasso',anchor:event.currentTarget})}>◌ 套索选择</button>:
      activeTool==='scissors'?<span className="canvas-tool-hint">在画布上画切线；点击裁片切换保留</span>:
      activeTool==='tape'?<button type="button" data-popover-anchor="tape-quick"
        onClick={event=>setMenu({kind:'tape',anchor:event.currentTarget})}>
        胶带 · {materials.find(asset=>asset.id===state.tapeAssetID)?.title||'选择胶带'}</button>:
      <button type="button" className="canvas-fit-button" onClick={()=>onAction('fabric-fit-view')}>↖ {Math.round(state.zoom*100)}%</button>}
    </div>
  </div>{menu?<ReactPopover anchor={menu.anchor} onClose={close}
    title={{shape:'添加图形',material:'选择素材',tape:'胶带工具',paper:'画布背景',layers:'图层',
      pen:'笔设置',eraser:'橡皮擦设置',highlighter:'荧光笔设置',lasso:'套索选择设置',
      'slot-width':'修改粗细','slot-color':'修改当前颜色',
      'text-paragraph':'段落','text-style':'文字样式',lettering:'艺术标题',arrange:'排列所选'}[menu.kind]}
    className={['shape','material','tape'].includes(menu.kind)?`swift-picker-popover swift-${menu.kind}-picker`:
      menu.kind==='layers'?'swift-menu swift-layer-popover':'swift-menu'}
    width={menu.kind==='paper'?260:menu.kind==='layers'?310:
      menu.kind==='slot-width'?270:menu.kind==='slot-color'?280:
      ['pen','eraser','highlighter','lasso'].includes(menu.kind)?280:
      ['text-style','lettering'].includes(menu.kind)?320:['text-paragraph','arrange'].includes(menu.kind)?230:
      280} height={menu.kind==='layers'?360:menu.kind==='slot-color'?310:menu.kind==='shape'?550:440}
    picker={['shape','material','tape'].includes(menu.kind)}>
    {menu.kind==='lettering'?<NewLetteringForm page={draft} defaults={text} onCreate={request=>{close();onAction('fabric-add-lettering',request);}}/>:null}
    {menu.kind==='shape'?<ShapePicker draft={draft} onPick={id=>choose('fabric-add-shape',id)}/>:null}
    {menu.kind==='material'?<MaterialPicker draft={draft} materials={materials}
      series={state.series||[]} source={source}
      visibleSide={visibleSide}
      onPick={(id,itemID)=>choose(itemID?'fabric-unpark':'fabric-add-material',itemID||id)}/>:null}
    {menu.kind==='tape'?<TapePicker materials={materials} series={state.series||[]} source={source}
      onPick={id=>choose('fabric-start-tape',id)}/>:null}
    {menu.kind==='pen'?<div className="stack">{[['pressure','钢笔'],['ballpoint','圆珠笔'],['brush','画笔']]
      .map(([id,label])=><button key={id} type="button" aria-checked={(tools.fabricPenStyle||'pressure')===id}
        onClick={()=>{setting('fabricPenStyle',id);close();}}>{label}</button>)}</div>:null}
    {menu.kind==='highlighter'?<label className="canvas-toggle">直线绘制
      <input type="checkbox" checked={!!tools.fabricMarkerStraight}
        onChange={event=>setting('fabricMarkerStraight',event.target.checked)}/></label>:null}
    {menu.kind==='eraser'?<div className="stack">{[['fine','精细橡皮擦'],['standard','标准橡皮擦 · 擦除经过部分'],['brush','画笔橡皮擦 · 擦除整条笔迹']]
      .map(([id,label])=><button key={id} type="button" aria-checked={(tools.fabricEraserStyle||'standard')===id}
        onClick={()=>{setting('fabricEraserStyle',id);close();}}>{label}</button>)}</div>:null}
    {menu.kind==='lasso'?<div className="stack canvas-lasso-settings">{[['contain','完整包含'],['intersect','只需要相交']]
      .map(([id,label])=><button key={id} type="button" aria-checked={(state.selectionMode||'contain')===id}
        onClick={()=>onAction('fabric-selection-mode',id)}>{label}</button>)}
      <div className="canvas-lasso-kind-list">{[['material','素材'],['shape','图形'],['text','文字']]
        .map(([kind,label])=><label key={kind}><input type="checkbox"
          checked={(state.selectionFilter||{material:true,shape:true,text:true})[kind]!==false}
          onChange={event=>onAction('fabric-selection-filter',kind,event.target.checked)}/>{label}</label>)}</div>
      <label className="canvas-toggle">锁住字迹
        <input type="checkbox" checked={!!state.selectionFilter?.lockInk}
          onChange={event=>onAction('fabric-selection-filter','lockInk',event.target.checked)}/></label>
    </div>:null}
    {menu.kind==='arrange'?<div className="canvas-arrange-menu">
      <span>对齐所选</span><div>{[['left','左边'],['center','水平居中'],['right','右边'],
        ['top','上边'],['middle','垂直居中'],['bottom','下边']].map(([mode,label])=><button
          key={mode} type="button" onClick={()=>choose('fabric-arrange-selection',mode)}>{label}</button>)}</div>
      <span>均分间距</span><div>{[['space-horizontal','横向均分'],['space-vertical','纵向均分']]
        .map(([mode,label])=><button key={mode} type="button"
          disabled={(state.multiSelected||[]).length<3}
          onClick={()=>choose('fabric-arrange-selection',mode)}>{label}</button>)}</div>
    </div>:null}
    {menu.kind==='slot-width'?<label className="canvas-setting">粗细 · {Number(slotValue(menu.mode,'width',menu.index)).toFixed(1)} mm
      <input type="range" min={menu.mode==='pen'?.2:menu.mode==='highlighter'?.5:1}
        max={menu.mode==='pen'?3:menu.mode==='highlighter'?8:12} step="0.1"
        value={slotValue(menu.mode,'width',menu.index)}
        onChange={event=>editSlot(menu.mode,'width',menu.index,event.target.value)}/></label>:null}
    {menu.kind==='slot-color'?<><div className="canvas-color-grid">{palette.map(color=><button key={color}
      type="button" className="ink-color" style={{backgroundColor:color}} aria-label={`颜色 ${color}`}
      onClick={()=>{editSlot(menu.mode,'color',menu.index,color);close();}}/>)}</div>
      <label>自定义颜色<input type="color" value={slotValue(menu.mode,'color',menu.index)}
        onChange={event=>editSlot(menu.mode,'color',menu.index,event.target.value)}/></label></>:null}
    {menu.kind==='text-paragraph'?<div className="stack">{[['left','左对齐'],['center','居中'],['right','右对齐']]
      .map(([id,label])=><button key={id} type="button" aria-checked={(text.alignment||'left')===id}
        onClick={()=>{textProperty('alignment',id);close();}}>{(text.alignment||'left')===id?'✓ ':''}{label}</button>)}
      {selectedKind==='text'?<button type="button" onClick={()=>{close();onAction('fabric-inspector-open');}}>详细文字设置</button>:null}
    </div>:null}
    {menu.kind==='text-style'?<div className="stack"><PaintEffectsPanel node={text} page={draft} onChange={style=>onAction('fabric-paint-effects',style)}/>{[['bold','粗体'],['italic','斜体'],['underline','下划线'],['strikethrough','删除线']]
      .map(([id,label])=><button key={id} type="button" aria-checked={!!text[id]}
        onClick={()=>{textProperty(id,!text[id]);close();}}>{text[id]?'✓ ':''}{label}</button>)}
      {selectedKind==='text'?<button type="button" onClick={()=>{close();onAction('fabric-inspector-open');}}>详细文字设置</button>:null}
    </div>:null}
    {menu.kind==='paper'?<>
      {[['plain','纯色'],['grid','方格'],['lines','横线'],['dots','点阵']]
        .map(([id,label])=><button key={id} type="button" role="menuitemradio"
          aria-checked={draft.paperPattern===id} onClick={()=>{close();onAction('fabric-paper','pattern',id);}}>
          {label}</button>)}
      {(draft.pageMode==='spread'?['left','right']:['page']).map(side=><label key={side} className="canvas-toggle">
        {side==='left'?'左页颜色':side==='right'?'右页颜色':'纸张颜色'}
        <input type="color" value={side==='page'?draft.paperColor:paperColorFor(draft,side)}
          onChange={event=>{close();onAction('fabric-paper',side==='page'?'color':`color-${side}`,event.target.value);}}/>
      </label>)}
    </>:null}
    {menu.kind==='layers'?<LayerTree draft={draft} state={state} materials={materials} onAction={onAction}
      collapsed={collapsedLayers} setCollapsed={setCollapsedLayers}/>:null}
  </ReactPopover>:null}</>;
}

export function FabricHeaderMenu({onAction}){
  const [anchor,setAnchor]=useState(null);
  const close=useCallback(()=>setAnchor(null),[]);
  const run=(action,id,value)=>{close();onAction(action,id,value);};
  const entries=[['export-png','导出 PNG'],
    ['export-pdf','导出 PDF'],['download-project-json','导出可编辑 JSON'],
    ['export-scene-json','导出标准 Scene JSON'],['print','打印'],
    ['creative-json','导入创作指令']];
  return <><button type="button" className="btn" aria-label="导出作品"
    onClick={event=>{const target=event.currentTarget;setAnchor(previous=>previous?null:target);}}>导出</button>
    {anchor?<ReactPopover anchor={anchor} onClose={close} title="导出作品"
      className="swift-menu" width={220} height={360}>
      <div className="stack">{entries.map(([action,label])=><button key={action} type="button"
        onClick={()=>run(action)}>{label}</button>)}</div>
    </ReactPopover>:null}</>;
}
