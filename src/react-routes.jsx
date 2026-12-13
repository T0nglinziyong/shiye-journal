import {addQuantity,validInventoryQuantity} from './inventory-quantity.js';
import {LibraryPath,LibraryHeader,LibraryDialog,useLibraryBrowser,useGroupDrag,Icon,Mark} from './react-library-browser.jsx';
import {isFolder,isGroupTrash,catalogIndex,OUTSIDE,scopedAssets,folderSamples,folderCountLabel} from './library-hierarchy.js';
import {FolderCover,FolderEditor} from './react-folder-cover.jsx';
import {EditorWeavePanel} from './react-editor-weave.jsx';
import {EditorMaskPanel} from './react-editor-mask.jsx';
import {EditorLetteringPanel} from './react-editor-lettering.jsx';
import {commonShapes,advancedShapes} from './editor-tools-model.js';
import {EditorLayoutPanel} from './react-editor-layout.jsx';
import {editorActionPosition} from './editor-action-position.js';
import {inspectorSelection,inspectorPenStyles} from './editor-inspector-model.js';
import {SeriesCover} from './react-series-cover.jsx';
import {seriesCoverModes} from './series-cover-layout.js';
import {journalFontPresets} from './journal-fonts.js';
import {journalFontChoices} from './journal-font-catalog.js';
import {PaintEffectsPanel} from './react-text-effects.jsx';
import {InventoryKindPie,InventoryActivityCalendar,InventoryActivityTrends} from './react-inventory-insight-charts.jsx';
import {EditorShapeOptions} from './react-editor-shape-options.jsx';
import {EditorVectorPanel} from './react-editor-vector.jsx';
import {canStartCreation} from './creation-methods.js';
import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createPortal,flushSync} from 'react-dom';
import {cloudbaseEnabled} from './cloud-session.js';
import {AI_PROVIDERS,supportsVision} from './ai-settings.js';
import {seriesContentsModel} from './series-contents.js';
import {libraryPageData} from './library-page-data.js';
import {materialReviewStatus} from './material-classification.js';
import {normalizeStatusFilter} from './catalog-filter-state.js';
import {paperPresets,paperPreset,paperDimensions} from './paper-sizes.js';
import {importPaperDimensions} from './import-save.js';
import {candidateDiscoveryOptions,recognitionOptions,recognitionPixelOptions,
  recognitionMethodDetails,isComputeRecognition} from './recognition-profiles.js';
import {planRegionSplit,regionMergeWarning} from './region-edit-plan.js';
import {matchingViewModel} from './matching-view.js';
import {normalizeRecommendationDirection,recommendationDirections} from './matching-materials.js';
import {styleGroups,purposeGroups,matchingContentOptions,matchingIntentPlaceholder} from './matching-directions.js';
import {visualStyles} from './creative-style-brief.js';
import {FabricSceneStage} from './fabric-scene-stage.jsx';
import {FabricEditorToolbar} from './fabric-editor-controls.jsx';
import {paperBackgroundCSS} from './paper-colors.js';
import {FabricCutPanel} from './fabric-cut-panel.jsx';
import {useFloatingPanel} from './use-floating-panel.js';
import {FabricPageViewport} from './fabric-page-viewport.jsx';
import {iconMarkup} from './icons.js';
const publicSite=import.meta.env?.VITE_SHIYE_SITE_MODE==='public';
const materialsOnlySite=publicSite&&import.meta.env?.VITE_SHIYE_ENABLE_CREATION_PREVIEW!=='1';
const materialProcessingEnabled=!publicSite||import.meta.env?.VITE_SHIYE_ENABLE_MATERIAL_PROCESSING==='1';
import {cutPreviewPieceAt} from './scene-cut-hit.js';
import {fabricPointer} from './fabric-pointer.js';
import {selectableFabricObjectAt,selectableTextFrameAt} from './fabric-hit-test.js';
import {SceneCover} from './scene-cover.jsx';
import {MatchingCanvasScene} from './react-matching-canvas-scene.jsx';
import {IndependentWorkCover} from './react-work-cover.jsx';
import {workCoverDesign} from './work-cover-design.js';
import {findSceneNode,sceneLayerEntries} from './scene-v2.js';
import {worldBox} from './scene-spatial.js';
import {naturalMaterialSize} from './scene-material-edit.js';
import {selectionGroupID} from './scene-selection-actions.js';
import {WORK_TABS,workInTab} from './work-collections.js';
import {workPages,workLeafEntries,workVisiblePages,workDisplayMode,workLeafID,
  spreadHasCrossPageContent,
  compatibleWorkPageTarget} from './work-pages.js';
import {compareWorksForCatalog} from './work-catalog-sort.js';
import {WorkPageOverview} from './react-work-pages.jsx';
import {WorkPageFlip,pageFlipFrames,warmPageFlipPages} from './react-work-page-flip.jsx';
import {catalogVisibleItems} from './catalog-pagination.js';
import {searchableSeries,seriesInventoryTotals} from './library-model.js';
import {assetSearchTerms,assetRelevanceScore,searchAssets} from './asset-query.js';
import {selectionActive,toggleSelected} from './library-selection-model.js';
import {useBatchSelectionGesture} from './use-batch-selection-gesture.js';
import {ReactFilterMenu} from './react-filter-menu.jsx';
import {CatalogControls,useCatalogReveal} from './react-catalog-controls.jsx';
import {presetJournalTemplates,templateIndexText} from './journal-template-catalog.js';
import {executableJournalTemplates,journalTemplateComposition} from './journal-template-composition.js';
import {inspectJournalTemplateSlot} from './journal-template-inspection.js';
import {journalTemplateImageURL,saveJournalUserTemplate} from './journal-template-data.js';
import {journalTemplatePanel} from './journal-source-panels.js';
import {loadJournalPresetPanel,loadJournalTemplateCase} from './journal-preset-images.js';
import {ImportCandidateDialog} from './react-import-candidate-dialog.jsx';
import {SettingsDiagnosticsDialog} from './react-ai-diagnostics.jsx';
import {ReactSelectionTray} from './react-selection-tray.jsx';
import {ManualBoxEditor} from './react-manual-box-editor.jsx';
import {SamRegionOverlay} from './react-sam-region-overlay.jsx';
import {PaperCorrection} from './react-paper-correction.jsx';
import {OrganizationBadge} from './react-organization.jsx';
import {materialKinds,materialKindName,materialRoleName,materialKindDetails,tagGroups} from './material-taxonomy.js';
import {TapeAssetImage} from './tape-asset-image.jsx';
import {materialSizeLabel} from './material-size-label.js';
import {matchingPageSize} from './matching-stage.js';
import {importDefaultTitle} from './import-default-names.js';
import {journalMatchPresentation,journalMatchResultWithOverrides,polygonBox} from './journal-match-policy.js';
import {stockCount,materialUsageCount,inventoryCountIndex} from './material-inventory.js';
import {recordedIntakeCount} from './inventory-records.js';
import {InventoryRecordsDialog,InventoryRecordFields} from './react-inventory-records.jsx';
import {merchantHistory} from './react-purchase-merchant.jsx';
import {formatPurchaseAmount} from './purchase-details.js';
import {assetInsightKeywords,inventoryInsights,inventoryKeywordInsights,inventoryDimensionInsights,pieDimensionItems} from './inventory-insights.js';
import {InventoryKeywordCloud} from './react-inventory-keyword-cloud.jsx';
import {selectedMatchUses} from './journal-match-uses.js';

function RouteImage({asset,source,priority=false,flattenTape=false,viewMode,loopZoom}){
  const mode=viewMode||asset?.coverView|| (flattenTape?'flat':'original');
  const blobId=asset?.kind==='seal'&&mode==='imprint'&&asset.imprintProcessing?.blobId
    ?asset.imprintProcessing.blobId:asset?.blobId;
  const src=asset&&((blobId?source(blobId):'')||asset.staticPath);
  return src?<><TapeAssetImage asset={asset} src={src} loading={priority?'eager':'lazy'}
    priority={priority} alt={asset.title} flattenTape={flattenTape} viewMode={mode}
    loopZoom={loopZoom}/><OrganizationBadge id={asset.id} asset={asset}/></>:<span>无预览</span>;
}

function DetailLinkIcon({kind}){
  const lines=kind==='folder'?<><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></>
    :kind==='search'?<><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>
    :<><path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7z"/><path d="m19 17 .5 1.5L21 19l-1.5.5L19 21l-.5-1.5L17 19l1.5-.5z"/></>;
  return <span className="detail-link-icon"><svg className="shiye-icon" viewBox="0 0 24 24"
    width="25" height="25" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{lines}</svg></span>;
}

function DetailCoverIcon({kind}){
  const paths={
    down:'M6 9l6 6 6-6',
    stack:'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
    loop:'M3 12a8.9 8.9 0 0 1 15-6l3 3M21 4v5h-5M21 12A8.9 8.9 0 0 1 6 18l-3-3m0 5v-5h5',
    pic:'M3 4h18v16H3zM4 17l5-5 4 4 3-3 5 5M15 9h1',
    seal:'M4 18h16v-2c0-4-6-2-6-6 0-2 2-3 1-5a3.3 3.3 0 0 0-6 0c-1 2 1 3 1 5 0 4-6 2-6 6zM5 21h14',
    check:'M4 12l5 5L20 6',
    pin:'M15 3l6 6-4 1-3 5v3L6 10h3l5-4zM9 15l-6 6',
    expand:'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5'
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[kind]||paths.pic}/></svg>;
}

function PressCard({onActivate,onHold,holdDisabled=false,children,...props}){
  const press=useRef({timer:null,start:null,consumed:false});
  useEffect(()=>()=>clearTimeout(press.current.timer),[]);
  const cancel=()=>{clearTimeout(press.current.timer);press.current.timer=null;};
  const fire=()=>{cancel();if(!press.current.start||press.current.consumed||holdDisabled)return;
    press.current.consumed=true;onHold?.();};
  return <button type="button" {...props} data-press-surface=""
    onPointerDown={event=>{cancel();press.current.start=null;press.current.consumed=false;
      if(holdDisabled||!onHold||event.button>0||event.isPrimary===false)return;
      press.current.start={x:event.clientX,y:event.clientY,id:event.pointerId,
        time:performance.now(),slop:event.pointerType==='touch'?28:12};
      // Keep the original touch target until release so iOS cannot select the new dialog.
      if(event.pointerType==='mouse')press.current.timer=setTimeout(fire,450);
    }}
    onPointerMove={event=>{const start=press.current.start;
      if(start&&event.pointerId===start.id&&Math.hypot(event.clientX-start.x,event.clientY-start.y)>start.slop){
        cancel();press.current.start=null;
      }
    }}
    onPointerUp={event=>{const start=press.current.start;
      if(start&&event.pointerId===start.id&&performance.now()-start.time>=450)fire();
      cancel();press.current.start=null;
    }}
    onPointerCancel={()=>{cancel();press.current.start=null;}}
    onPointerLeave={()=>{cancel();press.current.start=null;}}
    onContextMenu={event=>{if(holdDisabled||!onHold)return;event.preventDefault();
      if(press.current.start||press.current.consumed)return;
      onHold();}}
    onKeyDown={event=>{if(!holdDisabled&&onHold&&
      (event.key==='ContextMenu'||event.shiftKey&&event.key==='F10')){
      event.preventDefault();onHold();}}}
    onClick={event=>{if(press.current.consumed){press.current.consumed=false;
      event.preventDefault();return;}onActivate?.(event);}}>{children}</button>;
}

function useCatalogSelectionBrush(enabled,records,selection){
  return useBatchSelectionGesture({enabled,ids:records.map(record=>record.id),selected:selection.selected,
    onChange:next=>{selection.selected.clear();for(const id of next)selection.selected.add(id);
      window.dispatchEvent(new Event('shiye-selection-refresh'));}});
}

function PageHeading({title,actions=null}){
  return <div className="view-head unified-page-heading"><div className="unified-heading-copy">
    <span className="eyebrow">FROM YOUR DESK TO YOUR PAGES</span><h1>{title}</h1>
  </div><div className="actions">{actions}</div></div>;
}

function SelectionToggle({mode,selection,onToggle,disabled=false}){
  const [,setRevision]=useState(0);
  useEffect(()=>{
    const refresh=()=>setRevision(revision=>revision+1);
    window.addEventListener('shiye-selection-refresh',refresh);
    return ()=>window.removeEventListener('shiye-selection-refresh',refresh);
  },[]);
  const active=Boolean(selection.selectionMode);
  return <button type="button" className="btn library-select-toggle"
    data-react-action="true" disabled={disabled}
    onClick={()=>flushSync(()=>onToggle(mode))}>
    {active?'完成':'选择'}</button>;
}

function CatalogTabs({tabs,active,onChange,actions=null,disabledTabs=[]}){
  return <div className="swift-tabs">{tabs.map(([id,label])=><button type="button" key={id}
    className={id===active?'selected':''} disabled={disabledTabs.includes(id)}
    onClick={()=>onChange(id)}>{label}</button>)}
    {actions?<div className="catalog-tab-actions">{actions}</div>:null}</div>;
}
function CatalogSearchInput({id,placeholder,value,onChange,ariaLabel}){
  return <span className="shiye-search"><svg className="shiye-icon" viewBox="0 0 24 24"
    width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>
  </svg><input id={id} type="search" placeholder={placeholder} value={value}
    onChange={onChange} aria-label={ariaLabel}/></span>;
}

function MaterialBackButton({onClick,className='',label='返回',...props}){
  return <button type="button" className={`material-back ${className}`.trim()}
    onClick={onClick} {...props}><svg className="shiye-icon" data-shiye-icon="back" aria-hidden="true" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg><span>{label}</span></button>;
}

function MaterialTopbar({tabs,active,onChange,selection,mode='asset',onSelectionToggle,selectionDisabled=false,back,title,onEdit,onBack,addingSeries,onCancel}){
  return <div className="material-topbar">
    {back?<div className="material-topbar-identity"><MaterialBackButton className="series-back" id="series-return"
      data-react-action="true" onClick={onBack}/><h1>{title}</h1>
      <button type="button" className="material-edit" aria-label="编辑系列信息与标签"
        id="series-edit-title" onClick={onEdit}>✎</button></div>:<CatalogTabs tabs={tabs} active={active}
          onChange={onChange} disabledTabs={addingSeries?['trash']:[]}/>}
    <div className="material-topbar-select">{addingSeries?<CancelSeriesAddButton onAction={onCancel}/>:<SelectionToggle mode={mode} selection={selection} onToggle={onSelectionToggle} disabled={selectionDisabled}/>}</div>
  </div>;
}

const materialTabs=[['series','系列'],['all','全部素材'],['pending','待整理'],['trash','最近删除']];
const materialSortOptions=[['added','最近添加'],['updated','最近修改'],['name','名称'],
  ['relevance','相关度'],['usage','使用次数'],['stock','剩余库存']];
const seriesSortOptions=[['created','最近创建'],['updated','最近修改'],['name','名称'],
  ['relevance','相关度'],['usage','使用次数'],['stock','剩余库存']];

export function RecentlyDeletedPage({kind,state,source,localCover,loadLocalCover,cloudEnabled,onTabChange,
  onTrashChange,onError,onCardsChanged}){
  const [choosing,setChoosing]=useState(false);
  const [selected,setSelected]=useState(()=>new Set());
  const [busy,setBusy]=useState(false);
  const records=state.trash.filter(entry=>entry.kind===kind||kind==='asset'&&isGroupTrash(entry))
    .sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
  const reveal=useCatalogReveal(`${state.accountId}:trash:${kind}`,records.length);
  const visible=records.slice(0,reveal.count);
  const visibleCardKeys=visible.map(entry=>`${entry.id}:${entry.item?.updatedAt||''}`).join('|');
  useEffect(()=>{onCardsChanged?.();},[kind,visibleCardKeys]);
  const toggle=id=>setSelected(prior=>{
    const next=new Set(prior);
    next.has(id)?next.delete(id):next.add(id);
    return next;
  });
  const act=async(ids,recover)=>{
    if(busy||!ids.length)return;
    if(!recover&&!window.confirm(`移除所选 ${ids.length} 项的恢复记录？素材仍可能被已有作品引用。此操作不能撤销。`))return;
    setBusy(true);
    try{
      await onTrashChange(ids,recover);
      setSelected(new Set());
      setChoosing(false);
    }catch(error){onError?.(error);
    }finally{setBusy(false);}
  };
  const tabs=kind==='asset'?materialTabs:WORK_TABS;
  const selectAction=
    <button type="button" className="btn library-select-toggle" data-trash-select=""
      onClick={()=>{setChoosing(value=>!value);setSelected(new Set());}}>
      {choosing?'完成':'选择'}
    </button>;
  return <><div className="catalog-toolbar material-catalog-toolbar"><div className={kind==='asset'?'material-topbar atlas stable':'material-topbar'}>
    {kind==='asset'?<LibraryPath special="最近删除" jump={()=>onTabChange('series')}/>:<CatalogTabs tabs={tabs} active="trash" onChange={onTabChange}/>}
    <div className="material-topbar-select">{selectAction}</div></div>
    <div className="filters deleted-toolbar"><span className="catalog-total">{records.length} 项</span></div></div>
    <section className={`grid recently-deleted-grid ${choosing?'selecting':''}`}
      data-kind={kind} aria-label="最近删除">
      {visible.length?visible.map(entry=>{
        const record=entry.item;
        const draft=workPages(record)[0]||record.drafts?.[0];
        const src=record.isSnapshot?source(record.snapshotBlobId):null;
        return <article key={entry.id} className={`card deleted-row ${choosing&&selected.has(entry.id)?'batch-selected':''}`}
          data-trash-id={entry.id} aria-label={`${record.title}，${new Date(entry.date).toLocaleDateString()} 删除`}
          aria-selected={choosing&&selected.has(entry.id)}
          onClick={()=>{if(choosing)toggle(entry.id);}}>
          <div className="card-image" data-cover-project-id={kind==='project'?record.id:undefined}>
            {isGroupTrash(entry)?<div className="library-trash-cover"><Icon name={entry.kind}/>{entry.kind==='folder'?'文件夹':'系列'}</div>:kind==='asset'?<RouteImage asset={record} source={source}/>:<div className="thumb-sheet"
              style={{aspectRatio:draft?`${draft.canvas.width}/${draft.canvas.height}`:undefined,
                background:draft?paperBackgroundCSS(draft):'#fff'}}>
              {!record.isSnapshot?<IndependentWorkCover design={workCoverDesign(record)}
                title={record.title} source={source}/>:null}
              {src?<img className="work-reference" src={src} alt={record.title}/>:null}
              {record.isSnapshot&&!src?<SceneCover
                draft={draft} asset={id=>state.assets.find(item=>item.id===id)} source={source}
                snapshotOnly cloudEnabled={cloudEnabled} localCover={()=>localCover?.(record)}
                loadLocalCover={loadLocalCover?()=>loadLocalCover(record):undefined}
                projectID={record.id} revision={record.updatedAt}/>:null}
            </div>}
            {choosing?<span className="batch-check">{selected.has(entry.id)?'☑':'□'}</span>:null}
          </div>
          <div className="card-body"><h3>{record.title}</h3>
            <p>{new Date(entry.date).toLocaleDateString()} 删除</p>
            <div className="deleted-actions"><button type="button" className="btn"
              data-recover={entry.id} disabled={busy} onClick={event=>{event.stopPropagation();void act([entry.id],true);}}>恢复</button>
              <button type="button" className="btn danger" data-remove={entry.id}
                disabled={busy} onClick={event=>{event.stopPropagation();void act([entry.id],false);}}>移除恢复记录</button></div>
          </div>
        </article>;
      }):<p className="empty">没有最近删除的{kind==='asset'?'素材':'作品'}。</p>}
    </section><div ref={reveal.marker} className="catalog-reveal-marker" aria-hidden="true"/>
    <p className="deleted-retention-note">最近删除保留 30 天；已引用的作品仍可使用该素材。云端无引用文件满 30 天并经核对后回收。</p>
    <div className="swift-tray manage library-management-tray deleted-selection-tray"
      hidden={!choosing}><strong>已选 {selected.size} 项</strong>
      <button type="button" className="btn" data-trash-all disabled={busy}
        onClick={()=>setSelected(new Set(records.map(entry=>entry.id)))}><span className="selection-action-label">全选页面</span></button>
      <button type="button" className="btn" data-trash-clear disabled={busy||!selected.size}
        onClick={()=>setSelected(new Set())}><span className="selection-action-label">清空选择</span></button>
      <button type="button" className="btn" data-trash-recover disabled={busy||!selected.size}
        onClick={()=>void act([...selected],true)}><span className="selection-action-label">恢复所选</span></button>
      <button type="button" className="btn danger" data-trash-remove disabled={busy||!selected.size}
        onClick={()=>void act([...selected],false)}><span className="selection-action-label">移除恢复记录</span></button>
    </div>
  </>;
}

const splitTemplateTags=value=>[...new Set(String(value||'').split(/[,，、\n]/)
  .map(part=>part.trim()).filter(Boolean))];

const journalTemplateHasCase=item=>!!(item?.exampleBlobId||item?.exampleImagePath||
  item?.examplePresetPath||item?.exampleSourceNumbers?.length);

function JournalTemplateVisual({item,side='template',db,accountId,detail=false}){
  const host=useRef(null);
  const [visible,setVisible]=useState(detail);
  const [attempt,setAttempt]=useState(0);
  const [url,setURL]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>{
    if(detail){setVisible(true);return;}
    if(typeof IntersectionObserver!=='function'){setVisible(true);return;}
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting)){setVisible(true);observer.disconnect();}
    },{rootMargin:'300px'});
    if(host.current)observer.observe(host.current);
    return ()=>observer.disconnect();
  },[detail,item.id,side]);
  useEffect(()=>{
    if(!visible)return;
    let active=true;
    const staticPath=side==='case'?item.exampleImagePath:item.templateImagePath;
    if(staticPath){setURL(staticPath);setError('');return;}
    const id=side==='case'?item.exampleBlobId:item.templateBlobId;
    const panel=journalTemplatePanel(item,side);
    const presetPath=side==='case'?item.examplePresetPath:null;
    if(!id&&!panel&&!presetPath){setError('图片暂不可用');return;}
    setURL('');setError('');
    void (id?journalTemplateImageURL(db,accountId,id,detail?null:480):
      presetPath?loadJournalTemplateCase(presetPath,{accountId}):
      loadJournalPresetPanel(panel,{accountId,edge:detail?null:480}))
      .then(result=>{if(!result)throw Error('图片暂不可用');if(active)setURL(result);})
      .catch(issue=>{if(active)setError(issue.message||'图片暂不可用');});
    return ()=>{active=false;};
  },[visible,attempt,item.id,side,db,accountId,detail]);
  return <div ref={host} className={detail?'journal-template-detail-image':'card-image'}>
    {url?<img src={url} alt={`${item.title}${side==='case'?(item.exampleIsReference?' 案例参考':' 真实案例'):' 基本模板'}`}/>:error?
      <div className="journal-template-fallback"><strong>{item.title}</strong>
        <p>{item.structure}</p><small>{error}{detail?' · 可重试':' · 点击查看结构'}</small>
        {detail?<button type="button" className="btn mini"
          onClick={()=>setAttempt(value=>value+1)}>重新载入图片</button>:null}</div>:
      item.templateBlobId||side==='case'?<span className="journal-template-loading">
        {side==='case'?'载入对应案例…':'载入模板…'}</span>:
        <div className="journal-template-outline">{item.title}</div>}
  </div>;
}

const templateRoleName={focal:'主视觉',secondary:'辅助图',background:'底纸',information:'信息区',
  accent:'装饰',decoration:'图形装饰',material:'素材位',marker:'标记',connector:'连接',divider:'分隔',title:'标题',text:'正文',
  paper:'纸张',photo:'照片',figure:'异形主体',tape:'胶带',strip:'纸条',circle:'圆形点缀',graphic:'图形',number:'数字',
  'backing-paper':'底层纸张','generated-graphic':'图形装饰','writing-card':'书写卡','printed-card':'印刷卡',
  'large-scene-photo':'主画面','large-irregular-photo':'主画面','small-scene-photo':'小幅画面',
  'irregular-photo':'主题画面','scene-photo':'主题画面','small-scene-card':'图像卡片',
  'square-scene-card':'方形卡片','large-irregular-flower':'异形主体','irregular-subject':'异形主体'};
const templateKindName={photo:'照片',sticker:'贴纸',paper:'纸张',card:'卡片',ticket:'票据',
  note:'便签',tape:'胶带',stamp:'印章',text:'文字',decoration:'装饰',figure:'异形主体',
  'plain-paper':'纯色纸','pattern-paper':'花纹纸','writing-card':'书写卡','printed-card':'印刷卡',
  'date-card':'日期卡','support-card':'衬卡',accent:'点缀',strip:'纸条',clip:'夹子',
  number:'数字素材',numeral:'数字贴纸',vellum:'硫酸纸','translucent-paper':'透明纸'};
const templateGateName={visualRoles:'素材作用',physicalSizeMm:'原始尺寸',visualSizeRatio:'可见尺寸比例',
  sizeRatio:'尺寸比例',longSideRatio:'长边比例',shortSideRatio:'短边比例',positionShiftMm:'位置偏差',kind:'素材类型',shape:'外形',
  'mainColor.lightness':'颜色亮度',writableAreaRatio:'可书写面积',preservation:'完整性',
  title:'素材名称',lengthToWidthRatio:'长宽比',textOverlapRatio:'文字遮挡比例',wholeSubject:'完整主体'};
const templateRuleName={containsOneOf:'符合任一',nativeSizeWithinPage:'不超过页面',range:'范围内',
  minimum:'宽/高下限',atMost:'≤',atLeast:'≥',equals:'等于',matches:'包含',
  minimumEitherOrientation:'满足任一尺寸',excludesTitle:'名称不包含'};
const templateScoreName={role:'角色权重',size:'尺寸权重',position:'位置权重',figure:'异形主体加分',
  cropPenalty:'裁切扣分',wholeSubjectBonus:'完整主体加分',photoRole:'照片角色加分',
  subject:'题材加分',motif:'图案加分',rolePriority:'角色优先级',sizeFit:'尺寸贴合度',
  positionFit:'位置贴合度',textCollisionPenalty:'遮挡文字扣分',semanticBonus:'内容吻合加分'};
const formatTemplateValue=value=>Array.isArray(value)?value.map(item=>Array.isArray(item)?`[${item.join(' × ')}]`:item).join(' / '):String(value);
function JournalTemplateBasic({item,composition,activeID,setActiveID,db,accountId}){
  if(composition?.type!=='new')return <JournalTemplateVisual item={item} db={db} accountId={accountId} detail/>;
  const eligible=composition.elements.filter(element=>element.box.every(Number.isFinite));
  return <div className="journal-template-basic" data-tool-template-id={composition.toolTemplateId}>
    <div className="journal-template-basic-stage" style={{aspectRatio:composition.aspect}}>
      <JournalTemplateVisual item={item} db={db} accountId={accountId} detail/>
      {eligible.map((element,index)=>{
        const [x,y,w,h]=element.box,role=templateRoleName[element.role]||element.role;
        return <button key={element.id} type="button" data-slot-id={element.id}
          className={`journal-template-basic-hit${activeID===element.id?' selected':''}`}
          title={`${role} · ${element.id}`} aria-label={`查看${role} ${element.id}的替换规则`}
          onClick={()=>setActiveID(element.id)}
          style={{left:`${x*100}%`,top:`${y*100}%`,width:`${w*100}%`,height:`${h*100}%`,zIndex:index+1}}/>;
      })}
    </div>
    <p className="journal-template-basic-hint">点击画面中的对象，查看实际替换规则；未选中时显示模板默认成品。</p>
    <div className="journal-template-slot-list" aria-label="模板对象">
      {composition.elements.map(element=><button type="button" key={element.id}
        data-slot-select={element.id} className={activeID===element.id?'selected':''}
        onClick={()=>setActiveID(element.id)}>{templateRoleName[element.role]||element.role} · {element.id}</button>)}
    </div>
  </div>;
}
function JournalTemplateSlotInspector({active,onClose}){
  return <section className="journal-template-basic-inspector" data-inspected-slot={active.slotId}>
      <div className="journal-template-basic-inspector-head"><strong>{templateRoleName[active.role]||active.role} · {active.slotId}</strong>
        <button type="button" className="btn mini" onClick={onClose}>取消选择</button></div>
      <div className="journal-template-basic-facts">
        <span>页面 <b>{active.page==='left'?'左页':active.page==='right'?'右页':'单页'}</b></span>
        <span>目标尺寸 <b>{active.targetMm?.map(v=>Math.round(v*10)/10).join(' × ')} mm</b></span>
        {active.slotWeight!==null?<span>模板权重 <b>{active.slotWeight}</b></span>:null}
        <span>默认对象 <b>{active.defaultInput}</b></span>
      </div>
      <h3>替换条件</h3>
      {active.gates.length?<div className="journal-template-basic-table">
        {active.gates.map((gate,index)=><div key={`${gate.field}-${index}`}>
          <span>{templateGateName[gate.field]||gate.field}</span><code>{templateRuleName[gate.rule]||gate.rule} {gate.field==='visualRoles'?gate.value.map(role=>templateKindName[role]||role).join(' / '):formatTemplateValue(gate.value)}{gate.when?` · 条件 ${gate.when}`:''}{gate.exception?` · 例外 ${gate.exception}`:''}</code>
        </div>)}
      </div>:<p>此对象由模板生成，可直接编辑；不参与素材替换。</p>}
      {active.acceptedRoles.length?<><h3>评分方式</h3><div className="journal-template-basic-table">
        {Object.entries(active.score).filter(([key])=>!['minimum','defaultScore'].includes(key)).map(([key,value])=><div key={key}><span>{templateScoreName[key]||key}</span><code>{String(value)}</code></div>)}
      </div><p>合格线 {active.threshold}；无合适素材时使用模板默认对象{active.fallback.score!==undefined?`（基础分 ${active.fallback.score}）`:''}。{active.automaticPaper?'此纸张槽位仅在明确指定素材时替换。':''}</p></>:null}
      <h3>当前素材匹配</h3>
      {active.acceptedRoles.length?<p>仅显示通过替换条件且达到合格线的素材，按得分从高到低排列。</p>:null}
      {active.candidateCount?<div className="journal-template-basic-candidates">{active.candidates.map(candidate=><div key={candidate.asset}>
        <b>{candidate.title}</b><span>得分 {candidate.score} · {candidate.sourceMm?.join(' × ')} mm · {candidate.method}</span>
      </div>)}{active.candidateCount>active.candidates.length?<small>其余 {active.candidateCount-active.candidates.length} 件未展开</small>:null}</div>:
        <p>当前素材库中没有通过条件的对象；保留默认对象。</p>}
      <h3>{active.replacement?.example?'合格素材的示例替换操作':active.replacement?'最高分素材替换后的画布操作':'默认对象的画布操作'}</h3>
      {active.replacement?.example?<p>示例素材按目标尺寸构造，得分 {active.replacement.score}；这只是演示匹配器和画布函数，不会加入素材库或作品。</p>:null}
      <div className="journal-template-basic-operation-flow">{(active.replacement?.operations||active.defaultOperations).map((op,index)=><span key={`${op.op}-${index}`}>{op.op}</span>)}</div>
      <pre className="journal-template-basic-operations">{JSON.stringify(active.replacement?.operations||active.defaultOperations,null,2)}</pre>
    </section>;
}

