import {renderPlacementShape} from './placement-shapes.js';
import {Choices,EraserTypes,Glyph,LassoOptions,MarkerTypes,PenTypes,QuickObject,Slider,Swatches,TextFormat} from './studio-controls.jsx';
import {Grip} from './editor-studio.jsx';
import {EditorMaterialPanel} from './editor-collage.jsx';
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
import {editorMatchingContext,canReplaceWholeMaterial,scoreEditorMaterials} from './editor-matching.js';
import {matchingVectorsForState} from './matching-view.js';
import {rankRecommendationCandidates,recommendationDirections} from './matching-materials.js';
import {paperColorFor} from './paper-colors.js';
import {DragDropProvider} from '@dnd-kit/react';
import {useSortable,isSortable} from '@dnd-kit/react/sortable';
import {PointerSensor,KeyboardSensor,PointerActivationConstraints,Feedback} from '@dnd-kit/dom';

const toolIcons={select:'cursor',pen:'pen',eraser:'eraser',highlighter:'marker',lasso:'lasso',text:'text',shape:'shape',material:'material',tape:'tape',layers:'layers',paper:'paper'};
const labels={select:'选择',pen:'笔',eraser:'橡皮擦',highlighter:'荧光笔',lasso:'套索选择',tape:'胶带',text:'文字',shape:'图形',material:'素材',layers:'图层',paper:'画布背景'};
const shapeLabels=new Map([...commonShapes,...advancedShapes]);
const shapeLabel=kind=>kind==='vector'?'自定义图形':shapeLabels.get(kind==='rect'?'rectangle':kind)||'图形';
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
  return createPortal(<div className={`swift-popover studio-options ${className}`} role={className.includes('swift-menu')?'menu':'dialog'} aria-label={title}
    style={position?{left:position.left,top:position.top,width:position.width,maxHeight:position.maxHeight}:
      {visibility:'hidden',left:0,top:0,width}}>
    <Grip label={title}/><h3>{title}<button type="button" aria-label="关闭工具" onClick={onClose} dangerouslySetInnerHTML={{__html:iconMarkup("close")}}/></h3><div className="popover-content">{children}</div>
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
      aria-pressed={tab===id} className={tab===id?'selected':''} onClick={()=>setTab(id)}>{label}</button>)}
  </div><div key={tab} className="canvas-picker-grid">{choices.length?choices.map(([id,label,copy])=>{
    const sample=copy||configureShape(primitive(id,draft),id);
    const image='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(shapeThumbnailSVG(sample));
    return <button key={id} aria-label={label} title={label} type="button" data-shape-kind={copy?'used':id}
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

function MaterialPicker({state,draft,materials,series,source,onPick,visibleSide,
  sceneRevision,selected,onAction}){
  const [scope,setScope]=useState('focus');
  const [searchOpen,setSearchOpen]=useState(false);
  const search=useRef(null);
  useLayoutEffect(()=>{if(searchOpen)search.current?.focus();},[searchOpen]);
  const [direction,setDirection]=useState('全部');
  const [batch,setBatch]=useState(0);
  const [revision,refresh]=useState(0);
  const [tab,setTab]=useState('match');
  const [query,setQuery]=useState(''),[group,setGroup]=useState('all');
  const [kind,setKind]=useState('all'),[shown,setShown]=useState(40);
  const byID=useMemo(()=>new Map(materials.map(asset=>[asset.id,asset])),[materials]);
  const ranked=useMemo(()=>new Map(searchAssets(materials,query,{series})
    .map((asset,index)=>[asset.id,index])),[materials,query,series]);
  const matching=tab==='match';
  useEffect(()=>{
    if(!matching)return;
    const update=()=>refresh(v=>v+1);
    window.addEventListener('shiye-matching-refresh',update);
    onAction('fabric-prepare-matching');
    return ()=>window.removeEventListener('shiye-matching-refresh',update);
  },[matching,onAction]);
  const context=useMemo(()=>matching?editorMatchingContext(draft,visibleSide):null,
    [matching,draft,sceneRevision,visibleSide]);
  const focusID=selected?.kind==='material'?selected.value.assetID:null;
  const focus=context?.visible.has(focusID)&&byID.get(focusID);
  const replaceable=focus&&canReplaceWholeMaterial(selected,focus);
  const basis=focus&&(scope!=='replace'||replaceable)?scope:'page';
  const scored=useMemo(()=>matching?scoreEditorMaterials({context,assets:materials,
    vectors:matchingVectorsForState(state),scope:basis,focusID,targetID:selected?.value?.id}):[],
    [matching,context,materials,state,state.accountId,revision,basis,focusID,selected?.value?.id]);
  const suggestions=useMemo(()=>matching?rankRecommendationCandidates(scored,direction):[],
    [matching,scored,direction]);
  const matches=asset=>!!asset&&
    (group==='all'||(group==='none'?!asset.seriesID:asset.seriesID===group))&&
    (kind==='all'||asset.kind===kind)&&
    (!query||ranked.has(asset.id));
  const rows=useMemo(()=>{
    let list;
    if(matching)return query?suggestions.filter(row=>ranked.has(row.asset.id)):suggestions;
    if(tab==='standby')list=standbyMaterialRows(draft,materials,visibleSide)
      .filter(row=>matches(row.asset));
    else if(tab==='used')list=draft.items.filter(item=>!item.isParked&&materialOnVisiblePage(draft,item,visibleSide))
      .map(item=>({asset:byID.get(item.assetID),item})).filter(row=>matches(row.asset));
    else list=materials.filter(asset=>!asset.isProjectInternal&&matches(asset))
      .map(asset=>({asset}));
    if(query)list.sort((a,b)=>ranked.get(a.asset.id)-ranked.get(b.asset.id));
    else if(tab==='all')list.sort((a,b)=>Date.parse(b.asset.createdAt||0)-Date.parse(a.asset.createdAt||0));
    return list;
  },[tab,draft.items,materials,byID,group,kind,query,ranked,visibleSide,matching,suggestions]);
  useEffect(()=>{setShown(40);setBatch(0);},[tab,query,group,kind,basis,direction,focusID,sceneRevision]);
  const stride=innerWidth<700?Math.max(4,Math.floor((innerWidth-16)/65)):6;
  const start=matching&&rows.length?batch%rows.length:0;
  const ordered=start?rows.slice(start).concat(rows.slice(0,start)):rows;
  return <><div className="swift-segments">
    {[['used','本页使用'],['standby','本页备选'],['match','智能搭配'],['all','所有素材']].map(([id,label])=><button
      key={id} type="button" data-material-tab={id} data-val={id==='all'?'material':undefined} aria-pressed={tab===id}
      className={tab===id?'selected':''} onClick={()=>setTab(id)}>{label}</button>)}
  </div><div className="picker-controls" data-match={matching} data-searching={searchOpen||!!query}>
    <button type="button" className="picker-search-toggle" aria-expanded={searchOpen||!!query}
      aria-label={searchOpen||query?'关闭搜索':'搜索素材'} onClick={()=>{
        if(searchOpen||query){setSearchOpen(false);setQuery('');}else setSearchOpen(true);
      }}><Glyph name={searchOpen||query?'close':'search'}/></button>
    <div className="studio-search"><input ref={search} className="canvas-material-search" type="search" value={query}
    onChange={event=>setQuery(event.target.value)} placeholder="搜索素材" aria-label="搜索可用素材"/>
    {matching?<button type="button" disabled={rows.length<2} onClick={()=>setBatch(b=>b+Math.min(stride,Math.ceil(rows.length/2))>=rows.length?0:b+Math.min(stride,Math.ceil(rows.length/2)))}>换一组</button>:<span className="picker-count">{rows.length} 件</span>}</div>
    {matching?<div className="canvas-material-filters">
      <select aria-label="搭配依据" value={basis} onChange={event=>setScope(event.target.value)}>
        <option value="page">{context.visible.size?'根据本页':'选第一件'}</option>
        {focus?<option value="focus">围绕「{focus.title||"所选素材"}」</option>:null}
        {replaceable?<option value="replace">替换所选</option>:null}
      </select>
      <select aria-label="搭配方向" value={direction} onChange={event=>setDirection(event.target.value)}>
        {recommendationDirections.filter(key=>key!=='换一个').map(key=>
          <option key={key} value={key}>{key==='全部'?'综合搭配':key}</option>)}
      </select>
    </div>:<div className="canvas-material-filters">
    <select aria-label="选择系列" value={group} onChange={event=>setGroup(event.target.value)}>
      <option value="all">全部系列</option><option value="none">系列外</option>
      {series.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}
    </select><select aria-label="过滤素材类型" value={kind} onChange={event=>setKind(event.target.value)}>
      {[['all','全部类型'],...materialKinds].map(([id,label])=><option key={id} value={id}>{label}</option>)}
    </select></div>}
    </div>
    <div className="canvas-picker-grid" data-matching={matching} key={JSON.stringify([tab,basis,direction,query,group,kind,start])} onScroll={event=>{
      const node=event.currentTarget;
      if(node.scrollHeight-node.scrollTop-node.clientHeight<150)setShown(count=>Math.min(rows.length,count+40));
    }}>{ordered.slice(0,shown).map(({asset,item,style})=>{
      if(style&&basis==='replace'){
        const shape=renderPlacementShape(draft,style,selected.value);
        const preview='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(shapeThumbnailSVG(shape));
        return <button type="button" key={asset.id} data-no-drop="" aria-label={'替换为'+style.title}
          onClick={()=>{
            if(window.confirm('用可编辑图形「'+style.title+'」替换「'+focus.title+'」？保留位置、尺寸和层级。'))
              onAction('fabric-replace-material',focus.id,{asShape:true,targetID:selected.value.id,pageID:draft.id});
          }}>
          <span className="material-piece-image"><img src={preview} alt=""/></span>
          <span><span className="studio-caption">{style.title}</span><small className="picker-material-size">可编辑图形</small></span>
        </button>;
      }
      const stamp=asset.kind==='seal'&&(!item||item.imprintPlacement);
      const imprint=stamp&&!item&&confirmedImprint(asset);
      return <button type="button" key={item?.id||asset.id} data-material-id={asset.id} aria-label={asset.title} title={[asset.title,materialSizeLabel(asset,item)].filter(Boolean).join(" · ")}
        data-imprint-id={stamp?asset.id:undefined} data-picker-item={item?.id} data-no-drop={item&&!item.isParked||item?.isLocked||matching&&basis==='replace'?'':undefined}
        onClick={()=>{
          if(matching&&basis==='replace'){
            if(window.confirm('用「'+asset.title+'」替换「'+focus.title+'」？保留位置和层级，按新素材的实际尺寸放置。'))
              onPick(asset.id,null,selected.value.id);
          }else onPick(asset.id,item?.id);
        }}>
        {imprint?<span className="material-piece-image"><img src={source(imprint.blobId)}
          alt=""/></span>:<MaterialPieceImage asset={asset} item={item} source={source}/>}
        <span><span className="studio-caption" title={asset.title}>{asset.title}</span>
          {item?.splitParentId?' · 裁片 '+((item.splitPartIndex??0)+1):''}
          {materialSizeLabel(asset,item)?<small className="picker-material-size">{materialSizeLabel(asset,item)}</small>:null}</span></button>;
    })}
    </div>{!rows.length?<p role="status">{query||(!matching&&(group!=='all'||kind!=='all'))?'没有符合条件的素材':
      {used:'这页还没使用素材',standby:'这页还没有备选素材',match:'暂无搭配建议，可以从「所有素材」挑选',all:'素材库里还没有素材'}[tab]}</p>:null}</>;
}

function TapePicker({materials,series,source,onPick}){
  const [query,setQuery]=useState(''),[shown,setShown]=useState(40);
  const rows=useMemo(()=>{const list=searchAssets(materials.filter(asset=>asset.kind==='tape'&&
    !asset.isProjectInternal),query,{series});
    if(!query)list.sort((a,b)=>Date.parse(b.createdAt||0)-Date.parse(a.createdAt||0));
    return list;},[materials,query,series]);
  useEffect(()=>setShown(40),[query]);
  return <><div className="tape-search"><Glyph name="search"/><input className="canvas-material-search" type="search" value={query}
    onChange={event=>setQuery(event.target.value)} placeholder="搜索胶带" aria-label="搜索胶带"/><span className="picker-count">{rows.length} 卷</span></div>
    <div className="canvas-picker-grid" onScroll={event=>{
      const node=event.currentTarget;
      if(node.scrollHeight-node.scrollTop-node.clientHeight<150)
        setShown(count=>Math.min(rows.length,count+40));
    }}>{rows.slice(0,shown).map(asset=><button type="button" key={asset.id}
      data-tape-id={asset.id} aria-label={asset.title} title={asset.title} onClick={()=>onPick(asset.id)}>
      <MaterialPieceImage asset={asset} source={source}/><span>{asset.title}
        {materialSizeLabel(asset)?<small className="picker-material-size">{materialSizeLabel(asset)}</small>:null}</span>
    </button>)}</div>
    {!rows.length?<p role="status">{query?'没有符合条件的胶带':'素材库里还没有胶带'}</p>:null}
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
  const toggleMulti=()=>{
    if(multi&&selected.size)onAction('fabric-tool',null,'select');
    setMulti(value=>!value);
  };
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
        onPointerUp={event=>touchActivate(event,toggleMulti)}
        onClick={event=>clickActivate(event,toggleMulti)}>{multi?'✓ 多选中':'多选'}</button>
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

export function FabricEditorToolbar({mobile,tray,selectionActions,loadAsset,dropPoint,state,draft,materials,source,selected,visibleSide,sceneRevision,onInspectorChange,onAction}){
  const [menu,setMenu]=useState(null);
  const [matchSelection,setMatchSelection]=useState(null);
  const selection=state.multiSelected?.length>1?state.multiSelected.join(','):state.selected||state.multiSelected?.[0]||'';
  useLayoutEffect(()=>{
    setMenu(null);
    setMatchSelection(prev=>state.tool==='select'&&prev===selection?prev:null);
  },[selection,state.tool,mobile]);
  function pick(id,itemID,targetID,placement){
    if(targetID)onAction('fabric-replace-material',id,{targetID,pageID:draft.id});
    else if(itemID)onAction('fabric-unpark',itemID,{placement,pageID:draft.id});
    else onAction('fabric-add-material',id,{placement,pageID:draft.id,continuous:true,keepPicker:!placement&&!selection});
  }
  const [collapsedLayers,setCollapsedLayers]=useState(()=>new Set());
  const close=useCallback(()=>setMenu(null),[]);
  useEffect(()=>{if(state.inspectorSession||state.cutSession)close();},[!!state.inspectorSession,!!state.cutSession,close]);
  const startTape=()=>{
    const rolls=materials.filter(a=>a.kind==='tape'&&!a.isProjectInternal);
    if(rolls.length===1&&rolls[0].physicalWidthMM>0&&rolls[0].physicalHeightMM>0)
      onAction('fabric-start-tape',rolls[0].id);
    else onAction('fabric-tool',null,'tape');
  };
  const choose=(action,id)=>{close();onAction(action,id);};
  const tools=state.canvasTools||{};
  const setting=(name,value)=>onAction('fabric-tool-setting',name,value);
  const slotValue=(mode,kind,index)=>tools[`fabric${mode[0].toUpperCase()+mode.slice(1)}${kind==='width'?'WidthsMM':'Colors'}`]?.[index]??slotDefaults[mode][kind][index];
  const slotIndex=(mode,kind)=>tools[`fabric${mode[0].toUpperCase()+mode.slice(1)}${kind==='width'?'WidthSlot':'ColorSlot'}`]??1;
  const selectSlot=(mode,kind,index)=>onAction('fabric-tool-slot',{mode,kind,index});
  const editSlot=(mode,kind,index,value)=>onAction('fabric-tool-slot',{mode,kind,index,value});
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
  const contextControls=(<div className="canvas-context-tools" aria-label="当前工具选项" key={selectedNode?.tapeStrip?'strip:'+selectedNode.id:'options'}>
      {state.tool==='lasso'&&(state.multiSelected||[]).length?<><span>已套选 {state.multiSelected.length} 项</span>
        {state.multiSelected.length>1?arrangeButton:null}
        <button type="button" onClick={()=>onAction('fabric-clear-selection')}>清空选择</button></>:
      (state.multiSelected||[]).length>1?<><span>已选 {state.multiSelected.length} 项</span>
        {arrangeButton}
        <button type="button" onClick={()=>onAction('fabric-group-selection')}>组合移动</button>
        <button type="button" onClick={()=>onAction('fabric-clear-selection')}>清空选择</button></>:
      textMode?<>
        <div className="canvas-text-format"><select aria-label="字体" value={text.fontName?'font:'+text.fontName:text.style||'hand'} onChange={event=>event.target.value.startsWith('font:')?textProperty('fontName',event.target.value.slice(5)):textProperty('style',event.target.value)}>
          {journalFontPresets.map(([id,label])=><option key={id} value={id}>{label}</option>)}
          {journalSelectableFonts.map(font=><option key={font.family} value={'font:'+font.family}>{font.label}</option>)}
          {text.fontName&&!journalSelectableFonts.some(font=>font.family===text.fontName)?<option value={'font:'+text.fontName}>{text.fontName}</option>:null}
        </select><div className="canvas-font-size-stepper" aria-label="调整字号">
          <button type="button" className="font-step" aria-label="减小字号" onClick={()=>textProperty('fontSize',adjacentFontSize(text.fontSize,-1))}>‹</button>
          <FontSizeInput key={selectedNode?.id||'new-text'} value={text.fontSize||40}
            onCommit={value=>textProperty('fontSize',value)}/>
          <button type="button" className="font-step" aria-label="增大字号" onClick={()=>textProperty('fontSize',adjacentFontSize(text.fontSize,1))}>›</button>
        </div></div>
        <TextFormat text={text} change={textProperty} more={kind=>setMenu({kind})}/>
      </>:selectedKind==='shape'?<>
        {!selectedNode.vectorLayers?<><label className="shape-quick-color">填充<input type="color" aria-label="填充颜色"
          value={selectedNode.fill||'#ffffff'} onChange={event=>shapeProperty('fill',event.target.value)}/></label>
        <label className="shape-quick-color">描边<input type="color" aria-label="描边颜色"
          value={selectedNode.stroke||'#547da4'} onChange={event=>shapeProperty('stroke',event.target.value)}/></label>
        <select className="shape-quick-select" aria-label="描边粗细" value={selectedNode.lineWidth??2}
          onChange={event=>shapeProperty('lineWidth',Number(event.target.value))}>
          {[...new Set([0,1,2,3,4,6,8,12,16,24,30,selectedNode.lineWidth??2])].sort((a,b)=>a-b).map(value=><option key={value} value={value}>线 {value}</option>)}
        </select></>:null}
        {!selectedNode.vectorLayers?<Choices label="线型" value={selectedNode.strokeDash||'solid'}
          options={[[ 'solid','实线'],['dash','虚线'],['dot','点线']]} change={v=>editObject('inspector-stroke-dash',v)}/>:null}
      </>:selectedKind==='material'?<>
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
      </>:null}
    </div>);
  const menuContent=menu=><>
    {menu.kind==='lettering'?<NewLetteringForm page={draft} defaults={text} onCreate={request=>{close();onAction('fabric-add-lettering',request);}}/>:null}
    {menu.kind==='shape'?<ShapePicker draft={draft} onPick={id=>choose('fabric-add-shape',id)}/>:null}
    {menu.kind==='tape'?<TapePicker materials={materials} series={state.series||[]} source={source}
      onPick={id=>choose('fabric-start-tape',id)}/>:null}
    {menu.kind==='lasso'?<LassoOptions state={state} onAction={onAction}/>:null}
    {menu.kind==='arrange'?<div className="canvas-arrange-menu">
      <span>对齐所选</span><div>{[['left','左边'],['center','水平居中'],['right','右边'],
        ['top','上边'],['middle','垂直居中'],['bottom','下边']].map(([mode,label])=><button
          key={mode} type="button" onClick={()=>choose('fabric-arrange-selection',mode)}>{label}</button>)}</div>
      <span>均分间距</span><div>{[['space-horizontal','横向均分'],['space-vertical','纵向均分']]
        .map(([mode,label])=><button key={mode} type="button"
          disabled={(state.multiSelected||[]).length<3}
          onClick={()=>choose('fabric-arrange-selection',mode)}>{label}</button>)}</div>
    </div>:null}
    {menu.kind==='text-style'?<div className="stack"><PaintEffectsPanel node={text} page={draft} onChange={style=>onAction('fabric-paint-effects',style)}/>{[['bold','粗体'],['italic','斜体'],['underline','下划线'],['strikethrough','删除线']]
      .map(([id,label])=><button key={id} type="button" aria-checked={!!text[id]}
        onClick={()=>{textProperty(id,!text[id]);close();}}>{text[id]?'✓ ':''}{label}</button>)}
      {selectedKind==='text'?<button type="button" onClick={()=>{close();onAction('fabric-inspector-open');}}>详细文字设置</button>:null}
    </div>:null}
    {menu.kind==='paper'?<>
      <div className="desk-papers">{[['plain','纯色'],['grid','方格'],['lines','横线'],['dots','点阵']].map(([id,label])=>
        <button key={id} type="button" data-paper={id} aria-pressed={(draft.paperPattern||'plain')===id}
          onClick={()=>onAction('fabric-paper','pattern',id)}><span/>{label}</button>)}</div>
      {(draft.pageMode==='spread'?['left','right']:['page']).map(side=>{
        const key=side==='page'?'color':'color-'+side,label=side==='left'?'左页颜色':side==='right'?'右页颜色':'纸张颜色';
        return <div key={side}><h4 className="desk-caption">{label}</h4>
          <Swatches name={label} value={side==='page'?draft.paperColor:paperColorFor(draft,side)}
            change={v=>onAction('fabric-paper',key,v)}/></div>;
      })}
    </>:null}
    {menu.kind==='layers'?<LayerTree draft={draft} state={state} materials={materials} onAction={onAction}
      collapsed={collapsedLayers} setCollapsed={setCollapsedLayers}/>:null}
  </>;
  {
    const busy=!!(state.inspectorSession||state.cutSession);
    const panel=activeTool!=='select'?activeTool:selection&&matchSelection!==selection?'object':'match';
    const brush=['pen','highlighter','eraser'].includes(panel);
    function activate(kind){
      close();
      setMatchSelection(null);
      if(kind==='select'||kind===activeTool){
        onAction('fabric-tool',null,'select');
        if(selection)onAction('fabric-clear-selection');
      }else{
        if(kind==='tape')startTape();
        else onAction('fabric-tool',null,kind);
      }
    }
    const actions=selectionActions((action,...args)=>action==='show-match'?setMatchSelection(selection):onAction(action,...args));
    const isPicker=panel==='match';
    const family=menu||panel==='object'?'object':['match','shape','tape'].includes(panel)?'gallery':'settings';
    const single=selected&&!(state.multiSelected?.length>1);
    const title=menu?({arrange:'排列选区',lettering:'艺术标题','text-style':'文字效果'}[menu.kind]):
      panel==='object'?(!single?'所选对象':{material:selectedNode.tapeStrip?'胶带':'素材',text:'文字',group:'组合',ink:'笔迹',shape:'图形'}[selectedKind]):
      ({match:'推荐',pen:'画笔',eraser:'橡皮擦',lasso:'套索',paper:'纸张',layers:'图层'}[panel]||labels[panel]);
    const labelForTool=kind=>({select:'推荐',pen:'画笔',eraser:'橡皮',lasso:'套索',paper:'纸张'}[kind]||labels[kind]);
    const widthIndex=brush?slotIndex(panel,'width'):0,colorIndex=brush?slotIndex(panel,'color'):0;
    const color=brush&&panel!=='eraser'?slotValue(panel,'color',colorIndex):null;
    const mm=brush?Number(slotValue(panel,'width',widthIndex)):0;
    const mmPerPixel=draft.physicalPageHeightMM/draft.canvas.height;
    const currentMaterial=panel==='object'&&single&&selectedKind==='material'?materials.find(a=>a.id===selectedNode.assetID):null;
    return <><div className={'swift-editor-toolbar '+(mobile?'mobile-journal-tools':'desktop-journal-tools')} aria-label="创作工具">
      <div className="editor-tools" inert={busy?true:undefined}>
        {['select','pen','eraser','highlighter','lasso','text','shape','tape','layers','paper'].map(kind=>{
          const label=kind==='select'?'推荐':labels[kind];
          return <button type="button" key={kind} data-val={kind} data-act={kind==='select'?undefined:'tool'} data-tooltip={labelForTool(kind)} data-react-action="true"
            className="btn" title={label} aria-label={label} aria-pressed={!busy&&activeTool===kind}
            onClick={()=>activate(kind)} dangerouslySetInnerHTML={{__html:iconMarkup(kind==='select'?'sparkles':toolIcons[kind])}}/>;
        })}
      </div></div>
      {tray&&!busy?createPortal(<div key={panel+':'+(menu?.kind||'')} className="tray-section" data-tool={panel} data-family={family} role="region" aria-label={title}>
        {family==='object'?<header className="desk-title">
          {menu?<button type="button" onClick={close} aria-label="返回工具"><Glyph name="back"/></button>:
            currentMaterial?<MaterialPieceImage asset={currentMaterial} item={selectedNode} source={source}/>:
              <Glyph name={toolIcons[selectedKind]||'layers'}/>}
          <strong>{!menu&&currentMaterial?.title||title}</strong><small>{(!menu&&currentMaterial&&materialSizeLabel({
            physicalWidthMM:selectedNode.width*mmPerPixel,physicalHeightMM:selectedNode.height*mmPerPixel}))||(panel==='object'&&!single?selection.split(',').length+' 项':'')}</small>
          {panel==='object'&&!menu?<button type="button" aria-label="取消选择" onClick={()=>onAction('fabric-clear-selection')}><Glyph name="close"/></button>:null}
        </header>:null}
        {menu?<div className="desk-sub">{menuContent(menu)}</div>:
          isPicker?<EditorMaterialPanel inline shelf={{quickMatch:true,pinned:true}}
            page={draft} materials={materials} loadAsset={loadAsset}
            onDrop={(id,x,y,item)=>{const point=dropPoint(x,y);if(point)pick(id,item,null,point);}}>
            <MaterialPicker key={draft.id+panel} state={state} draft={draft} materials={materials}
              selected={selected} sceneRevision={sceneRevision}
              onAction={onAction} series={state.series||[]} source={source} visibleSide={visibleSide} onPick={pick}/>
          </EditorMaterialPanel>:
          brush?<div className="desk-brush">
            {panel==='pen'?<PenTypes tools={tools} color={color} setting={setting}/>:
              panel==='eraser'?<EraserTypes tools={tools} setting={setting}/>:
              <MarkerTypes tools={tools} setting={setting}/>}
            <Slider name={panel==='eraser'?'直径':'粗细'} min={panel==='pen'?.2:panel==='highlighter'?.5:1}
              max={panel==='pen'?3:panel==='highlighter'?8:12} step={.1} unit="mm" value={mm}
              change={v=>editSlot(panel,'width',widthIndex,v)}/>
            <div className="desk-widths">{slotDefaults[panel].width.map((_,i)=>{
              const w=+slotValue(panel,'width',i);
              return <button type="button" key={i} aria-pressed={i===widthIndex} onClick={()=>selectSlot(panel,'width',i)}>
                <i style={{height:Math.max(2,Math.min(14,w*2.6)),width:panel==='eraser'?Math.min(14,w*2.6):24}}/>{w} mm</button>;
            })}</div>
            {color?<><div className="desk-presets"><span>常用颜色</span>{slotDefaults[panel].color.map((_,i)=>
              <button type="button" key={i} aria-label={'色位 '+(i+1)} aria-pressed={i===colorIndex}
                style={{backgroundColor:slotValue(panel,'color',i)}} onClick={()=>selectSlot(panel,'color',i)}/>)}</div>
              <Swatches value={color} change={v=>editSlot(panel,'color',colorIndex,v)}/></>:null}
          </div>:
          panel==='object'?<>{actions}
            {single&&selectedKind==='text'&&selectedNode.vectorMask?
              <button type="button" className="btn" onClick={()=>onAction('fabric-cut-restore-text')}>恢复文字</button>:
              !single||['text','shape'].includes(selectedKind)||selectedNode?.tapeStrip?contextControls:null}
            {single?<QuickObject key={selectedNode.id} entry={selected} page={draft} change={editObject} act={onAction}/>:null}</>:
          panel==='text'?<>{contextControls}<p className="desk-note">轻点纸面添加文字</p></>:
          <>{panel==='lasso'&&selection?<>{actions}{contextControls}</>:null}
            {menuContent({kind:panel})}</>}
      </div>,tray):null}
    </>;
  }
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