function JournalTemplateImport({db,onClose,onSaved,onError}){
  const [busy,setBusy]=useState(false);
  const closeRef=useRef(onClose);
  closeRef.current=onClose;
  useEffect(()=>{
    const modal=document.querySelector('#modal');
    const close=()=>closeRef.current();
    modal?.addEventListener('close',close);
    if(modal&&!modal.open)modal.showModal();
    return ()=>{modal?.removeEventListener('close',close);if(modal?.open)modal.close();};
  },[]);
  const host=document.querySelector('#modal-body');
  if(!host)return null;
  const save=async event=>{
    event.preventDefault();
    if(busy)return;
    setBusy(true);
    try{
      const form=new FormData(event.currentTarget);
      const record=await saveJournalUserTemplate(db,{
        title:String(form.get('title')||''),structure:String(form.get('structure')||''),
        tags:splitTemplateTags(form.get('tags')),
        styles:splitTemplateTags(form.get('styles')),
        purposes:splitTemplateTags(form.get('purposes'))
      },{templateImage:form.get('templateImage'),caseImage:form.get('caseImage')?.size?
        form.get('caseImage'):null});
      onSaved(record);
      onClose();
    }catch(error){onError(error);}finally{setBusy(false);}
  };
  return createPortal(<><div className="dialog-head"><h2>导入模板与案例</h2>
      <DetailBackButton data-template-import-back onClick={onClose}>返回模板</DetailBackButton></div>
    <form className="stack journal-template-import" onSubmit={save}>
      <label>模板名称<input name="title" maxLength="80" required placeholder="例如：双列时间轴"/></label>
      <label>结构说明<textarea name="structure" required placeholder="简述主图、文字、装饰与阅读顺序"/></label>
      <label>检索标签（逗号分隔）<input name="tags" required placeholder="例如：时间轴、密集拼贴"/></label>
      <label>适用风格（逗号分隔）<input name="styles" placeholder="例如：复古旧物"/></label>
      <label>适用用途（逗号分隔）<input name="purposes" placeholder="例如：日常记录"/></label>
      <label>基本模板图片<input name="templateImage" type="file" accept="image/png,image/jpeg,image/webp" required/></label>
      <label>对应真实案例图片（可选）<input name="caseImage" type="file" accept="image/png,image/jpeg,image/webp"/></label>
      <p>两张图片仅存于当前账号的私有存储，不会作为可使用素材或作品。</p>
      <button type="submit" className="btn primary" data-template-save disabled={busy}>
        {busy?'正在保存…':'保存模板'}</button>
    </form></>,host);
}

function DetailBackButton({children,onClick,...props}){
  return <button type="button" className="detail-back" onClick={onClick} {...props}>
    <svg className="shiye-icon" data-shiye-icon="back" aria-hidden="true" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg>
    <span>{children}</span>
  </button>;
}

export function JournalTemplatesPage({state,db,viewState,onTabChange,onToast}){
  const [filters,setFilters]=useState(()=>({query:'',status:'all',sort:'default-asc',
    ...(viewState.templateFilters||{}),
    type:['new','old','mine','all'].includes(viewState.templateFilters?.type)?viewState.templateFilters.type:'new'}));
  const [selectedID,setSelectedID]=useState(viewState.templateID||null);
  const [side,setSide]=useState(viewState.templateSide||'template');
  const [activeSlotID,setActiveSlotID]=useState(null);
  const [importOpen,setImportOpen]=useState(false);
  const listScroll=useRef(null);
  const [,forceRefresh]=useState(0);
  const accountID=state.accountId;
  const catalog=[...executableJournalTemplates(),...presetJournalTemplates().map(item=>({...item,origin:'reference',type:'old'})),
    ...(state.userTemplates||[]).map(item=>({...item,type:'mine'}))];
  const selected=catalog.find(item=>item.id===selectedID);
  const change=next=>{
    const value={...filters,...next};setFilters(value);viewState.templateFilters=value;
    setSelectedID(null);viewState.templateID=null;
  };
  useLayoutEffect(()=>{
    if(selectedID)window.scrollTo(0,0);
    else if(listScroll.current!==null){window.scrollTo(0,listScroll.current);listScroll.current=null;}
  },[selectedID]);
  const choose=item=>{listScroll.current=window.scrollY;setSelectedID(item.id);setActiveSlotID(null);viewState.templateID=item.id;
    setSide('template');viewState.templateSide='template';};
  const found=catalog.filter(item=>{
    const query=filters.query.trim().toLocaleLowerCase();
    const typeOK=filters.type==='all'||filters.type===item.type;
    const hasCase=journalTemplateHasCase(item);
    const statusOK=filters.status==='all'||filters.status==='with-case'&&hasCase||
      filters.status==='without-case'&&!hasCase;
    return typeOK&&statusOK&&(!query||templateIndexText(item).includes(query));
  }).sort((a,b)=>{
    const direction=filters.sort.endsWith('asc')?1:-1;
    return direction*(filters.sort.startsWith('name')?
      a.title.localeCompare(b.title,'zh-CN'):catalog.indexOf(a)-catalog.indexOf(b));
  });
  const basis=filters.sort.startsWith('name')?'name':'default';
  const order=filters.sort.endsWith('asc')?'asc':'desc';
  const controls=[
    ['类型','▦',filters.type,[['new','新模板'],['old','旧模板'],['mine','我的模板'],['all','全部类型']],
      value=>change({type:value})],
    ['状态','☷',filters.status,[['all','全部状态'],['with-case','有对应案例'],
      ['without-case','暂无案例']],value=>change({status:value})],
    ['排序依据','≡',basis,[['default','默认顺序'],['name','名称']],
      value=>change({sort:value+'-'+order})],
    ['排序顺序',order==='asc'?'↑':'↓',order,[['desc','降序'],['asc','升序']],
      value=>change({sort:basis+'-'+value})]
  ];
  const available=journalTemplateHasCase(selected);
  const composition=journalTemplateComposition(selected);
  const activeSide=side==='case'&&available?'case':'template';
  const showCase=activeSide==='case';
  const inspected=activeSlotID&&composition?.type==='new'&&!showCase?
    inspectJournalTemplateSlot(composition.toolTemplateId,activeSlotID,state.assets):null;
  return <div className="works-page">{!selected?<div className="catalog-toolbar">
    <PageHeading title="我的作品"/>
    <CatalogTabs tabs={WORK_TABS} active="templates" onChange={onTabChange}/>
    <div className="filters journal-template-filters" data-template-filters="true">
      <input type="search" id="work-search" placeholder="搜索模板名称或标签"
        aria-label="搜索模板" value={filters.query}
        onChange={event=>change({query:event.currentTarget.value})}/>
      <div className="four-filter-controls">{controls.map(([heading,glyph,value,options,update])=><ReactFilterMenu
        key={heading} heading={heading} glyph={glyph} value={value} options={options}
        toggle={heading==='排序顺序'} onChange={update}/>)}</div>
      <span className="catalog-total">{found.length} 个模板</span>
    </div></div>:null}
    <div className={`grid works-grid journal-template-grid ${selected?'journal-template-detail':''}`}>
      {selected?<article className="journal-template-detail-card detail-page">
        <div className="detail-topline"><DetailBackButton data-template-back onClick={()=>{
          setSelectedID(null);viewState.templateID=null;
        }}>返回模板</DetailBackButton><span className="detail-category">{selected.type==='new'?'新模板':selected.type==='mine'?'我的模板':'旧模板'}</span></div>
        <section className="detail-columns"><div className="journal-template-preview">
        <div className="journal-template-switch" role="tablist" aria-label="模板展示方式">
          <button type="button" className={`btn ${activeSide==='template'?'primary':''}`}
            role="tab" aria-selected={activeSide==='template'}
            data-template-side="template" onClick={()=>{setSide('template');viewState.templateSide='template';}}>
            基本模板</button>
          {available?<button type="button" className={`btn ${showCase?'primary':''}`}
            role="tab" aria-selected={showCase}
            data-template-side="case"
            onClick={()=>{setSide('case');setActiveSlotID(null);viewState.templateSide='case';}}>{selected.exampleIsReference?'案例参考':'真实案例'}</button>:null}
        </div>{showCase?<JournalTemplateVisual key={`${selected.id}:case`} item={selected}
          side="case" db={db} accountId={state.accountId} detail/>:
          <JournalTemplateBasic key={selected.id} item={selected} composition={composition}
            activeID={activeSlotID} setActiveID={setActiveSlotID}
            db={db} accountId={state.accountId}/>}
        </div><div className="detail-copy">{inspected?<JournalTemplateSlotInspector active={inspected}
          onClose={()=>setActiveSlotID(null)}/>:<><div className="eyebrow">A LITTLE PIECE OF EVERYDAY</div>
          <h1>{selected.title}</h1><p className="detail-description">{selected.structure}</p>
          <div className="detail-facts"><div><small>模板类型</small><span>{selected.type==='new'?'新模板':selected.type==='mine'?'我的模板':'旧模板'}</span></div>
          <div><small>元素</small><span>{composition?`${composition.elements.length} 个位置`:'尚未定义'}</span></div>
          <div><small>适用风格</small><span>{selected.styles?.join('、')||'自由'}</span></div>
          <div><small>适用内容</small><span>{selected.purposes?.join('、')||'不限'}</span></div></div>
          <div className="journal-template-tags detail-tags">
          {(selected.tags||[]).map(tag=><span className="chip" key={tag}>{tag}</span>)}
        </div></>}</div></section></article>:<><button type="button" className="card work-entry journal-template-import-card"
          data-template-import onClick={()=>setImportOpen(true)}><div className="card-image">＋</div>
          <div className="card-body"><h3>导入模板与案例</h3><p>添加自己的模板图片</p></div>
        </button>
        {found.length?found.map(item=><button type="button" key={item.id}
          className="card journal-template-card" data-template-id={item.id}
          onClick={()=>choose(item)}>
          <JournalTemplateVisual item={item} db={db} accountId={state.accountId}/>
          <div className="card-body"><h3>{item.title}</h3>
            <p>{item.type==='new'?'新模板':item.type==='mine'?'我的模板':'旧模板'}{' · '}
              {item.exampleIsReference?'有案例参考':journalTemplateHasCase(item)?'有对应案例':'暂无案例'}</p>
            <div className="journal-template-tags">{item.tags.slice(0,3).map(tag=><span
              className="chip" key={tag}>{tag}</span>)}</div></div>
        </button>):<p className="empty">没有匹配的模板，试试其他标签。</p>}</>}
    </div>
    {importOpen?<JournalTemplateImport db={db} onClose={()=>setImportOpen(false)}
      onSaved={record=>{if(state.accountId!==accountID)return;
        state.userTemplates=[...(state.userTemplates||[]),record];
        forceRefresh(value=>value+1);choose(record);
        onToast('模板已在本机暂存，正在后台同步');}}
      onError={error=>onToast(error.message)}/>:null}
  </div>;
}

function PaperSizeOptions({includeNone=false,includeCustom=true}){
  const groups=[...new Set(paperPresets.map(preset=>preset.group))];
  return <>{includeNone&&includeCustom?<option value="custom">自定义背景尺寸</option>:null}
    {groups.map(group=><optgroup key={group} label={group}>{paperPresets.filter(preset=>preset.group===group)
      .map(preset=><option key={preset.id} value={preset.id}>
        {preset.name} · {preset.width} × {preset.height} mm
      </option>)}</optgroup>)}
    {includeCustom&&!includeNone?<option value="custom">自定义背景尺寸</option>:null}</>;
}

function ImportPaperSizeAdjuster({width,height,disabled,onChange}){
  const [draft,setDraft]=useState({width:String(width),height:String(height)});
  const [locked,setLocked]=useState(true);
  const ratio=useRef(width>0&&height>0?width/height:1);
  useEffect(()=>{setDraft({width:String(width),height:String(height)});if(width>0&&height>0)ratio.current=width/height;},[width,height]);
  const commit=(axis,raw)=>{
    const value=Math.max(0,Math.min(10000,Number(raw)||0));
    const next={width:Number(draft.width)||0,height:Number(draft.height)||0,[axis]:value};
    if(locked){
      const aspect=ratio.current||1;
      next[axis==='width'?'height':'width']=value===0?0:
        Math.round((axis==='width'?value/aspect:value*aspect)*10)/10;
    }
    setDraft({width:String(next.width),height:String(next.height)});
    onChange('customImportSize',next);
  };
  return <div className="import-custom-size">
    {['width','height'].map(axis=><div className="import-paper-size-field" key={axis}>
      <label htmlFor={`import-paper-${axis}`}>{axis==='width'?'宽':'高'}</label>
      <span className="import-paper-number"><input id={`import-paper-${axis}`} type="number" min="0" max="10000" step="0.1" value={draft[axis]}
        disabled={disabled} onChange={event=>{
          const value=event.target.value;
          setDraft(current=>({...current,[axis]:value}));
          if(value!==''&&!value.endsWith('.')&&Number.isFinite(Number(value)))commit(axis,value);
        }}
        onBlur={event=>commit(axis,event.target.value)} onKeyDown={event=>{if(event.key==='Enter')event.currentTarget.blur();}}/><span>mm</span></span>
      <input type="range" aria-label={`滑动调整纸张${axis==='width'?'宽度':'高度'}`} min="0"
        max={Math.max(500,Math.ceil((Number(draft[axis])||0)/100)*100)} step="1"
        value={Number(draft[axis])||0} disabled={disabled}
        onChange={event=>commit(axis,event.target.value)}/>
    </div>)}
    <label className="import-paper-size-lock">锁定宽高比<input type="checkbox" checked={locked} disabled={disabled}
      onChange={event=>{if(event.target.checked){const w=Number(draft.width),h=Number(draft.height);ratio.current=w>0&&h>0?w/h:1;}setLocked(event.target.checked);}}/></label>
  </div>;
}

function LibraryPage({browser,header,state,source,kindName,format,onAction,tab,onTabChange,
  selection,onSelectionToggle,onFilter,onBatchAction,onBatchError,onEditAsset,inventoryDialogProps}){
  const [,setRevision]=useState(0);
  const [query,setQuery]=useState(state.query||'');
  const inventoryIndex=inventoryCountIndex(state.inventoryRecords);
  useEffect(()=>{
    const refresh=()=>setRevision(revision=>revision+1);
    window.addEventListener('shiye-library-refresh',refresh);
    window.addEventListener('shiye-selection-refresh',refresh);
    return ()=>{window.removeEventListener('shiye-library-refresh',refresh);
      window.removeEventListener('shiye-selection-refresh',refresh);};
  },[]);
  const selectedOnly=selectionActive(selection,'asset')&&selection.showOnlySelected;
  const {review,index,plan,id}=browser;
  const page=selectedOnly?catalogVisibleItems('library:selected',state.assets.filter(asset=>
    (review?plan.included:selection.selected).has(asset.id)&&!asset.isProjectInternal&&!asset.hidden),state.preferences.maxPageItems):
    libraryPageData(id||browser.filtered?{...state,seriesID:'all',assets:scopedAssets(index,id)}:state);
  const pageKey=selectedOnly?'library:selected':'library';
  const allItems=page.items;
  const reveal=useCatalogReveal(`${state.accountId}:${pageKey}:${state.query}:${state.kind}:${state.status}:${state.seriesID}:${state.catalogKindFilter}:${state.catalogStatusFilter}:${state.sort}`,allItems.length);
  const items=allItems.slice(0,reveal.count);
  const selecting=selectionActive(selection,'asset');
  const selectionBrush=useCatalogSelectionBrush(selecting&&!review,items,selection);
  const addingSeries=state.addingToSeries?
    state.series.find(entry=>entry.id===state.addingToSeries):null;
  const choosing=!!addingSeries;
  const sortBasis=state.sort.startsWith('name')?'name':state.sort.startsWith('updated')?'updated':
    state.sort.startsWith('relevance')?'relevance':state.sort.startsWith('usage')?'usage':
    state.sort.startsWith('stock')?'stock':'added';
  const sortOrder=['name','oldest','updated-oldest','relevance-asc','usage-asc','stock-asc'].includes(state.sort)?'asc':'desc';
  const change=(key,value)=>onFilter(key,value);
  const changeSort=(basis,order)=>change('sort',basis==='relevance'?
    order==='asc'?'relevance-asc':'relevance':basis==='name'?
    order==='asc'?'name':'name-desc':basis==='updated'?
    order==='asc'?'updated-oldest':'updated':basis==='usage'||basis==='stock'?
    order==='asc'?`${basis}-asc`:basis:order==='asc'?'oldest':'newest');
  return <><div className="catalog-toolbar material-catalog-toolbar">
    {header}
    {review?<div className="library-summary">所选范围内的素材<span>{plan.included.size} 件</span></div>:
    <CatalogControls id="search" placeholder="搜索素材" query={query} total={page.total}
      onQueryChange={value=>{setQuery(value);change('query',value);}}
      filters={browser.filters} menuState={browser.menuState} sortOptions={materialSortOptions}
      sortValue={sortBasis} ascending={sortOrder==='asc'}
      onSortChange={value=>changeSort(value,sortOrder)}
      onAscendingChange={value=>changeSort(sortBasis,value?'asc':'desc')}/>}
  </div>
    <div {...selectionBrush} className={`grid asset-grid ${selecting?'batch-brush-enabled':''} ${selection.showOnlySelected&&selecting?'selection-results':''} ${state.preferences.display==='list'?'list-grid':''}`}>
      {!publicSite&&!browser.filtered&&!browser.id&&!choosing&&!(selecting&&selection.showOnlySelected)?<button className="card action-card" data-act="import" data-react-action="true"
        disabled={selecting} hidden={state.seriesID!=='all'||state.status!=='all'||state.kind!=='all'||!!state.query.trim()}
        onClick={()=>onAction('import')}>
        <div className="card-image">＋</div><div className="card-body"><h3>导入素材</h3><p>添加照片或文件</p></div>
      </button>:null}
      {!publicSite&&!browser.filtered&&!browser.id&&!choosing&&!(selecting&&selection.showOnlySelected)?<button className="card action-card" data-act="match-materials" data-react-action="true"
        disabled={selecting} hidden={state.seriesID!=='all'||state.status!=='all'||state.kind!=='all'||!!state.query.trim()}
        onClick={()=>onAction('match-materials')}>
        <div className="card-image">⌕</div><div className="card-body"><h3>使用素材</h3><p>在完成的手账中找出库内素材</p></div>
      </button>:null}
      {!items.length&&browser.filtered&&<p className="library-empty">当前范围没有符合筛选条件的素材</p>}
      {!items.length&&!browser.filtered&&browser.id===OUTSIDE&&<p className="library-empty">所有素材都已归入系列</p>}
      {items.map(asset=>{
        const revision=JSON.stringify([asset.title,asset.kind,asset.physicalWidthMM,asset.physicalHeightMM,
          asset.reviewStatus,asset.isFavorite,asset.blobId]);
        return <PressCard key={asset.id} className={`card ${selecting&&selection.selected.has(asset.id)?'batch-selected':''}`}
          data-card-revision={revision} data-act="detail"
          data-id={asset.id} data-react-action="true" aria-pressed={selecting?selection.selected.has(asset.id):undefined}
          holdDisabled={selecting||asset.isCreativePreset} onHold={()=>onEditAsset?.(asset.id)}
          onActivate={()=>{if(selecting){browser.pick(asset.id);}
            else onAction('detail',asset.id);}}>
          <div className="card-image"><RouteImage asset={asset} source={source}/>
            {review&&!selection.selected.has(asset.id)?<small className="library-inherited">随上级</small>:selecting?<span className="batch-check">{selection.selected.has(asset.id)?'☑':'□'}</span>:null}</div>
          <div className="card-body"><h3 className={!publicSite&&state.basket.includes(asset.id)?'in-matching-basket':''}>{asset.title}
            {!publicSite&&state.basket.includes(asset.id)?<span className="basket-card-check" aria-label="已加入搭配素材篮">✓</span>:null}{asset.isFavorite?<span className="card-favorite" aria-label="已收藏">♥</span>:null}</h3>
            <p className="asset-card-meta"><span>{kindName(asset.kind)} · {asset.physicalWidthMM?`${Math.round(asset.physicalWidthMM)} × ${Math.round(asset.physicalHeightMM)} mm`:'尺寸待确认'}</span><span className="asset-card-stock">余量 {stockCount(asset,inventoryIndex)}</span></p>
            <span className={`chip ${materialReviewStatus(asset)==='ready'?'':'warn'}`}>{asset.isCreativePreset?'预设':materialReviewStatus(asset)==='ready'?'已整理':'待检查'}</span>
          </div>
        </PressCard>;
      })}
    </div>
    <div ref={reveal.marker} className="catalog-reveal-marker" aria-hidden="true"/>
    {!addingSeries&&browser.tray(allItems.map(a=>a.id))}
    {addingSeries?<AddSeriesSelectionTray selection={selection} visibleIDs={items.map(asset=>asset.id)} onAction={onAction}/>:null}
  </>;
}

function CancelSeriesAddButton({onAction}){
  return <button type="button" className="btn library-select-toggle series-add-cancel"
    data-react-action="true" onClick={()=>onAction('series-add-cancel')}>取消</button>;
}

function AddSeriesSelectionTray({selection,visibleIDs,onAction}){
  const refresh=()=>window.dispatchEvent(new Event('shiye-selection-refresh'));
  return <div className="swift-tray manage library-management-tray" data-selection-mode="series-add">
      <strong>本次选中 {selection.selected.size} 件</strong>
      <button type="button" className="btn" disabled={!visibleIDs.length} onClick={()=>{
        for(const id of visibleIDs)selection.selected.add(id);refresh();
      }}><span className="selection-action-label">全选页面</span></button>
      <button type="button" className="btn" disabled={!selection.selected.size} onClick={()=>{
        selection.selected.clear();selection.showOnlySelected=false;refresh();
      }}><span className="selection-action-label">清空选择</span></button>
      <button type="button" className="btn" disabled={!selection.selected.size&&!selection.showOnlySelected}
        onClick={()=>onAction('series-add-view-selected')}>
        <span className="selection-action-label">{selection.showOnlySelected?'返回筛选':'查看所选'}</span></button>
      <button type="button" className="btn primary" disabled={!selection.selected.size}
        onClick={()=>onAction('series-add-confirm')}><span className="selection-action-label">加入系列</span></button>
    </div>;
}

export function WorksPage({state,projects:initialProjects,isUntouchedLegacyExample,assets:initialAssets,localCover,loadLocalCover,cloudEnabled,source,onAction,onCardsChanged,tab,onTabChange,
  selection,onSelectionToggle,viewState,onBatchAction,onBatchError,onEditWork,onPrefetchWork}){
  const [revision,setRevision]=useState(0);
  const projects=state?.projects||initialProjects,assets=state?.assets||initialAssets;
  const [filters,setFilters]=useState(()=>{
    const saved=viewState.workFilters||{query:'',kind:'all',status:'all',sort:'created-desc'};
    return {...saved,sort:saved.sort?.startsWith('access-')?
      saved.sort.replace('access-','created-'):saved.sort||'created-desc'};
  });
  useEffect(()=>{
    const refresh=()=>setRevision(value=>value+1);
    window.addEventListener('shiye-works-refresh',refresh);
    window.addEventListener('shiye-selection-refresh',refresh);
    return ()=>{
      window.removeEventListener('shiye-works-refresh',refresh);
      window.removeEventListener('shiye-selection-refresh',refresh);
    };
  },[]);
  useEffect(()=>{void import('fabric').catch(()=>{});},[]);
  const asset=id=>assets.find(entry=>entry.id===id);
  const list=projects.filter(project=>!isUntouchedLegacyExample(project)&&workInTab(project,tab))
    .filter(project=>{
      if(selection.selectionMode==='work'&&selection.showOnlySelected&&!selection.selected.has(project.id))return false;
      const query=filters.query.trim().toLocaleLowerCase();
      if(query&&!`${project.title} ${(project.styleTags||project.tags||[]).join(' ')}`.toLocaleLowerCase().includes(query))return false;
      return true;
    }).sort((a,b)=>compareWorksForCatalog(a,b,filters.sort));
  const reveal=useCatalogReveal(`${state.accountId}:works:${tab}:${filters.query}:${filters.kind}:${filters.status}:${filters.sort}`,list.length);
  const visible=list.slice(0,reveal.count);
  const selectionBrush=useCatalogSelectionBrush(selectionActive(selection,'work'),visible,selection);
  const visibleCardKeys=visible.map(project=>project.id).join('\u0000');
  useEffect(()=>{onCardsChanged?.();},[revision,visibleCardKeys,tab]);
  const sortBasis=filters.sort.split('-')[0],sortOrder=filters.sort.split('-')[1];
  const change=(key,value)=>{
    const next={...filters,[key]:value};viewState.workFilters=next;setFilters(next);
  };
  const sorts=[['created','最近创建'],['updated','最近修改'],['name','名称']];
  return <div className="works-page"><div className="catalog-toolbar material-catalog-toolbar">
    <MaterialTopbar tabs={WORK_TABS} active={tab} onChange={onTabChange}
      mode="work" selection={selection} onSelectionToggle={onSelectionToggle}
      selectionDisabled={false}/>
    <button hidden data-act="new-project" data-react-action="true" id="work-create" onClick={()=>onAction('new-project')}/>
    <button hidden data-act="import-work" data-react-action="true" id="work-import" onClick={()=>onAction('import-work')}/>
    <CatalogControls id="work-search" placeholder="搜索手帐名称或标签" query={filters.query}
      onQueryChange={value=>change('query',value)} total={list.length}
      sortOptions={sorts} sortValue={sortBasis} ascending={sortOrder==='asc'}
      onSortChange={value=>change('sort',value+'-'+sortOrder)}
      onAscendingChange={value=>change('sort',sortBasis+'-'+(value?'asc':'desc'))}/>
    </div><div {...selectionBrush} className={`grid works-grid work-book-gallery ${selectionActive(selection,'work')?'batch-brush-enabled':''}`}>
      {tab==='all'?<>
        <button type="button" className="card work-entry work-book-card" disabled={selectionActive(selection,'work')}
          onClick={()=>onAction('new-project')}>
          <div className="card-image"><span className="work-book-create-cover" aria-hidden="true"><svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M20 7v26M7 20h26"/></svg></span></div>
          <div className="card-body"><h3>新建手帐本</h3></div>
        </button></>:null}
      {tab!=='templates'&&visible.map((project,index)=>{
        const draft=workPages(project)[0]||project.drafts[0];
        const size=draft&&paperDimensions(draft.pageRatio);
        const pageWidth=size?.width||Math.round((draft?.physicalPageHeightMM||297)*
          (draft?.canvas?.width||0)/(draft?.canvas?.height||1)/(draft?.pageMode==='spread'?2:1));
        const pageHeight=size?.height||draft?.physicalPageHeightMM;
        const coverRatio=pageWidth>0&&pageHeight>0?pageWidth/pageHeight:3/4;
        const coverGeometry={width:`${Math.min(1,coverRatio/(3/4))*100}%`,
          height:`${Math.min(1,(3/4)/coverRatio)*100}%`,aspectRatio:coverRatio};
        const sizeName=paperPreset(draft?.pageRatio)?.name||'自定义尺寸';
        const sizeLabel=draft&&!project.isSnapshot&&pageWidth&&pageHeight?
          `${workDisplayMode(project)==='spread'?'双页':'单页'} · ${sizeName} · ${pageWidth} × ${pageHeight} mm`:null;
        const revision=JSON.stringify([project.title,project.updatedAt,project.lastOpenedAt,
          project.isSnapshot,project.isDraft,project.isUsed,project.isFavorite,
          project.coverStaticPath,project.coverBaselineUpdatedAt,project.snapshotBlobId,
          project.activeDraftID,project.coverDesign]);
        const independent=!project.isSnapshot;
        const coverDesign=workCoverDesign(project);
        const staticCover=project.isSnapshot?source(project.snapshotBlobId):null;
        const choosing=selectionActive(selection,'work');
        return <PressCard key={project.id} className={`card work-book-card ${choosing&&selection.selected.has(project.id)?'batch-selected':''}`}
          data-work-revision={revision} aria-pressed={choosing?selection.selected.has(project.id):undefined}
          data-act="open-project" data-id={project.id} data-react-action="true"
          onPointerEnter={()=>onPrefetchWork?.(project.id)}
          onTouchStart={()=>onPrefetchWork?.(project.id)}
          onFocus={()=>onPrefetchWork?.(project.id)}
          holdDisabled={choosing} onHold={()=>onEditWork?.(project.id)}
          onActivate={event=>{
            if(choosing){toggleSelected(selection,project.id);
              window.dispatchEvent(new Event('shiye-selection-refresh'));}
            else{
              const cover=event.currentTarget.querySelector('.work-reference');
              onAction('open-project',project.id,{entryPreview:!independent&&cover?.complete&&cover.naturalWidth>1?
                cover.currentSrc:null});
            }
          }}>
          <div className="card-image"><div className="work-book-shell" style={coverGeometry}><div className="thumb-sheet" style={{background:draft?paperBackgroundCSS(draft):'#fff'}}>
            {independent?<IndependentWorkCover design={coverDesign} title={project.title} source={source}/>:null}
            {staticCover?<img className="work-reference" loading={index<4?'eager':'lazy'} decoding="async"
              src={staticCover} alt={`${project.title} ${project.isSnapshot?'快照':'完整预览'}`}/>:null}
            {!staticCover&&!independent?<SceneCover draft={draft} asset={asset} source={source} priority={index<4}
              snapshotOnly cloudEnabled={cloudEnabled} localCover={()=>localCover(project)}
              loadLocalCover={loadLocalCover?()=>loadLocalCover(project):undefined}
              projectID={project.id} revision={project.updatedAt}/>:null}
          </div></div></div><div className="card-body"><div className="work-card-title-row"><h3>{project.title}</h3>
            <button className="work-card-more" data-no-batch-brush aria-label={`更多操作：${project.title}`} onClick={event=>{event.preventDefault();event.stopPropagation();onEditWork?.(project.id);}}>…</button></div>
            {sizeLabel?<p className="work-card-meta" title={sizeLabel}>{sizeLabel}</p>:null}</div>
        </PressCard>;
      })}
    </div><div ref={reveal.marker} className="catalog-reveal-marker" aria-hidden="true"/>
    <ReactSelectionTray selection={selection} mode="work" projects={projects}
      workTab={tab} visibleIDs={list.map(project=>project.id)}
      onAction={onBatchAction} onError={onBatchError}/>
  </div>;
}

export function LibraryBrowser(props){
  const browser=useLibraryBrowser(props);
  const {state,selection,kindName}=props;
  const change=(key,value)=>{
    if(!browser.filtered)selection.preFilterScroll=window.scrollY;
    return props.onFilter(key,value);
  };
  // The same open menu survives switching from hierarchy to material results.
  browser.menuState=useState(null);
  const status=[['all','全部状态'],['favorite','已收藏'],['ready','已整理'],['pendingReview','未整理'],
    ['consumable','是耗材'],['nonConsumable','非耗材'],['inStock','有余量'],['outOfStock','无余量'],
    ['inside','系列中'],['outside','未归入系列']];
  browser.filters=[
        {label:'类型',hideLabel:true,value:state.catalogKindFilter||'all',options:[['all','全部类型'],...materialKinds.map(([kind])=>[kind,kindName(kind)])],onChange:value=>change('catalogKindFilter',value)},
        {label:'状态',hideLabel:true,multiple:true,value:normalizeStatusFilter(state.catalogStatusFilter),options:status,onChange:value=>change('catalogStatusFilter',value)}
      ];
  browser.filtered=browser.filters.some(group=>group.value!=='all');
  const {id,index,view,review,choosing,pending,task}=browser;
  const current=index.groups.get(id);
  const filtering=browser.filtered&&!review&&!pending&&!choosing;
  const wasFiltering=useRef(filtering);
  useLayoutEffect(()=>{
    if(wasFiltering.current===filtering||review)return;
    wasFiltering.current=filtering;
    if(filtering)window.scrollTo(0,0);
    else{window.scrollTo(0,selection.preFilterScroll||0);selection.preFilterScroll=null;}
  },[filtering,review]);
  const header=<LibraryHeader browser={browser}>
    {choosing?<CancelSeriesAddButton onAction={props.onAction}/>:
      <SelectionToggle mode="library" selection={selection} onToggle={props.onSelectionToggle}/>}
  </LibraryHeader>;
  const shared={...props,browser,header};
  return <>
    {view==='flat'||pending||filtering||(id===OUTSIDE&&view==='group')?
      <LibraryPage {...shared} key={'flat:'+(id||'')+':'+review+':'+pending+':'+!!choosing} tab={selection.libraryTab}/>:
      view==='group'&&current&&!isFolder(current)?
      <SeriesContentsPage {...shared} key={id}/>:
      <SeriesPage {...shared} key={view+':'+(id||'')+':'+review}/>}
    {browser.notice}
    {task?.type==='edit'?<FolderEditor browser={browser}/>:task&&<LibraryDialog browser={browser}/>}
  </>;
}

function SeriesPage({state,browser,selection,source,seriesCovers,header,onAction,kindName}){
  const {index,id,view,review,plan,pick,enter}=browser;
  const {members,groups,children,materials,parent}=index;
  const current=groups.get(id),tree=view==='tree',active=selectionActive(selection,'series');
  const [opened,setOpened]=useState(()=>new Set(review?[]:selection.expandedGroups));
  const [query,setQuery]=useState(review?'':selection.seriesQuery||'');
  const [sort,setSort]=useState(seriesSortOptions.some(([v])=>v===selection.seriesSort)?selection.seriesSort:'created');
  const [ascending,setAscending]=useState(!!selection.seriesAscending);
  const drag=useGroupDrag(browser);
  const terms=assetSearchTerms(query),filtering=terms.length>0;
  const totals=useMemo(()=>seriesInventoryTotals([...materials.values()],state.projects,state.inventoryRecords),
    [materials,state.projects,state.inventoryRecords]);
  const folderCovers=useMemo(()=>tree?null:folderSamples(index),[tree,index]);
  const kind=x=>isFolder(x)?'folder':groups.has(x.id)?'series':'asset';
  const score=new Map();
  const searchable=x=>kind(x)==='series'?searchableSeries(x,members.get(x.id)||[]):x.title.toLowerCase();
  function compare(a,b){
    const av=totals.get(a.id),bv=totals.get(b.id);
    const diff=sort==='usage'||sort==='stock'?(av?.[sort]||0)-(bv?.[sort]||0):
      sort==='name'?a.title.localeCompare(b.title,'zh-CN'):
      sort==='relevance'&&terms.length?(score.get(a.id)||0)-(score.get(b.id)||0):
      (sort==='updated'?a.updatedAt||'':a.createdAt||'').localeCompare(sort==='updated'?b.updatedAt||'':b.createdAt||'');
    return (ascending?diff:-diff)||a.id.localeCompare(b.id);
  }
  function matches(x){
    if(!terms.length)return true;
    const text=searchable(x);
    if(!terms.every(t=>text.includes(t)))return false;
    score.set(x.id,terms.reduce((n,t)=>n+(x.title.toLowerCase().includes(t)?10:1),0));return true;
  }
  // The direction applies only within a type, including flattened search hits.
  const priority={folder:0,series:1,asset:2};
  const order=(a,b)=>priority[kind(a)]-priority[kind(b)]||
    Number(b.id===OUTSIDE)-Number(a.id===OUTSIDE)||compare(a,b);
  const selectedTree=new Map();
  if(review&&tree){
    for(const x of [...plan.objects,...[...plan.included].map(k=>materials.get(k))]){
      const p=index.path(parent.get(x.id)).reverse().find(k=>selection.selected.has(k))||null;
      if(!selectedTree.has(p))selectedTree.set(p,[]);
      selectedTree.get(p).push(x);
    }
  }
  const next=k=>review?selectedTree.get(k)||[]:children.get(k)||members.get(k)||[];
  const rootRows=review?tree?next(null):plan.objects:current&&!isFolder(current)?[current]:
    children.get(id)||[];
  const rows=[];
  function visit(entries,depth){
    for(const x of entries.filter(matches).sort(order)){
      rows.push({x,depth});
      if(tree&&opened.has(x.id))visit(next(x.id),depth+1);
    }
  }
  if(filtering&&tree){
    const candidates=rootRows.slice();
    for(const x of candidates)if(groups.has(x.id)){
      for(const child of next(x.id))candidates.push(child);
    }
    for(const x of candidates.filter(matches).sort(order))rows.push({x,depth:0});
  }else visit(rootRows,0);
  const reveal=useCatalogReveal([state.accountId,view,id,query,sort,ascending,review].join(':'),rows.length);
  const visible=rows.slice(0,reveal.count);
  const selectionBrush=useCatalogSelectionBrush(active&&!tree,visible.map(r=>r.x),selection);
  const toggle=k=>{
    const changed=new Set(opened);
    changed.has(k)?changed.delete(k):changed.add(k);
    if(!review)selection.expandedGroups=[...changed];
    setOpened(changed);
  };
  const change=(key,set)=>value=>{if(!review)selection[key]=value;set(value);};
  function open(x){
    if(kind(x)==='asset')return active?pick(x.id):onAction('detail',x.id);
    if(review||x.id===id)return toggle(x.id);
    enter(x.id);
  }
  return <><div className="catalog-toolbar material-catalog-toolbar">
    {header}
    {review?<div className="library-summary">{tree?'所选对象及其素材':'已选文件夹与系列'}<span>{tree?plan.objects.length+plan.included.size:rows.length} 项</span></div>:
      <CatalogControls id="series-search" placeholder={tree?'搜索此目录':'搜索分组'} query={query} total={rows.length}
        onQueryChange={change('seriesQuery',setQuery)}
        filters={browser.filters} menuState={browser.menuState}
        sortOptions={seriesSortOptions} sortValue={sort} ascending={ascending}
        onSortChange={change('seriesSort',setSort)} onAscendingChange={change('seriesAscending',setAscending)}/>}
  </div>
  {!rows.length&&<p className="library-empty">{review?'当前视图没有选中的项目':filtering?'没有匹配的项目':'这里还是空的，点右上角「···」添加'}</p>}
  <div {...drag.events} className="library-entries">
    {tree?<nav className="tree6" aria-label="当前位置的目录">{visible.map(({x,depth})=>{
      const k=kind(x),asset=k==='asset',child=asset?[]:next(x.id),image=asset?x:members.get(x.id)?.[0];
      const checked=selection.selected.has(x.id),inherited=review&&!checked;
      return <div className={'node6 n9 '+k+(checked?' checked':'')+(drag.target===x.id?' drop-here':'')}
        key={x.id} data-group-id={asset?undefined:x.id} style={{'--depth':Math.min(depth,5)}}>
        {child.length&&!filtering?<button className="twist" aria-expanded={opened.has(x.id)}
          aria-label={(opened.has(x.id)?'折叠':'展开')+x.title} onClick={()=>toggle(x.id)}><Icon name="right"/></button>:<i/>}
        <button type="button" className="tree-label" onClick={()=>open(x)}>
          {image?<span className="tiny-print"><RouteImage asset={image} source={source}/></span>:<Icon name={k}/>}
          <span>{x.title}</span><small>{asset?inherited?'随上级':kindName(x.kind):child.length+(k==='series'?' 件':' 项')}</small>
        </button>
        {active&&<button className="node-pick" aria-pressed={checked} disabled={inherited} aria-label={'选择'+x.title} onClick={()=>pick(x.id)}>
          <b>{checked?<Mark name="tick" size={14}/>:inherited?'–':null}</b></button>}
      </div>;
    })}</nav>:
      <div {...selectionBrush} className={'grid series-grid sy-grid'+(active?' batch-brush-enabled':'')+(state.preferences.display==='list'?' list-grid':'')} data-react-page="series">
      {visible.map(({x},i)=>{
        const folder=isFolder(x),checked=selection.selected.has(x.id),items=members.get(x.id)||[],kids=children.get(x.id)||[];
        const nr=kids.filter(isFolder).length;
        return <div key={x.id} className={'card entry-card'+(folder?' sy-folder':'')+(checked?' batch-selected':'')+(drag.target===x.id?' drop-here':'')} data-group-id={x.id}>
          <button className="entry-cover" data-act={folder?'folder-detail':'series-detail'} data-id={x.id} data-react-action="true"
            aria-label={(active?'选择':'打开')+x.title} aria-pressed={active?checked:undefined} onClick={()=>active?pick(x.id):enter(x.id)}>
            {folder?<FolderCover layout={x.coverLayout} samples={folderCovers.get(x.id)} defaultCoverLayout={state.preferences.seriesCoverLayout} account={state.accountId} source={source} priority={i<2}/>:
              <SeriesCover series={x} assets={items} seriesCovers={seriesCovers} defaultCoverLayout={state.preferences.seriesCoverLayout}
                account={state.accountId} source={source} priority={i<2}/>}
            {active&&<span className="batch-check">{checked?'☑':'□'}</span>}
          </button>
          <div className="card-body entry-info" data-no-batch-brush=""><button className="entry-open" aria-label={'进入'+x.title} onClick={()=>enter(x.id)}>
            <h3><span className="series-card-name">{x.title}</span><span className="enter-link">{active?'进入':''} →</span></h3></button>
            <p>{folder?folderCountLabel(nr,kids.length-nr):items.length+' 件素材'}</p>
          </div>
        </div>;
      })}</div>}
    {drag.ghost}
  </div>
  <div ref={reveal.marker} className="catalog-reveal-marker" aria-hidden="true"/>
  {browser.choosing?<AddSeriesSelectionTray selection={selection} visibleIDs={[]} onAction={onAction}/>:browser.tray(rows.map(({x})=>x.id))}
  </>;
}

function SeriesContentsPage({browser,header,state,source,kindName,format,onAction,selection,onSelectionToggle,
  onEditSeries,onAddSeries,onBatchAction,onBatchError,onEditAsset,inventoryDialogProps}){
  const [,setRevision]=useState(0);
  useEffect(()=>{
    const refresh=()=>setRevision(revision=>revision+1);
    window.addEventListener('shiye-selection-refresh',refresh);
    window.addEventListener('shiye-library-refresh',refresh);
    return ()=>{window.removeEventListener('shiye-selection-refresh',refresh);window.removeEventListener('shiye-library-refresh',refresh);};
  },[]);
  const model=seriesContentsModel(state);
  if(!model)return <p>系列已移走</p>;
  const {series,filter,members}=model;
  const addingSeries=state.addingToSeries?
    state.series.find(entry=>entry.id===state.addingToSeries):null;
  const selectedOnly=selectionActive(selection,'asset')&&selection.showOnlySelected;
  const pageKey='series:'+series.id+(selectedOnly?':selected':'');
  const sourceItems=selectedOnly?members.filter(asset=>selection.selected.has(asset.id)):members;
  const reveal=useCatalogReveal(`${state.accountId}:${pageKey}:${filter.query}:${filter.kind}:${filter.status}:${filter.sort}:${filter.ascending}`,sourceItems.length);
  const visible=sourceItems.slice(0,reveal.count);
  const selectionBrush=useCatalogSelectionBrush(selectionActive(selection,'asset'),visible,selection);
  const change=(key,value)=>{filter[key]=value;
    setRevision(revision=>revision+1);};
  return <section className="series-contents" data-react-page="seriesContents"><div className="catalog-toolbar material-catalog-toolbar">
    {header}
    <CatalogControls id="series-search" placeholder="搜索此系列" query={filter.query} total={sourceItems.length}
      onQueryChange={value=>change('query',value)}
      filters={browser.filters} menuState={browser.menuState} sortOptions={materialSortOptions} sortValue={filter.sort==='recent'?'added':filter.sort}
      ascending={filter.ascending} onSortChange={value=>change('sort',value==='added'?'recent':value)}
      onAscendingChange={value=>change('ascending',value)}/>
  </div>
    <div {...selectionBrush} className={`grid asset-grid ${selectionActive(selection,'asset')?'batch-brush-enabled':''} ${selection.showOnlySelected&&selectionActive(selection,'asset')?'selection-results':''} ${state.preferences.display==='list'?'list-grid':''}`}>
      {!model.all.length&&<p className="library-empty">点右上角「···」添加素材</p>}
      {visible.map(asset=><PressCard key={asset.id}
        className={`card ${selectionActive(selection,'asset')&&selection.selected.has(asset.id)?'batch-selected':''}`}
        aria-pressed={selectionActive(selection,'asset')?selection.selected.has(asset.id):undefined}
        data-card-revision={JSON.stringify([asset.title,asset.kind,
        asset.physicalWidthMM,asset.physicalHeightMM,asset.reviewStatus,asset.isFavorite,asset.blobId])}
        data-act="detail" data-id={asset.id} data-react-action="true"
        holdDisabled={selectionActive(selection,'asset')||asset.isCreativePreset} onHold={()=>onEditAsset?.(asset.id)}
        onActivate={()=>{
          if(selectionActive(selection,'asset')){toggleSelected(selection,asset.id);
            window.dispatchEvent(new Event('shiye-selection-refresh'));}
          else onAction('detail',asset.id);}}>
        <div className="card-image"><RouteImage asset={asset} source={source}/>
          {selectionActive(selection,'asset')?<span className="batch-check">
            {selection.selected.has(asset.id)?'☑':'□'}</span>:null}</div>
        <div className="card-body"><h3>{asset.title}{asset.isFavorite?<span className="card-favorite" aria-label="已收藏">♥</span>:null}</h3>
          <p>{kindName(asset.kind)} · {asset.physicalWidthMM?`${format(asset.physicalWidthMM)} × ${format(asset.physicalHeightMM)} mm`:'尺寸待确认'}</p>
          <span className={`chip ${materialReviewStatus(asset)==='ready'?'':'warn'}`}>{asset.isCreativePreset?'预设':materialReviewStatus(asset)==='ready'?'已整理':'待检查'}</span>
        </div>
      </PressCard>)}
    </div><div ref={reveal.marker} className="catalog-reveal-marker" aria-hidden="true"/>
    {addingSeries?<AddSeriesSelectionTray selection={selection} visibleIDs={visible.map(asset=>asset.id)} onAction={onAction}/>:
      browser.tray(sourceItems.map(a=>a.id))}
  </section>;
}

const matchingPurposes=purposeGroups.flatMap(group=>group.options);
const recommendationFilters=recommendationDirections;
const recommendationDescriptions={全部:'综合属性向量、用途互补与尺寸的加权评分',结构补足:'补充画面作用与版面承载关系',配色协调:'按颜色属性子空间寻找协调素材',主题呼应:'按图像语义和页面想法寻找呼应素材',风格材质:'按风格、材质和氛围属性子空间搭配',尺寸节奏:'结合形状属性与真实尺寸形成层次',换一个:'查看换下的素材，也可重新加入推荐'};
function DirectionGroup({groups,values,type,onChange}){
  return groups.map(group=><label key={group.id}>{group.label}<select className="match-direction-choice"
    data-direction={type} data-group={group.id} aria-label={group.label}
    value={values.find(value=>group.options.includes(value))||group.options[0]}
    onChange={event=>onChange(type,event.target.value,group.options)}>
    {group.options.map(name=><option key={name} value={name}>{name}</option>)}
  </select></label>);
}
function MatchingVariantCover({variant,session,source}){
  const host=React.useRef(null),[raster,setRaster]=useState(null);
  useEffect(()=>{
    if(variant.status==='running'||variant.project?.isSnapshot)return;
    let canceled=false,observer,retryTimer,attempt=0;
    const load=()=>{void session.coverURL(variant).then(url=>{
      if(canceled)return;
      if(url)setRaster(url);
      else if(attempt++<3)retryTimer=setTimeout(load,300*(attempt+1));
    });};
    if(typeof IntersectionObserver==='function'){
      observer=new IntersectionObserver(entries=>{
        if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();load();}
      },{rootMargin:'240px'});
      if(host.current)observer.observe(host.current);
    }else load();
    return ()=>{canceled=true;observer?.disconnect();clearTimeout(retryTimer);};
  },[variant.project,variant.status,session]);
  const snapshot=variant.project?.isSnapshot?source(variant.project.snapshotBlobId):null;
  const livePreview=variant.status==='running'||!raster?session.previewURL?.(variant):null;
  const draft=variant.project?.drafts?.find(item=>item.id===variant.project.activeDraftID)||
    variant.project?.drafts?.[0];
  return <div ref={host} className="match-cover-preview" data-match-raster={variant.id}>
    {livePreview||raster||snapshot?<img className="match-raster-preview" src={livePreview||raster||snapshot}
      alt={variant.title+' 构图预览'}/>:<div className="match-cover-fallback"
      style={{aspectRatio:draft?`${draft.canvas.width}/${draft.canvas.height}`:'3/4',
        background:draft?paperBackgroundCSS(draft):'#fcfaf0'}}>
      {draft?<div className="thumb-sheet" style={{'--thumb-ratio':draft.canvas.width/draft.canvas.height,
        background:paperBackgroundCSS(draft)}}><span className="work-cover-pending" role="status">正在准备预览…</span></div>:null}
    </div>}
  </div>;
}
function CreativeLiveCanvas({variant,session}){
  const host=useRef(null);
  const [size,setSize]=useState({width:window.innerWidth,height:window.innerHeight-100});
  const [imageSize,setImageSize]=useState({width:1420,height:1000});
  const [requestedZoom,setRequestedZoom]=useState(1);
  const [visibleZoom,setVisibleZoom]=useState(1);
  const [fitRevision,setFitRevision]=useState(0);
  const url=session.previewURL?.(variant);
  useLayoutEffect(()=>{
    const element=host.current;
    if(!element)return;
    const measure=()=>setSize({width:element.clientWidth,height:element.clientHeight});
    const observer=new ResizeObserver(measure);observer.observe(element);measure();
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>{setRequestedZoom(1);setVisibleZoom(1);setFitRevision(value=>value+1);},[url]);
  const ratio=imageSize.width/imageSize.height;
  const width=Math.max(1,Math.min(size.width-24,(size.height-24)*ratio));
  const height=width/ratio;
  const draft={id:'creative-live-'+variant.id,canvas:imageSize,paperColor:'#fff',paperPattern:''};
  return <>
    <div className="creative-live-zoom" aria-label="画面缩放">
      <button type="button" className="btn mini" aria-label="缩小画面"
        onClick={()=>setRequestedZoom(Math.max(1,visibleZoom-.25))}>－</button>
      <span>{Math.round(visibleZoom*100)}%</span>
      <button type="button" className="btn mini" aria-label="放大画面"
        onClick={()=>setRequestedZoom(Math.min(16,visibleZoom+.25))}>＋</button>
      <button type="button" className="btn mini" onClick={()=>{setRequestedZoom(1);setFitRevision(value=>value+1);}}>适合屏幕</button>
    </div>
    <main ref={host} className="creative-live-stage" aria-label="只读创作画面">
      {url?<FabricPageViewport draft={draft} width={width} height={height} zoom={requestedZoom}
        resetSignal={fitRevision} onViewportChange={scale=>setVisibleZoom(scale)}>
        <img src={url} alt="正在创作的实际画面" draggable="false"
          onLoad={event=>{const image=event.currentTarget;
            if(image.naturalWidth&&image.naturalHeight)setImageSize({width:image.naturalWidth,height:image.naturalHeight});}}/>
      </FabricPageViewport>:<p>正在准备第一张画面…</p>}
    </main>
  </>;
}
export function MatchingSessionPanel({session,state,source,onAction}){
  const [,refresh]=useState(0);
  useEffect(()=>session.subscribe(()=>refresh(version=>version+1)),[session]);
  const variants=session.variants();
  const running=variants.some(v=>v.status==='running');
  useEffect(()=>{if(!running)return;const timer=setInterval(()=>refresh(v=>v+1),1000);return ()=>clearInterval(timer);},[running]);
  const action=(name,id)=>()=>onAction(name,id);
  const preview=variants.find(v=>v.id===state.creativePreviewVariantID);
  useEffect(()=>{
    if(!preview)return;
    const back=document.querySelector('.creative-live-view header button');back?.focus();
    const key=event=>{if(event.key==='Escape'){event.preventDefault();session.closePreview();}else if(event.key==='Tab'){event.preventDefault();back?.focus();}};
    document.addEventListener('keydown',key);
    return ()=>{document.removeEventListener('keydown',key);document.querySelector(`[data-act="match-open-result"][data-id="${CSS.escape(preview.id)}"]`)?.focus();};
  },[preview?.id,session]);
  return <section className="panel match-previews" data-match-scroll="previews" hidden>
    {preview?createPortal(<div className="creative-live-view" role="dialog" aria-modal="true" aria-label="创作画面">
      <header><button className="btn" onClick={()=>session.closePreview()}>返回搭配</button><span>{session.progress(preview)}</span></header>
      <CreativeLiveCanvas variant={preview} session={session}/>
    </div>,document.body):null}
    <h2>版本方案</h2><p>完成方案自动保存为手帐或快照；“重新搭配”只清空这里的方案，不删除已保存手帐。</p>
    <div className="match-variant-grid" data-match-scroll="variants">{variants.length?
      variants.map(variant=><article key={variant.id} className="match-variant"
        data-variant={variant.id} data-variant-status={variant.status}>
        <button className="match-result" data-act="match-open-result" data-id={variant.id}
          data-react-action="true"
          onClick={action('match-open-result',variant.id)}>
          <MatchingVariantCover variant={variant} session={session} source={source} assets={state.assets}/>
          <strong>{variant.title}</strong>
        </button><pre className="match-progress" aria-live="polite">{session.progress(variant)}</pre>
        {variant.linkedProjectID&&!state.projects.some(project=>project.id===variant.linkedProjectID)?
          <button className="btn" data-react-action="true" onClick={action('match-restore',variant.id)}>恢复已删除作品</button>:null}
        {variant.project?.isSnapshot&&variant.project.imageCreation&&variant.status!=='running'?<button className="btn" data-react-action="true" onClick={action('match-rebuild',variant.project.id)}>从这张图重建可编辑候选</button>:null}
        {variant.sourceSnapshotID&&!variant.project?.isSnapshot?<button className="btn" data-react-action="true" onClick={action('view-reference-snapshot',variant.sourceSnapshotID)}>查看原始成图</button>:null}
        {variant.status==='running'?<button className="btn" data-react-action="true" onClick={action('match-stop')}>停止创作</button>:
          variant.project.deliveryMode==='zip'?<button className="btn"
            data-react-action="true"
            onClick={action('download-project-json',variant.linkedProjectID||variant.project.id)}>
            下载可编辑 JSON</button>:null}
      </article>):<p>尚未生成方案。</p>}</div>
  </section>;
}
export function MatchingPage({state,source,loadAsset,kindName,session,onAction,onMatchingChange}){
  const [,refresh]=useState(0);
  const [shelfTab,setShelfTab]=useState(state.matchView?.shelfTab??'recommend');
  const [shelfQuery,setShelfQuery]=useState(state.matchView?.shelfQuery??'');
  const [shelfLimit,setShelfLimit]=useState(state.matchView?.shelfLimit??80);
  const [shelfSeries,setShelfSeries]=useState(state.matchView?.shelfSeries??'all');
  const [shelfKind,setShelfKind]=useState(state.matchView?.shelfKind??'all');
  const [activeNodeID,setActiveNodeID]=useState(state.matchView?.activeNodeID??null);
  const [liveNodeSize,setLiveNodeSize]=useState(null);
  useEffect(()=>{state.matchView={shelfTab,shelfQuery,shelfLimit,shelfSeries,shelfKind,activeNodeID};},[shelfTab,shelfQuery,shelfLimit,shelfSeries,shelfKind,activeNodeID]);
  useEffect(()=>{
    const update=()=>refresh(version=>version+1);
    window.addEventListener('shiye-matching-refresh',update);
    return ()=>window.removeEventListener('shiye-matching-refresh',update);
  },[]);
  useEffect(()=>{void onAction('match-canvas-ensure');},[state.matchCanvasProject,onAction]);
  const change=(id,value,options)=>{onMatchingChange(id,value,options);refresh(version=>version+1);};
  const action=(name,id,value)=>()=>onAction(name,id,value);
  const {selected,excluded,scope,filtered,styles,chosenPurposes,guidance}=matchingViewModel(state);
  const pageSize=matchingPageSize(state.matchRatio);
  const scenePage=state.matchCanvasProject?.drafts?.[0]?.pageMode===state.matchMode&&
    state.matchCanvasProject?.drafts?.[0]?.pageRatio===state.matchRatio?
    state.matchCanvasProject.drafts[0]:null;
  const sceneEntries=scenePage?sceneLayerEntries(scenePage,{hidden:true,ink:true}).filter(entry=>
    !entry.value.hidden):[];
  const selectableEntries=(scenePage?.layers||[]).filter(node=>!node.hidden)
    .map(node=>({kind:node.type,value:node}));
  const activeNode=selectableEntries.find(entry=>entry.value.id===activeNodeID);
  const activeNodeAsset=activeNode?.kind==='material'?state.assets.find(asset=>asset.id===activeNode.value.assetID):null;
  const selectedAssetIDs=new Set(sceneEntries.filter(entry=>entry.kind==='material'&&
    (entry.value.id===activeNodeID||entry.parents?.some(parent=>parent.id===activeNodeID)))
    .map(entry=>entry.value.assetID));
  const activeNodeName=activeNodeAsset?.title||({text:'文字',shape:'图形',group:'组合',ink:'笔迹'}[activeNode?.kind]||'对象');
  let activeNodeBox=null;
  try{if(activeNode)activeNodeBox=worldBox(scenePage,activeNode.value.id);}catch{}
  const savedSize=activeNode?.value?.width>0&&activeNode?.value?.height>0?
    {width:activeNode.value.width,height:activeNode.value.height}:
    activeNodeBox?{width:activeNodeBox.w,height:activeNodeBox.h}:null;
  const shownSize=liveNodeSize?.id===activeNodeID?liveNodeSize:savedSize;
  const activeNodeSize=shownSize&&Number.isFinite(shownSize.width)&&Number.isFinite(shownSize.height)?
    `${Number((shownSize.width*scenePage.physicalPageHeightMM/scenePage.canvas.height).toFixed(1))} × ${Number((shownSize.height*scenePage.physicalPageHeightMM/scenePage.canvas.height).toFixed(1))} mm`:'尺寸待确认';
  const naturalSize=activeNodeAsset&&naturalMaterialSize(scenePage,activeNode.value,activeNodeAsset);
  const showResetSize=naturalSize&&shownSize&&
    (Math.abs(shownSize.width-naturalSize.width)>.1||Math.abs(shownSize.height-naturalSize.height)>.1);
  const usedAssetIDs=new Set(sceneEntries.filter(entry=>entry.kind==='material'&&!entry.value.isParked)
    .map(entry=>entry.value.assetID));
  const usedAssets=state.assets.filter(asset=>usedAssetIDs.has(asset.id));
  const query=shelfQuery.trim();
  // Match the material catalog's complete taxonomy and order, including
  // categories for which this account has not imported any asset yet.
  const shelfKinds=materialKinds.map(([kind])=>kind);
  let shelfRows=(shelfTab==='recommend'?filtered:shelfTab==='used'?usedAssets.map(asset=>({asset,reasons:[]})):
    state.assets.filter(asset=>!asset.isProjectInternal).map(asset=>({asset,reasons:[]})))
    .filter(({asset})=>shelfTab!=='all'||(shelfSeries==='all'||(shelfSeries==='none'?!asset.seriesID:asset.seriesID===shelfSeries))&&(shelfKind==='all'||asset.kind===shelfKind));
  if(query){const ranks=new Map(searchAssets(shelfRows.map(row=>row.asset),query,{series:state.series})
    .map((asset,index)=>[asset.id,index]));
    shelfRows=shelfRows.filter(row=>ranks.has(row.asset.id))
      .sort((a,b)=>ranks.get(a.asset.id)-ranks.get(b.asset.id));}
  return <div className="matching-page" data-react-page="matching">
    <div className="view-head unified-page-heading"><div className="unified-heading-copy"><span className="eyebrow">FROM YOUR DESK TO YOUR PAGES</span><h1>素材搭配</h1></div>
      <div className="actions"><button className="btn" data-act="reset-match" data-react-action="true" onClick={action('reset-match')}>↶　重新搭配</button></div></div>
    <details className="panel match-direction" hidden><summary className="match-panel-head"><span className="match-panel-title"><h2>确定方向</h2></span><span className="match-panel-state"><span className="when-closed">展开</span><span className="when-open">收起</span></span></summary>
      <div className="match-direction-body">
      <div className="match-creative-controls">
        <DirectionGroup groups={styleGroups} values={styles} type="style" onChange={change}/>
        <label>文字内容<select id="match-content-policy" value={Object.hasOwn(matchingContentOptions,state.matchContentPolicy)?state.matchContentPolicy:'original'} onChange={event=>change('matchContentPolicy',event.target.value)}>
          {Object.entries(matchingContentOptions).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select></label>
        <DirectionGroup groups={purposeGroups} values={chosenPurposes} type="purpose" onChange={change}/>
      </div>
      <select id="match-style" multiple hidden value={styles} onChange={()=>{}}>{visualStyles.map(([name])=><option key={name} value={name}>{name}</option>)}</select>
      <select id="match-purpose" multiple hidden value={chosenPurposes} onChange={()=>{}}>{matchingPurposes.map(name=><option key={name}>{name}</option>)}</select>
      <label className="match-intent-label">补充想法<textarea data-match-scroll="intent" id="match-intent" placeholder={matchingIntentPlaceholder(state.matchContentPolicy,chosenPurposes[0])} defaultValue={state.matchIntent}
        onBlur={event=>change('matchIntent',event.target.value)}/></label>
      {scope.candidateAssetIDs.length&&guidance.summary?<p className="muted" data-creation-guidance>{guidance.summary}</p>:null}
      </div>
    </details>
    <div className="matching-layout"><details className="panel match-stage-section" open><summary className="match-panel-head"><h2>本页画布</h2><button className="match-enter-canvas" type="button" data-act="match-canvas-enter" data-react-action="true" onClick={event=>{event.preventDefault();event.stopPropagation();onAction('match-canvas-enter');}}>进入画布</button><small>{sceneEntries.length}件</small><span className="match-panel-state"><span className="when-closed">展开</span><span className="when-open">收起</span></span></summary>
      <div className="match-fold-body">
      <div className="match-stage-settings"><select id="match-mode" aria-label="页面模式" value={state.matchMode} onChange={event=>change('matchMode',event.target.value)}><option value="single">单页</option><option value="spread">双页</option></select>
        <select id="match-ratio" aria-label="纸张规格" value={state.matchRatio} onChange={event=>change('matchRatio',event.target.value)}><PaperSizeOptions includeCustom={false}/></select></div>
      <div className="match-stage-board" style={{'--match-page-ratio':pageSize.width/pageSize.height}}><div className={`match-stage-paper ${state.matchMode==='single'?'single':''}`} onPointerDown={event=>{if(event.target===event.currentTarget){setActiveNodeID(null);}}}>
        <span className="match-stage-gutter" aria-hidden="true"/>
        {scenePage?<MatchingCanvasScene page={scenePage} loadAsset={loadAsset} selectedID={activeNodeID}
          revision={state.matchCanvasRevision||0}
          onSelect={entry=>{setActiveNodeID(entry.value.id);setLiveNodeSize(null);}}
          onDeselect={()=>{setActiveNodeID(null);setLiveNodeSize(null);}}
          onChange={()=>{setLiveNodeSize(null);onAction('match-canvas-changed');}}
          onTransform={size=>setLiveNodeSize(size)}
          onIssue={error=>onAction('match-canvas-issue',null,error.message)}/>:null}
        {scenePage&&!sceneEntries.length?<p className="match-stage-empty">从素材架加入素材，在页面上预览尺寸和位置</p>:null}
      </div></div>
      <div className="match-stage-feedback">{activeNode?<div className="match-stage-selection"><span><strong>{activeNodeName}</strong><span className="match-stage-size-line"><small>{activeNodeSize}</small>{showResetSize?<button type="button" className="match-stage-reset-size" onClick={action('match-canvas-reset-size',activeNodeID)}>恢复原尺寸</button>:null}</span></span>
        <div className="match-basket-actions"><button type="button" data-act="match-core" disabled={!activeNodeAsset}
          aria-pressed={activeNodeAsset?state.coreIDs.includes(activeNodeAsset.id):false}
          onClick={activeNodeAsset?action('match-core',activeNodeAsset.id):undefined}>{activeNodeAsset?(state.coreIDs.includes(activeNodeAsset.id)?'★ 已标星':'☆ 标星'):'☆ 标星'}</button>
          <button type="button" onClick={()=>{onAction('match-canvas-remove-object',activeNodeID);setActiveNodeID(null);}}>移出本页</button></div></div>:
      <p className="match-stage-hint">点选对象可查看并调整，拖动对象可调整位置。</p>}
</div>
    </div></details>
      <details className="panel match-recommendations" open><summary className="match-panel-head"><h2>素材架</h2><small>{shelfRows.length} 件</small><span className="match-panel-state"><span className="when-closed">展开</span><span className="when-open">收起</span></span></summary><div className="match-fold-body">
        <div className="match-shelf-tabs" role="tablist" aria-label="素材来源">{[['recommend','智能搭配'],['all','全部素材'],['used','已使用素材']].map(([id,label])=><button key={id} type="button" role="tab" aria-selected={shelfTab===id} onClick={()=>{setShelfTab(id);setShelfLimit(80);}}>{label}</button>)}</div>
        <input className="match-shelf-search" type="search" value={shelfQuery} onChange={event=>{setShelfQuery(event.target.value);setShelfLimit(80);}} placeholder="搜索名称、标签或类型" aria-label="搜索素材"/>
        {shelfTab==='all'?<div className="match-shelf-filters"><select aria-label="筛选系列" value={shelfSeries} onChange={event=>{setShelfSeries(event.target.value);setShelfLimit(80);}}><option value="all">全部系列</option><option value="none">系列外</option>{state.series.map(series=><option key={series.id} value={series.id}>{series.title}</option>)}</select>
          <select aria-label="筛选类型" value={shelfKind} onChange={event=>{setShelfKind(event.target.value);setShelfLimit(80);}}><option value="all">全部类型</option>{shelfKinds.map(kind=><option key={kind} value={kind}>{kindName(kind)}</option>)}</select></div>:null}
        {shelfTab==='recommend'?<div className="match-chips" data-match-scroll="chips">{recommendationFilters.map(filter=><button key={filter} className={normalizeRecommendationDirection(state.recommendFilter)===filter?'active':''} title={recommendationDescriptions[filter]} data-act="match-filter" data-val={filter} data-react-action="true" onClick={action('match-filter',null,filter)}>{filter}</button>)}</div>:null}
        <div className="match-rec-grid" data-match-scroll="recommendations">{shelfRows.length?shelfRows.slice(0,shelfLimit).map(({asset})=>{
          const isExcluded=excluded.has(asset.id);
          const isUsed=state.basket.includes(asset.id);
          return <div key={asset.id} className={`match-rec ${shelfTab==='used'?'selectable':''} ${shelfTab==='used'&&selectedAssetIDs.has(asset.id)?'active':''}`} data-match-asset={asset.id}>
            {shelfTab==='used'?<button className="match-rec-select" type="button" aria-label={`在画布选中${asset.title}`} onClick={()=>{const entry=sceneEntries.find(row=>row.kind==='material'&&row.value.assetID===asset.id);setActiveNodeID(entry?.parents?.[0]?.id||entry?.value.id||null);}}/>:null}
            <RouteImage asset={asset} source={source} viewMode={asset.kind==='seal'?'imprint':undefined}/><div><strong>{asset.title}</strong><small className="match-type">{kindName(asset.kind)}</small>
            {materialSizeLabel(asset)?<small className="match-material-size">{materialSizeLabel(asset)}</small>:null}
            {isExcluded?<small className="match-priority excluded">已换下</small>:null}
            <div className="match-rec-actions"><button data-act="basket" data-id={asset.id} data-react-action="true" onClick={()=>{if(isUsed&&activeNodeAsset?.id===asset.id){setActiveNodeID(null);}onAction('basket',asset.id);}}>{isUsed?'移出本页':'加入本页'}</button>{shelfTab==='recommend'?<button data-act={isExcluded?'match-allow':'match-skip'} data-id={asset.id} data-react-action="true" onClick={action(isExcluded?'match-allow':'match-skip',asset.id)}>{isExcluded?'重新推荐':'换一个'}</button>:null}{shelfTab==='used'?<button data-act="match-core" data-id={asset.id} data-react-action="true" aria-pressed={state.coreIDs.includes(asset.id)} onClick={action('match-core',asset.id)}>{state.coreIDs.includes(asset.id)?'★ 已标星':'☆ 标星'}</button>:null}</div></div></div>;
        }):<p className="match-shelf-empty">{query?'没有匹配的素材':shelfTab==='used'?'本页尚未选择素材':'这一方向暂时没有候选'}</p>}</div>
        {shelfRows.length>shelfLimit?<button className="btn match-shelf-more" type="button" onClick={()=>setShelfLimit(value=>value+80)}>继续显示</button>:null}
      </div></details></div>
    <section className="panel match-action"><h2>开始创作</h2>
      <div className="match-generate"><button className="btn primary" data-act="create-from-basket" data-react-action="true" onClick={action('create-from-basket')}>进入手帐本创作</button></div></section>
    <MatchingSessionPanel session={session} state={state} source={source} onAction={onAction}/>
  </div>;
}

const inspectorShapeNames=new Map([...commonShapes,...advancedShapes]);
function EditorInspector({selected,draft,asset,format,onChange,onAction,materials=[]}){
  const field=(id,label,value,type='number',props={})=>type==='range'?<label className="editor-inspector-range">
    <span>{label} · {Number(props.max)===1?`${Math.round(Number(value)*100)}%`:value}</span><div>
      <input id={id} type="range" value={value} onChange={event=>onChange(id,event.target.value)} {...props}/>
    </div></label>:<label>{label}<input id={id} type={type}
    defaultValue={value} onInput={type==='color'?event=>onChange(id,event.target.value):undefined}
    onChange={type==='color'?undefined:event=>onChange(id,event.target.value)} {...props}/></label>;
  const choice=(id,label,value,options)=><label>{label}<select id={id} value={value}
    onChange={event=>onChange(id,event.target.value)}>{options.map(([key,title])=><option key={key} value={key}>{title}</option>)}</select></label>;
  const check=(id,label,value)=><label className="editor-inspector-check"><input id={id} type="checkbox" checked={!!value}
    onChange={event=>onChange(id,event.target.checked)}/>{label}</label>;
  if(!selected)return <div className="stack">
    {draft.pageMode==='spread'?<>
      {field('paper-color-left','左页颜色',draft.paperColors?.left||draft.paperColor,'color')}
      {field('paper-color-right','右页颜色',draft.paperColors?.right||draft.paperColor,'color')}
    </>:field('paper-color','纸张颜色',draft.paperColor,'color')}
    <label>背景<select id="paper-pattern" defaultValue={draft.paperPattern}
      onChange={event=>onChange('paper-pattern',event.target.value)}>
      {Object.entries({plain:'纯色',grid:'方格',lines:'横线',dots:'点阵'}).map(([id,name])=>
        <option key={id} value={id}>{name}</option>)}
    </select></label>
    <label>纸张规格<select id="page-ratio" value={draft.pageRatio} disabled
      title="手帐尺寸在创建后固定">
      <PaperSizeOptions includeCustom={false}/>
      {['portrait','square','landscape'].map(id=><option key={id} value={id}>旧版比例 · {id.toUpperCase()}</option>)}
      {draft.pageRatio?.startsWith('custom:')?<option value={draft.pageRatio}>自定义 {draft.pageRatio.slice(7)} mm</option>:null}
    </select></label>
    <label>页面模式<select id="page-mode" value={draft.pageMode||'single'} disabled
      title="单双页在创建后固定">
      <option value="single">单页</option><option value="spread">双页</option>
    </select></label><p className="muted">单双页与尺寸在创建后固定，新增页面沿用相同规格。</p>
  </div>;
  const item=selected.value;
  const parent=selected.parents?.at(-1);
  const parentLink=parent?<button type="button" className="btn mini" onClick={()=>onAction('fabric-inspector-select',parent.id)}>返回组合 · {parent.name||'手帐组合'}</button>:null;
  if(selected.kind==='group')return <div className="stack editor-inspector-fields">
    {parentLink}<h3>组合属性</h3>
    {item.lettering?<EditorLetteringPanel page={draft} nodeID={item.id} onAction={onAction}/>:null}
    <label>组合名称<input id="inspector-group-name" value={item.name||''} maxLength={100} onChange={event=>onChange('inspector-group-name',event.target.value)}/></label>
    {field('inspector-opacity','整体透明度',item.opacity??1,'range',{min:0,max:1,step:.05})}
    {choice('inspector-blend-mode','叠加方式',item.blendMode||'normal',[['normal','正常'],['multiply','正片叠底']])}
    {check('inspector-group-shadow-enabled','组合阴影',!!item.shadow)}
    {item.shadow?<div className="form-grid">
      {field('inspector-group-shadow-color','阴影颜色',item.shadow.color,'color')}
      {field('inspector-group-shadow-blur','阴影模糊（mm）',Number((item.shadow.blur*draft.physicalPageHeightMM/draft.canvas.height).toFixed(3)),'number',{min:0,max:30,step:.1})}
      {['x','y'].map(axis=><React.Fragment key={axis}>{field('inspector-group-shadow-'+axis,'阴影偏移 '+axis.toUpperCase()+'（mm）',Number((item.shadow[axis==='x'?'offsetX':'offsetY']*draft.physicalPageHeightMM/draft.canvas.height).toFixed(3)),'number',{min:-30,max:30,step:.1})}</React.Fragment>)}
    </div>:null}
    <h3>组合内对象 · {item.children.length}</h3>
    <small className="muted">整体修改保留各对象的独立属性；进入对象可继续编辑，完成后一起保存。</small>
    {item.children.map((child,index)=><button type="button" className="btn" key={child.id} onClick={()=>onAction('fabric-inspector-select',child.id)}>{index+1}. {child.name||child.content?.slice(0,32)||(child.type==='material'?asset(child.assetID)?.title:child.type==='shape'?inspectorShapeNames.get(child.kind):null)||({material:'素材',shape:'图形',text:'文字',ink:'笔迹',group:'组合'}[child.type])}</button>)}
  </div>;
  const shapeFillable=selected.kind==='shape'&&!['paperclip','wave','zigzag','bracket','line'].includes(item.kind);
  if(selected.kind==='ink')return <div className="stack editor-inspector-fields">
    {parentLink}<h3>手写笔迹</h3><p className="muted">在画布编辑框中移动、缩放或旋转笔迹。</p>
    <div className="form-grid">
      {field('inspector-ink-color','笔迹颜色',item.color||'#2b5245','color')}
      {field('inspector-ink-width-mm','笔迹粗细（mm）',Number(((item.width||1)*draft.physicalPageHeightMM/draft.canvas.height).toFixed(3)),'number',{min:.1,max:30,step:.1})}
      {choice('inspector-ink-style','笔迹样式',item.penStyle||'fountain',inspectorPenStyles)}
    </div>
    <PaintEffectsPanel node={item} page={draft} onChange={style=>onAction('fabric-paint-effects',style)}/>
    {field('inspector-opacity','整体透明度',item.opacity??1,'range',{min:0,max:1,step:.05})}
  </div>;
  return <div className="stack editor-inspector-fields">
    {parentLink}
    {selected.kind==='text'?<>
      <h3>文字内容与样式</h3>
      <label>文字内容<textarea id="inspector-text" defaultValue={item.content}
        onChange={event=>onChange('inspector-text',event.target.value)}/></label>
      <div className="form-grid">
        {choice('inspector-font','字体风格',item.style||'hand',journalFontPresets)}
        {choice('inspector-font-name','手写字体',item.fontName||'',[...journalFontChoices,...(item.fontName&&!journalFontChoices.some(([name])=>name===item.fontName)?[[item.fontName,item.fontName]]:[])])}
        {field('inspector-font-size','字号',item.fontSize,'range',{min:5,max:400,step:1})}
        {choice('inspector-alignment','对齐',item.alignment||'left',[[ 'left','左对齐'],['center','居中'],['right','右对齐']])}
        {field('inspector-text-color','文字颜色',item.color||'#30463d','color')}
      </div>
      <PaintEffectsPanel node={item} page={draft} onChange={style=>onAction('fabric-paint-effects',style)}/>
      <div className="editor-inspector-checks">{check('inspector-bold','粗体',item.bold)}{check('inspector-italic','斜体',item.italic)}
        {check('inspector-underline','下划线',item.underline)}{check('inspector-strikethrough','删除线',item.strikethrough)}</div>
      <div className="editor-inspector-geometry">
        {field('inspector-curve-height','文字弧度',item.curveHeight??0,'range',{min:-120,max:120,step:2})}
        {field('inspector-letter-spacing','字距',item.letterSpacing??0,'range',{min:-5,max:30,step:.5})}
        {field('inspector-line-spacing','行距',item.lineSpacing??0,'range',{min:0,max:80,step:.5})}
        {field('inspector-paragraph-spacing','段距',item.paragraphSpacing??0,'range',{min:0,max:80,step:.5})}
        {choice('inspector-fixed-line-height','行高',item.fixedLineHeight??'',[
          ['','自动'],...([1,1.2,1.5,2].map(ratio=>[Math.round((item.fontSize||40)*ratio),`${ratio} 倍`]))])}
      </div>
    </>:null}
    {selected.kind==='shape'?<>
      <h3>填充与线条</h3>
      {item.svgPaths?.some(p=>Object.hasOwn(p,'fill')||Object.hasOwn(p,'stroke'))?<small>独立路径颜色可在“编辑图形轮廓”中调整，或选择“沿用整体”。</small>:null}
      {item.vectorLayers?.length?<div className="editor-inspector-vector"><p className="muted">多色矢量 · {item.vectorLayers.length} 层，路径保持独立</p>
        {item.vectorLayers.map((layer,index)=><div className="form-grid" key={index}>
          {field(`inspector-vector-fill-${index}`,`第 ${index+1} 层颜色`,layer.fill||'#ffffff','color')}
          {field(`inspector-vector-opacity-${index}`,'该层透明度',layer.opacity??1,'range',{min:0,max:1,step:.05})}
        </div>)}</div>:<div className="editor-inspector-appearance">
        <div className="form-grid">
          {shapeFillable?field('inspector-fill','填充颜色',item.fill||'#ffffff','color'):null}
          {field('inspector-stroke',item.kind==='paperclip'?'回形针颜色':['postageFrame','ticketFrame'].includes(item.kind)?'边框颜色':'线条颜色',item.stroke||'#547da4','color')}
          {field('inspector-line-width','线条粗细',item.lineWidth??0,'range',{min:0,max:30,step:.5})}
          {choice('inspector-stroke-dash','线型',item.strokeDash||'solid',[[ 'solid','实线'],['dash','虚线'],['dot','点线']])}
          {shapeFillable?field('inspector-fill-opacity','填充透明度',item.fillOpacity??1,'range',{min:0,max:1,step:.05}):null}
          {field('inspector-stroke-opacity','线条透明度',item.strokeOpacity??1,'range',{min:0,max:1,step:.05})}
        </div>
        <div className="editor-inspector-checks">
          {shapeFillable?<button type="button" className="btn mini" onClick={()=>onChange('inspector-fill',item.fill===null?'#e7eef7':null)}>{item.fill===null?'启用填充':'无填充'}</button>:null}
          <button type="button" className="btn mini" onClick={()=>onChange('inspector-stroke',item.stroke===null?'#547da4':null)}>{item.stroke===null?'启用线条':'无线条'}</button>
        </div>
      </div>}
      <EditorShapeOptions node={item} onChange={onChange}/>
      {(item.vectorPaths?.length||item.vectorLayers?.length||item.svgPaths?.length)?<EditorVectorPanel key={item.id} node={item} onAction={onAction}/>:null}
      <PaintEffectsPanel node={item} page={draft} onChange={style=>onAction('fabric-paint-effects',style)}/>
    </>:null}
    {selected.kind==='material'?<><h3>素材属性</h3>
      {check('inspector-flipped','左右镜像',item.isFlippedHorizontally)}
      <div className="editor-inspector-checks">
        <button type="button" className="btn mini" onClick={()=>onChange('inspector-material-reset-size',true)}>恢复原尺寸</button>
        <button type="button" className="btn mini" onClick={()=>onChange('inspector-material-reset-ratio',true)}>恢复原比例</button>
      </div>
    </>:null}
    {field('inspector-opacity','透明度',item.opacity??1,'range',{min:0,max:1,step:.05})}
  </div>;
}

function FloatingInspectorPanel({selected,draft,asset,format,materials,onChange,onAction}){
  const floating=useFloatingPanel(210),body=useRef(null);
  useLayoutEffect(()=>{body.current?.scrollTo({top:0});},[selected?.value?.id]);
  return createPortal(<section ref={floating.panel} className="editor-inspector floating-editor-inspector floating-scene-panel" role="dialog"
    aria-label="对象编辑" style={floating.style}>
    <header className="fabric-inspector-head" {...floating.moveProps}>
      <h2>{selected?`${{material:'素材',text:'文字',shape:'图形',ink:'笔迹',group:'组合'}[selected.kind]||'对象'} · 图层属性`:'对象已移除'}</h2>
      <div className="floating-scene-panel-actions">
        <button type="button" onPointerDown={event=>event.stopPropagation()}
          onClick={()=>onAction('fabric-inspector-discard')}>放弃</button>
        <button type="button" className="primary" onPointerDown={event=>event.stopPropagation()}
          onClick={()=>onAction('fabric-inspector-save')}>完成</button>
      </div>
    </header>
    <div ref={body} className="floating-editor-inspector-body">{selected?<EditorInspector key={selected.value.id} selected={selected}
      draft={draft} asset={asset} format={format} materials={materials} onChange={onChange}
      onAction={onAction}/>:<p>对象已从本次编辑中移除。</p>}</div>
    <div className="floating-panel-resize" role="separator" tabIndex={0}
      aria-label="拖动调整对象编辑窗口高度" aria-orientation="horizontal" {...floating.resizeProps}/>
  </section>,document.body);
}

function FabricSelectedActions({bounds,draft,onAction,mode='object',canUngroup=false,count=0,temporary=false}){
  const [position,setPosition]=useState(null);
  useEffect(()=>{
    if(!bounds){setPosition(null);return;}
    const canvas=document.querySelector('.upper-canvas');
    const page=document.querySelector('#canvas-page');
    if(!canvas||!page)return;
    let currentBounds=bounds,frame=0;
    const place=()=>{
      const rect=canvas.getBoundingClientRect();
      const selected=editorFabricCanvases.get(draft.id)?.getActiveObject();
      const corners=selected?.calcACoords?.();
      const anchor=mode!=='selection'&&corners?.tl&&corners?.tr?{x:(corners.tl.x+corners.tr.x)/2,
        y:(corners.tl.y+corners.tr.y)/2}:{x:currentBounds.x+currentBounds.width/2,y:currentBounds.y};
      const center=rect.left+anchor.x*rect.width/draft.canvas.width;
      const edge=rect.top+anchor.y*rect.height/draft.canvas.height;
      const toolbarBottom=Math.max(0,...['.swift-editor-head','.swift-editor-toolbar'].map(selector=>document.querySelector(selector)?.getBoundingClientRect().bottom||0));
      setPosition(editorActionPosition({x:center,y:edge,width:innerWidth,height:innerHeight,toolbarBottom,group:mode==='group'}));
    };
    const move=event=>{
      currentBounds=event.detail.bounds;
      if(frame)return;
      frame=requestAnimationFrame(()=>{frame=0;place();});
    };
    place();
    const observer=new MutationObserver(place);observer.observe(page,{attributes:true,attributeFilter:['style']});
    const resize=new ResizeObserver(place);resize.observe(canvas);
    const toolbar=document.querySelector('.swift-editor-toolbar');if(toolbar)resize.observe(toolbar);
    addEventListener('resize',place);addEventListener('scroll',place,true);
    canvas.addEventListener('shiye:fabric-object-transform',move);
    page.addEventListener('panzoomchange',place);
    return ()=>{cancelAnimationFrame(frame);observer.disconnect();resize.disconnect();removeEventListener('resize',place);
      removeEventListener('scroll',place,true);canvas.removeEventListener('shiye:fabric-object-transform',move);
      page.removeEventListener('panzoomchange',place);};
  },[bounds?.x,bounds?.y,bounds?.width,bounds?.height,draft.id,draft.canvas.width,draft.canvas.height,mode]);
  if(!position)return null;
  const collective=mode==='selection',group=mode==='group';
  return createPortal(<div className="fabric-selected-actions" style={position}
    aria-label={collective?'选区操作':group?'组合操作':'选中对象操作'}>
    <button type="button" aria-label={collective?'复制套选对象':group?'复制组合':'复制对象'}
      onClick={()=>onAction(collective?'fabric-lasso-copy':group?'fabric-group-copy':'duplicate')}
      dangerouslySetInnerHTML={{__html:iconMarkup('copy')}}/>
    {group&&!temporary?<button type="button" aria-label="编辑组合" onClick={()=>onAction('fabric-inspector-open')} dangerouslySetInnerHTML={{__html:iconMarkup('pen')}}/>:null}
    {!temporary?<button type="button" aria-label={collective||group?
      canUngroup?'解开组合':'组合所选对象':'编辑对象'}
      disabled={collective&&!canUngroup&&count<2}
      onClick={()=>onAction(collective||group?'fabric-selection-toggle-group':'fabric-inspector-open')}
      dangerouslySetInnerHTML={{__html:iconMarkup(collective||group?canUngroup?'ungroup':'group':'pen')}}/>:
      <button type="button" aria-label="对象属性" onClick={()=>onAction('fabric-inspector-open')}
        dangerouslySetInnerHTML={{__html:iconMarkup('pen')}}/>}
    {!temporary?<button type="button" aria-label="剪切选中对象" onClick={()=>onAction('fabric-cut-open')}
      dangerouslySetInnerHTML={{__html:iconMarkup('scissors')}}/>:null}
    <button type="button" aria-label={collective?'删除套选对象':group?'删除组合':'删除对象'}
      onClick={()=>onAction(collective?'fabric-lasso-delete':group?'fabric-group-delete':'delete-object')}
      dangerouslySetInnerHTML={{__html:iconMarkup('trash')}}/>
  </div>,document.body);
}

// Fabric owns the single editable canvas; React owns its surrounding controls.
const editorFabricCanvases=new Map();
let editorFittedViewportHeight=0;
let editorPageSwipe=null;
export function getEditorFabricCanvas(draftID){return editorFabricCanvases.get(draftID);}

function EditorMobileMore({onAction,project,projects,pageID,temporary=false}){
  const [open,setOpen]=useState(null);
  const buttonRef=useRef(null),menuRef=useRef(null);
  useEffect(()=>{
    if(!open)return;
    const closeOutside=event=>{
      if(!buttonRef.current?.contains(event.target)&&!menuRef.current?.contains(event.target))setOpen(null);
    };
    const closeEscape=event=>{if(event.key==='Escape')setOpen(null);};
    document.addEventListener('pointerdown',closeOutside,true);
    document.addEventListener('keydown',closeEscape);
    return ()=>{document.removeEventListener('pointerdown',closeOutside,true);
      document.removeEventListener('keydown',closeEscape);};
  },[open]);
  const pages=workPages(project);
  const current=workLeafEntries(project).find(leaf=>leaf.id===pageID||leaf.draftID===pageID);
  const canRemovePage=workLeafEntries(project).length>1&&
    !(current?.side!=='page'&&spreadHasCrossPageContent(current?.page));
  const moveTargets=projects.filter(work=>!work.isSnapshot&&
    compatibleWorkPageTarget(project,work)&&workPages(work).length<100);
  const act=(action,id,value)=>{setOpen(null);onAction(action,id,value);};
  const exportPage=format=>act('work-page-export-selected',[pageID],format);
  const exportAll=action=>act(action);
  return <><button ref={buttonRef} type="button" className="mobile-editor-more" aria-label="更多编辑操作"
    aria-expanded={!!open} onClick={()=>setOpen(open?null:'main')}
    dangerouslySetInnerHTML={{__html:iconMarkup('more')}}/>
    {open?<div ref={menuRef} className="mobile-editor-more-menu">
      {open==='main'?temporary?<>
        <button type="button" onClick={()=>act('match-canvas-add')}>将此页添加至…</button>
        <button type="button" onClick={()=>setOpen('export-page')}>导出本页</button>
      </>:<>
        <button type="button" disabled={!canRemovePage} onClick={()=>setOpen('move')}>将此页移至...</button>
        <button type="button" onClick={()=>act('work-page-add-before',pageID)}>在此页前插入</button>
        <button type="button" onClick={()=>act('work-page-add',pageID)}>在此页后插入</button>
        <button type="button" onClick={()=>setOpen('export-page')}>导出本页</button>
        <button type="button" onClick={()=>setOpen('export-all')}>导出全部</button>
        <button type="button" className="danger" disabled={!canRemovePage}
          onClick={()=>act('work-page-delete',pageID)}>删除本页</button>
      </>:open==='move'?<>
        <button type="button" onClick={()=>setOpen('main')}>‹ 返回</button>
        <strong>移至其他作品末尾</strong>
        {moveTargets.length?moveTargets.map(work=><button key={work.id} type="button"
          onClick={()=>act('work-page-move-to-work',[pageID],work.id)}>{work.title||'未命名手帐本'}</button>):
          <p>没有相同纸张尺寸的作品</p>}
      </>:<>
        <button type="button" onClick={()=>setOpen('main')}>‹ 返回</button>
        <button type="button" onClick={()=>open==='export-page'?exportPage('pdf'):exportAll('export-pdf')}>PDF</button>
        <button type="button" onClick={()=>open==='export-page'?exportPage('image'):exportAll('export-work-images')}>图像（ZIP）</button>
        <button type="button" onClick={()=>open==='export-page'?exportPage('goodnotes'):exportAll('export-goodnotes')}>Goodnotes（ZIP）</button>
        <button type="button" onClick={()=>open==='export-page'?exportPage('pptx'):exportAll('export-pptx')}>PowerPoint（PPTX）</button>
      </>}
    </div>:null}</>;
}

export function EditorPage({state,draft,editorEntry,asset,source,format,
  onAction,onInspectorChange,onTitleCommit,
  sceneRevision,onFabricSelection,onFabricBeforeChange,onFabricChange,onFabricIssue,
  onFabricViewportChange,loadFabricAsset,retainFabricAssets,materials=[]}){
  const [pageTurn,setPageTurn]=useState(null);
  const [entryCover,setEntryCover]=useState(()=>state.editorEntryPreview||null);
  const turnBusy=useRef(false),turnTicket=useRef(0),settleTimer=useRef(null);
  const turnComplete=useRef(null),pendingTurns=useRef([]);
  const releaseTurnRef=useRef(null);
  const paintedTurnDraft=useRef(null);
  const stageBlankPress=useRef(null);
  const flipCache=useRef(new Map()),warmTimer=useRef(null);
  useEffect(()=>()=>{turnTicket.current++;clearTimeout(settleTimer.current);
    clearTimeout(warmTimer.current);flipCache.current.clear();},[]);
  const project=state.activeProject;
  useEffect(()=>{
    if(!draft||pageTurn?.phase!=='settling')return;
    const side='page';
    if(workLeafID(draft,side)!==pageTurn.fromID&&
      (paintedTurnDraft.current===draft.id||pageTurn.fromDraftID===draft.id))
      releaseTurnRef.current?.(pageTurn);
  },[draft?.id,project?.activeLeafSide,pageTurn?.phase,pageTurn?.ticket]);
  useEffect(()=>{flipCache.current.clear();},[project?.id]);
  useEffect(()=>{
    if(!project||!draft||pageTurn||turnBusy.current||!pendingTurns.current.length)return;
    const currentPages=workVisiblePages(project);
    const currentIndex=currentPages.findIndex(page=>page.leaves.some(leaf=>
      leaf.draftID===draft.id));
    while(pendingTurns.current.length){
      const forward=pendingTurns.current.shift();
      if(!forward&&currentIndex<=0)continue;
      void openAdjacentPage(forward);
      break;
    }
  },[draft?.id,project?.activeLeafSide,pageTurn]);
  if(!project||!draft)return null;
  const temporary=!!project.matchingTemporary;
  const selected=inspectorSelection(draft,state.selected);
  const selectedGroup=findSceneNode(draft,state.selected)?.type==='group';
  const selectedIDs=state.multiSelected||[];
  const canUngroup=!!selectionGroupID(draft,selectedIDs);
  const visibleHeight=window.visualViewport?.height||window.innerHeight;
  const typing=!!state.editingTextID||document.activeElement?.matches?.('textarea[data-fabric="textarea"], .canvas-inline-text');
  if(!typing)editorFittedViewportHeight=visibleHeight;
  const viewportHeight=typing?Math.max(visibleHeight,editorFittedViewportHeight):visibleHeight;
  const availableWidth=Math.max(180,window.innerWidth-(window.innerWidth<700?24:72)-
    (state.pageOverviewOpen&&window.innerWidth>700?264:0));
  const availableHeight=Math.max(180,viewportHeight-(window.innerWidth<700?154:166));
  const pages=workVisiblePages(project),displayMode=workDisplayMode(project),activeSide='page';
  const pageIndex=Math.max(0,pages.findIndex(page=>page.leaves.some(leaf=>
    leaf.draftID===draft.id&&leaf.side===activeSide)));
  const currentView=pages[pageIndex];
  const leafCount=pages.length;
  const pageNumber=`${pageIndex+1}`;
  const activeLeafID=workLeafID(draft,activeSide);
  const width=Math.max(160,Math.min(availableWidth,availableHeight*draft.canvas.width/draft.canvas.height));
  const scale=width/draft.canvas.width,height=draft.canvas.height*scale;
  const openAdjacentPage=async(forward)=>{
    if(temporary)return;
    if(turnBusy.current){
      pendingTurns.current.push(forward);
      turnComplete.current?.();
      return;
    }
    const next=pages[pageIndex+(forward?1:-1)];
    if(!next&&!forward)return;
    turnBusy.current=true;
    paintedTurnDraft.current=null;
    const ticket=++turnTicket.current;
    let completed=false;
    const complete=()=>{
      if(completed)return;
      completed=true;
      turnComplete.current=null;
      if(ticket!==turnTicket.current)return;
      setPageTurn(turn=>turn?.ticket===ticket?{...turn,phase:'settling'}:turn);
      settleTimer.current=setTimeout(()=>{if(ticket===turnTicket.current){
        turnTicket.current++;turnBusy.current=false;setPageTurn(null);
      }},8000);
      void Promise.resolve(next?onAction('work-page-open',next.leaves[0].id,{animated:true}):
        onAction('work-page-add',activeLeafID,{animated:true})).catch(()=>{
        if(ticket===turnTicket.current){clearTimeout(settleTimer.current);
          turnTicket.current++;turnBusy.current=false;setPageTurn(null);}
      });
    };
    try{
      const frames=await pageFlipFrames(currentView,next,{width,loadAsset:loadFabricAsset,
        height,forward,cache:flipCache.current,displayMode});
      if(ticket!==turnTicket.current)return;
      turnComplete.current=complete;
      setPageTurn({frames,number:pageIndex+1,total:next?pages.length:pages.length+1,
        fromID:activeLeafID,fromDraftID:draft.id,ticket,phase:'turning',complete});
    }catch(error){
      console.warn('页面翻页预览不可用，直接打开相邻页面',error);
      setPageTurn({frames:null,fromID:activeLeafID,fromDraftID:draft.id,ticket,phase:'turning',complete});
      complete();
    }
  };
  const releaseTurnOverlay=turn=>{
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(turn.ticket!==turnTicket.current)return;
      clearTimeout(settleTimer.current);turnTicket.current++;turnBusy.current=false;
      // Let the next render choose the target from the committed active leaf.
      // This callback may still close over the page index from the old leaf.
      setPageTurn(null);
    }));
  };
  releaseTurnRef.current=releaseTurnOverlay;
  const canTransformSelected=event=>{
    if(!state.selected&&(state.multiSelected||[]).length<2)return false;
    const canvas=editorFabricCanvases.get(draft.id);
    if(!canvas)return false;
    const {scene:point,viewport}=fabricPointer(canvas,event);
    if(state.tool==='lasso')return !!canvas.sceneLassoContains?.(point);
    const active=canvas.getActiveObject();
    if(active?.sceneMultiIDs?.length&&active.sceneMultiIDs.length===(state.multiSelected||[]).length&&
      active.sceneMultiIDs.every(id=>state.multiSelected.includes(id))){
      if(active.findControl(viewport,event.pointerType==='touch'))return true;
      return active.containsPoint(point);
    }
    if(active?.sceneID===state.selected&&active.findControl(viewport,event.pointerType==='touch'))return true;
    return !!(active?.sceneID===state.selected&&active.containsPoint(point));
  };
  const pageSwipeStart=event=>{
    editorPageSwipe=null;
    if(event.touches.length!==1||state.tool!=='select'||state.zoom>1.05||
      state.pageOverviewOpen||state.cutSession||state.inspectorSession)return;
    const touch=event.touches[0];
    if(event.target.closest('#canvas-page')&&canTransformSelected({clientX:touch.clientX,
      clientY:touch.clientY,pointerType:'touch',button:0}))return;
    editorPageSwipe={x:touch.clientX,y:touch.clientY,id:touch.identifier};
  };
  const pageSwipeEnd=event=>{
    const start=editorPageSwipe;editorPageSwipe=null;
    if(!start||event.touches.length)return;
    const touch=[...event.changedTouches].find(item=>item.identifier===start.id);
    if(!touch)return;
    const dx=touch.clientX-start.x,dy=touch.clientY-start.y;
    if(Math.abs(dx)<72||Math.abs(dx)<Math.abs(dy)*1.6)return;
    void openAdjacentPage(dx<0);
  };
  const pageSwipeMove=event=>{
    const start=editorPageSwipe;
    if(!start||event.touches.length!==1)return;
    const touch=[...event.touches].find(item=>item.identifier===start.id);
    if(!touch)return;
    const dx=touch.clientX-start.x,dy=touch.clientY-start.y;
    if(Math.abs(dx)<72||Math.abs(dx)<Math.abs(dy)*1.6)return;
    // The previous flip can replace its overlay before touchend fires. Queue
    // the next turn as soon as the gesture is unambiguously horizontal.
    editorPageSwipe=null;
    void openAdjacentPage(dx<0);
  };
  const tapCutPreview=event=>{
    if(!state.cutPreview)return;
    const canvas=editorFabricCanvases.get(draft.id);if(!canvas)return;
    const {scene:point,viewport}=fabricPointer(canvas,event);
    const targets=new Set(state.selected?[state.selected]:[]);
    for(const entry of sceneLayerEntries(draft,{hidden:true,ink:true}))
      if(entry.parents.some(parent=>targets.has(parent.id)))targets.add(entry.value.id);
    const top=[...canvas.getObjects()].reverse().find(object=>
      selectableFabricObjectAt(canvas,object,point,viewport,{includeInk:true}));
    // An unrelated cover is translucent during cutting, so it must not eat
    // the tap. A sibling inside the selected group stays opaque and does.
    const topSourceID=top&&targets.has(top.sceneID)&&top.sceneID!==state.selected?
      top.sceneID:null;
    const piece=cutPreviewPieceAt(state.cutPreview,point,{topSourceID});
    if(piece)onAction('fabric-cut-keep',piece.key);
  };
  return <><div className="view-head swift-editor-head">
    <button className="btn" data-act="back-works">返回</button>
    <div><h1 contentEditable={!temporary&&!state.cutSession&&!state.inspectorSession} suppressContentEditableWarning id="project-title"
    spellCheck="false" onBlur={event=>onTitleCommit(event.currentTarget.textContent)}>{project.title}</h1>
      <p>编辑只改变作品，不修改素材库里的原始图片和尺寸</p></div>
    <div className="actions">
      <span className="swift-auto-saved" data-local-only={temporary?"":undefined}>{temporary?'本机暂存 · 添加到手帐本后同步':document.querySelector('#save-state')?.textContent||'本机暂存'}</span>
        {!temporary?<button type="button" className="editor-page-overview-trigger" title="总览"
          aria-label={`总览，第 ${pageNumber} / ${leafCount} 页`}
          aria-expanded={!!state.pageOverviewOpen} onClick={event=>{event.currentTarget.blur();onAction('work-pages-toggle');}}
          dangerouslySetInnerHTML={{__html:iconMarkup('grid')}}/>:null}
        <button className="btn" data-act="undo" aria-label="撤销">↶</button>
        <EditorMobileMore onAction={onAction} project={project} projects={state.projects||[]}
          pageID={activeLeafID} temporary={temporary}/>
      </div></div>
    <FabricEditorToolbar state={state} draft={draft} materials={materials} source={source}
      visibleSide={null}
      selected={selected} onInspectorChange={onInspectorChange} onAction={onAction}/>
    {!temporary?<FabricCutPanel state={state} draft={draft} onAction={onAction}/>:null}
    {state.tool==='lasso'&&selectedIDs.length?<FabricSelectedActions mode="selection" count={selectedIDs.length}
      canUngroup={canUngroup} bounds={state.fabricSelectionBounds} draft={draft} onAction={onAction} temporary={temporary}/>:null}
    {state.tool==='select'&&selectedIDs.length>1?<FabricSelectedActions mode="selection"
      count={selectedIDs.length} canUngroup={canUngroup} bounds={state.fabricSelectionBounds}
      draft={draft} onAction={onAction} temporary={temporary}/>:null}
    {selectedGroup&&state.tool==='select'&&!state.fabricInspectorOpen?<FabricSelectedActions mode="group"
      canUngroup bounds={state.fabricSelectionBounds} draft={draft} onAction={onAction} temporary={temporary}/>:null}
    {selected&&!selectedGroup&&state.tool==='select'&&!state.fabricInspectorOpen?<FabricSelectedActions bounds={state.fabricSelectionBounds}
      draft={draft} onAction={onAction} temporary={temporary}/>:null}
    {!temporary&&state.pageOverviewOpen?<WorkPageOverview project={project} projects={state.projects}
      loadAsset={loadFabricAsset} onAction={onAction}
      onClose={()=>{document.activeElement?.blur?.();onAction('work-pages-toggle');}}/>:null}
    <div className={`editor-shell swift-editor-workspace ${state.pageOverviewOpen?'work-pages-open':''}`}
      data-react-page="editor"><section className="editor-stage"
      onPointerDown={event=>{
        stageBlankPress.current=event.target===event.currentTarget?
          {id:event.pointerId,x:event.clientX,y:event.clientY}:null;
      }}
      onPointerUp={event=>{
        const start=stageBlankPress.current;stageBlankPress.current=null;
        if(event.target!==event.currentTarget||start?.id!==event.pointerId||
          Math.hypot(event.clientX-start.x,event.clientY-start.y)>5)return;
        if(!state.inspectorSession&&(state.selected||state.multiSelected?.length))
          onAction('fabric-clear-selection');
      }}
      onPointerCancel={()=>{stageBlankPress.current=null;}}
      onTouchStartCapture={event=>{
        if(!event.target.closest('.work-page-flip-overlay'))pageSwipeStart(event);
      }}
      onTouchMoveCapture={event=>{
        if(!event.target.closest('.work-page-flip-overlay'))pageSwipeMove(event);
      }}
      onTouchEndCapture={event=>{
        if(!event.target.closest('.work-page-flip-overlay'))pageSwipeEnd(event);
      }}
      onTouchCancelCapture={()=>{editorPageSwipe=null;}}><div className="object-toolbar">
      <button className="btn mini" data-act="zoom-out">－</button><span>{Math.round(state.zoom*100)}%</span><button className="btn mini" data-act="zoom-in">＋</button>
      <button className="btn mini" data-act="paper-menu">纸张</button>
      {!temporary?<button className="btn mini" data-act="restore-baseline" disabled={selected?.kind!=='material'||!selected.value.generationBaseline}>恢复初稿</button>:null}
      {!temporary?<button className="btn mini" data-act="park" disabled={selected?.kind!=='material'}>放入备选</button>:null}
    </div><div className="page-wrap"
      key={draft.id}><FabricPageViewport draft={draft} width={width} height={height}
      onBackgroundTap={()=>{
        const canvas=editorFabricCanvases.get(draft.id);
        canvas?.discardActiveObject();canvas?.requestRenderAll();
        if(!state.inspectorSession&&(state.selected||state.multiSelected?.length))
          onAction('fabric-clear-selection');
      }}
      tool={state.tool} onCanvasTap={event=>{
        if(state.tool==='scissors'){tapCutPreview(event);return;}
        if(state.tool==='lasso'){
          if(state.selected||state.multiSelected?.length)onAction('fabric-clear-selection');
          return;
        }
        const canvas=editorFabricCanvases.get(draft.id);
        if(!canvas)return;
        const {scene:point,viewport}=fabricPointer(canvas,event);
        // A new selection is committed only on release over painted pixels.
        // The active frame's transparent interior is a drag target only after
        // selection; it must never turn an empty tap into a new selection.
        const hit=[...canvas.getObjects()].reverse().find(object=>
          selectableFabricObjectAt(canvas,object,point,viewport))||
          selectableTextFrameAt(canvas,point);
        if(hit&&event.pointerType==='touch'&&['pen','highlighter','eraser'].includes(state.tool)){
          onAction('fabric-select-layer',hit.sceneID);
          return;
        }
        if(hit)canvas.setActiveObject(hit);
        else{
          canvas.discardActiveObject();
          if(!state.inspectorSession&&(state.selected||state.multiSelected?.length))
            onAction('fabric-clear-selection');
        }
        canvas.requestRenderAll();
      }}
      canTransform={canTransformSelected}
      selectionFrameActive={state.tool==='lasso'&&!!(state.selected||state.multiSelected?.length)}
      zoom={state.zoom} resetSignal={state.fabricFitRevision||0}
      initialPan={state.canvasViewports?.get(project.id+':'+draft.id)}
      onViewportChange={onFabricViewportChange}><div className="fabric-scene-scale" style={{position:'absolute',left:0,top:0,
        width:draft.canvas.width,height:draft.canvas.height,transform:`scale(${scale})`,transformOrigin:'left top'}}>
        <FabricSceneStage draft={draft} sceneRevision={sceneRevision} tool={state.tool}
          selectedID={state.selected}
          onSelectTextObject={id=>{onAction('fabric-select-layer',id);}}
          tapeAsset={materials.find(asset=>asset.id===state.tapeAssetID)||null}
          tapeOptions={state.tapeOptions||null}
          onTapePath={points=>onAction('fabric-place-tape',points)}
          cutPreview={state.cutPreview}
          onCutPath={(points,closed)=>onAction('fabric-cut-preview',points,closed?'loop':'line')}
          onCutTap={tapCutPreview}
          textDefaults={state.textDefaults||null}
          pen={{widthMM:state.canvasTools?.fabricPenWidthMM??.5,color:state.canvasTools?.penColor||'#2b5245',
            style:state.canvasTools?.fabricPenStyle||'pressure'}}
          marker={{widthMM:state.canvasTools?.fabricMarkerWidthMM??2,color:state.canvasTools?.fabricMarkerColor||'#f5cf45',
            straight:!!state.canvasTools?.fabricMarkerStraight}}
          eraser={{widthMM:state.canvasTools?.fabricEraserWidthMM??4,style:state.canvasTools?.fabricEraserStyle||'standard'}}
          selectionMode={state.selectionMode||'contain'} selectionFilter={state.selectionFilter}
          selectedIDs={state.multiSelected||[]}
          assetURL={loadFabricAsset} retainAssets={retainFabricAssets} onSelection={onFabricSelection}
          onBeforeChange={onFabricBeforeChange} onChange={onFabricChange} onIssue={onFabricIssue}
          onInitialPaint={readyID=>{
            paintedTurnDraft.current=readyID;
            if(entryCover?.draftID===readyID)setEntryCover(null);
            clearTimeout(warmTimer.current);
            warmTimer.current=setTimeout(()=>{
              if(turnBusy.current||document.visibilityState==='hidden')return;
              void warmPageFlipPages([currentView,pages[pageIndex+1],pages[pageIndex-1],
                pages[pageIndex+2],pages[pageIndex-2]],width,
                loadFabricAsset,flipCache.current);
            },100);
            if(pageTurn?.phase==='settling'&&activeLeafID!==pageTurn.fromID&&
              pageTurn.ticket===turnTicket.current){
              // Fabric's callback means its pixels are ready, but WebKit may
              // not have committed the frame yet. Keep the turn overlay until
              // a painted frame is available underneath it.
              releaseTurnOverlay(pageTurn);
            }
          }}
          onReady={canvas=>{if(canvas)editorFabricCanvases.set(draft.id,canvas);
            else editorFabricCanvases.delete(draft.id);}}/>
        {entryCover?.draftID===draft.id?<img className="editor-entry-cover" src={entryCover.src} alt=""
          draggable="false" onError={()=>setEntryCover(null)}/>:null}
      </div></FabricPageViewport></div>
      {pageTurn?.frames?<WorkPageFlip frames={pageTurn.frames} number={pageTurn.number}
        total={pageTurn.total} onDone={pageTurn.complete}
        onTouchStart={pageSwipeStart}
        onTouchMove={pageSwipeMove}
        onTouchEnd={pageSwipeEnd}
        onTouchCancel={()=>{editorPageSwipe=null;}}/>:null}
      {!temporary&&!pageTurn?<span className="editor-page-counter" key={draft.id}
        aria-label={`第 ${pageNumber} 页，共 ${leafCount} 页`}>
        {pageNumber} / {leafCount}</span>:null}
    </section></div>
    {state.fabricInspectorOpen?<FloatingInspectorPanel selected={selected} draft={draft}
      asset={asset} format={format} materials={materials} onChange={onInspectorChange}
      onAction={onAction}/>:null}
  </>;
}

export function AssetDetailPage({libraryFolders,onNavigate,asset,series,source,kindName,format,onAction,assets=[],projects=[],seriesList=[],inventoryRecords=[],onInventoryRecordCommit,loadInventoryPhoto,onSelectSimilar,onCloseSimilar,onFindSimilar,onExportPrint,fromSimilar=false,reopenSimilarToken=0,reopenSimilarScrollY=0,account='browser'}){
  const defaultCoverView=asset.coverView||(asset.kind==='tape'?'stack':'original');
  const [coverView,setCoverView]=useState(defaultCoverView);
  useEffect(()=>setCoverView(defaultCoverView),[asset.id,asset.coverView,asset.kind]);
  const [loopZoom,setLoopZoom]=useState(2);
  const coverSwipe=useRef(null);
  const [coverMenuOpen,setCoverMenuOpen]=useState(false);
  const coverChoices=asset.kind==='seal'
    ?[['original','原章'],['imprint','印迹']]
    :asset.kind==='tape'
      ?[['stack','折行总览'],['loop','循环预览'],['original','原图']]:[];
  const [similarOpen,setSimilarOpen]=useState(false);
  const closeSimilar=()=>{setSimilarOpen(false);onCloseSimilar?.();};
  const similarOriginScroll=useRef(0);
  const [inventoryOpen,setInventoryOpen]=useState(null);
  const [similarResults,setSimilarResults]=useState([]);
  const [similarStatus,setSimilarStatus]=useState('');
  const [,refresh]=useState(0);
  useEffect(()=>{const update=()=>refresh(value=>value+1);window.addEventListener('shiye-asset-refresh',update);return ()=>window.removeEventListener('shiye-asset-refresh',update);},[]);
  useEffect(()=>{if(reopenSimilarToken){similarOriginScroll.current=reopenSimilarScrollY;setSimilarOpen(true);}},[reopenSimilarToken]);
  useEffect(()=>{
    if(!similarOpen)return;
    let active=true;
    const cached=onFindSimilar?.cached?.(asset.id);
    setSimilarResults(cached?.rows||[]);
    setSimilarStatus(cached?.complete?(cached.rows.length?'':'暂无已建立图像索引的相似素材'):
      cached?.rows?.length?'已显示已有相似素材，正在更新图像索引…':'正在查找图像相近的素材…');
    if(cached?.complete)return;
    void (onFindSimilar?onFindSimilar(asset.id,message=>{if(active)setSimilarStatus(message)},rows=>{
      if(active){setSimilarResults(rows);setSimilarStatus('已显示已有相似素材，正在更新图像索引…');}
    }):
      Promise.reject(Error('图像相似服务尚未配置')))
      .then(rows=>{
        if(!active)return;
        setSimilarResults(Array.isArray(rows)?rows:[]);
        setSimilarStatus(rows?.length?'':'暂无已建立图像索引的相似素材');
      }).catch(error=>{
        if(!active)return;
        // An image-index migration can lag behind a preview release. Keep the
        // existing material-information search available until it is ready.
        const tags=new Set(tagGroups.flatMap(([key])=>asset[key]||[]));
        const fallback=assets.filter(entry=>entry.id!==asset.id&&!entry.hidden&&!entry.isProjectInternal)
          .map(entry=>({assetId:entry.id,score:(entry.kind===asset.kind?2:0)+
            (entry.seriesID&&entry.seriesID===asset.seriesID?2:0)+(entry.role===asset.role?1:0)+
            tagGroups.flatMap(([key])=>entry[key]||[]).filter(tag=>tags.has(tag)).length}))
          .filter(entry=>entry.score>0).sort((a,b)=>b.score-a.score).slice(0,24);
        setSimilarResults(fallback);
        setSimilarStatus(`图像相似索引暂不可用；先按类型、标签和系列显示${fallback.length} 件素材。`);
        console.warn('图像相似索引暂不可用',error);
      });
    return ()=>{active=false;};
  },[similarOpen,asset.id]);
  const similar=similarResults.map(row=>assets.find(entry=>entry.id===row.assetId))
    .filter(entry=>entry&&!entry.hidden&&!entry.isProjectInternal);
  const tags=tagGroups.flatMap(([key])=>asset[key]||[])
    .filter((tag,index,list)=>tag&&list.indexOf(tag)===index).sort((a,b)=>a.localeCompare(b,'zh-CN'));
  const act=name=>()=>onAction(name);
  const libraryDetail=onNavigate&&!fromSimilar;
  return <>
    {libraryDetail&&<div className="catalog-toolbar material-catalog-toolbar">
      <div className="material-topbar detail-topline atlas stable"><LibraryPath
      index={catalogIndex({folders:libraryFolders,series:seriesList})} id={series?.id||(asset.isCreativePreset?null:OUTSIDE)} detail={asset}
      jump={key=>onNavigate('group',key,true)} back={act('detail-back')}/></div>
    </div>}
    <div className="detail-page" data-react-page="assetDetail">
    {!libraryDetail&&<><div className="detail-topline"><MaterialBackButton className="detail-back" label={fromSimilar?'返回找相似':'返回素材库'} data-act="detail-back" data-react-action="true" onClick={act('detail-back')}/>
    <span className="detail-category">{asset.isCreativePreset?'预设素材':series?.title||'未归入系列'}</span></div> </>}
    <section className="detail-columns"><div className="detail-gallery" data-view-mode={coverView}><div className="detail-picture"
      onPointerDown={event=>{if(event.target.closest('button')||coverView==='loop')return;
        coverSwipe.current={x:event.clientX,y:event.clientY};}}
      onPointerUp={event=>{const start=coverSwipe.current;coverSwipe.current=null;
        if(!start||coverChoices.length<2)return;
        const dx=event.clientX-start.x,dy=event.clientY-start.y;
        if(Math.abs(dx)<=Math.max(36,Math.abs(dy)*1.25))return;
        const index=coverChoices.findIndex(([mode])=>mode===coverView);
        setCoverView(coverChoices[(index+(dx<0?1:-1)+coverChoices.length)%coverChoices.length][0]);}}>
      <RouteImage asset={asset} source={source} priority flattenTape viewMode={coverView} loopZoom={loopZoom}/>
      {coverView==='loop'?<div className="detail-cover-magnify"><span>左右拖动</span>{[1,2,3].map(value=><button key={value} type="button"
        className={loopZoom===value?'on':''} onClick={()=>setLoopZoom(value)}>{value}×</button>)}</div>:null}
    </div><div className="detail-cover-dock">
      {coverChoices.length?<button type="button" className="detail-cover-picker" aria-label={`切换视图，当前为${coverChoices.find(([mode])=>mode===coverView)?.[1]||'原图'}`}
        onClick={()=>setCoverMenuOpen(true)}><DetailCoverIcon kind={coverView==='imprint'?'seal':coverView==='original'?'pic':coverView}/>{coverChoices.find(([mode])=>mode===coverView)?.[1]||'原图'}<DetailCoverIcon kind="down"/></button>:<span className="detail-cover-sole">原图</span>}
      <div className="detail-cover-pager">{coverChoices.map(([mode,label])=><button key={mode} type="button" aria-label={label}
        aria-pressed={coverView===mode} onClick={()=>setCoverView(mode)}><i/></button>)}</div>
      <div className="detail-cover-right">{coverChoices.length?<button type="button" className="detail-cover-pin"
        disabled={coverView===defaultCoverView}
        onClick={()=>onAction('detail-cover',asset.id,coverView)}><DetailCoverIcon kind={coverView===defaultCoverView?'check':'pin'}/>{coverView===defaultCoverView?'封面':'设为封面'}</button>:null}</div>
    </div></div><div className="detail-copy"><div className="detail-title-row">
      <h1>{asset.title}</h1>
      {!asset.isCreativePreset?<button className="detail-heart" data-act="detail-favorite" data-react-action="true" aria-label={asset.isFavorite?'取消收藏':'收藏'}
        aria-pressed={!!asset.isFavorite} onClick={act('detail-favorite')}>{asset.isFavorite?'♥':'♡'}</button>:null}
      </div><div className="detail-facts">
        <div><small>{asset.isCreativePreset?'设计尺寸':'真实尺寸'}</small><span>{format(asset.physicalWidthMM||0)} × {format(asset.physicalHeightMM||0)} mm</span></div>
        <div><small>素材类型</small><span>{kindName(asset.kind)}{asset.kind==='other'?'':` · ${materialKindDetails.find(([id])=>id===asset.kindDetail)?.[1]||'待细分'}`}</span></div>
        <div><small>耗材类型</small><span>{asset.nonConsumable===true?'非消耗品':'消耗品'}</span></div>
        <div><small>材质与质感</small><span>{(asset.materialTags||[]).join('、')||'待记录'}</span></div>
      </div><div className="detail-tags">{tags.map(tag=><span key={tag}>{tag}</span>)}</div>
      <hr/>
      {publicSite&&!asset.isCreativePreset?<section className="detail-inventory">
        <div className="detail-inventory-head"><strong><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="m16 2 13 8-13 8L3 10 16 2Z"/><path d="m3 15 13 8 13-8M3 20l13 8 13-8"/></svg>库存与使用</strong>
          <button type="button" onClick={()=>setInventoryOpen('new')}>＋ 记一笔</button>
          <button type="button" onClick={()=>setInventoryOpen('list')}>查看记录 <span aria-hidden="true">›</span></button></div>
        <div className="detail-inventory-stats"><span className="detail-inventory-balance">余量 <b>{stockCount(asset,inventoryRecords)}</b> 件</span>
          <span>累计入库 {asset.inventoryRecordTracking===true?recordedIntakeCount(asset.id,inventoryRecords):'—'} 件</span>
          <span>累计消耗 {materialUsageCount(asset,projects,inventoryRecords)} 件</span></div>
      </section>:null}
      {!publicSite?<><p>{asset.isCreativePreset?'预设使用方式':'实物可用操作'}</p><p>✓ 整件使用　 ✓ 旋转摆放{asset.isCreativePreset?'　 ✓ 重复使用':''}</p></>:null}
      {publicSite&&materialProcessingEnabled&&!asset.isCreativePreset?<div className="mp-actions-v4">
        <button type="button" className="btn" data-act="detail-edit" data-react-action="true" onClick={act('detail-edit')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M4 20l5-1 12-12-4-4L5 15zM14 6l4 4M13 20h8"/></svg>编辑素材信息</button>
        <button type="button" className="btn" data-act="detail-process" data-react-action="true" disabled={!['tape','seal'].includes(asset.kind)} onClick={act('detail-process')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0m6 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0"/></svg>专用素材处理</button>
      </div>:publicSite?<button className="btn primary detail-add" data-act="detail-edit" data-react-action="true" onClick={act('detail-edit')}><span className="detail-edit-label">✎　编辑素材信息</span></button>:
        <button className="btn primary detail-add" data-act="detail-add" data-react-action="true" onClick={act('detail-add')}>＋　加入本次创作</button>}
      <div className="detail-links">
        {!asset.isCreativePreset?<button className="btn" data-act="detail-series" data-react-action="true" onClick={act('detail-series')}><DetailLinkIcon kind="folder"/><span className="detail-link-label">同系列</span></button>:null}
        <button className="btn" data-act="detail-similar" data-react-action="true" onClick={()=>{similarOriginScroll.current=window.scrollY;setSimilarOpen(true);}}><DetailLinkIcon kind="search"/><span className="detail-link-label">找相似</span></button>
        {publicSite?<button className="btn" data-act="asset-print-pdf" data-react-action="true" onClick={onExportPrint}><DetailLinkIcon kind="sparkles"/><span className="detail-link-label">去导出</span></button>:
          <button className="btn" data-act="detail-match" data-react-action="true" onClick={act('detail-match')}><DetailLinkIcon kind="sparkles"/><span className="detail-link-label">去搭配</span></button>}
      </div>{!publicSite?<div className="detail-small">
        {!asset.isCreativePreset?<><button data-act="detail-edit" data-react-action="true" onClick={act('detail-edit')}><span className="detail-edit-label">✎　编辑素材信息</span></button>
        <button data-act="detail-check" data-react-action="true" onClick={act('detail-check')}>□　检查抠图</button>
        {materialProcessingEnabled?<button disabled={!['tape','seal'].includes(asset.kind)} data-act="detail-process" data-react-action="true" onClick={act('detail-process')}>专用素材处理</button>:null}</>:null}
        <button type="button" data-act="asset-print-pdf" data-react-action="true"
          onClick={onExportPrint}>▤　导出打印 PDF</button>
      </div>:null}
    </div></section>
    {coverMenuOpen?createPortal(<div className="detail-cover-backdrop" onClick={()=>setCoverMenuOpen(false)}><section className="detail-cover-menu" role="dialog" aria-modal="true" aria-label="切换视图" onClick={event=>event.stopPropagation()}><header><h2>切换视图</h2><button type="button" aria-label="关闭" onClick={()=>setCoverMenuOpen(false)}>×</button></header>{coverChoices.map(([mode,label])=><button key={mode} type="button" className="detail-cover-option" aria-current={coverView===mode?'true':undefined} onClick={()=>{setCoverView(mode);setCoverMenuOpen(false);}}><span className="detail-cover-option-preview"><RouteImage asset={asset} source={source} viewMode={mode} flattenTape/></span><span><strong>{label}</strong><small>{mode===defaultCoverView?'当前封面':mode==='stack'?'分三行查看整条胶带':mode==='loop'?'检查连续纹样':mode==='imprint'?'查看提取出的图案':'查看素材原图'}</small></span>{coverView===mode?<b>✓</b>:null}</button>)}</section></div>,document.body):null}
    {inventoryOpen?<InventoryRecordsDialog assets={assets} series={seriesList} records={inventoryRecords}
      initialAssetId={asset.id} start={inventoryOpen} onClose={()=>setInventoryOpen(null)} onCommit={onInventoryRecordCommit}
      loadPhoto={loadInventoryPhoto} source={source} account={account}/>:null}
    {similarOpen?createPortal(<div className="cloud-admin-backdrop" onMouseDown={event=>{
      if(event.target===event.currentTarget)closeSimilar();}}>
      <section className="cloud-admin-panel similar-assets-dialog" role="dialog" aria-modal="true" aria-label="相似素材">
        <div className="dialog-head material-dialog-head"><button type="button" className="material-dialog-cancel"
          onClick={closeSimilar}>取消</button><h2>相似素材</h2></div>
        {!similar.length?<p role="status">{similarStatus}</p>:null}
        <div className="mini-assets">{similar.map(entry=><button type="button"
          className="mini-asset" key={entry.id} data-similar={entry.id} onClick={()=>{
            setSimilarOpen(false);onSelectSimilar(entry.id,similarOriginScroll.current);}}>
          <div className="similar-asset-cover"><RouteImage asset={entry} source={source}/></div>
          <span className="similar-asset-title">{entry.title}</span>
        </button>)}</div>
      </section></div>,document.body):null}
  </div></>;
}

export function ProjectPreviewPage({project,source,assets,localCover,loadLocalCover,cloudEnabled,onAction}){
  const asset=id=>assets.find(entry=>entry.id===id);
  const draft=project.drafts.find(entry=>entry.id===project.activeDraftID)||project.drafts[0];
  const independent=!project.isSnapshot;
  const coverDesign=workCoverDesign(project);
  const staticCover=project.isSnapshot?source(project.snapshotBlobId):null;
  const tags=[...(project.styleTags||[]),...(project.tags||[])]
    .filter((tag,index,list)=>tag&&list.indexOf(tag)===index);
  const action=name=>()=>onAction(name);
  const button=(name,label,kind='')=><button className={`btn ${kind}`} data-act={name}
    data-react-action="true" onClick={action(name)}>{label}</button>;
  return <div className="project-preview-page" data-react-page="projectPreview"><div className="project-preview-head">
    <h1>{project.title}</h1>{project.isSnapshot?<button type="button" className="snapshot-favorite"
      data-act="snapshot-favorite" data-react-action="true" aria-label={project.isFavorite?'取消收藏快照':'收藏快照'}
      aria-pressed={!!project.isFavorite} onClick={action('snapshot-favorite')}>{project.isFavorite?'♥':'♡'}</button>:null}
    {button('preview-back','关闭')}
  </div><div className="project-preview-cover"><div className="preview-paper"
    style={{background:paperBackgroundCSS(draft),aspectRatio:independent?'3/4':`${draft.canvas.width}/${draft.canvas.height}`,
      width:independent?`${Math.min(window.innerHeight*.55,500)*.75}px`:
        `${Math.min(window.innerHeight*.55,500)*draft.canvas.width/draft.canvas.height}px`,
      maxWidth:'90%',height:'auto',maxHeight:'100%'}}>
    {independent?<IndependentWorkCover design={coverDesign} title={project.title} source={source}/>:null}
    {staticCover?<img className="work-reference" loading="eager" fetchPriority="high" decoding="async"
      src={staticCover} alt={`${project.title} ${project.isSnapshot?'快照':'完整预览'}`}/>:null}
    {!staticCover&&!independent?<SceneCover draft={draft} asset={asset} source={source} priority
      snapshotOnly cloudEnabled={cloudEnabled} localCover={()=>localCover(project)}
      loadLocalCover={loadLocalCover?()=>loadLocalCover(project):undefined}
      projectID={project.id} revision={project.updatedAt}/>:null}
  </div></div><div className="project-preview-tags">{tags.map(tag=><span key={tag}>{tag}</span>)}</div>
    <p>{project.isSnapshot?'独立保存的画面快照，不能逐层编辑。':'页面上的素材、排版和书写内容都已保存。'}</p>
    <div className="project-preview-actions">
      {project.isSnapshot?button('download-snapshot','下载快照','primary'):button('preview-continue','继续创作','primary')}
      {project.isSnapshot&&project.imageCreation?button('snapshot-export-rebuild','导出给 GPT 重建'):null}
      {button('project-meta','手帐信息')}
      {button('project-delete','移到最近删除','danger')}
    </div>
  </div>;
}

export function SettingsHomePage({onAction}){
  const sections=[...(publicSite?[]:[['AI 与创作','创作偏好与模型连接，分组查看','✣']]),
    ['导入与识别','照片校正、背景板、识别默认值与自动整理','□'],
    ['界面与素材库','素材排列与卡片背景','▦'],
    ['数据与诊断',publicSite?'备份与错误诊断':'备份、最近删除、生成诊断与完整上下文','▱']];
  const button=(name,label)=><button data-act={name} data-react-action="true" onClick={()=>onAction(name)}>{label}</button>;
  return <div className="settings-page" data-react-page="settings"><div className="settings-toolbar">
    {button('settings-back','返回')}{button('settings-save','保存')}
  </div><h1>设置</h1><section className="settings-list">
    {sections.map(([name,description,icon])=><button key={name} data-act="settings-open" data-val={name}
      data-react-action="true" onClick={()=>onAction('settings-open',null,name)}>
      <span className="settings-icon">{icon}</span><span><strong>{name}</strong><small>{description}</small></span><b>›</b>
    </button>)}
  </section><p className="settings-note">{publicSite?'在这里调整素材库的显示和导入偏好，并管理备份。':'设置按使用场景归为四类。登录账号的 AI 设置会同步到云端；作品和素材可在“数据与诊断”中导出备份。'}</p>
    <div className="actions"><button type="button" className="btn" data-act="tutorial" data-react-action="true"
      onClick={()=>onAction('tutorial')}>新手教程</button>
      <button type="button" className="btn" data-act="help" data-react-action="true"
      onClick={()=>onAction('help')}>使用说明与故障排查</button></div>
  </div>;
}

export function SettingsDisplayPage({preferences,onAction}){
  return <div className="settings-page" data-react-page="settingsDisplay">
    <div className="settings-toolbar">
      <button data-act="settings-back" data-react-action="true" onClick={()=>onAction('settings-back')}>‹ 返回</button>
      <button data-act="settings-save" data-react-action="true" onClick={()=>onAction('settings-save')}>保存</button>
    </div><h1>界面与素材库</h1><section className="settings-detail">
      <section className="recognition-settings-group"><h2>素材排列</h2>
        <label>卡片背景<select id="setting-backdrop" defaultValue={preferences.backdrop}>
          <option value="auto">自动配色</option><option value="white">白色</option>
          <option value="transparent">透明</option>
        </select></label>
        <label>默认系列封面排版<select id="setting-series-cover-layout" defaultValue={preferences.seriesCoverLayout||'auto'}>
          {seriesCoverModes.map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select></label>
        <p>只用于尚未单独设置排版的系列；在系列里手动修改后，不受默认值变化影响。</p>
        <p>素材、系列和作品随滚动逐步显示，优先加载可见区域的封面。</p>
      </section>
    </section>
  </div>;
}

function SettingsDetailShell({title,onAction,children,kind}){
  return <div className="settings-page" data-react-page={kind}>
    <div className="settings-toolbar">
      <button data-act="settings-back" data-react-action="true" onClick={()=>onAction('settings-back')}>‹ 返回</button>
      <button data-act="settings-save" data-react-action="true" onClick={()=>onAction('settings-save')}>保存</button>
    </div><h1>{title}</h1><section className="settings-detail">{children}</section>
  </div>;
}
function SettingsSelect({id,label,value,choices,help}){
  return <label>{label}<select id={id} defaultValue={String(value)}>
    {choices.map(([key,name])=><option key={key} value={key}>{name}</option>)}
  </select>{help?<small className="setting-help">{help}</small>:null}</label>;
}
function SettingsToggle({id,label,checked,help}){
  return <label className="toggle-row setting-toggle"><span><b>{label}</b>
    <small className="setting-help">{help}</small></span>
    <input id={id} type="checkbox" defaultChecked={!!checked}/></label>;
}
function SettingsGroup({title,description,children}){
  return <section className="recognition-settings-group"><h2>{title}</h2>
    {description?<p>{description}</p>:null}{children}</section>;
}

export function SettingsRecognitionPage({preferences,onAction}){
  const p=preferences;
  const [recognitionMethod,setRecognitionMethod]=useState(p.recognition);
  const [methodCategory,setMethodCategory]=useState(isComputeRecognition(p.recognition)?'server':'local');
  const lastMethod=useRef({local:isComputeRecognition(p.recognition)?'auto':p.recognition,
    server:isComputeRecognition(p.recognition)?p.recognition:'fastsam-sam2-small'});
  const chooseCategory=category=>{
    if(methodCategory!=='api')lastMethod.current[methodCategory]=recognitionMethod;
    setMethodCategory(category);
    if(category!=='api')setRecognitionMethod(lastMethod.current[category]);
  };
  const paperChoices=[...paperPresets.map(x=>[x.id,`${x.name} · ${x.width} × ${x.height} mm`]),
    ['custom','自定义背景尺寸']];
  const method=recognitionMethodDetails.find(x=>x.id===recognitionMethod);
  return <SettingsDetailShell title="导入与识别" kind="settingsRecognition" onAction={onAction}>
    {!publicSite?<SettingsGroup title="素材识别方法" description="先选择处理位置，再设置具体算法。">
      <label>处理类别<select id="setting-method-category" value={methodCategory} onChange={event=>chooseCategory(event.target.value)}>
        <option value="local">本地处理</option><option value="server">服务器分割模型</option>
        <option value="api">API 分割模型</option>
      </select></label>
      {methodCategory==='local'?<SettingsSelect id="setting-candidate-discovery" label="候选框发现" value={p.candidateDiscovery||'unified'}
        choices={candidateDiscoveryOptions} help="默认“统一候选 + 自动”为新研究算法；选择“原版前景连通区域 + MorphGAC”可回到旧算法。"/>:null}
      {methodCategory==='local'?<SettingsSelect id="setting-recognition-pixels" label="边缘分析分辨率" value={p.recognitionPixels}
        choices={recognitionPixelOptions} help="统一候选固定使用 900 px；调整框选和非统一候选使用所选分辨率。最终从高清校正图提取。"/>:null}
      {methodCategory==='api'?<><input id="setting-recognition" type="hidden" value={recognitionMethod}/>
        <SettingsSelect id="setting-api-provider" label="分割服务" value="aliyun-seg"
          choices={[["aliyun-seg","阿里云图像分割 · 待接入"]]}/>
        <p className="setting-help">API 分割模型尚未接入当前应用。此类别仅供查看；保存设置时沿用此前选择的识别方法。</p></>:
        <label>具体方法<select id="setting-recognition" value={recognitionMethod}
          onChange={event=>setRecognitionMethod(event.target.value)}>
          {(methodCategory==='server'?recognitionOptions.filter(([id])=>isComputeRecognition(id)):
            recognitionOptions.filter(([id])=>!isComputeRecognition(id)))
            .map(([id,name])=><option key={id} value={id}>{name}</option>)}
        </select><small data-recognition-method-note="" className="setting-help">{method?.description||'推荐使用默认方法。'}</small></label>}
      {methodCategory==='server'?<>
        {recognitionMethod.startsWith('sam2-')?<><SettingsSelect id="setting-sam-points" label="分割采样密度" value={p.samPointsPerSide||24}
          choices={[[8,'8 · 最快'],[12,'12'],[16,'16'],[24,'24 · 推荐'],[32,'32 · 更细']]}/>
        <SettingsSelect id="setting-sam-crops" label="局部补检层数" value={p.samCropNLayers??1}
          choices={[[0,'0 · 整页'],[1,'1 · 局部补检'],[2,'2 · 最细、最慢']]}/></>:null}
        {recognitionMethod.startsWith('sam2-')?<SettingsSelect id="setting-sam-granularity" label="素材合并颗粒度" value={p.samGranularity||'balanced'}
          choices={[["coarse","较粗"],["balanced","均衡"],["fine","最细"]]}/>:null}
      </>:null}
    </SettingsGroup>:null}
    <SettingsGroup title="1 · 纸张校正" description="检测纸张四角并透视拉正，为候选定位和真实尺寸提供坐标。">
      <SettingsSelect id="setting-paper-size" label="默认纸张"
        value={p.paperSize?.startsWith('custom:')?'custom':p.paperSize} choices={paperChoices}/>
      <SettingsSelect id="setting-orientation" label="校正方向" value={p.orientation||'auto'}
        choices={[["auto","自动"],["portrait","竖向"],["landscape","横向"]]}/>
    </SettingsGroup>
    <SettingsGroup title="2 · 素材数量与候选框" description="识别整页中的独立素材；可调整同一载体上的图案是否合并。">
      <SettingsToggle id="setting-merge-carrier" label="多个子分割视为完整素材" checked={p.mergeSharedCarrier!==false}
        help="同一载体上的零散印刷图案可合为一件；独立素材保持分开。关闭后恢复已保存的细分区域。"/>
    </SettingsGroup>
    <SettingsGroup title="3 · 图像预处理" description="只用于帮助分割模型识别边界；导出的素材仍保留原图颜色。">
      <SettingsToggle id="setting-preprocess-light" label="亮度均衡" checked={p.balanceLight===true}
        help="照片存在明显明暗不均时开启。"/>
      <SettingsToggle id="setting-preprocess-denoise" label="轻度去噪" checked={p.recognitionDenoise===true}
        help="图像噪点较多时开启。"/>
      <SettingsToggle id="setting-preprocess-contrast" label="局部对比增强" checked={p.recognitionLocalContrast===true}
        help="浅色边界不明显时尝试开启。"/>
    </SettingsGroup>
    <SettingsGroup title="4 · 轮廓后处理" description="在识别后处理 Mask 和最终素材边缘；更改此处无需再次运行分割模型。">
      <SettingsToggle id="setting-postprocess-fill-holes" label="填充分割内部空间" checked={p.recognitionFillMaskHoles!==false}
        help="填满 Mask 内完全封闭的透明区域；外轮廓和与外部相通的缺口保持不变。"/>
    </SettingsGroup>
    <SettingsGroup title="5 · 高清输出与颜色" description="由识别 Mask 提取高清素材；颜色还原不改变数量、边界或实际尺寸。">
      <SettingsSelect id="setting-material-color" label="素材颜色" value={p.materialColorMode==='original'?'original':'auto'}
        choices={[["auto","自动校正光照与色偏"],["original","保留照片颜色"]]}
        help="优先保留印刷与纸张原色；纸面参考不可靠时不校正。"/>
    </SettingsGroup>
    <SettingsGroup title="6 · 自动整理" description="素材同步到 CloudBase 后由云函数分析分类、内容和标签。">
      <SettingsToggle id="setting-auto-organize" label="云端自动整理素材" checked={p.autoOrganize}
        help="分析透明素材和候选原图；低置信度不写入，人工确认优先。"/>
      {!publicSite?<SettingsToggle id="setting-auto-organize-works" label="自动整理作品" checked={p.autoOrganizeWorks!==false}
        help="导入作品和保存快照后由云函数整理标题、标签；不会使用创作模型设置。"/>:null}
    </SettingsGroup>
  </SettingsDetailShell>;
}

function OfflineStorageStatus({state,cloudEnabled}){
  const [status,setStatus]=useState({shell:null,usage:null,quota:null,previews:null});
  const [clearing,setClearing]=useState(false);
  useEffect(()=>{let live=true;
    const check=()=>Promise.allSettled([
      typeof caches==='undefined'?Promise.resolve(false):caches.match('/').then(Boolean),
      navigator.storage?.estimate?.()||Promise.resolve(null),
      cloudEnabled?import('./store.js').then(store=>store.previewCacheBytes()):Promise.resolve(null)
    ]).then(([shell,estimate,previews])=>{
      if(!live)return;
      const space=estimate.status==='fulfilled'?estimate.value:null;
      setStatus({shell:shell.status==='fulfilled'&&!!navigator.serviceWorker?.controller?shell.value:false,
        usage:Number.isFinite(space?.usage)?space.usage:null,
        quota:Number.isFinite(space?.quota)?space.quota:null,
        previews:previews.status==='fulfilled'?previews.value:null});
    });
    void check();
    navigator.serviceWorker?.addEventListener?.('controllerchange',check);
    return()=>{live=false;navigator.serviceWorker?.removeEventListener?.('controllerchange',check);};
  },[cloudEnabled]);
  const format=value=>value===null?'未知':`${(value/1024/1024).toFixed(1)} MB`;
  const clear=async()=>{
    if(clearing)return;
    setClearing(true);
    try{const store=await import('./store.js'),result=await store.clearPreviewCache();
      const space=await (navigator.storage?.estimate?.()||Promise.resolve(null)).catch(()=>null);
      setStatus(previous=>({...previous,previews:0,
        usage:Number.isFinite(space?.usage)?space.usage:previous.usage,
        quota:Number.isFinite(space?.quota)?space.quota:previous.quota}));
      alert(`已清理 ${result.count} 份低清封面缓存，约 ${format(result.bytes)}。联网后会按需重新下载。`);
    }catch(error){alert('封面缓存暂时无法清理：'+error.message);}
    finally{setClearing(false);}
  };
  return <SettingsGroup title="本机与离线状态">
    <p id="offline-state">应用页面：{status.shell===null?'正在检查':status.shell?'已缓存，可尝试离线打开':'尚未确认完整缓存，需要联网打开'}</p>
    <p>当前账号本机索引：素材 {state.assets.length} 件，作品 {state.projects.length} 件。{cloudEnabled?'云端尚未下载的记录和图片，离线时可能不可用。':'此浏览器是当前资料的保存位置。'}</p>
    <p>本机站点已用空间：{format(status.usage)}；浏览器估计可用额度：{format(status.quota)}。图片是否可离线查看，以打开时的本机缓存为准。</p>
    {cloudEnabled?<><p>可重新下载的低清封面缓存：{format(status.previews)}。清理后离线时可能暂时看不到这些封面；本机待同步修改和原图不会清除。</p>
      <button type="button" className="btn" disabled={clearing||!(status.previews>0)} onClick={clear}>清理低清封面缓存</button></>:null}
  </SettingsGroup>;
}

export function InventoryDataPage({state,onInventoryRecordCommit,loadInventoryPhoto,source,onAction}){
  const savedView=useRef(state.inventoryDataView?.account===state.accountId?
    state.inventoryDataView:null);
  const initial=savedView.current;
  const [dialog,setDialog]=useState(null);
  const [focus,setFocus]=useState(initial?.focus||null);
  const [shown,setShown]=useState(initial?.shown||24);
  const [keywordView,setKeywordView]=useState(initial?.keywordView||'cloud');
  const [keywordMetric,setKeywordMetric]=useState(initial?.keywordMetric||'discover');
  const [includeColorMaterial,setIncludeColorMaterial]=useState(!!initial?.includeColorMaterial);
  const [kindView,setKindView]=useState(initial?.kindView||'pie');
  const [dimension,setDimension]=useState(initial?.dimension||'kind');
  const [activityView,setActivityView]=useState(initial?.activityView||'calendar');
  const [activityRange,setActivityRange]=useState(initial?.activityRange||'halfYear');
  const [calendarMonth,setCalendarMonth]=useState(initial?.calendarMonth||'');
  const pageRef=useRef(null);
  const restored=useRef(!!initial);
  const resultsRef=useRef(null);
  const resultsScrollRef=useRef(null);
  useLayoutEffect(()=>{
    const sections=pageRef.current?.querySelectorAll('.inventory-insight-scroll')||[];
    sections.forEach((section,index)=>{section.scrollTop=initial?.scrollPositions?.[index]||0;});
  },[]);
  useLayoutEffect(()=>{
    const prior=state.inventoryDataView;
    state.inventoryDataView={account:state.accountId,focus,shown,keywordView,keywordMetric,
      includeColorMaterial,kindView,dimension,activityView,activityRange,calendarMonth,
      scrollPositions:prior?.account===state.accountId?prior.scrollPositions||[]:[]};
  },[focus,shown,keywordView,keywordMetric,includeColorMaterial,kindView,dimension,activityView,activityRange,calendarMonth]);
  const rememberSectionScroll=()=>{
    if(!state.inventoryDataView)return;
    state.inventoryDataView.scrollPositions=[...pageRef.current.querySelectorAll('.inventory-insight-scroll')]
      .map(section=>section.scrollTop);
  };
  const records=state.inventoryRecords||[];
  const available=useMemo(()=>state.assets.filter(asset=>!asset.hidden&&
    !asset.isProjectInternal&&!asset.isCreativePreset),[state.assets]);
  const insightRange=activityView==='calendar'?'all':activityRange;
  const insights=useMemo(()=>inventoryInsights(available,records,new Date(),insightRange),[available,records,insightRange]);
  const dimensionItems=useMemo(()=>inventoryDimensionInsights(available,records,dimension),
    [available,records,dimension]);
  const pieItems=useMemo(()=>pieDimensionItems(dimensionItems),[dimensionItems]);
  const keywords=useMemo(()=>keywordMetric==='discover'&&!includeColorMaterial?insights.keywords:
    inventoryKeywordInsights(available,{metric:keywordMetric,includeColorMaterial}),
    [available,insights,keywordMetric,includeColorMaterial]);
  const selectedKeywords=focus?.type==='keywords'?focus.values:[];
  const inventoryIndex=inventoryCountIndex(records);
  const totalStock=available.reduce((count,asset)=>addQuantity(count,stockCount(asset,inventoryIndex)),0);
  const totalAmountCents=records.filter(record=>record.direction==='intake'&&
    Number.isSafeInteger(record.purchaseAmountCents)).reduce((sum,record)=>sum+record.purchaseAmountCents,0);
  const totalUsage=records.filter(record=>record.direction==='outflow').reduce((sum,record)=>record.lines.reduce((count,line)=>addQuantity(count,line.quantity),sum),0);
  const activityItem=focus?.type==='activity'?insights.activity.buckets.find(item=>item.key===focus.value):
    focus?.type==='day'?insights.activity.days.get(focus.value):null;
  const activityIDs=activityItem?new Set(activityItem[focus.direction?focus.direction+'IDs':'assetIDs']):null;
  const dimensionIDs=focus?.type==='dimension'&&focus.dimension===dimension?
    new Set(pieItems.find(item=>item.id===focus.value)?.assetIDs||
      dimensionItems.find(item=>item.id===focus.value)?.assetIDs||[]):null;
  const focused=available.filter(asset=>dimensionIDs?dimensionIDs.has(asset.id):
    focus?.type==='kind'?asset.kind===focus.value:
    focus?.type==='keywords'?focus.values.every(value=>assetInsightKeywords(asset).includes(value)):
      activityIDs?activityIDs.has(asset.id):true)
    .sort((a,b)=>(insights.usageByAsset.get(b.id)||0)-(insights.usageByAsset.get(a.id)||0)||
      (Date.parse(b.createdAt)||0)-(Date.parse(a.createdAt)||0)||String(a.id).localeCompare(String(b.id)));
  const focusLabel=focus?.type==='dimension'?pieItems.find(item=>item.id===focus.value)?.name||
    dimensionItems.find(item=>item.id===focus.value)?.name||'素材一览':
    focus?.type==='kind'?materialKindName(focus.value):
    focus?.type==='keywords'?focus.values.join(' + '):
      activityItem?`${focus.type==='day'?focus.value.replace(/^\d{4}-/, '').replace('-', '月')+'日':activityItem.label}${focus.direction==='intake'?'入库':focus.direction==='outflow'?'使用':'有变动'}的素材`:'素材一览';
  const selectFocus=(type,value,direction=null)=>{
    setFocus(current=>current?.type===type&&current.value===value&&current.direction===direction?
      null:{type,value,direction});
    setShown(24);
    if(typeof requestAnimationFrame==='function')
      requestAnimationFrame(()=>resultsRef.current?.scrollIntoView?.({behavior:'smooth',block:'nearest'}));
  };
  const selectDimension=value=>{
    setFocus(current=>current?.type==='dimension'&&current.dimension===dimension&&current.value===value?
      null:{type:'dimension',dimension,value});
    setShown(24);
    if(typeof requestAnimationFrame==='function')
      requestAnimationFrame(()=>resultsRef.current?.scrollIntoView?.({behavior:'smooth',block:'nearest'}));
  };
  const selectKeyword=value=>{
    setFocus(current=>{
      const previous=current?.type==='keywords'?current.values:[];
      const values=previous.includes(value)?previous.filter(item=>item!==value):[...previous,value];
      return values.length?{type:'keywords',values}:null;
    });
    setShown(24);
  };
  const maxKind=Math.max(1,dimensionItems[0]?.count||0);
  const maxKeyword=Math.max(1,keywords[0]?.score||0);
  const maxMonth=Math.max(1,...insights.activity.buckets.map(item=>Math.max(item.intake,item.outflow)));
  const maxSpend=Math.max(1,...insights.activity.buckets.map(item=>item.spendCents||0));
  const recentIntake=insights.activity.totalIntake;
  const recentOutflow=insights.activity.totalOutflow;
  const recentSpend=insights.activity.totalSpendCents;
  const dimensionUnit=dimension==='method'||dimension==='merchant'?'笔记录':dimension==='content'?'项分类':'种素材';
  const chooseDimension=value=>{setDimension(value);setFocus(current=>
    current?.type==='dimension'||current?.type==='kind'?null:current);};
  const setRange=value=>{setActivityRange(value);setFocus(current=>
    current?.type==='activity'||current?.type==='day'?null:current);};
  const setActivityMode=value=>{setActivityView(value);setFocus(current=>
    current?.type==='activity'||current?.type==='day'?null:current);};
  useEffect(()=>{
    if(restored.current){restored.current=false;return;}
    if(resultsScrollRef.current)resultsScrollRef.current.scrollTop=0;
  },[focus]);
  useEffect(()=>{
    const list=resultsScrollRef.current;
    if(!list||!list.clientHeight||shown>=focused.length)return;
    if(list.scrollHeight-list.scrollTop-list.clientHeight<160)
      setShown(count=>Math.min(count+24,focused.length));
  },[shown,focused.length,focus]);
  const loadMoreResults=event=>{
    const list=event.currentTarget;
    if(list.scrollHeight-list.scrollTop-list.clientHeight<160)
      setShown(count=>Math.min(count+24,focused.length));
  };
  return <main className="inventory-data-page" data-react-page="inventoryData"
    ref={pageRef} onScrollCapture={rememberSectionScroll}>
    <section className="inventory-data-summary" aria-label="库存概览">
      <div><small>素材种类</small><strong>{available.length}</strong></div>
      <div><small>当前余量</small><strong>{totalStock}</strong></div>
      <div><small>总使用数量</small><strong>{totalUsage}</strong></div>
      <div><small>已记录金额</small><strong>{formatPurchaseAmount(totalAmountCents)}</strong></div>
    </section>
    <section className="inventory-data-records"><div className="inventory-data-title">
      <h2>库存变动</h2></div>
      <div className="inventory-data-actions"><button type="button" onClick={()=>setDialog('new')}>＋ 录入变动</button>
        <button type="button" onClick={()=>setDialog('list')}>查看记录</button></div>
    </section>
    <section className={`inventory-insight-section${activityView==='calendar'?' inventory-insight-activity-calendar':''}${activityView==='trend'?' inventory-insight-trend':''}`}
      aria-label="库存与开销趋势">
      <div className="inventory-insight-heading"><h2>库存与开销</h2>
        <div className="inventory-keyword-view" role="group" aria-label="入库与使用显示方式">
          <button type="button" aria-pressed={activityView==='calendar'} onClick={()=>setActivityMode('calendar')}>日历</button>
          <button type="button" aria-pressed={activityView==='trend'} onClick={()=>setActivityMode('trend')}>趋势</button>
          <button type="button" aria-pressed={activityView==='bars'} onClick={()=>setActivityMode('bars')}>柱图</button>
        </div></div>
      <div className="inventory-activity-ranges" role="group" aria-label="统计时间范围"
        hidden={activityView==='calendar'}>
        {[['month','近1月'],['halfYear','近半年'],['year','近1年'],['all','全部']].map(([value,label])=><button
          key={value} type="button" aria-pressed={activityRange===value} onClick={()=>setRange(value)}>{label}</button>)}
      </div>
      <div className="inventory-insight-scroll" tabIndex="0" aria-label="入库与使用内容">
      {activityView!=='calendar'?<p className="inventory-insight-caption">入库 {recentIntake} 件 · 使用 {recentOutflow} 件 · 开销 {formatPurchaseAmount(recentSpend)}</p>:null}
      {activityView==='calendar'?<InventoryActivityCalendar activity={insights.activity}
        selected={focus?.type==='day'?focus.value:null} onSelect={value=>selectFocus('day',value)}
        requestedMonth={calendarMonth} onMonthChange={setCalendarMonth}/>:
        activityView==='trend'?<InventoryActivityTrends buckets={insights.activity.buckets}
          selected={focus?.type==='activity'?focus.value:null}
          onSelect={value=>selectFocus('activity',value)}/>:
        <div className="inventory-activity-scroll"><div className="inventory-activity-chart"
          style={{minWidth:`${Math.max(0,insights.activity.buckets.length*47)}px`}}
          role="group" aria-label="按时间查看有变动的素材">
        {insights.activity.buckets.map(item=><div key={item.key} className="inventory-activity-month">
          <span className="inventory-activity-bars">
            {item.intake?<button type="button" className="intake"
              style={{height:`${item.intake/maxMonth*100}%`}}
              aria-pressed={focus?.type==='activity'&&focus.value===item.key&&focus.direction==='intake'}
              aria-label={`${item.label}入库 ${item.intake} 件，查看入库素材`}
              onClick={()=>selectFocus('activity',item.key,'intake')}/>:null}
            {item.outflow?<button type="button" className="outflow"
              style={{height:`${item.outflow/maxMonth*100}%`}}
              aria-pressed={focus?.type==='activity'&&focus.value===item.key&&focus.direction==='outflow'}
              aria-label={`${item.label}使用 ${item.outflow} 件，查看使用素材`}
              onClick={()=>selectFocus('activity',item.key,'outflow')}/>:null}
            {item.spendCents?<button type="button" className="spend"
              style={{height:`${item.spendCents/maxSpend*100}%`}}
              aria-label={`${item.label}开销 ${formatPurchaseAmount(item.spendCents)}，查看入库素材`}
              onClick={()=>selectFocus('activity',item.key,'intake')}/>:null}
          </span>
          <button type="button" className="inventory-activity-date"
            aria-pressed={focus?.type==='activity'&&focus.value===item.key&&!focus.direction}
            aria-label={`${item.label}有变动的素材`} onClick={()=>selectFocus('activity',item.key)}>
            {item.label}</button>
        </div>)}
        </div></div>}
      <div className="inventory-activity-key" title={activityView==='bars'?'各项按自身峰值显示柱高':undefined}><span><i/>入库</span><span><i/>使用</span><span><i/>开销</span></div>
      </div>
    </section>
    <section className="inventory-insight-section" aria-label="素材与购买分布">
      <div className="inventory-insight-heading"><h2>素材与购买</h2>
        <div className="inventory-keyword-view" role="group" aria-label="素材类型显示方式">
          <button type="button" aria-pressed={kindView==='pie'} onClick={()=>setKindView('pie')}>饼图</button>
          <button type="button" aria-pressed={kindView==='rank'} onClick={()=>setKindView('rank')}>排行</button>
        </div></div>
      <label className="inventory-dimension-picker">
        <select value={dimension} onChange={event=>chooseDimension(event.target.value)} aria-label="选择素材与购买分类">
          <option value="kind">素材大类</option><option value="detail">细分类型</option>
          <option value="content">内容类别</option><option value="role">画面作用</option>
          <option value="method">购买方式</option><option value="merchant">购买商家</option>
        </select></label>
      <div className="inventory-insight-scroll" tabIndex="0" aria-label="素材类型内容">
      {dimensionItems.length?kindView==='pie'?<InventoryKindPie items={pieItems} unit={dimensionUnit}
        label={{kind:'素材大类',detail:'细分类型',content:'内容类别',role:'画面作用',method:'购买方式',merchant:'购买商家'}[dimension]}
        selected={focus?.type==='dimension'&&focus.dimension===dimension?focus.value:null}
        onSelect={selectDimension}/>:
        <div className="inventory-kind-list">{dimensionItems.map(item=><button
        key={item.id} type="button" className="inventory-kind-row"
        title={item.name}
        aria-pressed={focus?.type==='dimension'&&focus.dimension===dimension&&focus.value===item.id}
        onClick={()=>selectDimension(item.id)}>
        <span>{item.name}</span><span className="inventory-kind-track"><i style={{width:`${item.count/maxKind*100}%`}}/></span>
        <strong>{item.count}</strong>
      </button>)}</div>:<p className="inventory-insight-empty">此维度暂无已填写的数据。</p>}
      </div>
    </section>
    <section className={`inventory-insight-section inventory-insight-keywords${keywordView==='cloud'?' cloud-mode':''}`}
      aria-label="素材关键词">
      <div className="inventory-insight-heading"><h2>素材关键词</h2>
        <div className="inventory-keyword-view" role="group" aria-label="关键词显示方式">
          <button type="button" aria-pressed={keywordView==='cloud'} onClick={()=>setKeywordView('cloud')}>词云</button>
          <button type="button" aria-pressed={keywordView==='rank'} onClick={()=>setKeywordView('rank')}>排行</button>
        </div>
      </div>
      <div className="inventory-keyword-options">
        <div className="inventory-keyword-metric" role="group" aria-label="关键词排序方式">
          <button type="button" aria-pressed={keywordMetric==='discover'} onClick={()=>setKeywordMetric('discover')}>主题发现</button>
          <button type="button" aria-pressed={keywordMetric==='count'} onClick={()=>setKeywordMetric('count')}>出现次数</button>
        </div>
        <button type="button" className="inventory-keyword-scope" aria-pressed={includeColorMaterial}
          onClick={()=>setIncludeColorMaterial(value=>!value)}>色彩与材质</button>
      </div>
      <div className="inventory-insight-scroll" tabIndex="0" aria-label="素材关键词内容">
      {keywords.length?keywordView==='cloud'?<InventoryKeywordCloud words={keywords}
        selected={selectedKeywords} onSelect={selectKeyword}/>:<div className="inventory-keyword-ranking">
        {keywords.slice(0,24).map((item,index)=><button key={item.name} type="button"
          className="inventory-keyword-rank" aria-pressed={selectedKeywords.includes(item.name)}
          aria-label={`${item.name}，${item.count} 种素材`} onClick={()=>selectKeyword(item.name)}>
          <span className="inventory-keyword-rank-number">{String(index+1).padStart(2,'0')}</span>
          <span className="inventory-keyword-rank-name">{item.name}</span>
          <span className="inventory-keyword-rank-track"><i style={{width:`${Math.max(3,item.score/maxKeyword*100)}%`}}/></span>
          <strong>{item.count}</strong>
        </button>)}
      </div>:<p className="inventory-insight-empty">给素材添加标签后，这里会显示关键词。</p>}
      {selectedKeywords.length?<div className="inventory-keyword-selection">
        <div className="inventory-keyword-selected-list">{selectedKeywords.map(word=><button key={word}
          type="button" onClick={()=>selectKeyword(word)} aria-label={`移除关键词 ${word}`}>{word}<span aria-hidden="true">×</span></button>)}
          <button type="button" className="inventory-keyword-clear" onClick={()=>{setFocus(null);setShown(24);}}>清除</button>
        </div>
      </div>:null}
      </div>
    </section>
    <section className="inventory-insight-section inventory-insight-results" ref={resultsRef}
      aria-label="相关素材">
      <div className="inventory-insight-heading"><h2>{focusLabel}</h2><span>{focused.length} 种</span></div>
      <div className="inventory-insight-scroll" ref={resultsScrollRef} tabIndex="0"
        aria-label="相关素材列表" onScroll={loadMoreResults}>
      {focused.length?<div className="inventory-insight-assets">{focused.slice(0,shown).map(asset=><button
        key={asset.id} type="button" className="inventory-insight-asset"
        onClick={()=>onAction?.('detail',asset.id)}>
        <span className="inventory-insight-cover"><RouteImage asset={asset} source={source}/></span>
        <span className="inventory-insight-asset-name">{asset.title}</span>
      </button>)}</div>:<p className="inventory-insight-empty">没有符合条件的素材。</p>}
      </div>
    </section>
    {dialog?<InventoryRecordsDialog assets={state.assets} series={state.series} records={records}
      start={dialog} onCommit={onInventoryRecordCommit} loadPhoto={loadInventoryPhoto} source={source} account={state.accountId}
      onClose={()=>setDialog(null)}/>:null}
  </main>;
}

export function SettingsDataPage({state,cloudEnabled,storage,onAction,onInventoryRecordCommit,loadInventoryPhoto,source}){
  const [diagnostics,setDiagnostics]=useState(null);
  const [inventoryOpen,setInventoryOpen]=useState(false);
  const counts=`素材 ${state.assets.length} 件 · 作品 ${state.projects.length} 件 · 最近删除 ${state.trash.length} 项`;
  const button=(name,label,kind='btn')=><button className={kind} data-act={name} data-react-action="true"
    onClick={()=>onAction(name)}>{label}</button>;
  const backup=<SettingsGroup title="完整备份"><div className="actions">
    {button('backup','导出完整备份','btn primary')}{button('restore','从备份恢复')}
  </div>{cloudEnabled?<p>只接受拾页现行完整备份格式；恢复会替换当前资料。</p>:null}
    
  </SettingsGroup>;
  const deleted=publicSite?state.trash.filter(item=>item.kind==='asset'):state.trash;
  const trash=<SettingsGroup title="最近删除">{deleted.length?deleted.map(item=><div className="rec-card" key={item.id}>
    <b>{item.item.title}</b><button className="btn mini" data-act="restore-trash" data-id={item.id}
      data-react-action="true" onClick={()=>onAction('restore-trash',item.id)}>恢复</button>
    <button className="btn danger mini" data-act="purge-trash-item" data-react-action="true"
      onClick={()=>onAction('purge-trash-item',item.id)}>移除恢复记录</button>
  </div>):<p>没有最近删除的项目。</p>}</SettingsGroup>;
  const inventory=<SettingsGroup title="库存变动记录">
    <button type="button" className="btn" onClick={()=>setInventoryOpen(true)}>查看库存变动</button>
    {inventoryOpen?<InventoryRecordsDialog assets={state.assets} series={state.series} records={state.inventoryRecords}
      onCommit={onInventoryRecordCommit} loadPhoto={loadInventoryPhoto} source={source} account={state.accountId}
      onClose={()=>setInventoryOpen(false)}/>:null}</SettingsGroup>;
  if(publicSite)return <SettingsDetailShell title="数据与备份" kind="settingsData" onAction={onAction}>
    <SettingsGroup title="我的资料"><p>当前素材 {state.assets.length} 件。修改会自动保存在当前账号，并在联网时同步。</p></SettingsGroup>
    {inventory}
    {backup}
    <SettingsGroup title="遇到问题"><p>同步异常或页面无法正常打开时，可以导出错误诊断供排查。</p>
      {button('export-app-diagnostics','导出错误诊断')}</SettingsGroup>
  </SettingsDetailShell>;
  return <SettingsDetailShell title="数据与诊断" kind="settingsData" onAction={onAction}>
    {inventory}
    <SettingsGroup title="应用错误诊断" description="导出最近 7 天本机记录的运行错误、网络与同步故障安全摘要，包含发生页面、阶段、错误类别和可判断的原因。不会导出作品、图片、账号、密钥或原始报错文本。">
      {button('export-app-diagnostics','导出完整错误诊断')}
    </SettingsGroup>
    <SettingsGroup title="图片保留与清理" description="删除素材后，已有作品仍可引用；最近删除到期仅移除恢复入口。没有业务引用的云端文件满 30 天、二次核对通过后回收。"/>
    <SettingsGroup title="数据维护"><div className="actions">
      <button type="button" className="btn" onClick={()=>setDiagnostics('metrics')}>生成诊断</button>
      <button type="button" className="btn" onClick={()=>setDiagnostics('contexts')}>创作完整上下文</button>
      {cloudEnabled?button('clean-unused-images','核查云端可回收图片'):null}
      {button('purge-all-trash','清空最近删除','btn danger')}
    </div></SettingsGroup>
    {cloudEnabled?<>
      <SettingsGroup title="私人云端资料">
        <p id="storage-location">{'当前数据源：CloudBase 身份认证、PostgreSQL 元数据与私有云存储；本机保留离线缓存和未同步修改'}</p><p>{counts}</p>
        <p>登录验证后显示本机缓存，后台检查云端更新。原图和完整作品按需读取；修改先暂存，后台同步。云端失败不会改用另一份资料。</p>
      </SettingsGroup>
      {backup}
      <SettingsGroup title="离线应急备份">
        <p>仅保存本机尚未上传云端的修改和原始字节，不包含已同步的完整素材库；网络故障时也可导出。应急包只能恢复到原账号，恢复后重新打开拾页再同步。</p>
        <div className="actions">{button('backup-emergency','导出本机待同步修改')}
          {button('restore-emergency','恢复待同步应急包')}</div>
      </SettingsGroup>
      <SettingsGroup title="并发编辑">
        <p>同一画布在两台设备同时修改时，能合并的改动自动合并；同一内容同时修改则以较新的版本为准。</p>
      </SettingsGroup>
      <SettingsGroup title="账号安全清空"><p>清空当前账号的素材、作品、设置、最近删除与本机待同步修改；登录身份保留。旧云端图片会在独立存储代际中逐批回收；此操作无法撤销。</p>
        {button('reset-all-account-data','清空账号资料','btn danger')}</SettingsGroup>
      <SettingsGroup title="语义检索 · pgvector（预留）"><p>数据库已准备向量索引，等待接入 Embedding 模型。当前不会上传素材内容至模型或产生向量费用。</p><button type="button" className="btn" disabled aria-disabled="true">语义检索 · 尚未启用</button></SettingsGroup>
    </>:<>
      <SettingsGroup title="离线资料"><p id="storage-location">未配置 CloudBase 时仅提供本浏览器的本地资料；不会连接其他服务器。</p><p>{counts}</p></SettingsGroup>
      {backup}{trash}
    </>}
    <OfflineStorageStatus state={state} cloudEnabled={cloudEnabled}/>
    {diagnostics?<SettingsDiagnosticsDialog kind={diagnostics}
      accountID={state.accountId||'browser'} onClose={()=>setDiagnostics(null)}/>:null}
  </SettingsDetailShell>;
}

function AIToggle({id,label,checked,onChange}){
  return <label className="toggle-row">{label}<input id={`setting-ai-${id}`} type="checkbox"
    {...(onChange?{checked:!!checked,onChange}:{defaultChecked:!!checked})}/></label>;
}
function AISelect({id,label,value,choices,onChange}){
  return <label>{label}<select id={`setting-ai-${id}`}
    {...(onChange?{value:String(value),onChange}:{defaultValue:String(value)})}>
    {choices.map(([key,name])=><option key={key} value={key}>{name}</option>)}
  </select></label>;
}
function AINumber({id,label,value,min,max,step}){
  return <label>{label}<input id={`setting-ai-${id}`} type="number" min={min} max={max}
    step={step} defaultValue={value}/></label>;
}

export function SettingsAIPage({settings,preferences,onAction}){
  const cfg=settings;
  const [provider,setProvider]=useState(cfg.provider);
  const [endpoint,setEndpoint]=useState(cfg.endpoint);
  const [modelID,setModelID]=useState(cfg.model);
  const [modelChoice,setModelChoice]=useState(()=>AI_PROVIDERS[cfg.provider].models.some(([id])=>id===cfg.model)?cfg.model:'__custom__');
  const [key,setKey]=useState(cfg.key);
  const [keys,setKeys]=useState({...cfg.keys,[cfg.provider]:cfg.key});
  const preset=AI_PROVIDERS[provider];
  const chooseProvider=event=>{
    const next=event.target.value,entry=AI_PROVIDERS[next];
    setKeys(current=>({...current,[provider]:key}));
    setProvider(next);setEndpoint(entry.endpoint);setModelID(entry.models[0]?.[0]||'');
    setModelChoice(entry.models[0]?.[0]||'__custom__');setKey(keys[next]||'');
  };
  const editEndpoint=event=>{
    setEndpoint(event.target.value);
    if(provider!=='custom'){setProvider('custom');setModelChoice('__custom__');}
  };
  const chooseModel=event=>{
    const next=event.target.value;
    setModelChoice(next);
    if(next!=='__custom__')setModelID(next);
  };
  const editModel=event=>{setModelID(event.target.value);setModelChoice('__custom__');};
  const vision=supportsVision({provider,endpoint,model:modelID});
  return <SettingsDetailShell title="AI 与创作" kind="settingsAI" onAction={onAction}>
    <section className="ai-settings-group unified-settings-group"><h2>创作偏好</h2>
      <p>AI 生成可继续编辑的作品；网页任务包同时交付作品数据和预览图片。</p>
      <AIToggle id="require-all" label="候选素材必须全部使用" checked={cfg.requireAllCandidates}/>
      <AIToggle id="auto-recommendations" label="把建议搭配加入候选素材" checked={cfg.autoIncludeRecommendations}/>
      <AIToggle id="auto-presets" label="AI 自选预设" checked={cfg.autoUsePresets}/>
      <p>开启后按本页方向与已选素材补充少量胶带、贴纸和印章；预设始终可选。</p>
      <AIToggle id="structure-reference" label="参考样例的图文结构" checked={cfg.includeStructureReference}/>
      <AIToggle id="final-visual-review" label="完成前让视觉模型检查最终画面" checked={cfg.finalVisualReview}/>
      <p>支持图片输入的模型会在最终渲染后检查画面；无图片能力或请求预算不足时，会如实标记未完成复核。</p>
      <label>补充版式指导<textarea id="setting-ai-layout-prompt" placeholder="留空使用默认指导"
        defaultValue={cfg.customLayoutPrompt}/></label>
    </section>
    <section className="ai-settings-group unified-settings-group" id="ai-model-group"><h2>模型与连接</h2>
      <AISelect id="provider" label="服务商" value={provider}
        choices={Object.entries(AI_PROVIDERS).map(([id,entry])=>[id,entry.label])} onChange={chooseProvider}/>
      <label>API 地址<input id="setting-ai-endpoint" type="url" value={endpoint}
        onChange={editEndpoint} placeholder="https://…/chat/completions"/></label>
      <AISelect id="model" label="模型" value={modelChoice} onChange={chooseModel}
        choices={[...preset.models.map(([id,name])=>[id,name]),['__custom__','自定义模型 ID']]}/>
      <label id="setting-ai-custom-model-row">模型 ID
        <input id="setting-ai-custom-model" value={modelID} onChange={editModel}/></label>
      <label>API 密钥<input id="setting-ai-key" type="password" autoComplete="off"
        value={key} onChange={event=>{setKey(event.target.value);setKeys(current=>({...current,[provider]:event.target.value}));}} placeholder="API Key"/></label>
      <input id="setting-ai-provider-keys" type="hidden" value={JSON.stringify(keys)}/>
      <p>{vision?'所选模型支持图片输入，创作时自动发送素材封面。':'所选模型按纯文字输入处理，创作时发送素材信息。'}密钥仅保存在本浏览器。</p>
      <AINumber id="temperature" label="创意程度 0–2" value={cfg.temperature} min="0" max="2" step="0.05"/>
      <AINumber id="timeout" label="连续无响应超时（秒）" value={cfg.requestTimeout} min="20" max="180"/>
    </section>
  </SettingsDetailShell>;
}

export function ImportSimplePage({state,onAction}){
  const button=(name,label,value,kind='btn')=><button className={kind} data-act={name} data-val={value}
    data-react-action="true" onClick={()=>onAction(name,null,value)}>{label}</button>;
  const isDone=state.importStep==='done';
  const matching=state.importMode==='match';
  const kind=matching?'素材':state.importMode==='work'?'作品':state.importMode==='snapshot'?'快照':'素材';
  const destination=matching||state.importReturnRoute==='library'||state.importMode==='material'?'素材库':'作品';
  const cloudClassificationPending=state.importMode==='material'&&state.preferences.autoOrganize;
  return <><ImportNavigation state={state} onAction={onAction}/>{isDone?<section className="import-done" aria-labelledby="import-done-title"><div className="import-done-card">
    <div className="import-done-icon" aria-hidden="true">✓</div><h1 id="import-done-title">{matching?'使用完成':'导入完成'}</h1>
    <p className="import-done-count">{matching?'已核对':'已导入'} <strong>{state.importSavedCount||0}</strong> 个{kind}</p>
    <p className="import-done-message">{matching?
      `已记录 ${state.importMatchedStockCount||0} 次素材使用。`:state.importPending?'内容已安全暂存。云端同步将在后台完成，可以放心返回继续使用。':'内容已经保存。你可以返回查看，也可以继续添加下一批照片。'}</p>
    {cloudClassificationPending?<p className="import-done-helper">素材同步后会在云端自动分类；结果到达前仍可继续使用。</p>:null}
    <div className="review-actions import-done-actions">{button('import-exit',`返回${destination}`)}
      {button('import-continue','继续导入',null,matching?'btn':'btn primary')}</div>
  </div></section>:state.importDirect?<section className="import-intro import-direct-intro" data-react-page="importDirect">
    <div className="import-direct-intro-card"><h1>直接导入素材</h1>
      <p>每张照片保存为一件完整素材，无需抠图。上传后可为整批选择系列和入库记录。</p>
      <div className="import-photo-add">{button('select-file','拾页相机','camera','btn primary')}
        {button('select-file','添加图片','gallery','btn')}</div>
      <small>默认设为非消耗品，之后可在素材详情中修改。</small>
    </div>
  </section>:<section className="import-inspect import-empty-inspect" data-react-page="importInspection">
    <div className="import-queue"><div><strong>0 张照片</strong></div>
      <div className="import-photo-add">{button('select-file','拾页相机','camera','btn primary')}
        {button('select-file','添加图片','gallery','btn')}</div></div>
    <div className="inspect-columns"><section className="panel import-preparation"><div className="import-photo-title"><h2>照片 1</h2><small>等待添加照片</small></div>
      <div className="photo-preparation-content"><h3>检查照片</h3>
        <div className="photo-preview import-demo-preview"><img
          src={state.importMode==='material'?'/import-paper-demo.webp':'/import-journal-demo.webp'}
          decoding="sync" fetchPriority="high"
          alt={state.importMode==='material'?'白纸上平铺的素材示意图':'完成的双页手账示意图'}/></div>
        <p className="import-demo-note">{state.importDirect
          ?'每张照片会作为一件完整素材保存，不进行纸张校正或抠图。上传后可以确认系列与入库信息。'
          :state.importMode==='material'
          ?<>请将素材平铺在纸上，留出空隙，并注意拍出<strong>纸张四角</strong>（用于素材的校正）。</>
          :'拍摄完成的手账，让整页入镜；双页请同时拍下。'}</p>
        </div></section>
      <section className="panel import-inspector"><h2>检查识别结果</h2>
        <p>添加照片后，可在这里检查校正结果与识别出的素材。</p><hr/>
        <div className="inspector-scroll"><p>{matching
          ?'添加照片后，会在这里查找并核对库内素材。'
          :'纸张尺寸与识别选项会在照片载入后显示。'}</p></div>
      </section></div>
  </section>}</>;
}

function ImportNavigation({state,onAction}){
  const matching=state.importMode==='match';
  const steps=state.importDirect?
    [['inspect','选择照片'],['review','确认归类'],['done','完成']]:matching?
    [['inspect','检查照片'],['match','确认处理'],['done','完成']]:
    [['inspect','检查照片'],['review','确认归类'],['done','完成']];
  const index=steps.findIndex(([key])=>key===state.importStep);
  return <><div className="import-nav" aria-label="导入进度">
    <button className="import-back" data-act="import-back" data-react-action="true"
      aria-label="返回上一步" title="返回" onClick={()=>onAction('import-back')}/>
    <div className="import-nav-center"><div className="import-progress" aria-label="当前步骤">
      {steps.map(([key,label],i)=><span key={key} className={state.importStep===key?'current':i<index?'passed':''}>
        <b>{i<index?'✓':i+1}</b><span className="import-step-label">{label}</span>
      </span>)}
    </div></div>
    <button type="button" className="import-cancel" data-act="import-exit" data-react-action="true"
      onClick={()=>onAction('import-exit')}>{state.importStep==='done'?'完成':matching?'退出使用':'取消导入'}</button>
  </div>{state.importExitPending?<div className="import-leave-backdrop">
    <div className="import-leave-dialog" role="alertdialog" aria-modal="true"
      aria-labelledby="import-leave-title" aria-describedby="import-leave-description">
      <h2 id="import-leave-title">放弃这批照片？</h2>
      <p id="import-leave-description">未保存的照片和检查结果将被清除。</p>
      <div className="import-leave-actions">
        <button type="button" className="btn" onClick={()=>onAction('import-exit-cancel')}>继续编辑</button>
        <button type="button" className="btn primary" onClick={()=>onAction('import-exit-confirm')}>放弃并退出</button>
      </div>
    </div>
  </div>:null}</>;
}

function ImportMaterialChoice({image,title,size,selected,uncertain=false,status='',onClick,disabled=false,
  action,id,checkInTitle=false}){
  return <button type="button" className={`import-candidate-tile${selected?' selected':''}${uncertain?' uncertain':''}`}
    data-act={action} data-id={id} data-react-action={action?'true':undefined}
    aria-pressed={!!selected} disabled={disabled} onClick={onClick} title={title}>
    <span className="candidate-thumb">{image}{!checkInTitle?<span className="candidate-check" aria-hidden="true">{selected?'✓':'○'}</span>:null}</span>
    <span className="candidate-title-row"><strong className="candidate-title">{title}</strong>
      {checkInTitle?<span className="candidate-check" aria-hidden="true">{selected?'✓':'○'}</span>:null}</span>
    {size?<small className="candidate-size">{size}</small>:null}
    {status?<small className="candidate-status">{status}</small>:null}
  </button>;
}

function ImportQuantityStepper({label,value,onChange,disabled=false}){
  const [draft,setDraft]=useState(String(value));
  useEffect(()=>setDraft(String(value)),[value]);
  const commit=()=>{
    const next=Number(draft);
    if(validInventoryQuantity(next)&&next>0&&next<=99999)onChange(next);
    else setDraft(String(value));
  };
  return <div className="import-quantity-stepper" aria-label={label}
    onPointerDown={event=>event.stopPropagation()} onContextMenu={event=>event.stopPropagation()}>
    <button type="button" aria-label={`${label}减一`} disabled={disabled||value<=1}
      onClick={()=>onChange(addQuantity(value,-1))}>−</button>
    <input type="text" inputMode="decimal" maxLength="8"
      aria-label={`${label}数量`} value={draft} disabled={disabled}
      onChange={event=>{if(/^\d{0,5}(?:\.\d{0,2})?$/.test(event.target.value))setDraft(event.target.value);}}
      onFocus={event=>event.target.select()}
      onBlur={commit} onKeyDown={event=>{
        if(event.key==='Enter'){event.preventDefault();event.currentTarget.blur();}
      }}/>
    <button type="button" aria-label={`${label}加一`} disabled={disabled||value>=99999}
      onClick={()=>onChange(Math.min(99999,addQuantity(value,1)))}>＋</button>
  </div>;
}

function ReviewMaterialContent({image,title,detail,selected}){
  return <><div className="review-thumbnail">{image}
    <span className="check" aria-hidden="true">{selected?'✓':''}</span></div>
    <strong title={title}>{title}</strong>{detail}</>;
}

export function ImportMatchPage({state,onAction,source,onMatchToggle,onMatchQuantityChange,onMatchRetry,onMatchSkip}){
  const [collapsedRecords,setCollapsedRecords]=useState(()=>new Set());
  const [,setRevision]=useState(0);
  useEffect(()=>{
    const refresh=()=>setRevision(value=>value+1);
    window.addEventListener('shiye-import-refresh',refresh);
    return ()=>window.removeEventListener('shiye-import-refresh',refresh);
  },[]);
  const records=state.importRecords||[];
  const inventoryIndex=inventoryCountIndex(state.inventoryRecords);
  const waiting=records.some(record=>!['ready','empty','skipped'].includes(record.matchStatus));
  const byId=new Map(state.assets.filter(asset=>!asset.hidden&&!asset.isProjectInternal&&!asset.isCreativePreset)
    .map(asset=>[asset.id,asset]));
  const total=records.reduce((sum,record)=>selectedMatchUses(record).reduce((count,item)=>addQuantity(count,item.uses),sum),0);
  return <><ImportNavigation state={state} onAction={onAction}/>
    <section className="import-review import-match-page" data-react-page="importMatch" aria-busy={!!state.importSaving}>
      <h1>确认要处理的素材</h1>
      <div className="review-actions"><button className="btn" disabled={!!state.importSaving} onClick={()=>onAction('import-back')}>返回检查照片</button>
        <button className="btn primary" data-act="import-confirm-match" disabled={waiting||!total||!!state.importSaving}
          onClick={()=>onAction('import-confirm-match')}>{state.importSaving?'正在保存…':`确认 ${total} 次使用`}</button></div>
      {state.importSaveProgress?<p className="import-save-progress" role="status">{state.importSaveProgress}</p>:null}
      {records.map((record,ri)=>{
        const chosen=selectedMatchUses(record).filter(item=>byId.has(item.assetId));
        const result=journalMatchResultWithOverrides(record.matchResult,record.matchOverrides);
        const {reliable,uncertain}=journalMatchPresentation(result,byId.keys());
        const presented=[...new Set([...reliable,...uncertain]
          .map(item=>item.assetId).concat([...(record.matchAddedAssetIds||[])]))]
          .filter(id=>byId.has(id));
        const selectedUses=new Map(chosen.map(item=>[item.assetId,item.uses]));
        const allSelected=presented.length>0&&presented.every(id=>selectedUses.has(id));
        const collapsed=collapsedRecords.has(ri);
        return <div className="review-record" key={ri}>
          <div className="review-record-head"><img src={record.correctedURL||record.url} alt={`照片 ${ri+1} 的校正结果`}/><div><h2>照片 {ri+1}</h2>
            <small>{chosen.reduce((sum,item)=>addQuantity(sum,item.uses),0)} 次使用 · {chosen.length} 件素材</small></div>
            <div className="review-record-actions">
              <button type="button" className="review-record-select-all" disabled={!presented.length||!!state.importSaving}
                onClick={()=>presented.filter(id=>selectedUses.has(id)===allSelected).forEach(id=>onMatchToggle(ri,id))}>
                {allSelected?'取消全选':'全选'}</button>
              <button type="button" className="review-record-collapse" aria-expanded={!collapsed}
                onClick={()=>setCollapsedRecords(old=>{const next=new Set(old);next.has(ri)?next.delete(ri):next.add(ri);return next;})}>
                {collapsed?'展开':'折叠'}</button>
            </div></div>
          {!collapsed?<div className="review-candidates">{presented.map(assetId=>{
            const asset=byId.get(assetId),stock=stockCount(asset,inventoryIndex),selected=selectedUses.has(assetId);
            const uses=selectedUses.get(assetId)||record.matchUseOverrides?.[assetId]||1;
            const shortage=selected&&asset.nonConsumable!==true&&stock<uses;
            return <div className={`review-candidate${selected?' selected':''}`} key={assetId}>
              <button type="button" className="review-choice" aria-pressed={selected} disabled={!!state.importSaving}
                aria-label={`${asset.title}，${selected?'已选择':'未选择'}，点击${selected?'取消':'选择'}`}
                onClick={()=>onMatchToggle(ri,assetId)}>
                <span className="review-thumbnail"><RouteImage asset={asset} source={source}/></span>
                <span className="match-review-title"><strong title={asset.title}>{asset.title}</strong>
                  <span className="match-review-check" aria-hidden="true">{selected?'✓':'○'}</span></span>
                <small className={`match-stock-line${shortage?' match-stock-shortage':''}`}
                  aria-label={`余量 ${stock}，本次使用 ${selected?uses:0}${shortage?'，使用后余量为负':''}`}>
                  余量{stock}<span aria-hidden="true"> · </span>本次{selected?uses:0}{shortage?<><span aria-hidden="true"> · </span>使用后余量为负</>:null}
                </small>
              </button>
              {selected?<ImportQuantityStepper label="使用" value={uses} disabled={!!state.importSaving}
                onChange={quantity=>onMatchQuantityChange(ri,assetId,quantity)}/>:null}
            </div>;
          })}</div>:null}
        </div>;
      })}
    </section></>;
}

function matchInspectionProgress(record,candidateCount){
  const status=record?.matchStatus;
  if(status==='ready')return `匹配完成 · 已核对素材库${candidateCount?` · ${candidateCount} 件候选素材`:''}`;
  if(status==='empty')return '素材库查询完成 · 暂无可识别的库内素材';
  if(status==='failed')return '匹配失败 · 请重试或跳过';
  if(status==='skipped')return '已跳过素材匹配';
  const prefix=record?.corners||record?.autoPaperCorners?'页面已校正':'照片已准备';
  if(status==='indexing')return `${prefix} · 正在检查素材索引…`;
  if(status==='matching')return `${prefix} · 正在查询并核对素材库…`;
  if(typeof status==='string'&&status)return `${prefix} · ${status}`;
  return candidateCount?`${prefix} · 正在查找已有素材…`:'等待页面校正';
}

const matchMaskPath=rings=>(rings||[]).map(ring=>ring.length>=3?
  `M${ring.map(point=>point.join(' ')).join('L')}Z`:'').join('');

export function ImportInspectionPage({state,format,onAction,onSettingChange,assetImage,onMatchToggle,
  onMatchReplace,onMatchAdd,onMatchRemoveAdded,
  onRecognitionSettingChange,onRemoveRecord,onCheckCandidate,onCandidateSizeChange,onManualCancel,onManualDone,onManualError,onPaperChange,
  onSamViewChange,onSamMergeToggle,onSamRegionClick,onSamMerge,onSamSplit,onSamConfirm,onSamCancel}){
  const [,setRevision]=useState(0);
  const [matchPicker,setMatchPicker]=useState(null);
  const [matchSearch,setMatchSearch]=useState('');
  const [manualSelectedIndex,setManualSelectedIndex]=useState(null);
  const [manualBoxes,setManualBoxes]=useState(null);
  useEffect(()=>{
    const refresh=()=>setRevision(value=>value+1);
    window.addEventListener('shiye-import-refresh',refresh);
    return ()=>window.removeEventListener('shiye-import-refresh',refresh);
  },[]);
  useEffect(()=>{setMatchPicker(null);setMatchSearch('');},[state.importIndex]);
  const previewRef=useRef(null);
  const snapshot=state.importMode==='snapshot',previewing=!!state.showCorrectionPreview,manual=!!state.showManualBox;
  // The editor publishes its initial boxes in a child effect. Clearing them in
  // this parent effect on entry can run afterwards and turn every existing
  // candidate into an apparent "new box" with no cutout preview.
  useEffect(()=>{if(!manual){setManualSelectedIndex(null);setManualBoxes(null);}},[manual,state.importIndex]);
  const work=state.importMode==='work';
  const matching=state.importMode==='match';
  const activeMatch=state.importRecords[state.importIndex];
  const availableMatchAssets=(state.assets||[]).filter(asset=>!asset.hidden&&!asset.isProjectInternal&&!asset.isCreativePreset);
  const effectiveMatchResult=journalMatchResultWithOverrides(activeMatch?.matchResult,activeMatch?.matchOverrides);
  const matchView=matching?journalMatchPresentation(effectiveMatchResult,availableMatchAssets.map(asset=>asset.id)):null;
  const matchCandidates=matching?(()=>{const seen=new Set();return [...matchView.reliable,...matchView.uncertain]
    .filter(item=>{if(item.manualSuggestion)return true;
      if(seen.has(item.assetId))return false;seen.add(item.assetId);return true;});})():[];
  const matchAssets=new Map(availableMatchAssets.map(asset=>[asset.id,asset]));
  const pickerOriginal=matchPicker?.originalId;
  const pickerScores=new Map();
  if(matchPicker&&pickerOriginal){
    for(const region of activeMatch?.matchResult?.regions||[]){
      if(!(region.candidates||[]).some(candidate=>candidate.assetId===pickerOriginal))continue;
      for(const candidate of region.candidates||[])
        pickerScores.set(candidate.assetId,Math.max(pickerScores.get(candidate.assetId)||0,candidate.score));
    }
    const original=activeMatch?.matchResult?.matches?.find(item=>item.assetId===pickerOriginal);
    const target=polygonBox(original?.polygon);
    if(target){
      for(const alternative of activeMatch.matchResult.matches||[]){
        const box=polygonBox(alternative.polygon);
        if(!box)continue;
        const shared=Math.max(0,Math.min(box[2],target[2])-Math.max(box[0],target[0]))*
          Math.max(0,Math.min(box[3],target[3])-Math.max(box[1],target[1]));
        const area=Math.min((box[2]-box[0])*(box[3]-box[1]),
          (target[2]-target[0])*(target[3]-target[1]));
        if(shared/Math.max(1,area)<.25)continue;
        pickerScores.set(alternative.assetId,Math.max(pickerScores.get(alternative.assetId)||0,
          Number(alternative.score)||0));
      }
    }
  }
  const pickerSuggestions=[...pickerScores].sort((a,b)=>b[1]-a[1]).map(([id])=>matchAssets.get(id)).filter(Boolean);
  const occupiedMatchIds=new Set([...(matchView?.reliable||[]),...(matchView?.uncertain||[])]
    .filter(item=>(item.originalAssetId||item.assetId)!==pickerOriginal).map(item=>item.assetId));
  const pickerOptions=matchPicker?(matchSearch.trim()?searchAssets(availableMatchAssets,matchSearch,
    {series:state.series,limit:24}):
    pickerSuggestions.length?pickerSuggestions.slice(0,8):availableMatchAssets.slice(0,12))
    .filter(asset=>!occupiedMatchIds.has(asset.id)&&!activeMatch?.matchAddedAssetIds?.has(asset.id)):[];
  const candidates=state.importCandidates||[];
  const shownCandidates=manual&&manualBoxes?manualBoxes:candidates;
  const draft=state.importRegionDraft;
  const selected=[...(state.importSamMergeSelection||[])];
  const canSplit=selected.length===1&&!!planRegionSplit(candidates,selected[0]);
  const largeMerge=selected.length>=2&&regionMergeWarning(candidates,selected,
    state.importRecords[state.importIndex]?.computeBackgrounds||[]);
  const busy=!!state.importProcessing;
  const sam=isComputeRecognition(state.importRecognition||state.preferences.recognition);
  const showRegions=!!(!matching&&!manual&&!previewing&&!state.editingPaperCorners&&(!work||state.importSamMerging)&&
    (candidates.length||state.importSamMerging)&&
    (state.correctedURL||state.importURL));
  const canEditRegions=!!(state.correctedURL||state.importURL);
  const source=manual?state.correctedURL||state.importURL:previewing?state.paperPreviewURL||state.correctedURL:
    state.editingPaperCorners?state.importURL:state.correctedURL||state.importURL;
  const previewBitmap=state.editingPaperCorners?state.importBitmap:
    state.correctedBitmap||state.importBitmap||activeMatch?.bitmap;
  const landscapePreview=previewBitmap?.width>previewBitmap?.height*1.1;
  const scanning=!!source&&!previewing&&!manual&&(
    matching?!activeMatch?.matchResult&&(busy||['indexing','matching'].includes(activeMatch?.matchStatus)):
    busy&&!candidates.length
  );
  const button=(action,label,disabled=false,kind='btn')=><button className={kind} data-act={action} data-react-action="true" disabled={busy||disabled} onClick={()=>onAction(action)}>{label}</button>;
  return <><ImportNavigation state={state} onAction={onAction}/>
    <section className={`import-inspect ${snapshot?'import-snapshot-inspect':''} ${matching?'import-match-inspect':''} ${landscapePreview?'is-landscape-photo':''}`} data-react-page="importInspection" aria-busy={!!state.importProcessing}>
      <div className="import-queue"><div><strong>{state.importRecords.length} 张照片</strong></div>
        <div className="import-photo-add"><button className="btn" data-act="select-file" data-val="camera" data-react-action="true" onClick={()=>onAction("select-file",null,"camera")} disabled={state.importRecords.length>=12}>拾页相机</button>
          <button className="btn primary" data-act="select-file" data-val="gallery" data-react-action="true" onClick={()=>onAction("select-file",null,"gallery")} disabled={state.importRecords.length>=12}>添加图片</button></div></div>
      <div className="queue-strip">{state.importRecords.map((record,index)=><div key={index} className="queue-card"><button className={`queue-item ${index===state.importIndex?'active':''}`}
        data-act="import-switch" data-id={index} data-react-action="true" onClick={()=>onAction("import-switch",String(index))}><img src={record.url} alt=""/><span>照片 {index+1}<small>{record.confirmed?'已确认':matching?record.prefetchStatus==='ready'?'照片已准备':record.prefetchStatus==='running'?'后台校正中':'待校正':snapshot?'待检查':record.prefetchStatus==='running'?'后台识别中':record.prefetchStatus==='ready'?`${record.candidates.length} 件已预识别`:record.candidates?.length?`${record.candidates.length} 件素材`:'待识别'}</small></span></button>
        <button type="button" className="queue-remove" aria-label={`移除照片 ${index+1}`}
          onClick={()=>onRemoveRecord(index)}>移除</button></div>)}</div>
      <div className="inspect-columns"><section className="panel import-preparation"><div className="import-photo-title"><h2>照片 {state.importIndex+1}</h2><small className="import-processing" role="status">{state.importProcessing||(matching?matchInspectionProgress(activeMatch,candidates.length):snapshot?state.correctedURL?'已完成页面校正':'等待页面校正':candidates.length?work?'已完成页面校正与区域识别':'已完成分割 · '+candidates.length+' 件候选素材':'等待素材识别')}</small></div><div className="photo-preparation-content">
        <div className="import-preparation-heading"><h3>{previewing?'查看校正结果':state.editingPaperCorners||snapshot?'调整页面边框':'检查照片'}</h3>
          <div className="import-view-actions">
            {!snapshot&&!matching?<div className="import-view-switch" aria-label="切换分割视图">
              <button type="button" className={state.importSamDisplayMode!=='regions'?'active':''} disabled={!showRegions} aria-pressed={state.importSamDisplayMode!=='regions'} onClick={()=>onSamViewChange('boxes')}>候选框</button>
              <button type="button" className={state.importSamDisplayMode==='regions'?'active':''} disabled={!showRegions} aria-pressed={state.importSamDisplayMode==='regions'} onClick={()=>onSamViewChange('regions')}>彩色区域</button>
            </div>:null}
          </div></div>
        {!snapshot&&previewing?<p>检查边缘和文字方向，必要时返回调整。</p>:null}
        <div className={`photo-preview ${scanning?'is-scanning':''}`} id="crop-preview" ref={previewRef} style={landscapePreview?{'--import-landscape-ratio':String(previewBitmap.width/previewBitmap.height)}:undefined}><img src={source} alt={snapshot?'页面预览':previewing?'校正结果':'待检查照片'}/><div id="crop-frame" hidden/>{matching&&activeMatch?.matchResult&&!previewing&&!state.editingPaperCorners&&!state.importSamMerging?<svg className="journal-inspection-overlay" viewBox={`0 0 ${activeMatch.matchResult.width} ${activeMatch.matchResult.height}`} preserveAspectRatio="xMidYMid meet" aria-label={publicSite?'已识别素材位置':'已识别素材与圆形位置'}>
          {matchView.reliable.map((item,index)=><g key={`${item.assetId}-${index}`}>{item.maskContours?.length?<path className="match-mask reliable" d={matchMaskPath(item.maskContours)} fillRule="evenodd"/>:null}<polygon className="reliable" points={item.polygon.map(point=>point.join(',')).join(' ')}/><text x={item.polygon[0][0]} y={item.polygon[0][1]}>{index+1}</text></g>)}
          {matchView.uncertain.filter(item=>item.polygon?.length===4).map((item,index)=><g key={`maybe-${item.assetId}-${index}`}>{item.maskContours?.length?<path className="match-mask uncertain" d={matchMaskPath(item.maskContours)} fillRule="evenodd"/>:null}<polygon className="uncertain" points={item.polygon.map(point=>point.join(',')).join(' ')}/><text x={item.polygon[0][0]} y={item.polygon[0][1]}>?</text></g>)}
          {!publicSite&&matchView.circles.map((item,index)=><rect key={`shape-${index}`} className="shape" x={item.bbox[0]} y={item.bbox[1]} width={item.bbox[2]-item.bbox[0]} height={item.bbox[3]-item.bbox[1]}/>)}
        </svg>:null}{showRegions?<SamRegionOverlay regions={draft?.regions||candidates}
          frameSize={state.correctedBitmap||state.importBitmap}
          mode={draft?'regions':state.importSamDisplayMode||'boxes'} selected={draft?new Set(draft.highlight||[]):state.importSamMerging?state.importSamMergeSelection:null}
          onRegionClick={state.importSamMerging&&!draft&&!busy?onSamRegionClick:null}/>:!manual&&!previewing&&!busy&&state.importFile&&(state.editingPaperCorners||!state.correctedURL)?<PaperCorrection key={`${state.importIndex}-${state.importURL}`} state={state} previewRef={previewRef} onChange={onPaperChange}/>:null}</div>
        {manual?<ManualBoxEditor state={state} previewRef={previewRef} allowRotation={!matching&&!sam}
          initialBoxes={matching?activeMatch?.manualMatchBoxes||[]:null} onCancel={onManualCancel}
          onDone={onManualDone} onError={onManualError} selectedIndex={manualSelectedIndex}
          onSelectionChange={setManualSelectedIndex} onBoxesChange={setManualBoxes}/>:<>
          <div className={`import-photo-tools import-primary-tools ${previewing||state.editingPaperCorners||state.importSamMerging||snapshot?'import-mode-tools':''} ${state.importSamMerging&&!draft?'import-region-tools':''}`}>
            {previewing?<>{button('readjust-paper','返回调整')}{button('apply-paper-preview','使用矫正结果')}</>:
              state.editingPaperCorners?<>{button('cancel-paper-adjust','退出')}{button('preview-crop','查看矫正结果')}</>:
              state.importSamMerging?draft?<><button type="button" className="btn" disabled={busy} onClick={onSamCancel}>取消</button>
                {draft.kind!=='minimum'?<button type="button" className="btn primary" disabled={busy} onClick={onSamConfirm}>{`确认${draft.kind==='merge'?'合并':'拆分'}`}</button>:null}</>:
                <><button type="button" className="btn" disabled={busy} onClick={onSamMergeToggle}>退出</button>
                  <button type="button" className={`btn ${selected.length>=2&&!largeMerge?'primary':'is-muted'}`} disabled={busy} onClick={onSamMerge}>合并</button>
                  <button type="button" className={`btn ${selected.length===1&&canSplit?'primary':'is-muted'}`} disabled={busy} onClick={onSamSplit}>拆分</button>
                  <button type="button" className="btn primary" disabled={busy} onClick={onSamMergeToggle}>完成框选</button></>:
              <>{button('preview-crop','页面矫正')}
                {!snapshot?button('manual-import-box','调整框选',state.editingPaperCorners):null}
                {matching?<button type="button" className="btn match-region-disabled" disabled title="匹配素材时暂不支持区域编辑">区域编辑</button>:
                  !snapshot?<button type="button" className="btn" disabled={busy||!canEditRegions} onClick={onSamMergeToggle}>区域编辑</button>:null}</>}
          </div>
          {!snapshot?<small className="import-action-hint" role="status">{matching?
            '调整框选会在框内重新分割并细查素材库；每个框至少给出一个待确认候选，区域编辑暂不可用。':
            state.importSamMerging?draft?.message||'点选区域后选择合并或拆分。':
            <>对结果不满意？用 <strong>区域编辑</strong> 调整分割颗粒度；有遗漏或边界不准时，用 <strong>调整框选</strong> 重新识别。</>}</small>:null}
        </>}
      </div></section>
      <section className="panel import-inspector"><h2>{snapshot?'页面与颜色校正':work?'准备页面':'检查识别结果'}</h2>
        {!snapshot&&matching?<><p>校正后对照素材库；漏检时可调整框选，在框内重新分割并查找。</p><hr/></>:null}
        <div className="inspector-scroll">{!matching?<div className="inspector-settings">
          <div className="import-paper-size-heading"><label htmlFor="paper-size">{snapshot?'页面规格':'纸张尺寸'}</label>
            {!snapshot&&!matching?<button type="button" className="import-paper-rerun" disabled={busy} onClick={()=>onAction('import-recalibrate-recognize')}>重新校正识别</button>:null}</div>
          <select id="paper-size" disabled={busy} value={state.paperSize?.startsWith('custom:')?'custom':state.paperSize} onChange={event=>onSettingChange('paperSize',event.target.value)}><PaperSizeOptions includeNone/></select>
          <ImportPaperSizeAdjuster key={state.importIndex}
            width={state.paperSize==='custom'||state.paperSize==='none'?Number(state.customImportWidth)||0:importPaperDimensions({...state,bitmap:state.importBitmap,corners:state.paperCorners})[0]}
            height={state.paperSize==='custom'||state.paperSize==='none'?Number(state.customImportHeight)||0:importPaperDimensions({...state,bitmap:state.importBitmap,corners:state.paperCorners})[1]}
            disabled={busy} onChange={onSettingChange}/>
          {snapshot?<label className="toggle-row">校正白纸色偏<input id="balance-light" type="checkbox" disabled={busy} checked={!!state.balanceLight} onChange={event=>onRecognitionSettingChange('balanceLight',event.target.checked)}/></label>:null}
          {!snapshot?<><label className="toggle-row">多个子分割视为完整素材<input id="import-merge-carrier" type="checkbox" disabled={busy} checked={state.importMergeSharedCarrier!==false} onChange={event=>onRecognitionSettingChange('importMergeSharedCarrier',event.target.checked)}/></label>
              <label className="toggle-row">填充分割内部空间<input id="import-fill-mask-holes" type="checkbox" disabled={busy} checked={state.importFillMaskHoles!==false} onChange={event=>onRecognitionSettingChange('importFillMaskHoles',event.target.checked)}/></label>
              </>:null}
          {!snapshot?<>
            <button className="import-default-action" id="save-import-defaults" type="button" onClick={()=>onAction("import-save-defaults")}>将当前参数设为以后导入的默认值</button>
            </>:null}
        </div>:null}{matching?<><h3>使用素材 · {matchView.reliable.length} 处已定位 · {matchView.uncertain.length} 处待确认</h3>
          <p role="status">{activeMatch?.matchStatus==='failed'?`匹配失败：${activeMatch.matchError||'请重试'}`:
            activeMatch?.matchStatus==='ready'?'请核对图中标注与库内原素材':
            matchInspectionProgress(activeMatch,candidates.length)}</p>
          <small>自动查找素材；手动调整框选时会细查所画区域。低置信度结果需人工确认。</small>
          {activeMatch?.matchStatus==='failed'?<div className="review-actions">
            <button className="btn mini" onClick={()=>onAction('import-retry-match')}>重试匹配</button>
            <button className="btn mini" onClick={()=>onAction('import-skip-match')}>跳过匹配</button></div>:null}
          <div className="import-candidate-grid match-candidate-grid">{matchCandidates.map((item,index)=>{
            const asset=matchAssets.get(item.assetId),selected=activeMatch.matchSelected?.has(item.assetId);
            return <div className="candidate-choice match-candidate-choice" key={item.manualSuggestion?`manual-${item.manualIndex}`:item.assetId}>
              <ImportMaterialChoice image={<RouteImage asset={asset} source={assetImage}/>}
                title={asset?.title||'库内素材'}
                selected={selected} uncertain={index>=matchView.reliable.length} checkInTitle
                status={item.manualSuggestion?`框 ${item.manualIndex+1} · 待人工确认`:
                  index<matchView.reliable.length?`已定位${matchView.uncertain.some(other=>other.assetId===item.assetId)?' · 另有待确认位置':''}`:'待人工确认'}
                onClick={()=>onMatchToggle(state.importIndex,item.assetId)}/>
            </div>;})}
            {[...(activeMatch?.matchAddedAssetIds||[])].map(id=>{
              const asset=matchAssets.get(id);return asset?<div className="candidate-choice match-candidate-choice" key={`added-${id}`}>
                <ImportMaterialChoice image={<RouteImage asset={asset} source={assetImage}/>}
                  title={asset.title}
                  selected={activeMatch.matchSelected?.has(id)} status="手动添加" checkInTitle
                  onClick={()=>onMatchToggle(state.importIndex,id)}/>
                <button type="button" className="btn mini" onClick={()=>onMatchRemoveAdded(state.importIndex,id)}>移除</button>
              </div>:null;})}
            <button type="button" className="match-candidate-add" onClick={()=>{
              setMatchSearch('');setMatchPicker({originalId:null});
            }}><span>＋</span><strong>添加素材</strong><small>从素材库选择</small></button></div>
          {matchPicker?<div className="match-picker" role="dialog" aria-label={pickerOriginal?'替换识别素材':'添加识别素材'}>
            <div className="match-picker-head"><strong>{pickerOriginal?'替换匹配':'添加素材'}</strong>
              <button type="button" className="btn mini" onClick={()=>setMatchPicker(null)}>关闭</button></div>
            <input aria-label="搜索素材库" type="search" placeholder="搜索素材库名称" value={matchSearch}
              onChange={event=>setMatchSearch(event.target.value)}/>
            {!matchSearch&&pickerSuggestions.length?<small>优先展示同一区域的相似候选，也可以搜索整个素材库。</small>:null}
            <div className="match-picker-grid">{pickerOptions.map(asset=><button type="button" key={asset.id}
              onClick={()=>{if(pickerOriginal)onMatchReplace(state.importIndex,pickerOriginal,asset.id);
                else onMatchAdd(state.importIndex,asset.id);setMatchPicker(null);}}>
              <span><RouteImage asset={asset} source={assetImage}/></span>
              <strong>{asset.title}</strong>
              {pickerScores.has(asset.id)?<small>同一区域候选</small>:null}
            </button>)}</div>
            {!pickerOptions.length?<p>没有找到素材，请换一个关键词。</p>:null}
          </div>:null}
        </>:!snapshot?<><hr/><h3>候选素材 · {shownCandidates.length}</h3>
          <div className="import-candidate-grid">{shownCandidates.map((candidate,index)=>{
            const sourceIndex=manual&&manualBoxes?candidate.sourceIndex:index;
            const data=Number.isInteger(sourceIndex)?state.importCandidateData?.[sourceIndex]:null;
            const preview=Number.isInteger(sourceIndex)?
              (data?.url||state.importCandidateURLs?.[sourceIndex]||candidate.url):null;
            return <div key={Number.isInteger(sourceIndex)?`existing-${sourceIndex}`:`new-${index}`}
              className="candidate-choice"><ImportMaterialChoice
            image={preview?<img src={preview} alt=""/>:<span className="candidate-new-box">新框</span>}
            title={`${Number.isInteger(sourceIndex)?'素材':'新素材'} ${index+1}`}
            size={data?.width&&data?.height?`${format(data.width)} × ${format(data.height)} mm`:
              manual?'完成框选后生成预览':'尺寸待检查'}
            selected={state.importSamMerging?!!state.importSamMergeSelection?.has(index):
              manual?manualSelectedIndex===index:!!state.importCandidateSelection?.has(index)}
            action={!manual&&!state.importSamMerging?'import-toggle-candidate':undefined} id={index} disabled={!!draft}
            onClick={()=>state.importSamMerging?onSamRegionClick(index):
              manual?setManualSelectedIndex(index):onAction('import-toggle-candidate',String(index))}/>
            {Number.isInteger(sourceIndex)&&preview?<button type="button" className="btn mini import-review-candidate"
              data-import-check={sourceIndex} disabled={busy||!!draft}
              aria-label={`检查素材 ${index+1} 的抠图边缘`} onClick={()=>onCheckCandidate(sourceIndex)}>检查抠图</button>:null}
            </div>;})}</div></>:null}</div>
        <button className="btn primary confirm-photo" data-act="import-confirm-photo" data-react-action="true" onClick={()=>onAction("import-confirm-photo")} disabled={busy||!!draft||matching&&!['ready','empty','skipped'].includes(activeMatch?.matchStatus)}>→ {matching?publicSite?'下一步 · 核对素材':'下一步 · 核对作品':'确认'}</button>
      </section></div>
    </section></>;
}

function ReviewSeriesSelect({value='',recordIndex=null,seriesOptions,onSeriesChange}){
  const [selected,setSelected]=useState(value);
  const change=async event=>{
    const next=event.target.value;
    if(next!=='__new__')setSelected(next);
    const accepted=await onSeriesChange(recordIndex,next);
    if(next==='__new__')setSelected(accepted??selected);
  };
  return <select id={recordIndex===null?'batch-series':undefined}
    className={recordIndex===null?undefined:'record-series'}
    data-index={recordIndex===null?undefined:recordIndex} value={selected} onChange={change}>
    {seriesOptions(recordIndex!==null)}
  </select>;
}

export function ImportReviewPage({state,format,onAction,onSeriesChange,onWorkTitleChange,
  onEditCandidate,onImportQuantityChange,onCheckCandidate,onError}){
  const [dialog,setDialog]=useState(null);
  const [,setRevision]=useState(0);
  useEffect(()=>{
    const refresh=()=>setRevision(value=>value+1);
    window.addEventListener('shiye-import-refresh',refresh);
    return ()=>window.removeEventListener('shiye-import-refresh',refresh);
  },[]);
  const press=useRef(null);
  const suppressClick=useRef(false);
  const clearPress=()=>{press.current=null;};
  const openMenu=(event,ri,ci)=>{
    event.preventDefault();
    if(!press.current)setDialog({ri,ci});
  };
  const pointerDown=event=>{
    suppressClick.current=false;
    if(event.pointerType==='mouse'||event.button>0||!event.isPrimary)return;
    press.current={x:event.clientX,y:event.clientY,id:event.pointerId,time:performance.now()};
  };
  const pointerUp=(event,ri,ci)=>{
    const start=press.current;
    clearPress();
    if(start?.id===event.pointerId&&performance.now()-start.time>=600){
      suppressClick.current=true;
      setDialog({ri,ci});
    }
  };
  const pointerMove=event=>{
    if(press.current&&Math.hypot(event.clientX-press.current.x,
      event.clientY-press.current.y)>8)clearPress();
  };
  const mode=state.importMode,work=mode==='work',snapshot=mode==='snapshot',records=state.importRecords||[];
  const intake=state.importIntake||{batch:{mode:'per-photo'},photos:{}};
  const intakeBatch=intake.batch||{mode:'per-photo'};
  const setIntakeBatch=patch=>{
    state.importIntake={...intake,batch:{...intakeBatch,...patch}};setRevision(value=>value+1);
  };
  const setIntakePhoto=(index,patch)=>{
    state.importIntake={...intake,photos:{...intake.photos,
      [index]:{mode:'new',...(intake.photos?.[index]||{}),...patch}}};setRevision(value=>value+1);
  };
  const intakeOptions=<>{(state.inventoryRecords||[]).filter(row=>row.direction==='intake').map(row=><option key={row.id} value={row.id}>
    {new Date(row.at).toLocaleDateString('zh-CN')} · {row.note||row.purchaseMerchant||`${row.lines.length} 种素材`}
  </option>)}</>;
  const merchants=useMemo(()=>merchantHistory(state.inventoryRecords||[],state.series||[]),
    [state.inventoryRecords,state.series]);
  const count=records.reduce((total,record)=>(record.selectedCandidates||[])
    .filter(c=>c.selected).reduce((sum,c)=>addQuantity(sum,c.importQuantity||1),total),0);
  const seriesOptions=(record=false)=><>
    <option value="__new__">＋ 新建系列…</option>
    <option value="">{record?'沿用本批默认':'不归入系列'}</option>
    {record?<option value="__none__">不归入系列</option>:null}
    {work?<option value="__no_library__">不归入素材库</option>:null}
    {state.series.map(series=><option key={series.id} value={series.id}>{series.title}</option>)}
  </>;
  const action=(name,id,value)=>()=>onAction(name,id,value);
  const materialCard=(candidate,ri,ci)=><div className={`review-candidate ${candidate.selected?'selected':''}`}
    data-press-surface="" data-index={ri} data-candidate={ci} key={`${ri}-${ci}`} tabIndex={0}
    onContextMenu={event=>openMenu(event,ri,ci)}
    onKeyDown={event=>{if(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10')openMenu(event,ri,ci);}}
    onPointerDown={pointerDown} onPointerMove={pointerMove}
    onPointerUp={event=>pointerUp(event,ri,ci)} onPointerCancel={clearPress}
    onClickCapture={event=>{if(suppressClick.current){event.preventDefault();event.stopPropagation();suppressClick.current=false;}}}>
    <button data-act="review-toggle" data-id={ri} data-val={ci} data-react-action="true"
      aria-label={`${candidate.title}，${candidate.selected?'已选择':'未选择'}`}
      onClick={action('review-toggle',String(ri),String(ci))}>
      <ReviewMaterialContent image={<img src={candidate.url} alt=""/>}
        title={candidate.title||`素材 ${ci+1}`} selected={candidate.selected}
        detail={<small className="review-material-meta">{candidate.width&&candidate.height?
          `${format(candidate.width)} × ${format(candidate.height)} mm`:'尺寸待确认'}
          {!candidate.selected?' · 不保存':''}</small>}/>
    </button>
    {candidate.selected?<ImportQuantityStepper label="导入"
      value={candidate.importQuantity||1}
      onChange={quantity=>onImportQuantityChange(ri,ci,quantity)}/>:null}
  </div>;
  return <><ImportNavigation state={state} onAction={onAction}/>
    {dialog&&records[dialog.ri]?.selectedCandidates?.[dialog.ci]?<ImportCandidateDialog
      key={`${dialog.ri}:${dialog.ci}`} candidate={records[dialog.ri].selectedCandidates[dialog.ci]}
      recordIndex={dialog.ri} candidateIndex={dialog.ci}
      onClose={()=>setDialog(null)} onToggle={(ri,ci)=>onAction('review-toggle',String(ri),String(ci))}
      onSave={onEditCandidate} onCheck={onCheckCandidate} onError={onError}/>:null}
    <section className="import-review" data-react-page="importReview" aria-busy={!!state.importSaving}>
      <h1>{snapshot?'确认导入快照':work?'确认导入作品':'确认要保存的素材'}</h1>
      <div className="review-actions">
        {state.importDirect?<button className="btn" data-act="select-file" data-val="gallery"
          disabled={!!state.importSaving||records.length>=12}
          onClick={action('select-file',null,'gallery')}>＋ 继续添加照片</button>:
        <button className="btn" data-act="import-back" data-react-action="true"
          disabled={!!state.importSaving} onClick={action('import-back')}>‹ 返回检查照片</button>}
        <button className="btn primary" data-act="confirm-import" data-react-action="true"
          disabled={!!state.importSaving||!snapshot&&!work&&!count} onClick={action('confirm-import')}>
          {state.importSaving?'正在保存…':`保存 ${snapshot?`${records.length} 个快照`:work?`${records.length} 个作品`:`${count} 个素材`}`}
        </button>
      </div>
      {state.importSaveProgress?<p className="import-save-progress" role="status">{state.importSaveProgress}</p>:null}
      <div className="review-batch-settings">{!work&&!snapshot&&!state.importDirect?<div className="review-default review-batch-mode"><strong>本批记录方式</strong>
        <select aria-label="本批记录方式" value={intakeBatch.mode==='per-photo'?'per-photo':'batch'}
          onChange={event=>setIntakeBatch({mode:event.target.value==='per-photo'?'per-photo':intakeBatch.lastBatchMode||'new'})}>
          <option value="per-photo">每张照片各一笔</option><option value="batch">整批照片共一笔</option></select>
      </div>:null}
      {!snapshot?<div className="review-default"><strong>本批默认归类</strong>
        <ReviewSeriesSelect value={state.importBatchSeriesID||''} seriesOptions={seriesOptions}
          onSeriesChange={onSeriesChange}/></div>:null}</div>
      {!work&&!snapshot&&intakeBatch.mode!=='per-photo'?<section className="review-inventory-records review-batch-record"><h2>{state.importDirect?'入库记录':'整批入库记录'}</h2>
        <label>入库记录<select value={intakeBatch.mode} onChange={event=>setIntakeBatch({mode:event.target.value,lastBatchMode:event.target.value})}>
          <option value="new">新建记录</option><option value="existing">关联已有记录</option></select></label>
        {intakeBatch.mode==='new'?<InventoryRecordFields value={intakeBatch.fields||{}} merchants={merchants}
          onChange={fields=>setIntakeBatch({fields})} compact/>:null}
        {intakeBatch.mode==='existing'?<label>已有入库记录<select value={intakeBatch.recordId||''}
          onChange={event=>setIntakeBatch({recordId:event.target.value})}>
          <option value="">请选择</option>{intakeOptions}</select></label>:null}
      </section>:null}
      {state.importDirect?<section className="review-record review-direct-batch">
        <div className="review-record-head"><div><h2>本批素材</h2><small>{records.length} 件完整照片 · 默认非消耗品，保存后可修改</small></div></div>
        <div className="review-candidates">{records.flatMap((record,ri)=>(record.selectedCandidates||[])
          .map((candidate,ci)=><div className="review-direct-item" key={`${ri}-${ci}`}>
            {materialCard(candidate,ri,ci)}
          </div>))}</div>
      </section>:records.map((record,ri)=>{
        const pattern=record.workPaperPattern||state.importBatchWorkPaperPattern||'plain';
        const color=record.workPaperColor||state.importBatchWorkPaperColor||'#fcfaf0';
        const columns=record.workPaperColumns===true||pattern==='columns';
        const candidates=record.selectedCandidates||[];
        const allSelected=candidates.length>0&&candidates.every(candidate=>candidate.selected);
        const seriesField=!snapshot?<label className="record-series-label">所属系列
          <ReviewSeriesSelect value={record.seriesID??''} recordIndex={ri}
            seriesOptions={seriesOptions} onSeriesChange={onSeriesChange}/>
        </label>:null;
        return <div className="review-record" key={ri}>
          <div className="review-record-head"><img src={record.correctedURL||record.url} alt=""/>
            <div><h2>照片 {ri+1}</h2>{snapshot?null:<small>{`${candidates.filter(c=>c.selected).length} 种已选素材`}</small>}</div>
            <div className="review-record-actions">
              {!snapshot?<button type="button" className="review-record-select-all" disabled={!candidates.length||!!state.importSaving}
                onClick={action('review-select-all',String(ri))}>
                <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><rect x="2.75" y="2.75" width="14.5" height="14.5" rx="4" stroke="currentColor" strokeWidth="1.5"/>
                  {allSelected?<path d="m6.4 10 2.35 2.4 4.85-5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/>:null}</svg>
                {allSelected?'取消全选':'全选'}</button>:null}
              <button type="button" className="review-record-collapse" aria-expanded="true"
                aria-label={`折叠照片 ${ri+1}`}
                onClick={event=>{
                  const button=event.currentTarget,body=button.closest('.review-record')?.querySelector('.review-record-layout');
                  if(!body)return;
                  body.hidden=!body.hidden;
                  button.setAttribute('aria-expanded',String(!body.hidden));
                  button.setAttribute('aria-label',`${body.hidden?'展开':'折叠'}照片 ${ri+1}`);
                  button.querySelector('span').textContent=body.hidden?'展开':'折叠';
                  button.querySelector('path').setAttribute('d',body.hidden?'m5.5 7.5 4.5 4.5 4.5-4.5':'m5.5 12.5 4.5-4.5 4.5 4.5');
                }}><span>折叠</span><svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
                  <path d="m5.5 12.5 4.5-4.5 4.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                </svg></button>
            </div>
          </div>
          <div className={`review-record-layout${snapshot?' review-record-snapshot':''}`}><div className="review-record-settings">
          {!work&&!snapshot?<div className="review-photo-intake">
            <div className="review-photo-intake-head">{seriesField}
            {intakeBatch.mode==='per-photo'?<label>入库方式<select value={intake.photos?.[ri]?.mode||'new'}
              onChange={event=>setIntakePhoto(ri,{mode:event.target.value})}>
              <option value="new">新建记录（默认）</option><option value="existing">关联已有记录</option></select></label>:null}</div>
            {intakeBatch.mode==='per-photo'?<>
            {intake.photos?.[ri]?.mode==='existing'?<label>已有入库记录<select value={intake.photos[ri].recordId||''}
              onChange={event=>setIntakePhoto(ri,{recordId:event.target.value})}>
              <option value="">请选择</option>{intakeOptions}</select></label>:
              <InventoryRecordFields value={intake.photos?.[ri]?.fields||{}} compact merchants={merchants}
                onChange={fields=>setIntakePhoto(ri,{fields})}/>}
            </>:null}
          </div>:null}
          {work?<label className="record-work-title-field"><span>作品名称</span><input className="record-work-title" data-index={ri}
            defaultValue={record.workTitle||importDefaultTitle(record.file.name,'work',{sourceIndex:ri})}
            onInput={event=>onWorkTitleChange(ri,event.currentTarget.value)}/></label>:null}
          {work?seriesField:null}
          </div>
          <div className="review-candidates">
            {snapshot?<div className="review-candidate selected review-snapshot"><div className="review-thumbnail">
              <img src={record.correctedURL||record.url} alt="校正后完整页面"/>
            </div></div>:<>
              {work?<div className="review-candidate review-background-card"><div className={`review-thumbnail import-work-paper-preview ${pattern==='columns'?'plain':pattern} ${columns?'has-columns':''}`}
                style={{'--review-paper':color,backgroundColor:color}}>
              </div><div className="review-paper-controls" aria-label="页面背景">
                  <select id={`review-background-pattern-${ri}`} aria-label="底纸样式" value={pattern==='columns'?'plain':pattern}
                    onChange={event=>{record.workPaperPattern=event.target.value;setRevision(value=>value+1);}}>
                    {[['plain','纯色'],['grid','方格'],['lines','横线'],['dots','点阵']].map(([value,label])=><option key={value} value={value}>{label}</option>)}
                  </select>
                  <button type="button" data-import-paper-columns={ri} aria-pressed={columns}
                    onClick={()=>{record.workPaperColumns=!columns;if(pattern==='columns')record.workPaperPattern='plain';setRevision(value=>value+1);}}>{columns?'双栏':'单栏'}</button>
                  <input id={`review-background-color-${ri}`} type="color" aria-label="底纸颜色" value={color}
                    onChange={event=>{record.workPaperColor=event.target.value;setRevision(value=>value+1);}}/>
                </div></div>:null}
              {candidates.map((candidate,ci)=>materialCard(candidate,ri,ci))}
            </>}
          </div></div>
        </div>;
      })}
    </section>
  </>;
}
