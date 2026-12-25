import {checkPairingStock} from './page-pairing.js';
import {materialAccept} from './material-files.js';
import {installRangeDrag} from './range-drag.js';
import {refreshImageAttributes} from './material-image-attributes.js';
import {creationMaterial,confirmedImprint,applyImprint} from './creation-material.js';
import {addQuantity,validInventoryQuantity} from './inventory-quantity.js';
import {folderRecords,catalogIndex,OUTSIDE,OUTSIDE_META,outsideSeries,saveHierarchy} from './library-hierarchy.js';
import {applySceneWeave} from './scene-weave-edit.js';
import {applyInspectorMask} from './scene-mask-edit.js';
import {createEditorLettering,reflowEditorLettering} from './editor-lettering.js';
import {applyInspectorLayout} from './editor-layout-model.js';
import {creativeSourceIDs,assertCreativeSources} from './creation-sources.js';
import {inspectorSelection,applyInkInspectorChange,applyGroupInspectorChange} from './editor-inspector-model.js';
import {canStartCreation} from './creation-methods.js';
import {configureJournalFontLoader} from './journal-fonts.js';
import {styleFor} from './scene-node-properties.js';
installRangeDrag(document);
configureJournalFontLoader(family=>import('./journal-web-fonts.js').then(module=>module.loadJournalWebFont(family)));
import {commitSceneEditSession} from './scene-edit-session.js';
import {editMaterialGeometry,restoreMaterialBaseline,replaceMaterialWithShape,replaceEditableMaterial,reshapeEditableTape,naturalMaterialSize} from './scene-material-edit.js';
import {groupEditableScene,ungroupEditableScene,moveEditableScene,removeEditableScene} from './scene-structure-edit.js';
import {applySceneNodePatch,applySceneWorldPatch,applyScenePagePatch,insertSceneLayer} from './scene-edit-kernel.js';
import {paperColorFor} from './paper-colors.js';
import {USER_SCENE_POLICY,confirmSceneCapability} from './scene-edit-policy.js';
import {normalizeMatchingDirection} from './matching-directions.js';
import {matchingCreationProject} from './matching-project.js';
import {importDefaultTitle} from './import-default-names.js';
// Production deployment refresh marker: 2026-10-04
import {materialKindName} from './material-taxonomy.js';
import {isCreativePreset} from './creative-presets.js';
import {advancedShapeControls,shapeRepeatCountPatch,validateShapeOptions} from './advanced-shape-options.js';
import {applyInspectorVectorGeometry,applyInspectorVectorStyle} from './editor-vector-geometry.js';
import {createElement} from 'react';
import {ManualLayoutDialog,HelpDialog,OfflineImportDialog,MaterialPickerDialog,CreativeJSONDialog} from './react-utility-dialogs.jsx';
import {SyncDetailsDialog,SyncErrorDialog,SyncMigrationDialog} from './react-sync-dialogs.jsx';
import {OfflineHandoffLoading,OfflineHandoffReady} from './react-offline-handoff.jsx';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {CutoutLoadingPanel,CutoutLoadError} from './react-cutout-loading.jsx';
import {AccountResetProgress} from './react-account-reset.jsx';
import {eraseSiteAppData} from './account-data-wipe.js';
import {observedResetKey} from './account-reset-epoch.js';
import {cloudApiRequest} from './cloud-api-origin.js';
import {renderLoginGate} from './react-cloud-auth.jsx';
const sceneRuntime=()=>import('./scene-renderer.js');
const renderSceneCanvas=async(...args)=>(await sceneRuntime()).renderSceneCanvas(...args);
const decodeSceneImage=async(...args)=>(await sceneRuntime()).decodeSceneImage(...args);
import {sceneLayerEntries,attachSceneV2,moveSceneNode,groupSceneLayers,ungroupSceneLayers,findSceneNode,removeSceneNode,assertSceneEditable} from './scene-model.js';
import {setWorldPosition,worldBox} from './scene-spatial.js';
import {reconcileMatchingMaterialPresence,materialTouchesPaper} from './scene-material-presence.js';
import {sceneDisplaySiblings} from './craft-display.js';
import {reconcileManualSceneMove,solveSceneLayout} from './scene-layout.js';
import {copySceneLasso,deleteSceneLasso,mergeSceneLasso,sceneLassoBounds} from './scene-lasso.js';
import {selectionGroupID,duplicateSceneGroup,deleteSceneGroup} from './scene-selection-actions.js';
import {planSceneCut,rejoinMaterialPieces,restoreSceneMasks,restoreCutText,restoreCutMaterial} from './scene-cut-ops.js';
import {silhouetteFromImage} from './raster-silhouette.js';
import {createTapeStrip,reshapeTapeStrip,tapeDimensions} from './tape-strip.js';
import {beginSceneEditSession,acceptSceneEditStep,stepSceneEditSession,sceneEditSessionChanged} from './scene-edit-session.js';
import {pinProjectMaterialImages} from './scene-material-references.js';
import {arrangeSceneSelection} from './scene-arrangement.js';
import './app-styles.js';
import {installInputFocus,showDialog} from './input-focus.js';
import {createAssetOrganization} from './asset-organization.js';
import {pendingReclassifications,runAssetReclassification} from './asset-reclassification.js';
import {pendingAutoOrganizations,runAutoOrganization} from './asset-auto-organization.js';
import {AssetOrganizationContext} from './react-organization.jsx';
import {classificationQueue} from './classification-queue.js';
import {mountIcons,iconMarkup} from './icons.js';
import {startCloudSession} from './entry.js';
import {cloudClient,cloudEnabled,cloudRealtime,cloudRealtimeEnabled,requireCloudUser} from './cloud-session.js';
import {startEmqxRevisionRealtime} from './emqx-revision-realtime.js';
import {prepareCompute,submitSegmentationJob,submitMaskRefinementJob,waitForSegmentationJob,enqueueMaterialFeatureIndex,
  prepareMaterialFeatureIndex,prepareMaterialImageEmbeddings,
  submitJournalMaterialMatch,waitForJournalMaterialMatch} from './cloud-compute-jobs.js';
import {loadMatchingProfiles,refineMatchingProfiles} from './matching-profile-sync.js';
import {devOrigin as matchingDevOrigin} from './matching-experiment-access.js';
import {syncImageVectors,cachedImageVectors,rankImageSimilarity,cacheMatchingProfiles} from './image-similarity.js';
import {setMatchingVectors} from './matching-view.js';
import {selectedMatchUses} from './journal-match-uses.js';
import {planLegacyInventoryConversion} from './legacy-inventory-conversion.js';
import {journalMatchPresentation,journalMatchResultWithOverrides,reconcileJournalMatch} from './journal-match-policy.js';
import {planRegionMerge,planRegionSplit} from './region-edit-plan.js';
import {createSyncResumer} from './sync-resumer.js';
import {describeSyncError} from './sync-browser-compat.js';
import {explainUserError} from './user-facing-error.js';
import {setCloudProjectPreview} from './cloud-store.js';
import {snapshotDraft} from './draft-snapshot.js';
import {recordSceneOperation,makeAutoSceneSnapshot,restoreAutoSceneSnapshot,currentSceneDraft,copySceneBaseline} from './scene-persistence.js';
import {projectSemanticFingerprint} from './project-semantic.js';
import {retireSplitPiece} from './material-split.js';
import {readAlphaMask,extractAlphaMask} from './alpha-mask-blob.js';
import {renderHighResolutionCutout} from './cutout-full-resolution.js';
import {restoreCandidateFrameBlob} from './cutout-source-repair.js';
import {materialStorageBlobs} from './material-storage-resolution.js';
import {sha256Hex} from './task-fingerprint.js';
import {checkpointEditorHistory,ensureEditorHistory,resetEditorHistory,takeEditorHistoryStep} from './editor-history-scope.js';
import {captureHistory,restoreHistoryDraft,renameHistory,deleteDraft,historyTitle} from './project-history.js';
import {newEditorSession,editorSessionHasEdits} from './editor-session-policy.js';
import {editorExitDecision,isBlankEditableProject} from './editor-exit-policy.js';
import {closePopover} from './swift-popover.js';
import {defaultTools,configureShape} from './editor-tools-model.js';
import {replaceSceneMaterial} from './scene-advanced-ops.js';
import {createWorkCoverBackfill} from './work-cover-backfill.js';
import {renderWorkCoverSnapshot} from './work-cover-snapshot.js';
import {createLocalWorkCovers} from './work-cover-local-cache.js';
import {foregroundIsIdle,foregroundRecentlyActive,scheduleForegroundIdle,yieldToForeground} from './foreground-idle.js';
import {createCoverWarmer} from './series-cover-prewarm.js';
import {imagePlaceholder,mountPrivateImages} from './lazy-private-images.js';
import {scheduleCoverColors} from './inventory-color-cache.js';
import {recordImageLoading,imageLoadingSnapshot} from './image-loading-diagnostics.js';
import {inventoryRecords,applyInventoryRecordMutation,createMatchedInventoryRecord,
  applyMaterialConsumptionMode} from './inventory-records.js';
import {assetEditorValue} from './asset-editor.js';
import {applyMaterialDisplayRotation} from './material-display-apply.js';
import {AssetEditorDialog} from './react-asset-editor.jsx';
import {MaterialPostprocessDialog} from './react-material-postprocess.jsx';
import {prepareCreationImprint} from './automatic-imprint-client.js';
import {materialProcessingSource,mergeMaterialProcessing} from './material-postprocess.js';
import {userMaterialClassification} from './material-classification.js';
import {createAIRecorder,publicAIDiagnosticReport} from './ai-diagnostics.js';
import {saveImportBatch,importPaperDimensions,importHasMeasuredPaper,reviewedImportCandidates,primeImportCandidateStorage} from './import-save.js';
import {refineManualBoxes,hasManualForegroundEvidence,manualSegmentationMethod} from './manual-import-recognition.js';
import {manualPhysicalRegion} from './manual-import-geometry.js';
import {postprocessSamCandidates,selectSmartContour} from './sam-postprocess.js';
import {fillCandidateMaskHoles} from './mask-hole-fill.js';
import {seriesCovers,markProjectAssetsUsed,usedAssetIDs} from './library-model.js';
import {libraryPageData} from './library-page-data.js';
import {SeriesEditorDialog} from './react-series-editor.jsx';
import {openTutorial,closeTutorial,tutorialStatus,saveCompletion} from './tutorial/host.js';
import './tutorial/host.css';
import {parseTags} from './library-model.js';
import {mountWorkflowControls,refreshWorkPreviews,exportMaterials,runSeriesBatchAction,runWorkBatchAction} from './workflow-ui.js';
import {runAssetBatchAction} from './library-selection-ui.js';
import {showCutoutEditor} from './cutout-editor.js';
import {lockPageForDialog,observeModalPageScroll} from './modal-page-scroll.js';
import {decodeImageBlob} from './image-blob-decoder.js';
import {COVER_EDGE} from './image-variants.js';
import {loadModelImageSource} from './model-image-source.js';
import * as db from './store.js';
import {loadPreferences,savePreferences,migrateStoredPreferences} from './preferences.js';
import {cloudPreferencesRecord,cloudPreferencesFromMeta} from './cloud-preferences.js';
import {cloudAISettingsRecord,cloudAISettingsFromMeta} from './cloud-ai-settings.js';
import {cloudMatchingSettingsRecord,cloudMatchingSettingsFromMeta,applyMatchingDefaults} from './cloud-matching-settings.js';
import {uid,draft,project,itemFromAsset,validatePhysicalDraft,textBlock,primitive} from './domain.js';
import {applyMatchingStage,addMissingMatchingMaterials} from './matching-stage.js';
import {detectPaperCandidates,reprocessPaperCandidates,cropBitmap,alignMaterialPreview,initialMaterialRotation,candidateCropBounds} from './image.js';
import {filterAutomaticMaterialBoxes} from './automatic-material-size-filter.js';
import {estimatePageLighting} from './material-color-restoration.js';
import {extractEditableCandidateRGB} from './import-candidate-color.js';
import {boundedMap} from './bounded-map.js';
import {losslessPageBlob,samInputBlob,samInputBox,samInputSize} from './sam-input.js';
import {materialMatchPaperCorners} from './material-match-paper.js';
import {visionTask,prewarmVision} from './vision-runtime.js';
import {recognitionPixelOptions,recognitionMethodDetails,recognitionProfile,isComputeRecognition} from './recognition-profiles.js';
import {applyFreshClassification,classifyCloudAsset,classifyCloudProject} from './cloud-asset-classification.js';
import {initialMaterialClassification} from './material-classification.js';
import {resetPaperCorrection} from './paper-ui.js';
import {rectifyA4Frame,suggestPaperCorners} from './perspective.js';
import {selectCapturedPaperCorners,validCameraCorners} from './camera-paper-corners.js';
import {analysisPixels,decodeRecognitionImage,sourcePixels} from './recognition-raster.js';
import {isUntouchedLegacyExample} from './legacy-builtins.js';
import {applyToolCalls,validateUserSceneEdit} from './creative.js';
import {loadOfflineMaterialCover,loadOfflineMaterialOriginal,mapOfflineExportLimited,prepareOfflineMaterialPreview,prefetchOfflineImportImages} from './offline-export-assets.js';
import {addMatchingFromLibrary,addMatchingFromRecommendation} from './matching-selection.js';
import {matchingScopeForState} from './matching-view.js';
import {captureMatchingScroll,restoreMatchingScroll} from './matching-scroll.js';
import {restoreRouteScroll} from './navigation-scroll.js';
import {installScrollBoundaryPolicy} from './scroll-boundary-policy.js';
import {createMainNavigation,mainSection} from './main-navigation.js';
import {selectJournalReferenceCases,loadJournalReferenceCases} from './journal-reference-catalog.js';
import {clearJournalPresetImages} from './journal-preset-images.js';
import {changeTrash,expiredTrash} from './trash-actions.js';
import {visibleMaterials} from './asset-retention.js';
// AI agent planning and visual review are paid, optional workflows. Load them only on demand.
const runCreativeAgent=async(...args)=>(await import('./creative-runner.js')).runCreativeAgent(...args);
import {materialAliases} from './material-alias.js';
import {snapshotRecord,workInTab} from './work-collections.js';
import {journalBookRecords} from './journal-books.js';
import {workPageIDs,workPages,workLeafEntries,workVisiblePages,workDisplayMode,resolveWorkLeaf,
  addWorkPage,addWorkOverviewPage,moveWorkPage,moveWorkVisiblePage,removeWorkPage,removeWorkLeaves,
  compatibleWorkPageTarget,moveWorkPagesToWork,moveWorkOverviewGroup,
  setWorkDisplayMode,rememberWorkLinkedPairs,normalizeWorkPageFormat} from './work-pages.js';
import {generationProfile} from './creation-methods.js';
import {imageProvenance,projectForReconstruction} from './image-workflow.js';
import {generatePageImage} from './ai-image-generation.js';
import {clipMaterial,materialMaskGeometry} from './material-mask.js';
import {manualTemplateChoices,applyManualTemplate} from './template-start.js';
import {exportSceneDocument,importSceneDocument} from './scene-io.js';
import {resetCatalogPage,clearCatalogPages,snapshotCatalogPages,restoreCatalogPages} from './catalog-pagination.js';
import {AI_PROVIDERS,supportsVision,loadAISettings,saveAISettings} from './ai-settings.js';
import {classifyCreationFile} from './creation-methods.js';
import {readClipboardText} from './clipboard-text.js';
import {parity} from './parity-ui.js';
import {journalTemplateRecords,clearJournalTemplateImages} from './journal-template-data.js';
import {syncSelectionScope,reconcileSelectedRecords,finishSelection,toggleSelection,beginSelection} from './library-selection-model.js';
import {canApplyBackgroundView,shouldPullCloudForRoute,canPollDuringEditing,shouldRepaintForCollections} from './view-update-policy.js';
import {createActionStore} from './ui-action-store.js';
import {createPageControllerHost} from './page-controller-host.js';
import {createLibraryController,registerLibraryActions} from './page-controllers/library-controller.js';
import {createWorksController,registerWorksActions} from './page-controllers/works-controller.js';
import {createImportController,registerImportActions} from './page-controllers/import-controller.js';
import {createEditorController,registerEditorActions} from './page-controllers/editor-controller.js';
import {createSettingsController,registerSettingsActions} from './page-controllers/settings-controller.js';
import {createMatchingController,registerMatchingActions} from './page-controllers/matching-controller.js';
import {mountReactShell,renderReactPage,unavailableRoute,setShellActions,updateShell,openOverlay,closeOverlay} from './react-shell.jsx';
import {ProjectMetadataDialog,NewProjectDialog} from './react-project-metadata.jsx';
import {MatchingTargetDialog} from './react-matching-target.jsx';
import {matchingCanvasPage,copyMatchingPageToNotebook} from './matching-canvas.js';
import {validCoverDesign,workCoverDesign} from './work-cover-design.js';
import {prepareWorkCoverImage} from './work-cover-upload.js';
import {LibraryBrowser,WorksPage,RecentlyDeletedPage,JournalTemplatesPage,MatchingPage,EditorPage,AssetDetailPage,ProjectPreviewPage,InventoryDataPage,SettingsHomePage,SettingsDisplayPage,SettingsRecognitionPage,SettingsDataPage,SettingsAIPage,ImportSimplePage,ImportMatchPage,ImportReviewPage,ImportInspectionPage,getEditorFabricCanvas} from './react-routes.jsx';

import {installRuntimeDiagnostics,recordRuntimeIssue,runtimeIssueSnapshot} from './runtime-diagnostics.js';
import {pendingUnsavedInputs} from './unsaved-inputs.js';
mountReactShell();
if('scrollRestoration' in history)history.scrollRestoration='manual';
const view=document.querySelector('#view'),modal=document.querySelector('#modal'),body=document.querySelector('#modal-body');
observeModalPageScroll();
installScrollBoundaryPolicy(view);
installInputFocus(document);
modal.querySelector('.modal-close').onclick=()=>modal.close();
const fileInput=document.querySelector('#file-input'),workFileInput=document.querySelector('#work-file-input'),creationResultInput=document.querySelector('#creation-result-input'),backupInput=document.querySelector('#backup-input'),emergencyInput=document.querySelector('#emergency-input');
let offlineSnapshotProject=null;
installRuntimeDiagnostics(()=>state.route);
const state={route:'series',assets:[],folders:[],series:[],projects:[],books:[],inventoryRecords:[],openBookID:null,trash:[],userTemplates:[],basket:[],excludedAssetIDs:[],history:[],selected:null,activeProject:null,activeDraft:null,offlineEditingReturnID:null,detailAssetID:null,previewProjectID:null,settingsSection:null,selfHosted:false,aiSettings:loadAISettings(),preferences:loadPreferences(),aiPanel:false,aiBusy:false,aiPrompt:'',aiProgress:'',tool:'select',zoom:1,sort:'newest',query:'',kind:'all',status:'all',seriesID:'all',matchCore:null,matchCreationMode:'edit',matchRatio:'a4',matchMode:'single',matchPlacements:{},matchCanvasProject:null,matchStyle:'随材而定',matchStyles:['随材而定','自动安排'],matchPurposes:['自由创作'],matchIntent:'',matchContentPolicy:'original',matchPurpose:'自由创作',recommendFilter:'全部',coreIDs:[],importStep:'inspect',importRecords:[],importIndex:0,importFile:null,importBitmap:null,importBox:{x:0,y:0,w:1,h:1},importCandidate:null,importRemoveWhite:false,undo:[],redo:[],drawing:false};
state.similarReturnStack=[];
state.similarReturnToken=0;
let similarIndexSignature=null,similarIndexPromise=null,similarFirstSyncPromise=null;
let matchingVectorSignature=null;
let matchingVectorNextCheck=0;
const similarResultCache=new Map();
state.pageOverviewOpen=false;
// Action changes are published independently of their DOM representation.
const actionStore=createActionStore(state);
actionStore.register('app/action',async({action,id,value})=>({result:await runAppAction(action,id,value)}));
// Safari's native page pinch must not compete with the editor's bounded canvas zoom.
for(const type of ['gesturestart','gesturechange'])document.addEventListener(type,event=>event.preventDefault(),{passive:false});
const urls=new Map(),staticSources=new Map();
function cutGeometryOnCanvas(draft){
  const canvas=getEditorFabricCanvas(draft.id),objects=new Map();
  const visit=object=>{if(['material','shape'].includes(object.sceneType))
    objects.set(object.sceneID,object);
    for(const child of object.getObjects?.()||[])visit(child);
  };
  for(const object of canvas?.getObjects()||[])visit(object);
  const entries=sceneLayerEntries(draft,{hidden:true});
  // Keep the cutting source rectangular. A screen-sized alpha thumbnail is
  // unsuitable as a physical source contour: JPEG edges, holes and scaling
  // can create thousands of tiny polygons and fail on mobile Safari.
  const assets=state.assets;
  const shapeOutlines={};
  for(const entry of entries){
    const node=entry.value,object=objects.get(node.id);
    if(node.type!=='shape'||!(node.id===state.selected||
      entry.parents.some(parent=>parent.id===state.selected))||!object?.toCanvasElement)continue;
    try{
      const clip=object.clipPath;object.clipPath=null;
      let bitmap;try{bitmap=object.toCanvasElement({multiplier:Math.min(1,
        192/Math.max(node.width,node.height))});}finally{object.clipPath=clip;}
      const outline=silhouetteFromImage(bitmap);
      if(outline?.length&&outline.flat(2).length<800)shapeOutlines[node.id]=outline;
    }catch(error){console.warn('图形轮廓使用矢量路径',node.id,error);}
  }
  const imageSizes={};
  for(const [id,object] of objects)if(object.sceneType==='material'&&object.getElement){
    const el=object.getElement();
    const w=el?.naturalWidth||el?.width,h=el?.naturalHeight||el?.height;
    if(w&&h)imageSizes[id]=[w,h];
  }
  return {assets,shapeOutlines,imageSizes};
}
const assetOrganization=createAssetOrganization();
function refreshRotatedMaterial(id,blob){
  privateImages.invalidate([id]);
  urls.set(id,URL.createObjectURL(blob));
  void privateImages.primeLocal(id,blob).catch(console.warn);
}
function openLibraryAsset(id){state.similarReturnStack.length=0;state.similarReturnToken=0;
  state.detailOrigin=state.route;
  state.detailAssetID=id;const selected=asset(id);if(selected?.blobId)privateImages.focus(selected.blobId);route('assetDetail');}
function materialImageSignature(){
  return JSON.stringify([state.accountId,state.assets.filter(item=>!item.hidden&&!item.isProjectInternal&&!item.isCreativePreset)
    .map(item=>[item.id,item.blobId,item.imageHash]).sort((a,b)=>a[0].localeCompare(b[0]))]);
}
async function prepareMatchingVectorIndex(){
  if(!state.accountId)return;
  const account=state.accountId,signature=materialImageSignature();
  if(matchingVectorSignature===signature&&Date.now()<matchingVectorNextCheck)return;
  matchingVectorSignature=signature;
  matchingVectorNextCheck=Date.now()+60000;
  const publish=async()=>{
    const rows=await cachedImageVectors(account,state.assets);
    if(account!==state.accountId||signature!==materialImageSignature())return;
    setMatchingVectors(state,account,rows);
    window.dispatchEvent(new Event('shiye-matching-refresh'));
  };
  try{
    await publish();
    if(!cloudEnabled||!cloudSessionReady||navigator.onLine===false)return;
    await syncImageVectors(account,async(after,limit)=>{
      const {data,error}=await cloudClient().rpc('shiye_material_image_vectors_delta_v2',
        {p_after_revision:after,p_limit:limit});
      if(error)throw Error(error.message||'搭配图像索引同步失败');
      return (data||[]).map(row=>({...row,embedding:JSON.parse(row.embedding)}));
    });
    await publish();
    if(location.origin===matchingDevOrigin&&account===state.accountId){
      const active=()=>state.accountId===account&&cloudSessionReady&&signature===materialImageSignature();
      const local=await cachedImageVectors(account,state.assets);
      const records=await loadMatchingProfiles(account,local,cloudClient(),active);
      if(records.length&&active()){
        const refined=await refineMatchingProfiles(account,local,state.assets,records);
        await cacheMatchingProfiles(account,refined,active);
        await publish();
      }
    }
  }catch(error){
    matchingVectorNextCheck=Date.now()+15000;
    recordRuntimeIssue('handled',error,'matching',{phase:'vector-index'});
  }
}
async function findImageSimilar(id,onProgress,onPartial){
  const account=state.accountId,signature=materialImageSignature();
  const cacheKey=JSON.stringify([signature,id]);
  const cached=similarResultCache.get(cacheKey);
  if(cached?.complete)return cached.rows;
  if(cached?.rows?.length)onPartial?.(cached.rows);
  if(cached?.promise)return cached.promise;
  if(similarIndexSignature!==signature){
    similarResultCache.clear();
    const pull=()=>syncImageVectors(account,async(after,limit)=>{
      const {data,error}=await cloudClient().rpc('shiye_material_image_vectors_delta_v2',
        {p_after_revision:after,p_limit:limit});
      if(error)throw Error(error.message||'图像索引同步失败');
      return (data||[]).map(row=>({...row,embedding:JSON.parse(row.embedding)}));
    });
    // Show existing vectors before indexing legacy images on the compute server.
    similarFirstSyncPromise=pull();
    similarIndexPromise=similarFirstSyncPromise.then(()=>prepareMaterialImageEmbeddings({onProgress})).then(pull);
    similarIndexSignature=signature;
    similarIndexPromise.catch(()=>{if(similarIndexSignature===signature)similarIndexSignature=null;});
  }
  const promise=(async()=>{
    try{
      await similarFirstSyncPromise;
      if(account!==state.accountId)throw Error('账号已切换，请重试');
      const available=rankImageSimilarity(id,await cachedImageVectors(account,state.assets));
      similarResultCache.set(cacheKey,{rows:available,complete:false,promise});
      if(available.length)onPartial?.(available);
      await similarIndexPromise;
      if(account!==state.accountId)throw Error('账号已切换，请重试');
      const rows=rankImageSimilarity(id,await cachedImageVectors(account,state.assets));
      similarResultCache.set(cacheKey,{rows,complete:true});
      return rows;
    }catch(error){
      if(similarResultCache.get(cacheKey)?.promise===promise)similarResultCache.delete(cacheKey);
      throw error;
    }
  })();
  similarResultCache.set(cacheKey,{rows:cached?.rows||[],complete:false,promise});
  return promise;
}
findImageSimilar.cached=id=>similarResultCache.get(JSON.stringify([materialImageSignature(),id]));
function libraryBack(){navigateBack('library');}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const toast=s=>{const el=document.querySelector('#toast');el.textContent=/can't find variable|is not defined|undefined is not an object|blob:|expected magic word/i.test(String(s))?explainUserError(s):s;el.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('show'),3500);};
let lastSaveStatus;
const saveStatus=s=>{const label=cloudEnabled?({'已保存到本机':'已保存到云端','本机存储':'云端存储'}[s]||s):s;
  if(label===lastSaveStatus)return;lastSaveStatus=label;
  updateShell({saveStatus:label});for(const el of document.querySelectorAll('.swift-auto-saved:not([data-local-only])'))el.textContent=label;};
const syncDisplay={pending:0,error:null,conflicts:0,uploading:false,progress:null,checking:true,localPending:false};
let lastSyncView;
function updateSyncIndicator(){
  if(!cloudEnabled)return;
  const conflict=syncDisplay.conflicts>0||/云端版本已变化|另一设备已更新|conflict/i.test(syncDisplay.error?.message||'');
  const status=conflict?'conflict':navigator.onLine===false&&syncDisplay.pending?'offline':syncDisplay.uploading?'uploading':syncDisplay.error?'error':syncDisplay.checking?'checking':syncDisplay.pending||syncDisplay.localPending?'pending':'synced';
  const label={conflict:'同步冲突',error:'待重试',offline:'待联网',checking:'核对中',uploading:'上传中',pending:'待同步',synced:'已同步'}[status];
  const progress=syncDisplay.progress;
  const sync={status,label,title:conflict?'其他设备修改了同一资料；本机待传内容仍保留，请先检查其他设备':status==='error'?'上传未完成；点击重试：'+syncDisplay.error.message:
    status==='uploading'&&progress?`上传中 · ${progress.phase} ${progress.done}/${progress.total} 项`:label};
  const signature=JSON.stringify(sync);if(signature===lastSyncView)return;
  lastSyncView=signature;updateShell({sync});
}
function mountPageSyncIndicator(){
  if(!cloudEnabled)return;
  // Import has its own compact step toolbar. Sync status remains accessible
  // through the normal account UI after leaving the import wizard.
  updateSyncIndicator();
}
const recognitionPreprocessOptions=()=>({
  illumination:state.balanceLight===true,
  denoise:state.preferences.recognitionDenoise===true,
  localContrast:state.preferences.recognitionLocalContrast===true,
  chromaEdges:state.preferences.recognitionChromaEdges!==false
});
const recognitionPostprocessOptions=()=>{
  const enabled=state.importFillMaskHoles??(state.preferences.recognitionFillMaskHoles!==false);
  return {fillMaskHoles:enabled,shapeRegularization:enabled,apertures:enabled};
};
const asset=id=>state.assets.find(x=>x.id===id)||state.trash.find(t=>t.kind==='asset'&&t.item.id===id)?.item;
const image=id=>staticSources.get(id)||
  state.trash.find(t=>t.kind==='asset'&&t.item.blobId===id)?.item.staticPath||
  (cloudEnabled?imagePlaceholder(id):urls.get(id)||imagePlaceholder(id));
// Only the real creative canvas and cutout detail use display-scaled COS
// variants. Everything else (Works/Matching/Library/editor material tray)
// uses one fixed 480-pixel snapshot stored in COS.
const privateImages=mountPrivateImages({root:document.body,db,urls,fullView:img=>
  (state.route==='editor'&&!!img.closest('#canvas-page .canvas-object.material'))||
  !!img.closest('.match-detail-photos')||
  (state.route==='assetDetail'&&!!img.closest('.detail-picture')),onEvent:recordImageLoading,onCover:(id,url)=>{scheduleCoverColors(state,id,url);warmCovers(id);}});
const warmCovers=createCoverWarmer(state,privateImages,db);
const retainFabricAssets=ids=>privateImages.retain(ids.map(id=>asset(id)?.blobId||id)
  .filter(id=>typeof id==='string'&&id&&!id.startsWith('/')));
async function loadMatchingAsset(id,node){
  const record=asset(id);
  if(node?.sourceStaticPath||record?.staticPath&&!node?.sourceBlobId)
    return node?.sourceStaticPath||record.staticPath;
  const blobId=node?.sourceBlobId||record?.blobId;
  if(!blobId)throw Error('搭配画布引用的素材图片不存在：'+id);
  return privateImages.available(blobId,480)?.url||privateImages.load(blobId,false);
}
let previewPrewarmEpoch=0;
function visibleCoversReady(){
  return [...view.querySelectorAll('img[data-asset-image-id]')].every(img=>{
    const box=img.getBoundingClientRect();
    return box.bottom<=0||box.top>=innerHeight||box.right<=0||box.left>=innerWidth||
      img.complete&&img.naturalWidth>1&&!img.src.includes('#shiye-image=');
  });
}
function prewarmOtherPages(){
  const epoch=++previewPrewarmEpoch;
  if(!cloudEnabled||navigator.connection?.saveData||state.route!=='library')return;
  // The visible gallery wins every download slot. Once it has painted, warm
  // just two covers on either side of the current material page.
  const range=libraryPageData(state);
  const ids=[...range.nextItems,...range.previousItems.reverse()]
    .filter(a=>!a.staticPath).map(a=>a.blobId);
  let index=0;
  let waits=0;
  const next=()=>{
    if(epoch!==previewPrewarmEpoch||state.route!=='library'||index>=ids.length||document.visibilityState!=='visible')return;
    if(!visibleCoversReady()){if(++waits<25)setTimeout(next,400);return;}
    const run=()=>{
      if(epoch!==previewPrewarmEpoch||state.route!=='library'||document.visibilityState!=='visible'||!visibleCoversReady())return;
      void privateImages.load(ids[index++],false,{background:true}).catch(()=>{}).finally(()=>{
        if(epoch===previewPrewarmEpoch)setTimeout(next,300);
      });
    };
    if('requestIdleCallback' in window)requestIdleCallback(run);
    else setTimeout(run,250);
  };
  setTimeout(next,700);
}
const renderLocalCoverBlob=project=>renderWorkCoverSnapshot(project,{
  resolveAsset:async id=>asset(id)||await db.get('assets',id),
  previewBlob:async(id,pixels)=>{
    // Immediately reuse a just-imported source already held by this browser,
    // instead of blocking the Works card on an unfinished COS thumbnail PUT.
    const localURL=urls.get(id);
    if(localURL)try{const raw=await fetch(localURL).then(response=>response.blob());
      if(raw.size)return raw;}catch{}
    // Already uploaded materials use the fixed 480px COS derivative.
    const preview=await db.previewBlob(id,pixels).catch(()=>null);
    if(preview instanceof Blob&&preview.size)return preview;
    const local=(await db.get('blobs',id).catch(()=>null))?.data;
    if(local instanceof Blob&&local.size)return local;
    throw Error('素材图片暂不可读取：'+id);
  },
  decodeStatic:decodeSceneImage,renderScene:renderSceneCanvas,
  backgroundYield:yieldToForeground,
  createBitmap:blob=>createImageBitmap(blob),
  getSnapshot:async id=>(await db.get('blobs',id))?.data||null
});
const localWorkCovers=createLocalWorkCovers({
  state,loadDocument:p=>db.completeProject(p),renderCover:renderLocalCoverBlob,
  hasUsableCover:p=>{const draft=workPages(p)[0]||p.drafts?.[0];
    const id=draft?.coverImageID||draft?.coverBlobId;
    const src=id?image(id):'';
    return !!src&&!src.startsWith('data:image/svg+xml,');},
  onReady:(p,url)=>{
    const actual=state.projects.find(item=>item.id===p.id)||
      state.trash.find(entry=>entry.kind==='project'&&entry.item.id===p.id)?.item;
    if(!actual||actual.updatedAt!==p.updatedAt)return;
    // Once the COS reference is committed, it remains the preferred source.
    if(!['works','projectPreview'].includes(state.route))return;
    window.dispatchEvent(new CustomEvent('shiye-react-cover-update',{detail:{projectID:p.id}}));
  },
  onError:(_message,id,error)=>{
    console.warn('本地封面暂不可用',id,error);
    if(['works','projectPreview'].includes(state.route))window.dispatchEvent(new CustomEvent('shiye-react-cover-update',{
      detail:{projectID:id,error:'封面正在重试，请稍候'}}));
  }
});
const workCoverBackfill=createWorkCoverBackfill({db,state,cloudEnabled});
// Cover loading never steals a Works card click: opening a card always edits it.
window.addEventListener('shiye-work-cover-failed',event=>{
  const project=state.projects.find(row=>row.id===event.detail?.projectID);
  if(project)scheduleForegroundIdle(()=>{
    if(['works','projectPreview'].includes(state.route))void localWorkCovers.ensure(project).catch(()=>{});
  },{minIdleMs:1200});
});

// A successful COS upload is published after its metadata transaction commits.
// Hydrate the card in place; rebuilding the entire Works grid resets image
// decoding/scroll and produces the slow cover-by-cover animation.
window.addEventListener('shiye-project-cover-ready',event=>{
  const {projectID,updatedAt,draftID,coverImageID,coverSceneHash}=event.detail||{};
  const p=state.projects.find(row=>row.id===projectID);
  if(!p||!coverImageID||p.updatedAt!==updatedAt)return;
  const d=p.drafts?.find(row=>row.id===draftID);
  if(!d)return;
  d.coverImageID=coverImageID;
  d.coverSceneHash=coverSceneHash;
  void privateImages.load(coverImageID,false,{background:true}).then(()=>{
    if(state.route!=='works'&&state.route!=='projectPreview')return;
    const project=state.projects.find(row=>row.id===projectID);
    if(!project||project.updatedAt!==updatedAt)return;
    window.dispatchEvent(new CustomEvent('shiye-react-cover-update',{detail:{projectID}}));
  }).catch(error=>console.warn('COS 封面显示待重试',error));
});
let settingsSession=null,deferredSyncedPreferences=null,deferredSyncedAISettings=null;
view.addEventListener('input',event=>{
  if(state.route==='settings'&&settingsSession&&event.target.matches('input,textarea,select'))
    settingsSession.dirty=true;
},true);
view.addEventListener('change',event=>{
  if(state.route==='settings'&&settingsSession&&event.target.matches('input,textarea,select'))
    settingsSession.dirty=true;
},true);
function captureSettings(){
  if(state.route!=='settings')return;
  if(view.querySelector('#setting-ai-provider'))state.aiSettings=readAIForm();
  // Keep the persisted flag compatible. The new positive switch has inverse polarity.
  const fineSegments=view.querySelector('#setting-merge-carrier');
  if(view.querySelector('#setting-paper-size'))state.preferences={...state.preferences,recognition:view.querySelector('#setting-recognition')?.value||state.preferences.recognition,candidateDiscovery:view.querySelector('#setting-candidate-discovery')?.value||state.preferences.candidateDiscovery||'unified',recognitionPixels:Number(view.querySelector('#setting-recognition-pixels')?.value??state.preferences.recognitionPixels),materialColorMode:view.querySelector('#setting-material-color')?.value||'auto',balanceLight:view.querySelector('#setting-preprocess-light').checked,recognitionDenoise:view.querySelector('#setting-preprocess-denoise').checked,recognitionLocalContrast:view.querySelector('#setting-preprocess-contrast').checked,recognitionChromaEdges:view.querySelector('#setting-preprocess-chroma')?.checked??state.preferences.recognitionChromaEdges,recognitionFillMaskHoles:view.querySelector('#setting-postprocess-fill-holes')?.checked??state.preferences.recognitionFillMaskHoles,recognitionShapeRegularization:true,recognitionApertures:view.querySelector('#setting-postprocess-apertures')?.checked??state.preferences.recognitionApertures,mergeSharedCarrier:fineSegments?!fineSegments.checked:state.preferences.mergeSharedCarrier,paperSize:view.querySelector('#setting-paper-size').value,orientation:view.querySelector('#setting-orientation').value,wholePaper:true,autoOrganize:view.querySelector('#setting-auto-organize').checked,autoOrganizeWorks:view.querySelector('#setting-auto-organize-works')?.checked??state.preferences.autoOrganizeWorks,samPointsPerSide:Number(view.querySelector('#setting-sam-points')?.value||state.preferences.samPointsPerSide||24),samCropNLayers:Number(view.querySelector('#setting-sam-crops')?.value??state.preferences.samCropNLayers??1),samGranularity:view.querySelector('#setting-sam-granularity')?.value||state.preferences.samGranularity||'balanced'};
  if(view.querySelector('#setting-backdrop'))state.preferences={...state.preferences,display:'grid',backdrop:view.querySelector('#setting-backdrop').value,maxPageItems:0,seriesCoverLayout:view.querySelector('#setting-series-cover-layout').value};
}
const routeScroll=new Map();
const mainNavigation=createMainNavigation();
const mainRoute=name=>mainSection(name,state.importMode);
const publicSite=import.meta.env?.VITE_SHIYE_SITE_MODE==='public';
const materialsOnlySite=publicSite&&import.meta.env?.VITE_SHIYE_ENABLE_CREATION_PREVIEW!=='1';
const previewOnlyRoutes=new Set(['matching','works','projectPreview','editor','templates']);
function navigateMain(target){
  if(materialsOnlySite&&!['library','data'].includes(target))return;
  if(target==='library'&&['library','series','assetDetail'].includes(state.route)){
    navigateCatalog('group');clearReturnNavigation();return;
  }
  const destination=target==='library'?(parity.libraryTab==='all'?'library':'series'):target;
  if(destination!==state.route)route(destination);
  // A top-level destination starts a new navigation chain. Returning from a
  // detail still restores its source until the user deliberately changes tabs.
  if(state.route===destination)clearReturnNavigation();
}
function clearReturnNavigation(){
  mainNavigation.reset();
  state.similarReturnStack.length=0;
  state.similarReturnToken=0;
  state.detailOrigin=null;
}
let cancelRouteScroll=()=>{};
const routeScrollKey=name=>[name,state.seriesID,
  name==='library'?parity.libraryTab:'',name==='works'?parity.workTab:'',
  name==='assetDetail'?state.detailAssetID:'',
  name==='projectPreview'?state.previewProjectID:'',
  name==='editor'?state.activeProject?.id:''].join(':');
let matchingScrollMemory=null;
let viewInteractionRevision=0;
let lastViewInputAt=0;
for(const event of ['click','input','pointerdown'])view.addEventListener(event,()=>{
  viewInteractionRevision++;lastViewInputAt=Date.now();},true);
window.addEventListener('scroll',()=>{lastViewInputAt=Date.now();},{passive:true});
view.addEventListener('scroll',()=>{lastViewInputAt=Date.now();},true);
let backgroundViewPending=false,backgroundViewTimer=null;
const activeViewPointers=new Set();
view.addEventListener('pointerdown',event=>activeViewPointers.add(event.pointerId),true);
for(const event of ['pointerup','pointercancel'])document.addEventListener(event,e=>{activeViewPointers.delete(e.pointerId);scheduleBackgroundReconcile();},true);
function scheduleBackgroundReconcile(){
  if(!backgroundViewPending||backgroundViewTimer)return;
  backgroundViewTimer=setTimeout(()=>{
    backgroundViewTimer=null;
    const idleMS=Date.now()-lastViewInputAt;
    if(idleMS<900){scheduleBackgroundReconcile();return;}
    const inputFocused=view.contains(document.activeElement)&&document.activeElement.matches('input,textarea,select,[contenteditable],[contenteditable="true"]');
    if(canApplyBackgroundView({route:state.route,selectionMode:parity.selectionMode,modalOpen:modal.open,popoverOpen:!!document.querySelector('.swift-popover'),inputFocused,gestureActive:!!activeViewPointers.size,idleMS}))render();
  },180);
}
document.addEventListener('click',scheduleBackgroundReconcile);
document.addEventListener('focusout',scheduleBackgroundReconcile);
modal.addEventListener('close',scheduleBackgroundReconcile);
let navigationScope=null;
const navigationRoutes=new Set(['series','library','assetDetail','matching','works','projectPreview','editor','settings','import','trash','templates','data']);
function captureNavigation(scrollY=window.scrollY){
  if(state.addingToSeries&&state.seriesAddOrigin)return state.seriesAddOrigin;
  return {
  route:state.route,seriesID:state.seriesID,detailAssetID:state.detailAssetID,
  detailOrigin:state.detailOrigin,inventoryDataView:state.inventoryDataView,
  previewProjectID:state.previewProjectID,activeProjectID:state.activeProject?.id||null,
  activeDraftID:state.activeDraft,query:state.query,kind:state.kind,status:state.status,
  catalogKindFilter:state.catalogKindFilter,catalogStatusFilter:state.catalogStatusFilter,
  catalogSeriesFilter:state.catalogSeriesFilter,
  sort:state.sort,libraryRecent:!!state.libraryRecent,libraryTab:parity.libraryTab,
  workTab:parity.workTab,openBookID:state.openBookID,
  libraryView:parity.libraryView,locationID:parity.locationID,
  preFilterScroll:parity.preFilterScroll,expandedGroups:parity.expandedGroups||[],
  selectionMode:parity.selectionMode,selected:[...parity.selected],
  showOnlySelected:parity.showOnlySelected,pages:snapshotCatalogPages(),scrollY
};}
function navigationEntry(snapshot,depth){return {shiyeNavigation:{scope:navigationScope,depth,snapshot}};}
function rememberNavigation(snapshot=captureNavigation()){
  const entry=history.state?.shiyeNavigation;
  if(navigationScope&&entry?.scope===navigationScope)
    history.replaceState(navigationEntry(snapshot,entry.depth),'');
}
let navigationSaveTimer=null;
function scheduleNavigationSnapshot(){
  if(navigationSaveTimer)return;
  navigationSaveTimer=setTimeout(()=>{navigationSaveTimer=null;rememberNavigation();},180);
}
for(const event of ['input','change','click'])view.addEventListener(event,scheduleNavigationSnapshot,true);
window.addEventListener('scroll',scheduleNavigationSnapshot,{passive:true});
window.addEventListener('pagehide',()=>rememberNavigation());
window.addEventListener('shiye-selection-refresh',()=>rememberNavigation());
function validNavigation(snapshot){
  if(!snapshot||!navigationRoutes.has(snapshot.route))return false;
  if(materialsOnlySite&&(previewOnlyRoutes.has(snapshot.route)||(snapshot.route==='settings'&&snapshot.settingsSection==='AI 与创作')))return false;
  if(snapshot.route==='assetDetail'&&!asset(snapshot.detailAssetID))return false;
  if(snapshot.route==='projectPreview'&&!state.projects.some(p=>p.id===snapshot.previewProjectID))return false;
  if(snapshot.route==='editor'){
    const project=state.projects.find(p=>p.id===snapshot.activeProjectID);
    if(!project?.drafts?.length)return false;
  }
  if(snapshot.route==='import'&&!state.importRecords.length)return false;
  if(snapshot.route==='library'&&snapshot.seriesID!=='all'&&snapshot.seriesID!=='none'&&snapshot.seriesID!==OUTSIDE&&
    !state.series.some(series=>series.id===snapshot.seriesID))return false;
  return true;
}
function applyNavigation(snapshot){
  state.seriesID=snapshot.route==='series'?'all':snapshot.seriesID||'all';
  state.detailAssetID=snapshot.detailAssetID||null;
  state.detailOrigin=snapshot.detailOrigin||null;
  state.inventoryDataView=snapshot.inventoryDataView||null;
  state.previewProjectID=snapshot.previewProjectID||null;
  state.query=snapshot.query||'';state.kind=snapshot.kind||'all';
  state.status=snapshot.status||'all';state.sort=snapshot.sort||'newest';
  state.catalogKindFilter=snapshot.catalogKindFilter||'all';
  state.catalogStatusFilter=snapshot.catalogStatusFilter||'all';
  state.catalogSeriesFilter=snapshot.catalogSeriesFilter||'all';
  state.libraryRecent=!!snapshot.libraryRecent;
  parity.libraryTab=snapshot.libraryTab||'series';parity.workTab=['all','trash'].includes(snapshot.workTab)?snapshot.workTab:'all';
  state.openBookID=state.books.some(book=>book.id===snapshot.openBookID)?snapshot.openBookID:null;
  parity.preFilterScroll=snapshot.preFilterScroll;parity.expandedGroups=snapshot.expandedGroups||[];
  parity.locationID=snapshot.locationID||null;parity.libraryView=snapshot.libraryView;
  parity.selectionMode=snapshot.selectionMode||null;
  parity.selected=new Set(snapshot.selected||[]);
  parity.showOnlySelected=!!snapshot.showOnlySelected;
  restoreCatalogPages(snapshot.pages);
  reconcileSelectedRecords(parity,state);
  if(snapshot.route==='editor'){
    state.activeProject=state.projects.find(p=>p.id===snapshot.activeProjectID);
    state.activeDraft=state.activeProject?.drafts?.some(d=>d.id===snapshot.activeDraftID)
      ?snapshot.activeDraftID:state.activeProject?.activeDraftID;
  }
}
function activateNavigation(){
  const scope=(cloudEnabled?'cloud':'browser')+':'+state.accountId;
  if(navigationScope===scope)return;
  navigationScope=scope;
  const entry=history.state?.shiyeNavigation;
  if(entry?.scope===scope&&validNavigation(entry.snapshot))
    route(entry.snapshot.route,{back:true,restoreSnapshot:entry.snapshot});
  else history.replaceState(navigationEntry(captureNavigation(),0),'');
}
window.addEventListener('popstate',event=>{
  if(!navigationScope)return;
  const entry=event.state?.shiyeNavigation;
  if(entry?.scope===navigationScope&&validNavigation(entry.snapshot))
    route(entry.snapshot.route,{back:true,restoreSnapshot:entry.snapshot});
  else{
    state.seriesID='all';state.detailAssetID=null;state.previewProjectID=null;
    route('series',{back:true});
    history.replaceState(navigationEntry(captureNavigation(),0),'');
  }
});
function navigateBack(fallback='series'){
  const section=mainRoute(state.route);
  if(section&&section===mainRoute(fallback)){
    const snapshot=mainNavigation.back(section,s=>validNavigation(s)&&
      !(section==='library'&&s.route===state.route&&s.locationID===parity.locationID&&
        s.libraryView===parity.libraryView&&s.libraryTab===parity.libraryTab&&
        s.seriesID===state.seriesID&&(state.route!=='assetDetail'||s.detailAssetID===state.detailAssetID)));
    if(snapshot){
      // Going back from a series or material detail restores its filters and
      // scroll position, but must not roll back selections made in that detail.
      const currentSelection=parity.selectionMode===snapshot.selectionMode&&
        parity.selectionMode?{selectionMode:parity.selectionMode,selected:[...parity.selected],
          showOnlySelected:parity.showOnlySelected}:null;
      route(snapshot.route,{restoreSnapshot:currentSelection?{...snapshot,...currentSelection}:snapshot,
        replaceHistory:true});return;
    }
    if(section==='library'){
      const index=catalogIndex(state);
      if(state.route==='assetDetail'){
        navigateCatalog('group',index.parent.get(state.detailAssetID)||null,true);
      }else{
        const location=index.groups.has(state.seriesID)?state.seriesID:parity.locationID;
        const view=['flat','tree'].includes(parity.libraryView)?parity.libraryView:'group';
        navigateCatalog(view,index.parent.get(location)||null,true);
      }
      return;
    }
    route(section,{replaceHistory:true});
    return;
  }
  const entry=history.state?.shiyeNavigation;
  if(navigationScope&&entry?.scope===navigationScope&&entry.depth>0){rememberNavigation();history.back();return;}
  route(fallback,{back:true,replaceHistory:true});
}
let editorOpenSequence=0,editorSessionBaseline=null;
function preparePhotoImport(){
  if(typeof Worker==='undefined')return;
  void prewarmVision().catch(()=>{});
  void import('./react-browser-scanner.jsx').catch(()=>{});
}
function route(name,{catalogOrigin=null,back=false,restoreSnapshot=null,replaceHistory=false,scrollY=null}={}){
  if(materialsOnlySite&&previewOnlyRoutes.has(name))return;
  if(publicSite&&name==='settings'&&state.settingsSection==='AI 与创作')state.settingsSection=null;
  if(state.route==='editor'&&name!=='editor'&&state.cutSession){
    if(sceneEditSessionChanged(state.cutSession)){
      toast('请先在剪刀面板完成或放弃本次操作');return;
    }
    state.cutSession=null;state.cutPreview=null;
  }
  if(state.route==='editor'&&name!=='editor'&&state.inspectorSession){
    if(sceneEditSessionChanged(state.inspectorSession)){
      toast('请先在对象编辑窗口保存或放弃更改');return;
    }
    state.inspectorSession=null;state.fabricInspectorOpen=false;
  }
  cancelRouteScroll();
  const wasAddingSeries=!!state.addingToSeries;
  if(state.addingToSeries){
    if(back||restoreSnapshot||!['library','series'].includes(name)){
      state.addingToSeries=null;state.seriesAddOrigin=null;finishSelection(parity);
    }else replaceHistory=true;
  }
  mainNavigation.visit(catalogOrigin||captureNavigation(),name,{nested:!!catalogOrigin,back,replaceHistory,importMode:state.importMode});
  if(!back&&!replaceHistory&&(catalogOrigin||name!==state.route))rememberNavigation(catalogOrigin||captureNavigation());
  editorOpenSequence++;
  viewInteractionRevision++;
  const fromSettings=state.route==='settings';
  const selectionOrigin=fromSettings?settingsSession?.returnRoute:state.route;
  if(state.route==='editor'&&name!=='editor'){
    state.journalPreviewMode=null;state.editorEntryPreview=null;
    view.flushInkCommit?.({renderUI:false,force:true});
    view.endTextEditing?.();
    if(editorSessionHasEdits(state.activeProject,editorSessionBaseline,saveVersions))
      snapshotEditedScene('leave-editor');
    editorSessionBaseline=null;
    // Reentering after another device's commit must establish a fresh base;
    // never manufacture a local operation against an obsolete editor session.
    for(const key of sceneTrackBases.keys())
      if(key.startsWith((state.activeProject?.id||'')+':'))sceneTrackBases.delete(key);
  }
  routeScroll.set(routeScrollKey(state.route),window.scrollY);
  if(state.route==='assetDetail'&&name!=='assetDetail')state.similarReturnToken=0;
  if(name==='settings'&&!settingsSession)settingsSession={ai:structuredClone(state.aiSettings),preferences:structuredClone(state.preferences),returnRoute:state.route};
  if(state.route==='settings'&&name!=='settings'&&settingsSession){state.aiSettings=settingsSession.ai;state.preferences=settingsSession.preferences;settingsSession=null;state.settingsSection=null;if(cloudEnabled&&deferredSyncedPreferences)state.preferences=savePreferences(migrateStoredPreferences(deferredSyncedPreferences));if(cloudEnabled&&deferredSyncedAISettings)state.aiSettings=saveAISettings(deferredSyncedAISettings);deferredSyncedPreferences=null;deferredSyncedAISettings=null;}
if(state.route==='editor'&&name!=='editor'&&aiController)aiController.abort(Error('已离开创作页面'));const priorRoute=state.route;if(name==='matching'&&priorRoute!=='matching'&&cloudMatchingDefaults&&!matchingDefaultsPending)applyMatchingDefaults(state,cloudMatchingDefaults);syncSelectionScope(parity,name);state.route=name;
if(name!=='assetDetail')privateImages.focus(null);
actionStore.publish('route/change',{scope:'route',keys:['route'],payload:{from:priorRoute,to:name}});if(name==='import'&&state.importMode!=='snapshot')preparePhotoImport();if(name==='series')state.seriesID='all';if(name!=='settings'&&!fromSettings)state.selected=null;if(restoreSnapshot){
  // Back restores the location and scroll, keeping the current library criteria.
  const shared=mainRoute(priorRoute)==='library'&&mainRoute(name)==='library'&&!wasAddingSeries;
  applyNavigation(shared?{...restoreSnapshot,query:state.query,sort:state.sort,
    catalogKindFilter:state.catalogKindFilter,catalogStatusFilter:state.catalogStatusFilter}:restoreSnapshot);
}
// Saved tab locations restore filters and scroll, never a selection from a
// different main tab. Clear after applying the snapshot so it cannot revive.
if(name!=='settings'&&mainRoute(selectionOrigin)!==mainRoute(name))finishSelection(parity);
if(name==='matching')matchingCanvasProject();
if(priorRoute!=='editor'&&name==='editor'){
  state.pageFlipDirection=null;
  editorSessionBaseline=newEditorSession(state.activeProject,saveVersions);
}
render();
  // A return from Works/Settings must honor the last matching viewport even
  // if the currently selected series ID has since changed. Nested panes are
  // already restored inside render() from the same snapshot.
  const matchingViewport=(back||restoreSnapshot)&&name==='matching'&&
    matchingScrollMemory?.account===(state.accountId||'browser')
    ?matchingScrollMemory.scroll.viewport:null;
  // Forward navigation starts at the destination's top. A return or an
  // explicit tab/history snapshot restores that page's previous viewport.
  const targetScroll=name==='works'&&parity.workTab==='templates'&&parity.templateID?0:
    (scrollY??restoreSnapshot?.scrollY??matchingViewport?.top??
      (back?routeScroll.get(routeScrollKey(name))||0:0));
  cancelRouteScroll=restoreRouteScroll(view,{left:matchingViewport?.left??0,top:targetScroll,
    settleForMs:name==='import'&&targetScroll===0?700:0});
  if(navigationScope){
    const depth=history.state?.shiyeNavigation?.scope===navigationScope
      ?history.state.shiyeNavigation.depth:0;
    if(replaceHistory)history.replaceState(navigationEntry(captureNavigation(targetScroll),depth),'');
    else if(!back&&(catalogOrigin||name!==priorRoute))history.pushState(
      navigationEntry(captureNavigation(targetScroll),depth+1),'');
  }
  mainNavigation.record(captureNavigation(targetScroll),state.importMode);
  // Do not interrupt an unfinished matching/import workspace with a remote
  // repaint. Pull all queued remote deletions immediately on returning to
  // another page, instead of waiting for the next polling window.
  if(cloudEnabled&&!shouldPullCloudForRoute(priorRoute)&&shouldPullCloudForRoute(name))
    queueMicrotask(()=>backgroundCloudCheck({force:true}));
}
function imgTag(a,priority=false){const src=a&&(image(a.blobId)||a.staticPath),eager=priority===true;return src?`<img data-asset-image-id="${esc(a.id)}" loading="${eager?'eager':'lazy'}" ${eager?'fetchpriority="high" ':''}decoding="async" src="${esc(src)}" alt="${esc(a.title)}">`:'<span>无预览</span>';}
const fmt=n=>Number(n).toFixed(1).replace(/\.0$/,'');
// The creation canvas still owns native controls until its separate engine migration.
view.addEventListener('click',event=>{
  const target=event.target.closest?.('[data-act]');
  if(state.route!=='editor'||!target||!view.contains(target)||target.dataset.reactAction||target.closest('.match-previews'))return;
  void handle(target.dataset.act,target.dataset.id,target.dataset.val);
});
// Every route exposes one controller contract; business commands are
// independent Action/State transitions and can outlive a DOM mount.
const pageControllers=createPageControllerHost();
registerLibraryActions(actionStore,{db,state,asset});
registerWorksActions(actionStore);
registerImportActions(actionStore,{state,saveActiveImportRecord});
registerSettingsActions(actionStore);
registerEditorActions(actionStore,{historyStep});
registerMatchingActions(actionStore,{addMatchingFromRecommendation});
pageControllers.register('library',createLibraryController({
  view,state,parity,actions:actionStore,
  onCatalogChanged:updateLibraryResults
}));
pageControllers.register('works',createWorksController({
  view,parity,actions:actionStore,render,
  onCatalogChanged:()=>window.dispatchEvent(new Event('shiye-works-refresh'))
}));
pageControllers.register('import',createImportController({
  view,state,actions:actionStore,render,
  refreshReact:()=>flushSync(()=>window.dispatchEvent(new Event('shiye-import-refresh'))),
}));
pageControllers.register('editor',createEditorController({
  actions:actionStore,render,view,
  createEditor:()=>{
    markSceneTrackingBaseline(state.activeProject);
    captureHistory(state.activeProject);
    if(!state.canvasTools){let saved={};try{saved=JSON.parse(localStorage.getItem('shiye-canvas-tools-v1'))||{};}catch{}
      state.canvasTools={...defaultTools,...saved};}
  }
}));
pageControllers.register('matching',createMatchingController({
  actions:actionStore,
  updateMatchingRegions,queueDefaults:queueMatchingDefaultsSync
}));
pageControllers.register('settings',createSettingsController({
  actions:actionStore,render
}));
// Collection refresh changes business state. Only this projection subscriber
// requests a view update; cloud/store modules never import UI implementations.
actionStore.subscribe(event=>{
  if(event.scope==='collections')render();
  if(event.type==='library/favorite'){
    const a=asset(event.payload?.id);
    window.dispatchEvent(new Event('shiye-asset-refresh'));
    if(a)toast(a.isFavorite?'已收藏':'已取消收藏');
  }
});
let renderInProgress=false,renderQueued=false;
async function commitInventoryRecordChanges(changes,{photoFiles=[],afterPersist}={}){
  const nextChanges=changes.map(change=>({...change,after:change.after?{...change.after}:null}));
  const blobs=[];
  for(const file of photoFiles){
    if(!(file instanceof Blob)||!file.type.startsWith('image/'))throw Error('附件只支持图片');
    const id=crypto.randomUUID();blobs.push({id,data:file});
    const target=nextChanges.find(change=>change.after)?.after;
    if(!target)throw Error('没有可保存附件的记录');
    target.photoBlobIds=[...(target.photoBlobIds||[]),id];
  }
  const updatedAssets=applyInventoryRecordMutation(nextChanges,state.assets);
  const operations=[...updatedAssets.map(item=>({store:'assets',action:'put',item})),
    ...nextChanges.map(({before,after})=>after?{store:'meta',action:'put',item:after}:
      {store:'meta',action:'delete',id:before.id}),
    ...blobs.map(item=>({store:'blobs',action:'put',item}))];
  await db.stageImport({names:[...new Set(operations.map(op=>op.store))],operations});
  const updatedById=new Map(updatedAssets.map(item=>[item.id,item]));
  state.assets=state.assets.map(item=>updatedById.get(item.id)||item);
  const removed=new Set(nextChanges.filter(change=>!change.after).map(change=>change.before.id));
  const added=new Map(nextChanges.filter(change=>change.after).map(change=>[change.after.id,change.after]));
  state.inventoryRecords=[...state.inventoryRecords.filter(row=>!removed.has(row.id)&&!added.has(row.id)),...added.values()];
  for(const row of blobs)urls.set(row.id,URL.createObjectURL(row.data));
  // A merge can delete the record currently open in the dialog. Let the
  // dialog leave that screen before the route receives the new record list.
  afterPersist?.();
  render();toast('库存变动记录已保存');
}
function navigateCatalog(view,id=null,returning=false){
  const catalogOrigin=captureNavigation();
  if(returning&&!state.addingToSeries){
    const prior=mainNavigation.returnTo('library',s=>validNavigation(s)&&
      ['library','series'].includes(s.route)&&(s.locationID||null)===id&&
      !['trash','pending'].includes(s.libraryTab));
    if(prior){
      const restoreSnapshot={...prior,selectionMode:parity.selectionMode,selected:[...parity.selected],
        showOnlySelected:parity.showOnlySelected};
      route(prior.route,{restoreSnapshot,replaceHistory:true});return;
    }
  }
  parity.preFilterScroll=null;parity.expandedGroups=[];
  const nested=view==='group'&&(id===OUTSIDE||state.series.some(x=>x.id===id));
  const flat=['flat','pending','trash'].includes(view);
  if(view==='trash')finishSelection(parity);
  parity.libraryTab=view==='flat'?'all':flat?view:'series';
  parity.libraryView=view;parity.locationID=id;
  state.seriesID=nested?id:'all';
  state.status=view==='pending'?'pendingReview':'all';state.kind='all';state.libraryRecent=false;
  resetCatalogPage('library');route(flat||nested?'library':'series',{catalogOrigin,replaceHistory:returning});
}
function render(){
  warmCovers();
  if(renderInProgress){renderQueued=true;return;}
  renderInProgress=true;
  try{
  // Keep the import photo queue at the exact scroll position while the whole
  // view is replaced on every photo switch, load-progress update and confirm.
  // Do not scroll the selected photo into view: that causes backward jumps.
  const priorImportQueue=state.route==='import'?view.querySelector('.queue-strip'):null;
  const importQueueScroll=priorImportQueue?.scrollLeft??null;
  // Capture BEFORE editing/backdrop CSS changes or DOM teardown. Switching
  // from Matching into Editor can otherwise clamp the old page scroll first.
  const previousMatchingScroll=captureMatchingScroll(view,window);
  if(previousMatchingScroll)matchingScrollMemory={
    account:state.accountId||'browser',scroll:previousMatchingScroll
  };
  document.body.classList.toggle('editing',state.route==='editor');document.body.dataset.backdrop=state.preferences.backdrop;updateShell({route:state.route,importMode:state.importMode,basketCount:state.basket.length});
  // Controller decides whether React can update the current route in place.
  // Otherwise the route root remounts from current state.
  if(pageControllers.patch(state.route)){backgroundViewPending=false;return;}
  pageControllers.dispose();
  // The controller lifetime has released route-owned observers, gestures,
  // and native editor listeners before replacing their DOM hosts.
  view.workCoverDispose=null;view.localWorkCoverDispose=null;
  view.deletedCoverDispose?.();view.deletedCoverDispose=null;
  view.editorDispose=null;
  view.editorRefresh=null;view.catalogRefresh=null;
  closePopover();
  view.editorLayoutSize={width:window.innerWidth,height:window.innerHeight};
  const materialTab=()=>navigateCatalog('group',null,true);
  const workTab=id=>{
    routeScroll.set(routeScrollKey('works'),window.scrollY);
    cancelRouteScroll();
    parity.workTab=['all','trash'].includes(id)?id:'all';parity.templateID=null;resetCatalogPage('works');
    if(id==='trash')finishSelection(parity);
    render();
    cancelRouteScroll=restoreRouteScroll(view,{top:routeScroll.get(routeScrollKey('works'))||0});
  };
  const selectionToggle=mode=>{
    toggleSelection(parity,mode);
    window.dispatchEvent(new Event('shiye-selection-refresh'));
  };
  const onBatchAction=(mode,action,value,resolved,confirmed=false)=>{
    const context={state,view,body,modal,db,render,route,toast,imgTag,asset,refresh,confirmed,
      download,modelImage,rasterize,openSeriesEditor,flushSave,handle,
      moveProjectsToTrash,assetOrganization,
      matchingSession,exportSelectedMaterials:ids=>exportMaterials({db,asset,download},ids)};
    if(mode==='asset'){
      if(!resolved)return runAssetBatchAction(context,parity,action,value);
      const expanded={...parity,selected:new Set(resolved)};
      return runAssetBatchAction(context,expanded,action,value).then(()=>{
        if(!expanded.selectionMode)finishSelection(parity);
      });
    }
    if(mode==='series')return runSeriesBatchAction(context,parity,action,value);
    if(mode==='work')return runWorkBatchAction(context,parity,action,value);
    throw Error('未知批量选择类型');
  };
  const onBatchError=error=>toast(error?.message||'批量操作失败');
  const trashPage=kind=>createElement(RecentlyDeletedPage,{kind,state,source:image,
    localCover:p=>localWorkCovers.peek(p),loadLocalCover:p=>localWorkCovers.cached(p),cloudEnabled,
    onCardsChanged:()=>{if(kind!=='project')return;
      view.localWorkCoverDispose?.();
      view.localWorkCoverDispose=localWorkCovers.observe(view);},
    onTabChange:kind==='asset'?materialTab:workTab,
    onTrashChange:async(ids,recover)=>{
      const count=await changeTrash({db,state,ids,recover,awaitStage:awaitTrashStages});
      render();
      toast(recover?`已恢复 ${count} 项`:`已移除 ${count} 项恢复记录`);
    },onError:error=>toast('操作未完成，资料仍在最近删除：'+(error.message||error.name))});
  const inventoryDialogProps={assets:state.assets,series:state.series,records:state.inventoryRecords,
    onCommit:commitInventoryRecordChanges,source:image,
    loadPhoto:id=>privateImages.load(id,false,{background:true})};
  const reactPage=state.route==='library'&&parity.libraryTab==='trash'&&state.seriesID==='all'
    ?trashPage('asset')
    :state.route==='works'&&parity.workTab==='trash'
    ?trashPage('project')
    :state.route==='works'&&parity.workTab==='templates'
    ?createElement(JournalTemplatesPage,{state,db,viewState:parity,onTabChange:workTab,
      onToast:toast})
    :state.route==='library'||state.route==='series'
      ?createElement(LibraryBrowser,{state,selection:parity,source:image,kindName,format:fmt,onAction:handle,
        onSelectionToggle:selectionToggle,onBatchAction,onBatchError,inventoryDialogProps,
        onEditAsset:openDetail,onEditSeries:openSeriesEditor,seriesCovers,
        onFilter:async(key,value)=>{
          await actionStore.dispatch({type:'library/filter',payload:{key,value}});
          if(state.route==='series')window.dispatchEvent(new Event('shiye-library-refresh'));
        },
        onSave:async changes=>{await saveHierarchy(db,state,changes);render();},
        onNavigate:navigateCatalog,onLibraryBack:libraryBack,onAddSeries:id=>{
          if(parity.selectionMode&&parity.selected.size){toast('请先完成当前选择');return;}
          state.seriesAddOrigin={...captureNavigation(),selectionMode:null,selected:[],showOnlySelected:false};
          rememberNavigation(state.seriesAddOrigin);state.addingToSeries=id;state.seriesID='all';parity.libraryTab='all';parity.locationID=null;parity.libraryView='flat';
          state.query='';state.kind='all';state.status='all';state.libraryRecent=false;
          state.catalogKindFilter='all';state.catalogStatusFilter='all';
          beginSelection(parity,'asset');route('library');
        }})
    :state.route==='works'
      ?createElement(WorksPage,{state,projects:state.projects,isUntouchedLegacyExample,assets:state.assets,
        localCover:p=>localWorkCovers.peek(p),loadLocalCover:p=>localWorkCovers.cached(p),cloudEnabled,source:image,onAction:handle,
        onPrefetchWork:id=>{const project=state.projects.find(item=>item.id===id);
          if(project?.projectDocumentPath)void db.completeProject(project).catch(()=>{});},
        tab:parity.workTab,
        onEditWork:id=>{state.previewProjectID=id;openProjectMetadata();},
        onCardsChanged:()=>{
          view.catalogRefresh?.();
          view.workCoverDispose?.();view.localWorkCoverDispose?.();
          view.workCoverDispose=workCoverBackfill.observe(view);
          view.localWorkCoverDispose=localWorkCovers.observe(view);
        }})
    :state.route==='matching'
    ?createElement(MatchingPage,{state,source:image,loadAsset:loadMatchingAsset,kindName,session:matchingSession,
      onAction:handle,onMatchingChange:updateMatchingFromReact,onPairing:applyPagePairing})
    :state.route==='data'
    ?createElement(InventoryDataPage,{state,source:image,onAction:handle,onInventoryRecordCommit:commitInventoryRecordChanges,
      loadColorCover:id=>privateImages.load(id,false,{background:true,allowRemoteOriginal:false}),
      loadInventoryPhoto:id=>privateImages.load(id,false,{background:true})})
    :state.route==='editor'&&state.activeProject&&current()
    ?createElement(EditorPage,{state,draft:current(),editorEntry,asset,source:image,
      // A Date string can repeat for two edits in one millisecond. The local
      // save generation keeps Fabric's Scene projection in step with history.
      sceneRevision:state.activeProject.updatedAt+':'+(saveVersions.get(state.activeProject.id)||0)+
        ':'+(state.cutSession?.revision||0)+':'+(state.inspectorSession?.revision||0)+
        ':'+(state.inspectorPreviewRevision||0)+
        ':'+(state.activeProject.matchingTemporary?state.matchCanvasRevision||0:0),
      materials:state.assets,
      retainFabricAssets,
      loadFabricAsset:async(id,node,onUpgrade)=>{
        const record=asset(id);
        if(!record&&!node?.sourceBlobId&&!node?.sourceStaticPath)throw Error('素材不在当前资料库：'+id);
        if(node?.sourceStaticPath||record?.staticPath&&!node?.sourceBlobId)
          return node?.sourceStaticPath||record.staticPath;
        const blobId=node?.sourceBlobId||record?.blobId;
        if(!blobId)throw Error('作品引用的素材图片不存在：'+id);
        const pageScale=Math.max(0.1,Math.min(4,(view.clientWidth||window.innerWidth)/current().canvas.width));
        const pixels=Math.min(4096,Math.max(480,Math.ceil(Math.max(node.width,node.height)*pageScale*(devicePixelRatio||1)*2)));
        const ready=privateImages.available(blobId,pixels);
        if(ready?.sufficient)return ready.url;
        const cover=ready?.url||await privateImages.load(blobId,false);
        void privateImages.load(blobId,pixels,{background:true}).then(url=>{
          if(url&&url!==cover)onUpgrade?.();
        }).catch(()=>{/* The cover remains usable while a larger image retries. */});
        return cover;
      },
      onFabricSelection:(ids,bounds)=>{
        if(!['select','text','lasso'].includes(state.tool))return;
        const next=ids.length===1?ids[0]:null;
        // The property window edits one staged object. Canvas selection
        // events must not silently switch or close that transaction.
        if(state.inspectorSession)return;
        const changed=state.selected!==next||JSON.stringify(state.multiSelected||[])!==JSON.stringify(ids);
        const boundsChanged=JSON.stringify(state.fabricSelectionBounds||null)!==JSON.stringify(bounds||null);
        if(changed||boundsChanged){
          state.selected=next;state.multiSelected=ids;state.fabricSelectionBounds=bounds||null;
          if(changed&&!state.inspectorSession)state.fabricInspectorOpen=false;
          render();}},
      onFabricBeforeChange:()=>checkpoint(),
      // Fabric already updates the changed layer in place. Persist its Scene
      // data without rebuilding the route during ink or text input.
      onFabricChange:()=>saveProject(),
      onFabricIssue:error=>toast(error.message),
      onFabricViewportChange:((projectID,draftID)=>(scale,pan)=>{
        if(state.route!=='editor'||state.activeProject?.id!==projectID||state.activeDraft!==draftID)return;
        state.zoom=scale;
        state.canvasViewports||=new Map();
        state.canvasViewports.set(projectID+':'+draftID,{...pan,scale});
      })(state.activeProject.id,current().id),
      format:fmt,hasAIReport:!!aiReport,onAction:handle,onInspectorChange:updateEditorInspector,
      onTitleCommit:title=>{const p=state.activeProject,next=title.trim()||'未命名手账';
        if(p&&next!==p.title){p.title=next;p.titleEvidence={source:'user',confidence:1};saveProject();}},
      onAIAction:handleAIPanelAction,onAIOpen:openAICreation,
      onAIPromptChange:value=>{state.aiPrompt=value;}})
    :state.route==='assetDetail'&&asset(state.detailAssetID)
      ?createElement(AssetDetailPage,{libraryFolders:state.folders,onNavigate:navigateCatalog,asset:asset(state.detailAssetID),
        series:state.series.find(s=>s.id===asset(state.detailAssetID).seriesID),
        source:image,kindName,format:fmt,onAction:handle,assets:state.assets,projects:state.projects,account:state.accountId,
        seriesList:state.series,inventoryRecords:state.inventoryRecords,
        onInventoryRecordCommit:commitInventoryRecordChanges,
        loadInventoryPhoto:id=>privateImages.load(id,false,{background:true}),
        onSelectSimilar:(id,originScrollY)=>{
          state.similarReturnStack.push({id:state.detailAssetID,scrollY:Number.isFinite(originScrollY)?originScrollY:window.scrollY});
          state.similarReturnToken=0;
          state.detailAssetID=id;privateImages.focus(asset(id)?.blobId||null);
          cancelRouteScroll();render();
          cancelRouteScroll=restoreRouteScroll(view,{top:0});
          requestAnimationFrame(()=>{
            if(state.route==='assetDetail'&&state.detailAssetID===id)window.scrollTo(0,0);
          });
        },
        onCloseSimilar:()=>{state.similarReturnToken=0;},
        onFindSimilar:findImageSimilar,fromSimilar:state.similarReturnStack.length>0,
        reopenSimilarToken:state.similarReturnToken,reopenSimilarScrollY:state.similarReturnScrollY,
        onExportPrint:()=>exportMaterials({db,asset,download},[state.detailAssetID])})
    :state.route==='projectPreview'&&state.projects.find(p=>p.id===state.previewProjectID)
      ?ProjectPreviewPage({project:state.projects.find(p=>p.id===state.previewProjectID),source:image,
        assets:state.assets,localCover:p=>localWorkCovers.peek(p),
        loadLocalCover:p=>localWorkCovers.cached(p),cloudEnabled,onAction:handle})
    :state.route==='settings'&&!state.settingsSection
      ?SettingsHomePage({onAction:handle})
    :state.route==='settings'&&state.settingsSection==='界面与素材库'
      ?SettingsDisplayPage({preferences:state.preferences,onAction:handle})
    :state.route==='settings'&&state.settingsSection==='导入与识别'
      ?createElement(SettingsRecognitionPage,{preferences:state.preferences,onAction:handle})
    :state.route==='settings'&&state.settingsSection==='数据与诊断'
      ?createElement(SettingsDataPage,{state,cloudEnabled,source:image,onAction:handle,
        onInventoryRecordCommit:commitInventoryRecordChanges,
        loadInventoryPhoto:id=>privateImages.load(id,false,{background:true})})
    :state.route==='settings'&&state.settingsSection==='AI 与创作'
      ?createElement(SettingsAIPage,{settings:state.aiSettings,preferences:state.preferences,onAction:handle})
    :state.route==='import'&&(state.importStep==='done'||!state.importRecords[state.importIndex])
      ?ImportSimplePage({state,onAction:handle})
    :state.route==='import'&&state.importStep==='match'
      ?createElement(ImportMatchPage,{state,onAction:handle,source:image,
        onMatchQuantityChange:(recordIndex,assetId,quantity)=>{
          const record=state.importRecords[recordIndex];
          if(!record?.matchSelected?.has(assetId)||!validInventoryQuantity(quantity)||
            quantity<=0||quantity>99999)return;
          record.matchUseOverrides={...record.matchUseOverrides,[assetId]:quantity};
          window.dispatchEvent(new Event('shiye-import-refresh'));
        },
        onMatchToggle:(recordIndex,assetId,kind)=>{
          const record=state.importRecords[recordIndex];
          if(kind==='batch'){
            state.preferences=savePreferences({...state.preferences,
              matchDeductStockDefault:state.importBatchDeductStock!==false});
            render();return;
          }
          if(!record?.matchResult)return;
          if(kind==='inventory'||kind==='refresh'||kind==='record'){render();return;}
          const shown=journalMatchPresentation(journalMatchResultWithOverrides(record.matchResult,record.matchOverrides),state.assets.filter(asset=>
            !asset.hidden&&!asset.isProjectInternal&&!asset.isCreativePreset).map(asset=>asset.id));
          if(![...shown.reliable,...shown.uncertain].some(item=>item.assetId===assetId)&&
            !record.matchAddedAssetIds?.has(assetId))return;
          record.matchSelected||=new Set();
          record.matchSelected.has(assetId)?record.matchSelected.delete(assetId):record.matchSelected.add(assetId);
          render();
        },
        onMatchRetry:recordIndex=>void startImportJournalMatch(state.importRecords[recordIndex],{retry:true}),
        onMatchSkip:recordIndex=>{const record=state.importRecords[recordIndex];
          if(record){skipImportJournalMatch(record);render();}}})
    :state.route==='import'&&state.importStep==='review'
      ?createElement(ImportReviewPage,{state,format:fmt,onAction:handle,
        onImportQuantityChange:(recordIndex,candidateIndex,quantity)=>{
          const record=state.importRecords[recordIndex];
          const candidate=record?.selectedCandidates?.[candidateIndex];
          if(!candidate?.selected||!validInventoryQuantity(quantity)||quantity<=0||quantity>99999)return;
          candidate.importQuantity=quantity;
          if(record.candidateData?.[candidateIndex])record.candidateData[candidateIndex].importQuantity=quantity;
          window.dispatchEvent(new Event('shiye-import-refresh'));
        },
        onSeriesChange:updateImportReviewSeries,
        onWorkTitleChange:(index,title)=>{state.importRecords[index].workTitle=title;},
        onEditCandidate:editImportReviewCandidate,
        onCheckCandidate:candidate=>openCutoutCheck(null,candidate),onError:toast})
    :state.route==='import'&&state.importStep==='inspect'&&state.importRecords[state.importIndex]
      ?createElement(ImportInspectionPage,{state,format:fmt,onAction:handle,
        assetImage:image,onMatchToggle:(recordIndex,assetId)=>{
          const record=state.importRecords[recordIndex];
          if(!record?.matchResult)return;
          record.matchSelected||=new Set();
          record.matchInventorySelected||=new Set(record.matchSelected);
          if(record.matchSelected.has(assetId)){
            record.matchSelected.delete(assetId);record.matchInventorySelected.delete(assetId);
          }else{record.matchSelected.add(assetId);record.matchInventorySelected.add(assetId);}
          window.dispatchEvent(new Event('shiye-import-refresh'));
        },
        onMatchReplace:(recordIndex,originalId,replacementId)=>{
          const record=state.importRecords[recordIndex];
          const available=state.assets.some(asset=>asset.id===replacementId&&!asset.hidden&&
            !asset.isProjectInternal&&!asset.isCreativePreset);
          const original=record?.matchResult?.matches?.find(item=>item.assetId===originalId);
          if(!available||!original)return;
          const current=record.matchOverrides?.[originalId]||originalId;
          if(current===replacementId)return;
          record.matchOverrides={...record.matchOverrides};
          if(replacementId===originalId)delete record.matchOverrides[originalId];
          else record.matchOverrides[originalId]=replacementId;
          record.matchSelected||=new Set();record.matchSelected.delete(current);
          record.matchSelected.add(replacementId);
          if(record.matchUseOverrides?.[current]){
            record.matchUseOverrides={...record.matchUseOverrides,
              [replacementId]:record.matchUseOverrides[current]};
            delete record.matchUseOverrides[current];
          }
          record.matchInventorySelected||=new Set();
          const deduct=record.matchInventorySelected.delete(current);
          if(deduct)record.matchInventorySelected.add(replacementId);
          window.dispatchEvent(new Event('shiye-import-refresh'));
        },
        onMatchAdd:(recordIndex,assetId)=>{
          const record=state.importRecords[recordIndex];
          if(!record||!state.assets.some(asset=>asset.id===assetId&&!asset.hidden&&
            !asset.isProjectInternal&&!asset.isCreativePreset))return;
          const shown=journalMatchPresentation(journalMatchResultWithOverrides(record.matchResult,record.matchOverrides),
            state.assets.map(asset=>asset.id));
          if([...shown.reliable,...shown.uncertain].some(item=>item.assetId===assetId))return;
          record.matchAddedAssetIds||=new Set();record.matchAddedAssetIds.add(assetId);
          record.matchSelected||=new Set();record.matchSelected.add(assetId);
          record.matchInventorySelected||=new Set();record.matchInventorySelected.add(assetId);
          window.dispatchEvent(new Event('shiye-import-refresh'));
        },
        onMatchRemoveAdded:(recordIndex,assetId)=>{
          const record=state.importRecords[recordIndex];if(!record)return;
          record.matchAddedAssetIds?.delete(assetId);record.matchSelected?.delete(assetId);
          record.matchInventorySelected?.delete(assetId);
          if(record.matchUseOverrides)delete record.matchUseOverrides[assetId];
          window.dispatchEvent(new Event('shiye-import-refresh'));
        },
        onSettingChange:changeImportCalibration,onRecognitionSettingChange:changeImportRecognitionSetting,
        onRemoveRecord:removeImportRecord,onCheckCandidate:index=>openCutoutCheck(null,state.importCandidateData[index]),
        onCandidateSizeChange:(index,axis,value)=>{
          const candidate=state.importCandidateData?.[index];if(!candidate)return;
          const mm=value.trim()===''?null:Number(value);
          if(mm!==null&&(!Number.isFinite(mm)||mm<1||mm>10000)){
            toast('尺寸须在 1–10000 mm 之间');return;
          }
          const processing=candidate.processingRecord||{};
          const sourceWidth=axis==='width'?mm:(processing.sourceWidthMM||candidate.width||null);
          const sourceHeight=axis==='height'?mm:(processing.sourceHeightMM||candidate.height||null);
          candidate.processingRecord={...processing,sourceWidthMM:sourceWidth,sourceHeightMM:sourceHeight};
          const rad=(processing.displayRotationDegrees||0)*Math.PI/180;
          candidate.width=sourceWidth&&sourceHeight?Math.abs(sourceWidth*Math.cos(rad))+Math.abs(sourceHeight*Math.sin(rad)):sourceWidth;
          candidate.height=sourceWidth&&sourceHeight?Math.abs(sourceHeight*Math.cos(rad))+Math.abs(sourceWidth*Math.sin(rad)):sourceHeight;
          candidate.dimensionSource=sourceWidth&&sourceHeight?'manual':'unverified';
          state.importRecords[state.importIndex].manualEdits=true;
          saveActiveImportRecord();window.dispatchEvent(new Event('shiye-import-refresh'));
        },
        onSamViewChange:mode=>{state.importSamDisplayMode=mode;render();},
        onSamMergeToggle:()=>{
          if(state.importRegionDraft){cancelImportRegionAction();return;}
          state.importSamMerging=!state.importSamMerging;
          if(state.importSamMerging)state.importSamDisplayMode='regions';
          state.importSamMergeSelection=new Set();render();
        },
        onSamRegionClick:index=>{
          if(!state.importSamMerging||state.importRegionDraft||index<0)return;
          const selection=new Set(state.importSamMergeSelection||[]);
          if(selection.has(index))selection.delete(index);else selection.add(index);
          state.importSamMergeSelection=selection;render();
        },
        onSamMerge:mergeSelectedImportRegions,
        onSamSplit:beginSplitImportRegion,
        onSamConfirm:confirmImportRegionAction,
        onSamCancel:cancelImportRegionAction,
        onManualCancel:()=>{state.showManualBox=false;render();},
        onManualDone:async boxes=>{
          if(isUseMaterialsMode(state.importMode)){
            const record=state.importRecords[state.importIndex];
            const next=boxes.map(({x,y,w,h})=>({x,y,w,h}));
            if(next.length>6){toast('一次最多调整 6 个素材框');return false;}
            if(next.some(box=>![box.x,box.y,box.w,box.h].every(Number.isFinite)||
              box.w<.01||box.h<.01||box.x<0||box.y<0||box.x+box.w>1.001||box.y+box.h>1.001)){
              toast('请将素材框完整画在校正页面内');return false;
            }
            record.manualMatchBoxes=next;
            state.showManualBox=false;
            render();
            void startImportJournalMatch(record,{retry:true});
            return;
          }
          if(await refreshImportCandidates(boxes,{manual:true})===false)return false;
          state.showManualBox=false;
          state.importRecords[state.importIndex].manualEdits=true;
          state.importRecords[state.importIndex].confirmed=false;
          saveActiveImportRecord();
          if(isComputeRecognition(state.importRecognition))state.importRecords[state.importIndex].computeRawCandidates=[...state.importCandidates];
          render();toast('已更新素材框，请核对候选预览');
        },onManualError:toast,onPaperChange:saveActiveImportRecord})
      :null;
  const routeIdentity=[state.route,
    state.route==='library'?`${parity.libraryTab}:${state.seriesID||'all'}`:'',
    state.route==='works'?parity.workTab:'',
    state.route==='import'?state.importStep:'',
    // Keep the editor mounted across page turns so the flip overlay and queued
    // gestures survive. The keyed page wrapper remounts only the Fabric canvas.
    state.route==='editor'?state.activeProject?.id||'':'',
    state.route==='settings'?state.settingsSection||'home':'',
    state.route==='assetDetail'?state.detailAssetID:'',
    state.route==='projectPreview'?state.previewProjectID:''].join(':');
  renderReactPage(createElement(AssetOrganizationContext.Provider,{value:assetOrganization},reactPage||unavailableRoute()),
    {preserveKey:routeIdentity,inventoryMode:state.route==='data'?'data':
      state.route==='assetDetail'&&state.detailOrigin==='data'?'detail':null,retainWorks:state.route==='works'&&
      !['trash','templates'].includes(parity.workTab),accountScope:state.accountId||'browser',
      remountOnKeyChange:false});
  view.dataset.renderedRoute=state.route;
  view.dataset.renderedImportStep=state.route==='import'?state.importStep:'';
  view.dataset.renderedManualBox=state.route==='import'?String(!!state.showManualBox):'';
  view.dataset.renderedImportMode=state.route==='import'?state.importMode:'';
  view.dataset.renderedLibraryTab=state.route==='library'?parity.libraryTab:'';
  view.dataset.renderedSeriesID=state.route==='library'?state.seriesID||'all':'';
  view.dataset.renderedAddingSeries=state.route==='library'?state.addingToSeries||'':'';
  view.dataset.renderedWorkTab=state.route==='works'?parity.workTab:'';
  view.dataset.renderedSettingsSection=state.route==='settings'?state.settingsSection||'':'';
  // React owns these descendants. Replacing its image or cover nodes behind
  // its back breaks later reconciliation and can make navigation unclickable.
  if(importQueueScroll!==null){
    const replacement=view.querySelector('.queue-strip');
    if(replacement)replacement.scrollLeft=importQueueScroll;
  }
  bindPage();mountWorkflowControls({state,view,body,modal,db,render,route,toast,imgTag,esc,asset,refresh,download,modelImage,rasterize,backup,openSeriesEditor,openAssetEditor:openDetail,openCutoutCheck,switchImportRecord,saveActiveImportRecord,saveProject,flushSave,moveProjectsToTrash,assetOrganization});view.catalogRefresh?.();if(state.route==='works'){
    view.localWorkCoverDispose=localWorkCovers.observe(view);
    view.workCoverDispose=workCoverBackfill.observe(view);
  }
  if(state.route==='library')prewarmOtherPages();
  if(state.route==='matching')void prepareMatchingVectorIndex();
  if(state.route==='projectPreview'&&state.previewProjectID){
    const project=state.projects.find(item=>item.id===state.previewProjectID);
    if(project)void localWorkCovers.ensure(project).catch(()=>{});
  }
  pageControllers.mount(state.route);
  if(state.route==='matching'&&
     matchingScrollMemory?.account===(state.accountId||'browser')){
    // The page and every independent scrollable column/textarea keep their
    // positions after star/remove/filter/proposal/generation rerenders.
    restoreMatchingScroll(view,matchingScrollMemory.scroll,window);
  }
  mountPageSyncIndicator();backgroundViewPending=false;
  }finally{
    renderInProgress=false;
    if(renderQueued){renderQueued=false;queueMicrotask(render);}
  }
}
function updateLibraryResults(){
  if(state.route!=='library')return;
  window.dispatchEvent(new Event('shiye-library-refresh'));
  view.catalogRefresh=updateLibraryResults;
}
const kindName=materialKindName;
function matchingScope(){return matchingScopeForState(state); }
// Common actions update only affected Matching panes, preserving the entire
// remaining page, sticky header, textarea selection and decoded thumbnails.
function updateMatchingRegions(_regions,{persist=true}={}){
  if(state.route!=='matching')return render();
  updateShell({basketCount:state.basket.length});
  // React owns the Matching route. Replacing its descendants with HTML
  // removes the delegated click handlers from newly inserted controls.
  window.dispatchEvent(new Event('shiye-matching-refresh'));
  // Full render previously invoked bindPage(), which automatically staged
  // matching state. Incremental updates intentionally skip bindPage(), so
  // explicitly retain that durable local save for stars, exclusions, basket,
  // and filter changes. createMatchingSession serializes concurrent saves.
  if(persist)void matchingSession.persist().catch(error=>{
    console.warn('本机搭配状态保存失败',error);
    toast('本机搭配状态暂存失败：'+error.message);
  });
}
function current(){const p=state.activeProject,d=p?.drafts.find(d=>d.id===state.activeDraft)||p?.drafts[0];
  const session=state.cutSession||state.inspectorSession;
  if(d&&session?.projectID===p.id&&session.draftID===d.id)
    return attachSceneV2(session.working);
  return d?attachSceneV2(d):undefined;}
function editorEntry(d){return sceneLayerEntries(d,{ink:false});}
// Reuse one compact card language for every settings category.
function readAIForm(){
  const q=id=>view.querySelector('#setting-ai-'+id),old=state.aiSettings;
  const provider=q('provider').value,model=q('custom-model').value.trim(),endpoint=q('endpoint').value.trim();
  const key=q('key').value;
  let draftKeys={};try{draftKeys=JSON.parse(q('provider-keys')?.value||'{}');}catch{}
  const keys={...old.keys,...draftKeys,[provider]:key};
  const vision=supportsVision({provider,endpoint,model});
  return {...old,provider,keys,key,endpoint,model,
    includeStructureReference:q('structure-reference').checked,
    autoIncludeRecommendations:q('auto-recommendations').checked,
    autoUsePresets:q('auto-presets').checked,
    requireAllCandidates:q('require-all').checked,
    includeThumbnails:vision,customVision:false,finalVisualReview:q('final-visual-review').checked,
    temperature:q('temperature').value,
    requestTimeout:q('timeout').value,customLayoutPrompt:q('layout-prompt').value};
}

let cloudMatchingDefaults=null,matchingDefaultsTimer=null,matchingDefaultsPending=false,matchingDefaultsLocalEdited=false;
function queueMatchingDefaultsSync(){
  if(!cloudEnabled||!state.accountId)return;
  clearTimeout(matchingDefaultsTimer);
  matchingDefaultsPending=true;matchingDefaultsLocalEdited=true;
  const accountID=state.accountId,record=cloudMatchingSettingsRecord(state);
  cloudMatchingDefaults=structuredClone(record.settings);
  matchingDefaultsTimer=setTimeout(()=>{
    matchingDefaultsTimer=null;
    if(state.accountId!==accountID)return;
    void db.transaction(['meta'],tx=>tx.objectStore('meta').put(record))
      .catch(error=>console.warn('搭配方向云端设置待同步',error?.message))
      .finally(()=>{if(!matchingDefaultsTimer)matchingDefaultsPending=false;});
  },650);
}
function updateMatchingFromReact(key,value,options){
  if((key==='matchMode'||key==='matchRatio')&&state[key]!==value){
    const page=matchingCanvasPage(state.matchCanvasProject);
    if(page?.layers?.length&&!confirm('更换页面规格会清空当前搭配临时画布。继续？'))return false;
    state.matchCanvasProject=null;
  }
  if(key==='style'||key==='purpose'){
    const list=key==='style'?'matchStyles':'matchPurposes';
    state[list]=[...(state[list]||[]).filter(item=>!options.includes(item)),...(value?[value]:[])];
    normalizeMatchingDirection(state);
  }else if(['matchContentPolicy','matchMode',
    'matchRatio','matchIntent','matchPlacements'].includes(key))state[key]=value;
  else return;
  if(key==='matchMode'||key==='matchRatio')matchingCanvasProject();
  void matchingSession.persist().catch(error=>{
    console.warn('本机搭配状态未保存；不影响云端作品同步',error);
    toast('本机搭配状态保存失败：'+error.message);
  });
  if(key!=='matchIntent'&&key!=='matchPlacements')queueMatchingDefaultsSync();
}
function bindPage({partial=false}={}){
  // Pagination only inserts cards. Rebinding all form, editor and matching
  // listeners here accumulates duplicate handlers on each page transition.
  if(partial)return;
  if(state.route==='matching'){
    const saveMatching=()=>matchingSession.persist().catch(e=>{console.warn('本机搭配状态未保存；不影响云端作品同步',e);toast('本机搭配状态保存失败：'+e.message);});
    // Entering or rerendering this page is not an explicit save action. Any
    // changed session is staged in the background; sync errors use the global
    // indicator instead of interrupting navigation with a toast.
    void saveMatching();
  }
  // Catalog search/select listeners are scoped to the Library controller.

}
function updateEditorInspector(id,value){
  const d=current(),entry=inspectorSelection(d,state.selected);
  if(!d)return;
  if(entry?.kind==='group'){
    checkpoint();if(applyGroupInspectorChange(d,entry.value.id,id,value)){saveProject();if(!state.inspectorSession)render();}
    return;
  }
  if(entry?.kind==='ink'){
    checkpoint();
    if(applyInkInspectorChange(d,entry.value.id,id,value)){saveProject();if(!state.inspectorSession)render();}
    return;
  }
  if(id.startsWith('inspector-tape-')){
    if(entry?.kind!=='material'||!entry.value.tapeStrip)throw Error('请先选择胶带段');
    const record=asset(entry.value.assetID),node=entry.value,strip=node.tapeStrip;
    const angle=(node.rotation||0)*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle);
    const points=strip.points.map(([u,v])=>{const x=(u-.5)*node.width,y=(v-.5)*node.height;
      return [node.x+x*cos-y*sin,node.y+x*sin+y*cos];});
    const options={...strip,widthMM:strip.physicalWidthMM,pathMode:points.length>2?'polyline':'straight'};
    if(id==='inspector-tape-length'){
      const length=Number(value);
      if(!Number.isFinite(length)||length<2||length>10000){toast('胶带长度须在 2 到 10000 mm 之间');return;}
      const [x,y]=points[0],ratio=length/strip.pathLengthMM;
      for(const p of points){p[0]=x+(p[0]-x)*ratio;p[1]=y+(p[1]-y)*ratio;}
    }
    const key={'inspector-tape-width':'widthMM','inspector-tape-mode':'textureMode',
      'inspector-tape-start-cap':'startCap','inspector-tape-end-cap':'endCap'}[id];
    if(!key&&id!=='inspector-tape-length')return;
    if(key)options[key]=key==='widthMM'?Number(value):value;
    try{
      checkpoint();reshapeEditableTape(d,node.id,record,points,options,state.assets,{policy:USER_SCENE_POLICY});saveProject();
    }catch(error){toast(error.message);return;}
    if(!state.inspectorSession)render();return;
  }
  if(id==='inspector-material-geometry'){
    if(!entry)throw Error('请先选择一个图层');
    let parsed;try{parsed=JSON.parse(value);}catch{throw Error('请输入合法的 JSON 几何数据');}
    if(entry.kind!=='material')throw Error('请选择实体素材');
    const confirmation=confirmSceneCapability([findSceneNode(d,entry.value.id)],'material.geometry');
    checkpoint();editMaterialGeometry(d,entry.value.id,parsed,state.assets,{policy:USER_SCENE_POLICY,confirmation});
    saveProject();if(!state.inspectorSession)render();return;
  }
  const numeric={'inspector-x':'x','inspector-y':'y','inspector-width':'width','inspector-height':'height',
    'inspector-rotation':'rotation','inspector-z':'zIndex',
    'inspector-opacity':'opacity','inspector-font-size':'fontSize',
    'inspector-curve-height':'curveHeight',
    'inspector-letter-spacing':'letterSpacing','inspector-line-spacing':'lineSpacing',
    'inspector-paragraph-spacing':'paragraphSpacing','inspector-fixed-line-height':'fixedLineHeight',
    'inspector-line-width':'lineWidth','inspector-fill-opacity':'fillOpacity',
    'inspector-stroke-opacity':'strokeOpacity'};
  const color=/^#[0-9a-f]{6}$/i;
  let changed=false;const values={};
  checkpoint();
  if(entry){
    if(entry.kind==='material'&&id.startsWith('inspector-studio-')){
      const item=entry.value;
      if(id==='inspector-studio-size'&&!item.tapeStrip){
        if(![value.width,value.height].every(v=>Number.isFinite(v)&&v>0&&v<=1000*d.canvas.height/d.physicalPageHeightMM))return;
        values.width=value.width;values.height=value.height;
        if(value.stretch)values.manualVisualStretch=true;
      }else if(id==='inspector-studio-shadow')values.shadow=value||undefined;
      else if(id==='inspector-studio-align'){values.x=value.x;values.y=value.y;}
      else if(id==='inspector-studio-vertical'){
        values.rotation=((item.rotation||0)+360)%360-180;
        values.isFlippedHorizontally=!item.isFlippedHorizontally;
      }else return;
      changed=true;
    }else if(['inspector-material-reset-size','inspector-material-reset-ratio'].includes(id)&&entry.kind==='material'){
      const node=entry.value,record=asset(node.assetID),crop=node.cropRect||{width:1,height:1};
      const ratio=record?.physicalWidthMM*crop.width/(record?.physicalHeightMM*crop.height);
      if(!(ratio>0&&Number.isFinite(ratio)))throw Error('素材缺少原始尺寸');
      if(id==='inspector-material-reset-size'){
        const size=naturalMaterialSize(d,node,record);
        if(!size)throw Error('素材缺少原始尺寸');
        Object.assign(values,size);
      }else values.height=node.width/ratio;
      values.manualVisualStretch=undefined;
      changed=true;
    }else if(['inspector-material-width-mm','inspector-material-height-mm'].includes(id)&&entry.kind==='material'){
      const mm=Number(value);
      if(!(mm>.1&&mm<=1000))return;
      values[id==='inspector-material-width-mm'?'width':'height']=mm*d.canvas.height/d.physicalPageHeightMM;
      changed=true;
    }else if(id==='inspector-material-scale'&&entry.kind==='material'){
      const percent=Number(value),baseline=entry.value.generationBaseline||entry.value;
      if(!(percent>=10&&percent<=1000&&baseline.width>0&&baseline.height>0))return;
      values.width=baseline.width*percent/100;values.height=baseline.height*percent/100;
      changed=true;
    }else{
    const key=numeric[id];
    if(key){
      if(!['text','shape','material'].includes(entry.kind))return;
      if(['fontSize','curveHeight','letterSpacing','lineSpacing','paragraphSpacing','fixedLineHeight'].includes(key)&&entry.kind!=='text')return;
      if(['lineWidth','fillOpacity','strokeOpacity'].includes(key)&&entry.kind!=='shape')return;
      const next=key==='fixedLineHeight'&&value===''?null:Number(value);
      if(next!==null&&(!Number.isFinite(next)||
        ['width','height','fontSize','fixedLineHeight'].includes(key)&&next<=0||
        ['opacity','fillOpacity','strokeOpacity'].includes(key)&&(next<0||next>1)))return;
      if(key==='curveHeight'&&(next<-500||next>500||next&&entry.value.content?.includes('\n')))return;
      values[key]=next===null?undefined:next;
      changed=true;
    }else if(id==='inspector-text'&&entry.kind==='text'){values.content=String(value);changed=true;}
    else if(id==='inspector-font'&&entry.kind==='text'&&['serif','sans','rounded','hand'].includes(value)){
      values.style=value;values.fontName=null;changed=true;
    }else if(id==='inspector-alignment'&&entry.kind==='text'&&['left','center','right'].includes(value)){
      values.alignment=value;changed=true;
    }else if(id==='inspector-font-name'&&entry.kind==='text'&&String(value).length<=120){
      values.fontName=String(value).trim()||null;changed=true;
    }else if(id==='inspector-text-color'&&entry.kind==='text'&&color.test(value)){values.color=value;changed=true;}
    else if(['inspector-bold','inspector-italic','inspector-underline','inspector-strikethrough'].includes(id)&&entry.kind==='text'){
      values[id.slice(10)]=!!value;changed=true;
    }else if(id.startsWith('inspector-shape-option-')&&entry.kind==='shape'){
      const option=id.slice('inspector-shape-option-'.length);
      const control=advancedShapeControls(entry.value.kind).find(item=>item.key===option);
      if(!control)return;
      const next=['boolean','string'].includes(control.type)?value:Number(value);
      if(['rows','columns','count'].includes(option))Object.assign(values,shapeRepeatCountPatch(entry.value,option,next));
      else values.shapeOptions={...entry.value.shapeOptions,[option]:next};
      validateShapeOptions(entry.value.kind,values.shapeOptions);changed=true;
    }else if(id==='inspector-fill'&&entry.kind==='shape'&&(value===null||color.test(value))){values.fill=value;changed=true;}
    else if(id==='inspector-stroke'&&entry.kind==='shape'&&(value===null||color.test(value))){values.stroke=value;changed=true;}
    else if(id==='inspector-stroke-dash'&&entry.kind==='shape'&&['solid','dash','dot'].includes(value)){
      values.strokeDash=value;changed=true;
    }else if(id==='inspector-flipped'&&entry.kind==='material'){
      values.isFlippedHorizontally=!!value;changed=true;
    }else if(id==='inspector-blend-mode'&&['normal','multiply'].includes(value)){
      values.blendMode=value;changed=true;
    }else if(entry.kind==='shape'&&entry.value.vectorLayers&&id.startsWith('inspector-vector-')){
      const match=/^inspector-vector-(fill|opacity)-(\d+)$/.exec(id);values.vectorLayers=structuredClone(entry.value.vectorLayers);const layer=match&&values.vectorLayers[Number(match[2])];
      if(!layer)return;
      if(match[1]==='fill'&&color.test(value)){layer.fill=value;changed=true;}
      if(match[1]==='opacity'&&Number.isFinite(Number(value))&&Number(value)>=0&&Number(value)<=1){layer.opacity=Number(value);changed=true;}
    }
    else return;
    }
  }else if(id==='paper-color'&&color.test(value)){applyScenePagePatch(d,{paperColor:value},{policy:USER_SCENE_POLICY});changed=true;}
  else if(/^paper-color-(left|right)$/.test(id)&&d.pageMode==='spread'&&color.test(value)){
    const side=id.endsWith('left')?'left':'right';
    applyScenePagePatch(d,{paperColors:{left:paperColorFor(d,'left'),right:paperColorFor(d,'right'),[side]:value}},{policy:USER_SCENE_POLICY});changed=true;
  }
  else if(id==='paper-pattern'&&['plain','grid','lines','dots','columns'].includes(value)){applyScenePagePatch(d,{paperPattern:value},{policy:USER_SCENE_POLICY});changed=true;}
  else if(id==='paper-columns'&&typeof value==='boolean'){applyScenePagePatch(d,{paperColumns:value},{policy:USER_SCENE_POLICY});changed=true;}
  else if(id==='page-ratio'||id==='page-mode')return;
  else return;
  if(!changed)return;
  if(entry?.kind==='text'&&['inspector-font','inspector-font-name'].includes(id)){
    values.height=entry.value.height;
    values.textLayout={...entry.value.textLayout,minimumHeight:entry.value.height};
  }
  if(entry)applySceneWorldPatch(d,entry.value.id,values,{policy:USER_SCENE_POLICY,linked:'offset'});
  saveProject();if(!state.inspectorSession)render();
}
async function updateImportReviewSeries(recordIndex,next){
  const record=recordIndex===null?null:state.importRecords[recordIndex];
  if(recordIndex!==null&&!record)return null;
  const previous=record?record.seriesID??'':state.importBatchSeriesID||'';
  if(next!=='__new__'){
    if(record)record.seriesID=next;
    else state.importBatchSeriesID=next;
    return next;
  }
  const name=prompt('新建系列名称');
  if(!name?.trim())return previous;
  const now=new Date().toISOString(),group={id:uid(),title:name.trim(),
    introduction:'',createdAt:now,updatedAt:now};
  try{
    await db.put('series',group);
    state.series.push(group);
    if(record)record.seriesID=group.id;
    else state.importBatchSeriesID=group.id;
    render();return group.id;
  }catch(error){toast('系列新建失败：'+error.message);return previous;}
}
function checkpoint(){const d=current();if(!d||state.cutSession||state.inspectorSession)return;
  ensureEditorHistory(state);captureHistory(state.activeProject);checkpointEditorHistory(state,d);}
// Per-editor-draft source baselines let Scene v2 generate property-level
// patches on each committed user action without duplicating full drafts.
const sceneTrackBases=new Map();
const sceneTrackKey=p=>p?.id&&p.activeDraftID?p.id+':'+p.activeDraftID:null;
function markSceneTrackingBaseline(p){
  const key=sceneTrackKey(p),d=currentSceneDraft(p);
  if(key&&d&&!sceneTrackBases.has(key))sceneTrackBases.set(key,copySceneBaseline(d));
}
function trackEditedScene(p,at){
  const key=sceneTrackKey(p),d=currentSceneDraft(p);
  if(!key||!d)return;
  const previous=sceneTrackBases.get(key);
  if(previous&&previous.id===d.id)
    recordSceneOperation(p,previous,d,{actor:p.__cloudSessionId||state.accountId||'browser',at});
  sceneTrackBases.set(key,copySceneBaseline(d));
}
function snapshotEditedScene(reason){
  const p=state.route==='editor'?state.activeProject:null;
  if(!p||!p.sceneOperationsSinceSnapshot)return false;
  try{
    if(!makeAutoSceneSnapshot(p,{reason}))return false;
    saveSpecificProject(p);return true;
  }catch(error){console.warn('Scene 自动快照将于下次编辑补录',error?.message);return false;}
}
let saveTimer,saveChain=Promise.resolve(),savingProjects=0;
const dirtyProjects=new Map(),dirtyUsageAssets=new Map();
const saveVersions=new Map();
const projectSaveFingerprints=new Map(),projectSceneFingerprints=new Map();
function rememberProjectSaveBaseline(p){
  if(!p?.drafts?.some(d=>Array.isArray(d.layers)))return;
  projectSaveFingerprints.set(p.id,projectSemanticFingerprint(p));
  const active=workPages(p)[0]||p.drafts[0];
  projectSceneFingerprints.set(p.id,active?projectSemanticFingerprint({drafts:[active]}):null);
}
function projectHasSemanticChanges(p){
  return !projectSaveFingerprints.has(p.id)||
    projectSaveFingerprints.get(p.id)!==projectSemanticFingerprint(p);
}
async function flushSave(){
  clearTimeout(saveTimer);saveTimer=null;
  const batch=[...dirtyProjects.values()].map(p=>({snapshot:structuredClone(p),version:saveVersions.get(p.id)})),usageBatch=[...dirtyUsageAssets.values()].map(asset=>structuredClone(asset));dirtyProjects.clear();dirtyUsageAssets.clear();
  if(!batch.length&&!usageBatch.length)return saveChain;
  savingProjects+=batch.length;
  saveChain=saveChain.catch(()=>{}).then(async()=>{let failure;
    if(usageBatch.length)try{await db.transaction(['assets'],tx=>{for(const asset of usageBatch)tx.objectStore('assets').put(asset);});}catch(error){for(const asset of usageBatch)if(!dirtyUsageAssets.has(asset.id))dirtyUsageAssets.set(asset.id,asset);failure??=error;}
    for(const {snapshot,version} of batch){try{
      // A later edit or deletion supersedes this queued snapshot. In-flight
      // stages are serialized by the store before the deletion tombstone.
      if(saveVersions.get(snapshot.id)!==version)continue;
      await db.stageProject(snapshot);
    }catch(error){if(saveVersions.get(snapshot.id)===version&&!dirtyProjects.has(snapshot.id))dirtyProjects.set(snapshot.id,snapshot);failure??=error;}finally{savingProjects--;}}
    if(failure)throw failure;
  });
  try{await saveChain;if(!savingProjects&&!dirtyProjects.size&&!dirtyUsageAssets.size){syncDisplay.localPending=false;updateSyncIndicator();saveStatus(cloudEnabled?'修改已暂存 · 后台同步中':(await db.storageMode())==='server'?'已保存到服务器':'已保存到本机');}}catch(e){console.error(e);recordRuntimeIssue('handled',e,state.route,{phase:'save'});syncDisplay.error=e;updateSyncIndicator();saveStatus('暂存失败 · 修改仍在当前页面');toast('修改暂存失败，暂勿关闭页面：'+e.message);throw e;}
}
let matchingCanvasSaveTimer=null;
function scheduleMatchingCanvasSave(){
  clearTimeout(matchingCanvasSaveTimer);
  const account=state.accountId;
  matchingCanvasSaveTimer=setTimeout(()=>{
    matchingCanvasSaveTimer=null;
    if(state.accountId!==account)return;
    void matchingSession.persist().catch(error=>{
      recordRuntimeIssue('handled',error,'matching',{phase:'temporary-canvas-save'});
      toast('搭配画布暂存失败：'+error.message);
    });
  },250);
}
async function flushMatchingCanvasSave(){
  if(matchingCanvasSaveTimer){clearTimeout(matchingCanvasSaveTimer);matchingCanvasSaveTimer=null;}
  await matchingSession.persist();
}
function saveSpecificProject(p){if(!p)return false;
  if(p.matchingTemporary){
    state.matchCanvasProject=p;
    scheduleMatchingCanvasSave();
    return false;
  }
  delete p.isTemplate;
  rememberWorkLinkedPairs(p);
  const projectIndex=state.projects.findIndex(item=>item.id===p.id);
  if(projectIndex>=0&&state.projects[projectIndex]!==p)state.projects[projectIndex]=p;
  pinProjectMaterialImages(p,asset);
  const fingerprint=projectSemanticFingerprint(p);
  if(projectSaveFingerprints.get(p.id)===fingerprint)return false;
  if(cloudEnabled)p.__cloudSessionId||=crypto.randomUUID();
  // Edits invalidate the previous scene's remote snapshot. A new 720px cover
  // can be drawn locally immediately; COS receives the next uploaded version.
  const active=workPages(p)[0]||p.drafts?.[0];
  const sceneFingerprint=active?projectSemanticFingerprint({drafts:[active]}):null;
  if(active&&!p.isSnapshot&&projectSceneFingerprints.get(p.id)!==sceneFingerprint){delete active.coverImageID;delete active.coverSceneHash;}
  const now=new Date().toISOString();trackEditedScene(p,now);p.updatedAt=now;
  projectSaveFingerprints.set(p.id,fingerprint);projectSceneFingerprints.set(p.id,sceneFingerprint);
  saveVersions.set(p.id,(saveVersions.get(p.id)||0)+1);dirtyProjects.set(p.id,p);saveStatus('后台保存中…');syncDisplay.localPending=true;updateSyncIndicator();if(!saveTimer)saveTimer=setTimeout(()=>flushSave().catch(console.error),500);return true;}
let inspectorFrame=0,inspectorStepTimer=0,inspectorPendingSession=null;
function flushInspectorSnapshot(){
  if(inspectorFrame){cancelAnimationFrame(inspectorFrame);inspectorFrame=0;}
  if(inspectorStepTimer){clearTimeout(inspectorStepTimer);inspectorStepTimer=0;}
  const session=state.inspectorSession;
  if(session&&inspectorPendingSession===session)
    acceptSceneEditStep(session,session.working,state.selected);
  inspectorPendingSession=null;
}
function saveProject(){
  if(state.cutSession)return;
  if(state.inspectorSession){
    // Paint at most once a frame; one continuous slider/text gesture becomes
    // one undo snapshot after the input settles. This avoids copying a large
    // Scene on every pointer packet while keeping the canvas preview live.
    inspectorPendingSession=state.inspectorSession;
    if(!inspectorFrame)inspectorFrame=requestAnimationFrame(()=>{
      inspectorFrame=0;
      if(state.inspectorSession&&state.route==='editor'){
        state.inspectorPreviewRevision=(state.inspectorPreviewRevision||0)+1;
        render();
      }
    });
    if(inspectorStepTimer)clearTimeout(inspectorStepTimer);
    inspectorStepTimer=setTimeout(()=>flushInspectorSnapshot(),220);
    return;
  }
  if(state.activeProject?.matchingTemporary){
    state.matchCanvasProject=state.activeProject;
    reconcileMatchingMaterialPresence(current(),state.assets);
    const visible=new Set(sceneLayerEntries(current(),{hidden:true})
      .filter(entry=>entry.kind==='material')
      .map(entry=>entry.value.assetID));
    state.basket=[...visible];state.coreIDs=state.coreIDs.filter(id=>visible.has(id));
    state.matchCanvasRevision=(state.matchCanvasRevision||0)+1;
    scheduleMatchingCanvasSave();
    return;
  }
  saveSpecificProject(state.activeProject);
}
const pendingTrashStages=new Map();
async function awaitTrashStages(ids){await Promise.all(ids.map(id=>pendingTrashStages.get(id)).filter(Boolean));}
async function moveProjectsToTrash(ids,{silent=false}={}){
  const selected=new Set(ids);
  const projects=state.projects.filter(p=>selected.has(p.id));
  if(!projects.length)return 0;
  if(projects.some(p=>p.isDraft||p.isDraftNotebook))throw Error('旧草稿不能移到最近删除');
  const priorActive=state.activeProject,priorDraft=state.activeDraft;
  const entries=projects.map(item=>({id:uid(),kind:'project',item:structuredClone(item),date:new Date().toISOString()}));
  for(const project of projects){dirtyProjects.delete(project.id);saveVersions.set(project.id,(saveVersions.get(project.id)||0)+1);}
  for(const project of projects){projectSaveFingerprints.delete(project.id);projectSceneFingerprints.delete(project.id);}
  if(!dirtyProjects.size&&!dirtyUsageAssets.size){clearTimeout(saveTimer);saveTimer=null;}
  state.projects=state.projects.filter(p=>!selected.has(p.id));state.trash.push(...entries);
  if(selected.has(state.activeProject?.id)){state.activeProject=null;state.activeDraft=null;}
  if(selected.has(state.previewProjectID)){state.previewProjectID=null;route('works');}
  else render();
  const staged=(async()=>{
    // The latest scene is in each trash entry. The store serializes an
    // already-started local save before this tombstone; queued stale saves
    // are invalidated by saveVersions above. Neither path waits for upload.
    await db.transaction(['projects','trash'],tx=>{for(const project of projects)tx.objectStore('projects').delete(project.id);for(const entry of entries)tx.objectStore('trash').put(entry);});
  })();
  for(const entry of entries)pendingTrashStages.set(entry.id,staged);
  try{
    await staged;
    if(!silent)toast('已移到最近删除 · 云端后台同步中');
    return projects.length;
  }catch(error){
    const entryIDs=new Set(entries.map(entry=>entry.id));
    state.trash=state.trash.filter(entry=>!entryIDs.has(entry.id));
    for(const project of projects)if(!state.projects.some(row=>row.id===project.id)){
      state.projects.push(project);
      dirtyProjects.set(project.id,project);
    }
    state.activeProject=priorActive;state.activeDraft=priorDraft;
    if(dirtyProjects.size&&!saveTimer)saveTimer=setTimeout(()=>flushSave().catch(console.error),500);
    render();toast('删除未能安全暂存，作品已恢复：'+(error?.message||error));
    throw error;
  }finally{for(const entry of entries)if(pendingTrashStages.get(entry.id)===staged)pendingTrashStages.delete(entry.id);}
}
async function retireLegacyDrafts(){
  const account=state.accountId;
  for(const summary of [...state.projects]){
    if(!summary.isDraft&&!summary.isDraftNotebook)continue;
    if(state.accountId!==account)break;
    try{
      const complete=summary.projectDocumentPath?await db.completeProject(summary):summary;
      if(!Array.isArray(complete?.drafts))throw Error('草稿正文尚未载入');
      if(state.accountId!==account)break;
      // Drafts are deleted directly, as they have never belonged in Recently
      // Deleted. The local transaction stages a cloud tombstone; it does not
      // issue a physical blob-deletion ticket from the browser.
      dirtyProjects.delete(summary.id);
      saveVersions.set(summary.id,(saveVersions.get(summary.id)||0)+1);
      await db.transaction(['projects'],tx=>tx.objectStore('projects').delete(summary.id));
      state.projects=state.projects.filter(row=>row.id!==summary.id);
      if(state.activeProject?.id===summary.id){state.activeProject=null;state.activeDraft=null;}
    }catch(error){
      recordRuntimeIssue('handled',error,'works',{phase:'retire-legacy-draft'});
    }
  }
}
function saveAISnapshotInBackground(){}
function handle(action,id,value){
  return actionStore.dispatch({type:'app/action',payload:{action,id,value}});
}
async function runAppAction(action,id,value){try{
  if(state.route==='editor'&&state.activeProject?.matchingTemporary&&
    ['work-pages-toggle','work-page-add','work-page-add-before','work-page-delete',
      'work-display-mode'].includes(action)){
    toast('请进入手帐本使用该功能');return;
  }
  if(state.route==='editor'&&state.cutSession&&
    !/^fabric-cut-/.test(action)&&
    !['fabric-tool','fabric-fit-view','zoom-in','zoom-out',
      'undo','redo','back-works','editor-done'].includes(action)){
    toast('请先完成或放弃剪刀操作');return;
  }
  if(state.route==='editor'&&state.inspectorSession?.materialID&&
    ['fabric-tool','fabric-inspector-select','fabric-replace-material','duplicate','delete-object',
      'back-works','editor-done'].includes(action)){
    toast('请先完成或取消素材编辑');return;
  }
  if(state.route==='editor'&&state.inspectorSession&&
    !/^fabric-inspector-/.test(action)&&
    !['fabric-tool','fabric-text-property','fabric-shape-property','fabric-paint-effects',
      'fabric-remove-vector-mask','fabric-replace-material','duplicate','flip',
      'front','delete-object','fabric-fit-view','zoom-in','zoom-out','undo','redo',
      'back-works','editor-done'].includes(action)){
    toast('请先保存或放弃对象编辑');return;
  }
  if(state.route==='editor'&&(state.cutSession||state.inspectorSession)&&
    (/^fabric-history-/.test(action)||['save-snapshot','export-scene-json',
      'download-project-json','export-png','export-pdf','print','save-work',
      'fabric-paper','paper-menu'].includes(action))){
    toast(state.cutSession?'请先完成或放弃剪刀操作':'请先保存或放弃对象编辑');return;
  }
  switch(action){
  case 'backup-legacy-projects':{
    const backup=await db.exportLegacyProjectBackup();
    if(!(backup instanceof Blob)||!backup.size)throw Error('旧版作品备份为空');
    download(backup,'拾页旧版作品原始备份-'+new Date().toISOString().slice(0,10)+'.json');
    toast('旧版作品已导出；云端原件保持不变');
    break;
  }

  case 'import-work':openImportGallery('work');break;
  case 'import-snapshot':toast('画面快照功能已关闭，请使用导入手账');break;
  case 'import':openImportGallery('material');break;
  case 'match-materials':openImportGallery('match');break;
  case 'back-library':navigateBack('library');break;case 'back-works':case 'editor-done':{
    if(state.cutSession){toast('请先在剪刀面板完成或放弃本次操作');break;}
    if(state.inspectorSession){toast('请先在对象编辑窗口保存或放弃更改');break;}
    // The ink layer may have a short coalescing timer. Flush its committed
    // strokes BEFORE the explicit export/publish/exit transaction.
    view.flushInkCommit?.({renderUI:false,force:true});
    const p=state.activeProject;if(!p)throw Error('当前没有可保存的作品');
    if(p.matchingTemporary){
      view.endTextEditing?.();
      state.matchCanvasProject=p;
      state.matchView={...(state.matchView||{}),activeNodeID:state.selected||null};
      await flushMatchingCanvasSave();
      state.activeProject=null;state.activeDraft=null;state.selected=null;
      route('matching',{back:true,replaceHistory:true});
      window.dispatchEvent(new Event('shiye-matching-refresh'));
      break;
    }
    if(p.__remoteDeleted){
      state.activeProject=null;state.activeDraft=null;
      parity.workTab='all';parity.selectionMode=null;parity.selected.clear();parity.showOnlySelected=false;
      route('works',{back:true,replaceHistory:true});
      break;
    }
    const decision=editorExitDecision(p,action),publish=decision.publish;
    // Viewing/closing an existing work must be read-only unless a user
    // action changed its data. Real edits have already called saveProject().
    view.endTextEditing?.();
    if(action==='editor-done'&&!decision.discard&&projectHasSemanticChanges(p))
      makeAutoSceneSnapshot(p,{reason:'completed'});
    await flushSave();
    const returnToMatching=state.offlineEditingReturnID===p.id;
    if(decision.discard){
      // A storage update can render while deletion is in flight. Leave the
      // editor before clearing its active project, including on slow devices.
      route(returnToMatching?'matching':'works',{back:true,replaceHistory:true});
      await moveProjectsToTrash([p.id],{silent:true});
    }
    if(publish)saveAISnapshotInBackground(p);
    if(returnToMatching&&!decision.discard){
      await matchingSession.reflectProject(p);
    }
    if(returnToMatching)state.offlineEditingReturnID=null;
    parity.workTab=decision.tab;
    parity.selectionMode=null;parity.selected.clear();parity.showOnlySelected=false;
    resetCatalogPage('works');
    state.activeProject=null;state.activeDraft=null;
    if(!decision.discard)route(returnToMatching?'matching':'works',{back:true,replaceHistory:true});
    break;
  }
  case 'select-file':{
    if(value==='next-files'&&state.importMode==='material'){
      if(state.fileContinuation)await prepareMaterialFiles(state.fileContinuation,true);
      break;
    }
    if(value==='gallery'&&state.importMode==='material'){
      // Keep the native picker in the initiating tap (including iOS Safari).
      fileInput.accept=materialAccept;
      fileInput.removeAttribute('capture');
      fileInput.click();
      break;
    }
    if(value==='files'&&state.importMode==='work'){workFileInput.click();break;}
    if(value==='camera'){
      const {BrowserScanner}=await import('./react-browser-scanner.jsx');
      openOverlay(createElement(BrowserScanner,{
        maxPhotos:Math.max(0,12-state.importRecords.length),onClose:closeOverlay,
        onFinish:async(files,cameraCorners)=>{closeOverlay();return receiveImportPhotos(files,{cameraCorners});}
      }));
    }else{fileInput.accept='image/*';fileInput.removeAttribute('capture');fileInput.click();}
    break;
  }
  case 'preview-crop':if(state.editingPaperCorners)await previewCorrection();else{state.paperAdjustmentOriginalCorners=state.paperCorners?structuredClone(state.paperCorners):null;state.editingPaperCorners=true;render();}break;case 'confirm-import':{
    const highRes=createHighResCandidateResolver();
    try{await saveImportBatch({state,db,urls,render,onSaved:(records,context)=>{
      // The imported cutouts are already held by this account's local URLs.
      // Build card-sized covers from them while cloud upload continues.
      void boundedMap(records,2,async record=>{
        try{const source=urls.get(record.blobId);if(source){const blob=await fetch(source).then(r=>r.blob());
          await privateImages.primeLocal(record.blobId,blob);}}
        catch(error){console.warn('本地素材封面待重试',error?.message);}
      });
      return organizeSavedAssets(records,context);
    },resolveCandidate:async(record,candidate)=>{
      const preparing=importPreparedCandidatePromises.get(candidate);
      if(preparing)await preparing;
      return candidate.previewOnly?highRes.resolve(record,candidate):candidate;
    },resolveCorrectedPhoto:async record=>{
      if(record.correctedPhotoBlobPromise)try{return await record.correctedPhotoBlobPromise;}
      catch(error){console.warn('重试准备校正后照片',error);}
      return highRes.photo(record);
    }});}
    finally{highRes.dispose();}
    break;}
  case 'import-confirm-match':{
    if(state.importSaving)break;
    if(state.importRecords.some(record=>!['ready','empty','skipped'].includes(record.matchStatus))){
      toast('请等待匹配完成，或重试后选择跳过');break;
    }
    state.importSaving=true;state.importSaveProgress='正在保存使用记录…';render();
    await new Promise(resolve=>setTimeout(resolve,0));
    try{
    const updates=new Map(),source=state.assets.map(asset=>({...asset})),photoBlobs=[],matchRecords=[];
    let confirmedCount=0;
    for(const record of state.importRecords){
      if(!record.matchResult)continue;
      const ids=selectedMatchUses(record);
      const deductStock=true;
      if(!ids.length)continue;
      let correctedPhoto;
      try{correctedPhoto=await record.correctedPhotoBlobPromise;}
      catch(error){console.warn('重试读取校正后手账照片',error);}
      if(!correctedPhoto){
        const response=await fetch(record.correctedURL||record.url);
        if(!response.ok)throw Error('无法读取校正后的手账照片');
        correctedPhoto=await response.blob();
      }
      if(!(correctedPhoto instanceof Blob)||!correctedPhoto.size)
        throw Error('矫正后的手账照片尚未准备完整，请重试');
      const correctedPhotoBlobId=uid();
      photoBlobs.push({id:correctedPhotoBlobId,data:correctedPhoto});
      if([...state.inventoryRecords,...matchRecords].some(row=>
        row.sourceMatchJobIds?.includes(record.matchJobId)))continue;
      const outflow=createMatchedInventoryRecord(ids,record.matchJobId,
        {deductStock,correctedPhotoBlobId});
      for(const change of applyInventoryRecordMutation([{before:null,after:outflow}],source)){
        updates.set(change.id,change);
        Object.assign(source.find(asset=>asset.id===change.id),change);
      }
      matchRecords.push(outflow);
      if(deductStock)confirmedCount=outflow.lines.reduce((sum,line)=>addQuantity(sum,line.quantity),confirmedCount);
    }
    await db.transaction(['assets','blobs','meta'],tx=>{
        for(const change of updates.values())tx.objectStore('assets').put(change);
        for(const photo of photoBlobs)tx.objectStore('blobs').put(photo);
        for(const record of matchRecords)tx.objectStore('meta').put(record);
    });
    for(const change of updates.values())Object.assign(state.assets.find(asset=>asset.id===change.id),change);
    state.inventoryRecords.push(...matchRecords);
    state.importSavedCount=updates.size;state.importMatchedStockCount=confirmedCount;
    state.importStep='done';state.importSaveProgress='';render();
    }finally{state.importSaving=false;if(state.importSaveProgress){state.importSaveProgress='';render();}}
    break;
  }
  case 'import-retry-match':void startImportJournalMatch(state.importRecords[state.importIndex],{retry:true});break;
  case 'import-skip-match':skipImportJournalMatch(state.importRecords[state.importIndex]);refreshImportJournalMatch();break;
  case 'import-switch':await switchImportRecord(Number(id));break;case 'import-back':if(state.importDirect&&state.importStep==='review'){
    state.importExitPending=true;render();
  }else if(state.importStep==='review'||state.importStep==='match'){state.importStep='inspect';await switchImportRecord(state.importIndex,true);}else route(state.importReturnRoute||'library',{back:true,replaceHistory:true});break;
  case 'import-exit':if(state.importStep!=='done'&&state.importRecords.length){state.importExitPending=true;render();break;}
    // Empty and completed batches have nothing to discard.
    {const destination=state.importMode==='match'?'library':state.importReturnRoute||'library';resetImportBatch();route(destination,{back:true,replaceHistory:true});}break;
  case 'import-exit-cancel':state.importExitPending=false;render();break;
  case 'import-exit-confirm':{const destination=state.importReturnRoute||'library';resetImportBatch();route(destination,{back:true,replaceHistory:true});break;}
  case 'import-continue':if(state.importStep==='done'){const direct=state.importDirect,rest=state.fileContinuation;resetImportBatch();state.importDirect=direct;state.fileContinuation=rest;
    if(direct)state.importIntake={batch:{mode:'new',lastBatchMode:'new'},photos:{}};
    render();
    if(rest?.album){state.fileContinuation=null;await receiveAlbum(rest.album);}
    else if(rest)await handle('select-file',null,'next-files');}break;
  case 'manual-import-box':await openManualImportBox();break;case 'readjust-paper':state.showCorrectionPreview=false;state.editingPaperCorners=true;discardPaperPreview();render();break;case 'cancel-paper-adjust':cancelPaperAdjustment();break;case 'apply-paper-preview':await applyPaperPreview();break;
  case 'import-recalibrate-recognize':await recalibrateAndRecognizeImport();break;
  case 'rotate-photo':await rotateImportPhoto();break;
  case 'import-toggle-candidate':await actionStore.dispatch({type:'import/candidate/toggle',payload:{index:Number(id)}});break;
  case 'import-confirm-photo':await confirmImportPhoto();break;
  case 'review-toggle':await actionStore.dispatch({type:'import/review/toggle',payload:{record:Number(id),index:Number(value)}});break;
  case 'review-remove-photo':await removeImportRecord(Number(id));break;
  case 'review-select-all':await actionStore.dispatch({type:'import/review/select-all',payload:{record:Number(id)}});break;
  case 'review-promote':{
    const candidate=state.importRecords[Number(id)]?.selectedCandidates?.[Number(value)];
    if(candidate){candidate.journalKind='new';candidate.selected=true;render();}
    break;
  }
  case 'choose-candidate':await chooseCandidate(Number(id));break;
  case 'detail':openLibraryAsset(id);break;case 'detail-back':if(state.similarReturnStack.length){
    const previous=state.similarReturnStack.pop();
    state.detailAssetID=previous.id;state.similarReturnScrollY=previous.scrollY;state.similarReturnToken++;
    privateImages.focus(asset(state.detailAssetID)?.blobId||null);
    cancelRouteScroll();render();
    cancelRouteScroll=restoreRouteScroll(view,{top:previous.scrollY});
  }else navigateBack(state.detailOrigin==='data'?'data':'library');break;case 'detail-cover':{
    const a=asset(state.detailAssetID),allowed=a?.kind==='seal'
      ?['original','imprint']:a?.kind==='tape'?['original','stack','loop']:[];
    if(!a||!allowed.includes(value))break;
    const next={...a,coverView:value,updatedAt:new Date().toISOString()};
    await db.put('assets',next);Object.assign(a,next);render();toast('素材库封面已更新');break;
  }case 'detail-add':
    addMatchingFromLibrary(state,[state.detailAssetID]);
    void matchingSession.persist().catch(console.warn);
    updateShell({basketCount:state.basket.length});
    toast('已加入本次创作');break;case 'detail-match':addMatchingFromLibrary(state,[state.detailAssetID]);route('matching');break;case 'detail-series':{
    const seriesID=asset(state.detailAssetID)?.seriesID;
    if(!seriesID||!state.series.some(entry=>entry.id===seriesID)){toast('素材不在系列中');break;}
    state.seriesID=seriesID;route('library');break;
  }case 'detail-edit':if(!isCreativePreset(asset(state.detailAssetID)))openDetail(state.detailAssetID);break;case 'detail-process':if(!isCreativePreset(asset(state.detailAssetID)))await openMaterialProcessing(state.detailAssetID);break;case 'detail-check':if(!isCreativePreset(asset(state.detailAssetID)))await openCutoutCheck(state.detailAssetID);break;case 'detail-favorite':if(!isCreativePreset(asset(state.detailAssetID)))await actionStore.dispatch({type:'library/favorite',payload:{id:state.detailAssetID}});break;
  case 'series-add-cancel':{
    const seriesID=state.addingToSeries;
    if(!seriesID)break;
    const origin=state.seriesAddOrigin;
    if(origin)route(origin.route,{restoreSnapshot:origin,replaceHistory:true});
    else{state.addingToSeries=null;finishSelection(parity);navigateCatalog('group',seriesID,true);}
    toast('已取消添加素材');break;
  }
  case 'series-add-view-selected':{
    if(!state.addingToSeries)break;
    parity.showOnlySelected=!parity.showOnlySelected;
    if(state.route==='series'){
      state.seriesID='all';parity.libraryTab='all';route('library');
    }else window.dispatchEvent(new Event('shiye-selection-refresh'));
    break;
  }
  case 'series-add-confirm':{
    const seriesID=state.addingToSeries;
    if(!seriesID||!parity.selected.size)break;
    if(state.assets.some(entry=>parity.selected.has(entry.id)&&isCreativePreset(entry)))
      throw Error('预设素材属于公共图库，不能修改所属系列');
    const revised=state.assets.filter(entry=>parity.selected.has(entry.id))
      .map(entry=>({...entry,seriesID}));
    await db.transaction(['assets'],tx=>{for(const entry of revised)tx.objectStore('assets').put(entry);});
    for(const entry of revised)Object.assign(state.assets.find(asset=>asset.id===entry.id),entry);
    const origin=state.seriesAddOrigin;
    if(origin)route(origin.route,{restoreSnapshot:origin,replaceHistory:true});
    else{state.addingToSeries=null;finishSelection(parity);navigateCatalog('group',seriesID,true);}
    toast('素材已加入系列');break;
  }
  case 'new-series':openSeriesEditor();break;case 'series-detail':state.seriesID=id;route('library');break;
  case 'series-return':if(state.addingToSeries)route('series');else libraryBack();break;
  case 'match-library':route('library');break;case 'match-context':{const scope=matchingScope();toast(`必须 ${scope.required.length} · 优先 ${scope.preferred.length} · 可用 ${scope.available.length} · 不使用 ${scope.excluded.length}`);break;}
  case 'match-filter':await actionStore.dispatch({type:'matching/filter',payload:{value}});break;
  case 'match-skip':await actionStore.dispatch({type:'matching/exclude',payload:{id}});break;
  case 'match-allow':await actionStore.dispatch({type:'matching/include',payload:{id}});break;
  case 'match-core':await actionStore.dispatch({type:'matching/priority',payload:{id}});break;
  case 'match-generate':case 'match-export-gpt':case 'match-import-gpt':
    toast('功能开发中，敬请期待');break;
  case 'match-rebuild':await matchingSession.rebuild(id);break;
  case 'view-reference-snapshot':state.previewProjectID=id;route('projectPreview');break;
  case 'snapshot-export-rebuild':await exportOfflineCreation({snapshot:state.projects.find(p=>p.id===state.previewProjectID)});break;
  case 'basket':{
    const before=state.basket.includes(id);
    const record=asset(id);
    if(!before&&record?.kind==='seal'){
      await ensureCreationImprint(record);
      if(state.basket.includes(id)||asset(id)!==record)break;
    }
    // Publish one consistent basket + canvas snapshot after both mutations.
    await actionStore.dispatch({type:'matching/basket',payload:{id,deferRefresh:true}});
    try{
      const existingPage=matchingCanvasPage(state.matchCanvasProject);
      const page=existingPage||matchingCanvasPage(matchingCanvasProject());
      if(page){
        if(before){
          for(const entry of sceneLayerEntries(page,{hidden:true}).filter(row=>row.kind==='material'&&row.value.assetID===id))
            removeSceneNode(page,entry.value.id);
        }
        addMissingMatchingMaterials(page,state.assets,state.basket);
        reconcileMatchingMaterialPresence(page,state.assets);
        state.matchCanvasRevision=(state.matchCanvasRevision||0)+1;
      }
    }finally{
      if(state.route==='matching')updateMatchingRegions();
      else{void matchingSession.persist();render();}
    }
    break;
  }
  case 'match-canvas-ensure':{
    const project=matchingCanvasProject();
    if(await prepareMatchingImprints(matchingCanvasPage(project))&&state.matchCanvasProject===project){
      state.matchCanvasRevision=(state.matchCanvasRevision||0)+1;
      void matchingSession.persist();
    }
    window.dispatchEvent(new Event('shiye-matching-refresh'));
    break;
  }
  case 'match-canvas-changed':{
    const page=matchingCanvasPage(state.matchCanvasProject);
    if(!page)break;
    reconcileMatchingMaterialPresence(page,state.assets);
    state.matchCanvasRevision=(state.matchCanvasRevision||0)+1;
    void matchingSession.persist().catch(console.warn);
    window.dispatchEvent(new Event('shiye-matching-refresh'));
    break;
  }
  case 'match-canvas-reset-size':{
    const page=matchingCanvasPage(state.matchCanvasProject),node=page&&findSceneNode(page,id);
    if(node?.type!=='material')break;
    const size=naturalMaterialSize(page,node,asset(node.assetID));
    if(!size)throw Error('素材缺少原始尺寸');
    applySceneNodePatch(page,id,size,{policy:USER_SCENE_POLICY});
    reconcileMatchingMaterialPresence(page,state.assets);
    state.matchCanvasRevision=(state.matchCanvasRevision||0)+1;
    void matchingSession.persist().catch(console.warn);
    window.dispatchEvent(new Event('shiye-matching-refresh'));
    break;
  }
  case 'match-canvas-issue':toast(value||'画布操作失败');break;
  case 'match-canvas-remove-object':{
    const page=matchingCanvasPage(state.matchCanvasProject),node=page&&findSceneNode(page,id);
    if(!node)break;
    removeSceneNode(page,id);
    const visible=new Set(sceneLayerEntries(page,{hidden:true}).filter(entry=>
      entry.kind==='material').map(entry=>entry.value.assetID));
    state.basket=[...visible];state.coreIDs=state.coreIDs.filter(key=>visible.has(key));
    state.matchCanvasRevision=(state.matchCanvasRevision||0)+1;
    await matchingSession.persist();window.dispatchEvent(new Event('shiye-matching-refresh'));
    break;
  }
  case 'reset-match':if(!confirm('重新搭配？已有保存手帐不会被删除。'))break;await matchingSession.reset(()=>{state.matchCore=null;state.basket=[];state.coreIDs=[];state.excludedAssetIDs=[];state.matchPlacements={};state.matchCanvasProject=null;});render();break;
  case 'match-canvas-enter':await enterMatchingCanvas();break;
  case 'match-canvas-add':await openMatchingDestination();break;
  case 'create-from-basket':await openMatchingDestination();break;
  case 'new-project':{
    openOverlay(createElement(NewProjectDialog,{defaultSize:state.preferences.paperSize||'a4',
      source:image,onClose:closeOverlay,onSave:async({title,introduction,ratio,mode,coverDesign,coverFile})=>{
        const opening=++editorOpenSequence;await flushSave();if(opening!==editorOpenSequence)return;
        // A user-created notebook is a destination for pages drafted in the
        // matching notebooks, even before its first page has content.
        if(!coverFile&&!validCoverDesign(coverDesign))throw Error('请选择有效的封面');
        const coverBlob=coverFile?await prepareWorkCoverImage(coverFile):null;
        if(opening!==editorOpenSequence)return;
        const p=project(title,{mode,ratio});p.isDraft=false;p.bookPageMode=mode;
        p.introduction=introduction;
        if(coverBlob){
          const blobId=uid();await db.put('blobs',{id:blobId,data:coverBlob});
          urls.set(blobId,URL.createObjectURL(coverBlob));
          p.coverDesign={kind:'image',blobId};
        }else p.coverDesign=coverDesign;
        state.projects.push(p);state.activeProject=p;state.activeDraft=p.activeDraftID;
        resetEditorHistory(state);state.tool=state.toolHighlight='select';state.zoom=1;
        saveProject();await flushSave();route('editor');
      }}));break;
  }
  case 'work-pages-toggle':{
    if(state.cutSession||state.inspectorSession){toast('请先完成当前对象操作');break;}
    view.flushInkCommit?.({renderUI:false,force:true});view.endTextEditing?.();
    state.pageOverviewOpen=!state.pageOverviewOpen;render();break;
  }
  case 'work-display-mode':toast('手帐本的单双页规格在创建后不可更改');break;
  case 'journal-browse':{
    if(!state.activeProject||state.activeProject.matchingTemporary)break;
    view.flushInkCommit?.({renderUI:false,force:true});view.endTextEditing?.();
    state.journalReturnPage=value==='exit-editor'?null:state.activeDraft;
    state.journalPreviewMode=id==='grid'?'grid':'fan';
    state.editorEntryPreview=null;state.pageOverviewOpen=false;render();break;
  }
  case 'journal-edit':{
    if(!state.activeProject||!resolveWorkLeaf(state.activeProject,id))break;
    state.journalPreviewMode=null;state.editorEntryPreview=null;state.pageOverviewOpen=false;
    if(id!==state.activeDraft||value){
      state.tool=state.toolHighlight='select';state.selected=null;state.multiSelected=[];
      await handle(value?'work-page-add':'work-page-open',id,{animated:true});
    }else render();
    break;
  }
  case 'work-page-open':{
    const p=state.activeProject,leaf=resolveWorkLeaf(p,id);
    if(!p||!leaf)break;
    if(leaf.draftID===state.activeDraft&&
      (leaf.side==='page'||leaf.side===p.activeLeafSide)){
      state.pageOverviewOpen=false;render();break;
    }
    if(state.cutSession||state.inspectorSession){toast('请先完成当前对象操作');break;}
    view.flushInkCommit?.({renderUI:false,force:true});view.endTextEditing?.();
    const visible=workVisiblePages(p),current=visible.findIndex(page=>page.leaves.some(item=>
      item.draftID===state.activeDraft&&item.side===(p.activeLeafSide||'page')));
    state.pageFlipDirection=value?.animated?null:
      visible.findIndex(page=>page.leaves.some(item=>item.id===leaf.id))>current?'next':'previous';
    p.activeDraftID=leaf.draftID;p.activeLeafSide=leaf.side;
    state.activeDraft=leaf.draftID;state.selected=null;state.multiSelected=[];
    state.fabricInspectorOpen=false;resetEditorHistory(state);
    state.zoom=state.canvasViewports?.get(p.id+':'+leaf.draftID)?.scale||1;
    if(window.innerWidth<=700)state.pageOverviewOpen=false;
    saveProject();render();break;
  }
  case 'work-page-add':case 'work-page-add-before':case 'work-page-duplicate':{
    const p=state.activeProject;if(!p)break;
    if(state.cutSession||state.inspectorSession){toast('请先完成当前对象操作');break;}
    view.flushInkCommit?.({renderUI:false,force:true});view.endTextEditing?.();
    const overviewInsertion=state.pageOverviewOpen&&action!=='work-page-duplicate'&&id;
    const visible=workVisiblePages(p),beforeIndex=action==='work-page-add-before'?
      visible.findIndex(page=>page.id===id||page.leaves.some(leaf=>leaf.id===id)):-1;
    const preceding=beforeIndex>0?visible[beforeIndex-1]?.leaves.at(-1)?.id:null;
    const page=overviewInsertion?addWorkOverviewPage(p,id,{before:action==='work-page-add-before'}):
      addWorkPage(p,{afterID:preceding||id,duplicate:action==='work-page-duplicate'});
    if(value?.keepCurrent&&page.id===p.activeDraftID)p.activeLeafSide='page';
    if(!overviewInsertion&&action==='work-page-add-before'&&beforeIndex===0)
      moveWorkPage(p,page.id,0,{normalize:false});
    if(workDisplayMode(p)==='spread')setWorkDisplayMode(p,'spread');
    state.pageFlipDirection=value?.animated?null:action==='work-page-add-before'?'previous':'next';
    state.activeDraft=p.activeDraftID;state.selected=null;state.multiSelected=[];
    state.fabricInspectorOpen=false;resetEditorHistory(state);state.zoom=1;
    if(window.innerWidth<=700)state.pageOverviewOpen=false;
    saveProject();render();break;
  }
  case 'work-page-move':{
    const p=state.activeProject;if(!p)break;
    moveWorkVisiblePage(p,id,Number(value));state.activeDraft=p.activeDraftID;
    saveProject();render();break;
  }
  case 'work-page-move-overview':{
    const p=state.activeProject;if(!p)break;
    moveWorkOverviewGroup(p,id,Number(value));state.activeDraft=p.activeDraftID;
    saveProject();render();break;
  }
  case 'work-page-move-to-work':{
    const source=state.activeProject,selected=Array.isArray(id)?id:[],targetID=value;
    if(!source||!targetID||source.id===targetID)break;
    if(state.cutSession||state.inspectorSession){toast('请先完成当前对象操作');break;}
    view.flushInkCommit?.({renderUI:false,force:true});view.endTextEditing?.();
    await flushSave();
    const targetSummary=state.projects.find(work=>work.id===targetID);
    if(!targetSummary||!compatibleWorkPageTarget(source,targetSummary))
      throw Error('目标作品的纸张尺寸与当前作品不同');
    const target=targetSummary.projectDocumentPath?
      await db.completeProject(targetSummary):targetSummary;
    if(!target||!compatibleWorkPageTarget(source,target))
      throw Error('目标作品已变更，无法移动页面');
    const sourceNext=structuredClone(source),targetNext=structuredClone(target);
    const moved=moveWorkPagesToWork(sourceNext,targetNext,selected);
    // Stage the destination first. An interrupted save can leave a duplicate,
    // but never remove the only durable copy of a page.
    saveSpecificProject(targetNext);saveSpecificProject(sourceNext);
    state.activeProject=sourceNext;state.activeDraft=sourceNext.activeDraftID;
    state.selected=null;state.multiSelected=[];state.fabricInspectorOpen=false;
    resetEditorHistory(state);
    await flushSave();render();toast(`已将 ${moved.length} 页移到「${targetNext.title}」末尾`);break;
  }
  case 'work-page-delete':{
    const p=state.activeProject;if(!p)break;
    if(state.cutSession||state.inspectorSession){toast('请先完成当前对象操作');break;}
    if(!(state.journalPreviewMode&&value?.confirmedPage===id)&&!confirm('删除这一页？此操作无法撤销。'))break;
    view.flushInkCommit?.({renderUI:false,force:true});view.endTextEditing?.();
    state.activeDraft=removeWorkPage(p,id);state.selected=null;state.multiSelected=[];
    state.fabricInspectorOpen=false;resetEditorHistory(state);saveProject();render();break;
  }
  case 'work-page-delete-selected':{
    const p=state.activeProject,selected=[...new Set(Array.isArray(id)?id:[])]
      .filter(pageID=>!!resolveWorkLeaf(p,pageID));
    if(!selected.length||selected.length>=workLeafEntries(p).length)break;
    if(!confirm(`删除选中的 ${selected.length} 页？此操作无法撤销。`))break;
    view.flushInkCommit?.({renderUI:false,force:true});view.endTextEditing?.();
    removeWorkLeaves(p,selected);state.activeDraft=p.activeDraftID;
    state.selected=null;state.multiSelected=[];state.fabricInspectorOpen=false;
    resetEditorHistory(state);saveProject();render();break;
  }
  case 'work-page-export-selected':{
    const p=state.activeProject,selected=new Set(Array.isArray(id)?id:[]);
    const pages=workVisiblePages(p).flatMap(view=>view.leaves)
      .filter(leaf=>selected.has(leaf.id)||selected.has(leaf.draftID))
      .map(leaf=>({page:leaf.page,side:leaf.side}));
    if(!pages.length)break;
    if(value==='image')await exportPageImages(pages,`${p.title}-所选页面`);
    else if(value==='goodnotes')await exportGoodnotesPages(pages,`${p.title}-所选页面.goodnotes`);
    else if(value==='pptx')await exportPowerPointPages(pages,`${p.title}-所选页面.pptx`);
    else await exportPDFPages(pages,`${p.title}-所选页面.pdf`);
    return true;
  }
  case 'open-project':{const opening=++editorOpenSequence;let p=state.projects.find(p=>p.id===id);if(!p)break;
    // A different work's local stage must not delay the clicked cover/detail.
    // Reopening the exact work waits for its own stage so the full document
    // read cannot replace newer local edits with an older remote snapshot.
    if(dirtyProjects.has(p.id)||(state.activeProject?.id===p.id&&savingProjects))await flushSave();
    else if(dirtyProjects.size||dirtyUsageAssets.size)void flushSave().catch(()=>{});
    if(opening!==editorOpenSequence)break;
    if(p.isSnapshot){state.previewProjectID=p.id;route('projectPreview');break;}
    // The list already holds the current cloud summary. Fetching the same
    // metadata again before its document adds a network/cache round trip.
    p=state.projects.find(project=>project.id===id)||p;
    if(p.projectDocumentPath){toast('正在读取完整作品…');p=await db.completeProject(p);if(opening!==editorOpenSequence)break;if(!p)throw Error('作品完整数据尚未载入');state.projects=state.projects.map(old=>old.id===p.id?p:old);}
    const normalized=normalizeWorkPageFormat(p);
    state.pageOverviewOpen=false;
    if(normalized)saveSpecificProject(p);else rememberProjectSaveBaseline(p);
    state.journalReturnPage=null;state.journalPreviewMode='fan';
    const firstCover=value?.entryPreview&&workPageIDs(p)[0]===p.activeDraftID;
    state.editorEntryPreview=firstCover||value?.entryRect?{
      rect:value.entryRect,...(firstCover?{draftID:p.activeDraftID,src:value.entryPreview}:{})
    }:null;
    state.activeProject=p;state.activeDraft=p.activeDraftID;state.offlineEditingReturnID=null;resetEditorHistory(state);state.tool=state.toolHighlight='select';state.zoom=state.canvasViewports?.get(p.id+':'+state.activeDraft)?.scale||1;route('editor');break;}
  case 'preview-back':navigateBack('works');break;case 'preview-continue':{await handle('open-project',state.previewProjectID);break;}
  case 'snapshot-favorite':{const p=state.projects.find(x=>x.id===state.previewProjectID);if(!p?.isSnapshot)break;const next={...p,isFavorite:!p.isFavorite};await db.put('projects',next);Object.assign(p,next);
    render();break;}
  case 'shelf-order-unsaved':toast('当前浏览器无法保存书架顺序');break;
  case 'project-meta':openProjectMetadata();break;
  case 'save-snapshot':toast('画面快照功能已关闭');break;
  case 'download-snapshot':{const p=state.projects.find(x=>x.id===state.previewProjectID);if(!p?.isSnapshot)break;const id=p.snapshotDocumentBlobId||p.snapshotBlobId,blob=(await db.get('blobs',id))?.data;if(!blob)throw Error('快照文件尚未同步，稍后重试');const ext=p.snapshotFormat==='application/pdf'?'pdf':p.snapshotFormat==='image/jpeg'?'jpg':p.snapshotFormat==='image/webp'?'webp':'png';download(blob,p.title+'.'+ext);break;}
  case 'export-scene-json':{const p=state.activeProject;if(!p||p.isSnapshot)throw Error('请选择可编辑作品');download(new Blob([JSON.stringify(exportSceneDocument(p))],{type:'application/json'}),p.title+'.shiye-scene.json');break;}
   case 'download-project-json':{const source=state.projects.find(x=>x.id===id)||state.activeProject;if(!source||source.isSnapshot)throw Error('可编辑作品不存在');const p=source.projectDocumentPath?await db.completeProject(source):source;const {createNativeProjectDocument}=await import('./native-project-package.js');download(new Blob([JSON.stringify(createNativeProjectDocument(p))],{type:'application/json'}),p.title+'.shiyeproject.json');break;}
  case 'project-delete':{const p=state.projects.find(x=>x.id===state.previewProjectID);if(!p||!confirm('将这份手帐移到最近删除？'))break;await moveProjectsToTrash([p.id]);break;}
  case 'works-filter':await actionStore.dispatch({type:'works/filter',payload:{value}});break;
  case 'fabric-tool':{
    if(state.inspectorSession&&value!==state.tool){
      if(sceneEditSessionChanged(state.inspectorSession)){
        toast('请先在对象编辑窗口保存或放弃更改');break;
      }
      state.inspectorSession=null;state.fabricInspectorOpen=false;
    }
    if(state.cutSession&&value!=='scissors'){
      if(sceneEditSessionChanged(state.cutSession)){
        toast('请先在剪刀面板完成或放弃本次操作');break;
      }
      state.cutSession=null;
    }
    const leavingLasso=state.tool==='lasso'&&value!=='lasso';
    const enteringLasso=state.tool!=='lasso'&&value==='lasso';
    if(state.tool==='scissors'&&value!=='scissors'){
      state.cutSettings={...state.cutSettings,targetIDs:[]};
    }
    if(state.tool!==value)state.cutPreview=null;
    if(value!=='tape'){state.tapeAssetID=null;state.tapeEditID=null;}
    else if(state.tool!=='tape')state.tapeAssetID=null;
    state.tool=value;
    if(enteringLasso||leavingLasso||!['select','lasso','scissors'].includes(value)){
      state.selected=null;state.multiSelected=[];state.fabricSelectionBounds=null;
    }
    state.fabricInspectorOpen=false;
    render();break;
  }
  case 'fabric-cut-open':{
    if(state.inspectorSession){toast('请先保存或放弃对象编辑');break;}
    const d=current();if(!d)break;
    const ids=[...new Set(state.multiSelected?.length?state.multiSelected:state.selected?[state.selected]:[])];
    if(!ids.length){toast('请先选择对象');break;}
    if(!state.cutSession)state.cutSession=beginSceneEditSession(d,{
      projectID:state.activeProject.id,
      saveRevision:saveVersions.get(state.activeProject.id)||0,
      selectedID:state.selected});
    state.selected=ids[0];
    state.multiSelected=[ids[0]];
    state.tool=state.toolHighlight='scissors';
    state.fabricInspectorOpen=false;
    state.cutPreview=null;
    state.cutSettings={operation:'split',scope:'object',inset:.18};
    render();break;
  }
  case 'fabric-cut-select':{
    const entry=sceneLayerEntries(current()).find(e=>(e.kind==='material'||e.kind==='text'&&e.value.vectorMask)&&e.value.id===id);
    if(entry&&![entry.value,...entry.parents].some(n=>n.locked||n.isLocked)){
      state.selected=id;state.multiSelected=[id];render();
    }
    break;
  }
  case 'fabric-cut-restore-text':{
    const d=current(),session=state.cutSession;
    if(!d||!state.selected)break;
    const result=restoreCutText(d,state.selected);
    validateUserSceneEdit(current(),result.draft,state.assets);
    if(session)acceptSceneEditStep(session,result.draft,result.nodeID);
    else{checkpoint();d.layers=result.draft.layers;saveProject();}
    state.selected=result.nodeID;state.multiSelected=[result.nodeID];state.cutPreview=null;
    render();break;
  }
  case 'fabric-cut-restore':{
    const session=state.cutSession;if(!session)break;
    try{
      const result=restoreCutMaterial(current(),state.selected);
      validateUserSceneEdit(current(),result.draft,state.assets);
      acceptSceneEditStep(session,result.draft,result.nodeID);
      state.selected=result.nodeID;state.multiSelected=[result.nodeID];state.cutPreview=null;render();
    }catch(error){toast(error.message);}
    break;
  }
  case 'fabric-cut-setting':{
    const previous=state.cutPreview;
    if(!['operation','inset','insetY','offsetX','offsetY','lineAngle','lineX','lineY'].includes(id))break;
    state.cutSettings={...state.cutSettings,[id]:value};
    if(previous&&(id==='operation'||previous.spec.preset))
      void handle('fabric-cut-preview',previous.spec.preset||previous.spec.points,previous.spec.pathType);
    else render();break;
  }
  case 'fabric-cut-preview':{
    const d=current();if(!d)break;
    const settings={operation:'split',scope:'object',inset:.18,insetY:.18,independent:true,...state.cutSettings};
    const spec={...settings,scope:'object',selectedID:state.selected,
      points:Array.isArray(id)?id:[],preset:typeof id==='string'?id:null};
    spec.pathType=Array.isArray(id)&&value==='loop'?'loop':'line';
    try{
      const {assets:cutAssets,shapeOutlines,imageSizes}=cutGeometryOnCanvas(d);
      spec.shapeOutlines=shapeOutlines;
      spec.imageSizes=imageSizes;
      const plan=planSceneCut(d,{...spec,previewOnly:true},cutAssets);
      const keepKeys=plan.pieces.filter(piece=>piece.area===
        Math.max(...plan.pieces.filter(other=>other.sourceID===piece.sourceID).map(other=>other.area)))
        .map(piece=>piece.key);
      state.cutPreview={spec,pieces:plan.pieces,keepKeys,
        sceneRevision:(saveVersions.get(state.activeProject.id)||0),
        sessionRevision:state.cutSession?.revision||0,draftID:d.id};
      render();
    }catch(error){
      if(spec.preset){
        state.cutPreview={spec,pieces:[],keepKeys:[],error:error.message||'请调整位置或大小后重试'};
        render();break;
      }
      state.cutPreview=null;
      render();
      toast(spec.points.length&&error.message?.includes('切线没有')?'未能分出区域，请重新画线或圈选':error.message||'无法预览剪切');
    }
    break;
  }
  case 'fabric-cut-keep':{
    if(!state.cutPreview)break;
    const keys=new Set(state.cutPreview.keepKeys);
    if(keys.has(id))keys.delete(id);else keys.add(id);
    state.cutPreview={...state.cutPreview,error:null,keepKeys:[...keys]};render();break;
  }
  case 'fabric-cut-cancel':state.cutPreview=null;render();break;
  case 'fabric-cut-step':{
    const session=state.cutSession;if(!session)break;
    if(state.cutPreview){state.cutPreview=null;render();break;}
    const selected=stepSceneEditSession(session,id);
    if(selected===null)break;
    state.selected=selected;state.multiSelected=selected?[selected]:[];
    render();break;
  }
  case 'fabric-cut-discard':{
    const session=state.cutSession;if(!session)break;
    const selected=session.steps[0].selectedID;
    state.cutSession=null;state.cutPreview=null;
    state.selected=selected;state.multiSelected=selected?[selected]:[];
    state.tool=state.toolHighlight='select';render();break;
  }
  case 'fabric-cut-finish':{
    const session=state.cutSession;if(!session)break;
    if(state.cutPreview){toast('请先应用或取消当前预览');break;}
    const saved=state.activeProject?.drafts?.find(d=>d.id===session.draftID);
    if(!saved||session.projectID!==state.activeProject.id||
      session.saveRevision!==(saveVersions.get(state.activeProject.id)||0)){
      toast('作品已在其他地方变化；本次剪刀操作尚未保存，请先检查');break;
    }
    if(sceneEditSessionChanged(session)){
      validateUserSceneEdit(saved,session.working,state.assets);
      state.cutSession=null;
      try{checkpoint();commitSceneEditSession(saved,session,state.assets,{policy:USER_SCENE_POLICY});}
      catch(error){state.cutSession=session;throw error;}
      saveProject();
    }else state.cutSession=null;
    state.cutPreview=null;state.tool=state.toolHighlight='select';
    render();break;
  }
  case 'fabric-cut-reset-mask':{
    const session=state.cutSession,d=current();if(!session||!d||!state.selected)break;
    try{
      const trial=restoreSceneMasks(d,state.selected,{last:id==='last'});
      validateUserSceneEdit(d,trial,state.assets);
      acceptSceneEditStep(session,trial,state.selected);
      state.cutPreview=null;render();
    }catch(error){toast(error.message||'无法恢复蒙版');}
    break;
  }
  case 'fabric-cut-confirm':{
    const d=current(),preview=state.cutPreview,session=state.cutSession;
    if(!d||!preview||!session)break;
    if(preview.draftID!==d.id||preview.sceneRevision!==(saveVersions.get(state.activeProject.id)||0)){
      state.cutPreview=null;toast('画面已变化，请重新预览剪切');render();break;
    }
    if(preview.sessionRevision!==session.revision){
      state.cutPreview=null;toast('剪刀步骤已变化，请重新预览');render();break;
    }
    if(!preview.keepKeys.length){toast('请至少保留一片在画布上');break;}
    try{
      const plan=planSceneCut(d,{...preview.spec,keepKeys:preview.keepKeys},state.assets);
      validateUserSceneEdit(d,plan.draft,state.assets);
      const selected=plan.selectionID||plan.pieces.find(piece=>!piece.parked)?.nodeID||plan.affected[0]||null;
      acceptSceneEditStep(session,plan.draft,selected);
      state.cutPreview=null;
      state.selected=selected;
      state.multiSelected=state.selected?[state.selected]:[];
      render();
    }catch(error){console.error('剪切应用失败',error);
      state.cutPreview={...preview,error:error.message||'无法完成剪切'};render();
      recordRuntimeIssue('handled',error,state.route,{phase:'canvas-cut-confirm'});
      toast(error.message||'无法完成剪切');}
    break;
  }
  case 'fabric-cut-rejoin':{
    const d=current(),session=state.cutSession,ids=Array.isArray(id)?id:[state.selected,id].filter(Boolean);
    if(!session||ids.length<2)break;
    try{
      const plan=rejoinMaterialPieces(d,ids,state.assets);
      validateUserSceneEdit(d,plan.draft,state.assets);
      acceptSceneEditStep(session,plan.draft,plan.nodeID);
      state.selected=plan.nodeID;state.multiSelected=[plan.nodeID];state.cutPreview=null;render();
    }catch(error){toast(error.message||'裁片无法拼回');}
    break;
  }
  case 'fabric-tool-slot':{
    const {mode,kind,index,value:slotValue}=id||{};
    if(!['pen','highlighter','eraser'].includes(mode)||!['width','color'].includes(kind)||
      !Number.isInteger(index)||index<0||index>2||mode==='eraser'&&kind==='color')break;
    state.canvasTools||={...defaultTools};
    const prefix='fabric'+mode[0].toUpperCase()+mode.slice(1);
    const key=prefix+(kind==='width'?'WidthsMM':'Colors');
    const active=prefix+(kind==='width'?'WidthSlot':'ColorSlot');
    const defaults=kind==='width'?mode==='pen'?[.3,.5,1]:mode==='highlighter'?[1,2,4]:[2,4,8]:
      mode==='pen'?['#171717','#2b5245','#167ad9']:['#fb8795','#f5cf45','#57bd4b'];
    const values=[...(state.canvasTools[key]||defaults)];
    if(slotValue!==undefined){
      if(kind==='color'){
        if(!/^#[0-9a-f]{6}$/i.test(slotValue))break;
        values[index]=slotValue;
      }else{
        const numeric=Number(slotValue);
        if(!Number.isFinite(numeric))break;
        values[index]=Math.max(mode==='pen'?.2:mode==='highlighter'?.5:1,
          Math.min(mode==='pen'?3:mode==='highlighter'?8:12,numeric));
      }
    }
    state.canvasTools[key]=values;
    state.canvasTools[active]=index;
    if(kind==='width')state.canvasTools[mode==='pen'?'fabricPenWidthMM':mode==='highlighter'?'fabricMarkerWidthMM':'fabricEraserWidthMM']=values[index];
    else state.canvasTools[mode==='pen'?'penColor':'fabricMarkerColor']=values[index];
    try{localStorage.setItem('shiye-canvas-tools-v1',JSON.stringify(state.canvasTools));}catch{}
    render();break;
  }
  case 'fabric-inspector-open':{
    const d=current();
    if(!d||!state.selected||state.cutSession||state.inspectorSession)break;
    state.inspectorSession=beginSceneEditSession(d,{
      projectID:state.activeProject.id,
      saveRevision:saveVersions.get(state.activeProject.id)||0,
      selectedID:state.selected});
    if(findSceneNode(d,state.selected)?.type==='material')state.inspectorSession.materialID=state.selected;
    state.fabricInspectorOpen=true;render();break;
  }
  case 'fabric-inspector-select':{
    if(!state.inspectorSession||!findSceneNode(current(),id))break;
    flushInspectorSnapshot();state.selected=id;state.multiSelected=[id];render();break;
  }
  case 'fabric-inspector-order':{
    const d=current(),entry=inspectorSelection(d,state.selected);
    if(!state.inspectorSession||entry?.kind!=='material')break;
    const parent=entry.parents?.at(-1);
    const siblings=[...(parent?.children||d.layers)].sort((a,b)=>(a.zIndex||0)-(b.zIndex||0));
    const from=siblings.findIndex(n=>n.id===entry.value.id),last=siblings.length-1;
    const to=[last,from+1,from-1,0][id];
    if(from<0||to<0||to>last||from===to)break;
    siblings.splice(from,1);
    moveEditableScene(d,entry.value.id,{parentID:parent?.id||null,beforeID:siblings[to]?.id||null},{policy:USER_SCENE_POLICY});
    saveProject();break;
  }
  case 'fabric-inspector-weave':{
    const page=current();if(!page||!state.inspectorSession||!state.selected)break;
    checkpoint();applySceneWeave(page,state.selected,id,{policy:USER_SCENE_POLICY});saveProject();break;
  }
  case 'fabric-inspector-mask':{
    const page=current();if(!page||!state.inspectorSession||!state.selected)break;
    checkpoint();applyInspectorMask(page,state.selected,id,state.assets);saveProject();break;
  }
  case 'fabric-inspector-vector-style':{
    const page=current();if(!page||!state.inspectorSession||!state.selected)break;
    checkpoint();applyInspectorVectorStyle(page,state.selected,id);saveProject();break;
  }
  case 'fabric-inspector-vector':{
    const page=current();if(!page||!state.inspectorSession||!state.selected)break;
    checkpoint();applyInspectorVectorGeometry(page,state.selected,id);saveProject();break;
  }
  case 'fabric-inspector-lettering':{
    const page=current();if(!page||!state.inspectorSession||!state.selected)break;
    checkpoint();reflowEditorLettering(page,state.selected,id);saveProject();break;
  }
  case 'fabric-add-lettering':{
    const page=current();if(!page)break;
    checkpoint();const node=createEditorLettering(page,uid(),id);
    state.selected=node.id;state.multiSelected=[node.id];state.tool='select';
    saveProject();render();break;
  }
  case 'fabric-inspector-layout':{
    const page=current();if(!page||!state.inspectorSession||!state.selected)break;
    checkpoint();applyInspectorLayout(page,state.selected,id);saveProject();break;
  }
  case 'fabric-inspector-save':{
    const session=state.inspectorSession;if(!session)break;
    flushInspectorSnapshot();
    const saved=state.activeProject?.drafts?.find(d=>d.id===session.draftID);
    if(!saved||session.projectID!==state.activeProject.id||
      session.saveRevision!==(saveVersions.get(state.activeProject.id)||0)){
      toast('作品已在其他地方变化；对象修改尚未保存，请先检查');break;
    }
    if(sceneEditSessionChanged(session)){
      validateUserSceneEdit(saved,session.working,state.assets);
      state.inspectorSession=null;
      try{checkpoint();commitSceneEditSession(saved,session,state.assets,{policy:USER_SCENE_POLICY});}
      catch(error){state.inspectorSession=session;throw error;}
      saveProject();
    }else state.inspectorSession=null;
    state.fabricInspectorOpen=false;render();toast('对象修改已保存');break;
  }
  case 'fabric-inspector-close':case 'fabric-inspector-discard':{
    if(inspectorFrame){cancelAnimationFrame(inspectorFrame);inspectorFrame=0;}
    if(inspectorStepTimer){clearTimeout(inspectorStepTimer);inspectorStepTimer=0;}
    inspectorPendingSession=null;
    const selected=state.inspectorSession?.steps[0].selectedID||state.selected;
    state.inspectorSession=null;state.fabricInspectorOpen=false;
    state.selected=selected;state.multiSelected=selected?[selected]:[];
    render();break;
  }
  case 'fabric-remove-vector-mask':editSelected((e,d)=>{if(e?.value?.vectorMask){
    applySceneNodePatch(d,e.value.id,{vectorMask:undefined,vectorMaskHistory:undefined},{policy:USER_SCENE_POLICY});
  }});break;
  case 'fabric-fit-view':{
    state.zoom=1;state.fabricFitRevision=(state.fabricFitRevision||0)+1;
    state.canvasViewports?.set(state.activeProject.id+':'+current().id,{scale:1,x:0,y:0});
    render();break;
  }
  case 'fabric-paint-effects':{
    const d=current(),entry=inspectorSelection(d,state.selected),style=id;
    if(!style||typeof style!=='object'||Object.keys(style).some(key=>!['outline','gradient','shadow'].includes(key)))throw Error('绘制效果参数无效');
    const type=['text','shape','ink'].includes(entry?.kind)?entry.kind:'text',values=styleFor(type,style,d,entry?.value||state.textDefaults||{});
    if(entry&&['text','shape','ink'].includes(entry.kind)){assertSceneEditable(d,entry.value.id);checkpoint();applySceneNodePatch(d,entry.value.id,values,{policy:USER_SCENE_POLICY});saveProject();}
    else state.textDefaults={style:'hand',fontSize:40,color:'#30463d',alignment:'left',...state.textDefaults,...values};
    render();break;
  }
  case 'fabric-text-property':{
    const allowed=['style','fontName','fontSize','color','alignment','bold','italic','underline','strikethrough'];
    if(!allowed.includes(id))break;
    let next=value;
    if(id==='style'&&!['serif','sans','rounded','hand'].includes(next))break;
    if(id==='fontName'&&(typeof next!=='string'||next.length>120))break;
    if(id==='alignment'&&!['left','center','right'].includes(next))break;
    if(id==='color'&&!/^#[0-9a-f]{6}$/i.test(next))break;
    if(id==='fontSize'){next=Number(next);if(!Number.isFinite(next))break;next=Math.max(5,Math.min(400,next));}
    if(['bold','italic','underline','strikethrough'].includes(id))next=!!next;
    const entry=editorEntry(current()).find(item=>item.value.id===state.selected);
    if(entry?.kind==='text'){
      if(entry.value.vectorMask)break;
      if(entry.value[id]===next)break;
      assertSceneEditable(current(),entry.value.id);
      const fontFrame=['fontName','style'].includes(id)?{
        height:entry.value.height,
        textLayout:{...entry.value.textLayout,minimumHeight:entry.value.height}
      }:{};
      checkpoint();applySceneNodePatch(current(),entry.value.id,{[id]:next,...(id==='style'?{fontName:null}:{}),...fontFrame},{policy:USER_SCENE_POLICY});
      saveProject();
    }else{
      state.textDefaults={style:'hand',fontSize:40,color:'#30463d',alignment:'left',...state.textDefaults,[id]:next};
      if(id==='style')state.textDefaults.fontName=null;
    }
    render();break;
  }
  case 'fabric-shape-property':{
    const entry=editorEntry(current()).find(item=>item.value.id===state.selected);
    if(entry?.kind!=='shape'||!['fill','stroke','lineWidth','opacity'].includes(id))break;
    let next=value;
    if(['fill','stroke'].includes(id)&&!/^#[0-9a-f]{6}$/i.test(next))break;
    if(['lineWidth','opacity'].includes(id)){
      next=Number(next);if(!Number.isFinite(next))break;
      next=id==='lineWidth'?Math.max(0,Math.min(30,next)):Math.max(0,Math.min(1,next));
    }
    if(entry.value[id]===next)break;
    assertSceneEditable(current(),entry.value.id);
    checkpoint();applySceneNodePatch(current(),entry.value.id,{[id]:next},{policy:USER_SCENE_POLICY});saveProject();render();break;
  }
  case 'fabric-tool-setting':{
    state.canvasTools||={...defaultTools};
    if(id==='penColor'||id==='fabricMarkerColor'){
      if(!/^#[0-9a-f]{6}$/i.test(value))break;
      state.canvasTools[id]=value;
    }else if(['fabricPenWidthMM','fabricEraserWidthMM','fabricMarkerWidthMM'].includes(id))
      state.canvasTools[id]=Math.max(id==='fabricPenWidthMM'?.2:id==='fabricMarkerWidthMM'?.5:1,
        Math.min(id==='fabricPenWidthMM'?3:id==='fabricMarkerWidthMM'?8:12,Number(value)||1));
    else if(id==='fabricMarkerStraight')state.canvasTools[id]=!!value;
    else if(id==='fabricPenStyle'&&['pressure','ballpoint','brush'].includes(value))state.canvasTools[id]=value;
    else if(id==='fabricEraserScope'&&['all','pen','marker'].includes(value))state.canvasTools[id]=value;
    else if(id==='fabricEraserStyle'&&['fine','standard','brush'].includes(value))state.canvasTools[id]=value;
    else break;
    try{localStorage.setItem('shiye-canvas-tools-v1',JSON.stringify(state.canvasTools));}catch{}
    render();break;
  }
  case 'fabric-selection-mode':state.selectionMode=id==='intersect'?'intersect':'contain';render();break;
  case 'fabric-selection-filter':{
    if(!['material','shape','text','ink','lockInk'].includes(id))break;
    state.selectionFilter={material:true,shape:true,text:true,ink:true,lockInk:false,...state.selectionFilter,[id]:!!value,...(id==='ink'?{lockInk:!value}:{})};
    render();break;
  }
  case 'duplicate':
  case 'fabric-lasso-copy':{
    const d=current(),ids=action==='duplicate'?[state.selected].filter(Boolean):state.multiSelected||[];if(!d||!ids.length)break;
    ids.forEach(key=>assertSceneEditable(d,key));
    const context=visualCopyContext(d,ids);
    checkpoint();const copies=copySceneLasso(d,ids,uid,action==='duplicate'?
      {...context,offset:{x:25,y:25}}:context);
    state.tool='select';
    state.selected=copies.length===1?copies[0]:null;state.multiSelected=copies;
    state.fabricSelectionBounds=sceneLassoBounds(d,copies);
    saveProject();render();break;
  }
  case 'fabric-lasso-delete':{
    const d=current(),ids=state.multiSelected||[];if(!d||!ids.length)break;
    ids.forEach(key=>assertSceneEditable(d,key));
    checkpoint();deleteSceneLasso(d,ids,{policy:USER_SCENE_POLICY});state.selected=null;state.multiSelected=[];
    saveProject();render();break;
  }
  case 'fabric-lasso-merge':{
    const d=current(),ids=state.multiSelected||[];if(!d||ids.length<2)break;
    ids.forEach(key=>assertSceneEditable(d,key));
    checkpoint();const groupID=mergeSceneLasso(d,ids,{id:'group-'+uid()},{policy:USER_SCENE_POLICY});
    state.tool='select';state.selected=groupID;state.multiSelected=[groupID];
    state.fabricSelectionBounds=sceneLassoBounds(d,sceneLayerEntries(d,{hidden:true})
      .filter(entry=>entry.parents.some(parent=>parent.id===groupID)).map(entry=>entry.value.id));
    saveProject();render();break;
  }
  case 'fabric-selection-toggle-group':{
    const d=current(),ids=[...new Set(state.multiSelected||[])];if(!d||!ids.length)break;
    const groupID=selectionGroupID(d,ids);
    if(groupID){
      assertSceneEditable(d,groupID);
      const group=findSceneNode(d,groupID),children=[...(group.children||[])].map(child=>child.id);
      checkpoint();ungroupEditableScene(d,groupID,{policy:USER_SCENE_POLICY});state.tool='select';
      state.selected=children.length===1?children[0]:null;state.multiSelected=children;
      state.fabricSelectionBounds=sceneLassoBounds(d,sceneLayerEntries(d,{hidden:true})
        .filter(entry=>children.includes(entry.value.id)||
          entry.parents.some(parent=>children.includes(parent.id))).map(entry=>entry.value.id));
    }else{
      if(ids.length<2)break;
      ids.forEach(key=>assertSceneEditable(d,key));
      checkpoint();const next=ids.some(key=>findSceneNode(d,key)?.type==='group')?
        groupEditableScene(d,ids,{id:'group-'+uid(),name:'手帐组合'},{policy:USER_SCENE_POLICY}):
        mergeSceneLasso(d,ids,{id:'group-'+uid()},{policy:USER_SCENE_POLICY});
      state.tool='select';state.selected=next;state.multiSelected=[next];
      state.fabricSelectionBounds=sceneLassoBounds(d,sceneLayerEntries(d,{hidden:true})
        .filter(entry=>entry.parents.some(parent=>parent.id===next)).map(entry=>entry.value.id));
    }
    saveProject();render();break;
  }
  case 'fabric-group-copy':{
    const d=current(),groupID=state.selected;if(!d||findSceneNode(d,groupID)?.type!=='group')break;
    const context=visualCopyContext(d,[groupID]);
    const trial=attachSceneV2(structuredClone(d));
    duplicateSceneGroup(trial,groupID,()=>uid(),context);
    validateUserSceneEdit(d,trial,state.assets);
    checkpoint();const next=duplicateSceneGroup(d,groupID,uid,context);
    state.selected=next;state.multiSelected=[next];
    state.fabricSelectionBounds=sceneLassoBounds(d,sceneLayerEntries(d,{hidden:true})
      .filter(entry=>entry.parents.some(parent=>parent.id===next)).map(entry=>entry.value.id));
    saveProject();render();break;
  }
  case 'fabric-group-delete':{
    const d=current(),groupID=state.selected;if(!d||findSceneNode(d,groupID)?.type!=='group')break;
    assertSceneEditable(d,groupID);checkpoint();deleteSceneGroup(d,groupID,{policy:USER_SCENE_POLICY});
    state.selected=null;state.multiSelected=[];state.fabricSelectionBounds=null;
    saveProject();render();break;
  }
  case 'fabric-arrange-selection':{
    const d=current(),ids=[...new Set(state.multiSelected||[])];
    if(!d||ids.length<2)break;
    const candidate=attachSceneV2(structuredClone(d));
    if(!arrangeSceneSelection(candidate,ids,id,{policy:USER_SCENE_POLICY}))break;
    checkpoint();arrangeSceneSelection(d,ids,id,{policy:USER_SCENE_POLICY});
    const selected=new Set(ids),leaves=sceneLayerEntries(d,{hidden:true}).filter(entry=>
      selected.has(entry.value.id)||entry.parents.some(parent=>selected.has(parent.id)))
      .map(entry=>entry.value.id);
    state.fabricSelectionBounds=sceneLassoBounds(d,leaves);
    saveProject();render();break;
  }
  case 'fabric-layer-select':{
    const d=current(),node=findSceneNode(d,id?.id);if(!node)break;
    const ids=id.add?new Set([...(state.multiSelected||[]),state.selected].filter(Boolean)):new Set();
    if(id.add&&ids.has(node.id))ids.delete(node.id);else ids.add(node.id);
    state.multiSelected=[...ids];state.selected=ids.size===1?[...ids][0]:null;
    const selected=new Set(ids);
    const leaves=sceneLayerEntries(d,{hidden:true}).filter(entry=>selected.has(entry.value.id)||
      entry.parents.some(parent=>selected.has(parent.id))).map(entry=>entry.value.id);
    state.fabricSelectionBounds=leaves.length?sceneLassoBounds(d,leaves):null;
    state.fabricInspectorOpen=false;
    if(!id.add)state.tool='select';
    render();break;
  }
  case 'fabric-layer-operation':{
    const d=current(),node=findSceneNode(d,id?.id);if(!d||!node)break;
    const operation=id.operation;
    if(!['lock','visibility','up','down','move'].includes(operation))break;
    if((node.locked||node.isLocked)&&operation!=='lock')break;
    if(operation==='move'&&!findSceneNode(d,id.targetID))break;
    if(operation==='visibility')assertSceneEditable(d,node.id);
    checkpoint();
    if(operation==='lock'){const locked=!(node.locked||node.isLocked);applySceneNodePatch(d,node.id,{locked,isLocked:locked},{policy:USER_SCENE_POLICY});}
    else if(operation==='visibility'){
      const hidden=!!(node.hidden||node.isHidden||node.isParked);
      applySceneNodePatch(d,node.id,hidden?{isParked:false,hidden:false,isHidden:false}:node.type==='material'?{isParked:true}:{hidden:true},{policy:USER_SCENE_POLICY});
      if(!hidden&&state.selected===node.id){state.selected=null;state.multiSelected=[];}
    }else{
      const findParent=(nodes,target,parent=null)=>{
        for(const entry of nodes){if(entry.id===target)return parent;
          if(entry.type==='group'){
            const found=findParent(entry.children||[],target,entry);
            if(found!==undefined)return found;
          }}return undefined;
      };
      const parent=findParent(d.layers,node.id),siblings=parent?.children||d.layers;
      if(operation==='move'){
        const target=findSceneNode(d,id.targetID);
        const targetParent=id.relation==='inside'&&target.type==='group'?target:findParent(d.layers,target.id);
        const targetSiblings=targetParent?.children||d.layers;
        const withoutSource=targetSiblings.filter(entry=>entry.id!==node.id);
        const position=withoutSource.findIndex(entry=>entry.id===target.id);
        moveEditableScene(d,node.id,{parentID:targetParent?.id||null,
          beforeID:id.relation==='inside'?null:id.relation==='after'?target.id:withoutSource[position+1]?.id||null},{policy:USER_SCENE_POLICY});
      }else{
        const sorted=[...siblings].sort((a,b)=>(a.zIndex??0)-(b.zIndex??0));
        const index=sorted.findIndex(entry=>entry.id===node.id),target=index+(operation==='up'?1:-1);
        if(target>=0&&target<sorted.length){
          const without=sorted.filter(entry=>entry.id!==node.id),neighbor=sorted[target];
          const beforeID=operation==='up'?without[without.findIndex(entry=>entry.id===neighbor.id)+1]?.id||null:neighbor.id;
          moveEditableScene(d,node.id,{parentID:parent?.id||null,beforeID},{policy:USER_SCENE_POLICY});
        }
      }
    }
    saveProject();render();break;
  }
  case 'fabric-clear-selection':state.selected=null;state.multiSelected=[];
    state.fabricSelectionBounds=null;state.fabricInspectorOpen=false;render();break;
  case 'fabric-group-selection':{
    const d=current(),ids=[...new Set(state.multiSelected||[])];
    if(!d||ids.length<2)break;
    checkpoint();
    const groupID=groupEditableScene(d,ids,{id:'group-'+uid(),name:'手帐组合'},{policy:USER_SCENE_POLICY});
    state.selected=groupID;state.multiSelected=[groupID];
    saveProject();render();break;
  }
  case 'fabric-ungroup-selection':{
    const d=current(),target=state.selected||state.multiSelected?.[0];
    const entry=sceneLayerEntries(d,{hidden:true,ink:true}).find(item=>item.value.id===target);
    const groupID=findSceneNode(d,target)?.type==='group'?target:entry?.parents?.at(-1)?.id;
    if(!groupID)break;
    assertSceneEditable(d,groupID);
    checkpoint();ungroupEditableScene(d,groupID,{policy:USER_SCENE_POLICY});
    state.selected=null;state.multiSelected=[];saveProject();render();break;
  }
  case 'fabric-history-restore-draft':{
    const p=state.activeProject,entry=p?.drafts.find(d=>d.id===id);
    if(!entry||!confirm(`是否回到「${historyTitle(entry,p.drafts.indexOf(entry))}」？当前修改可通过撤销恢复。`))break;
    const previousPageID=p.activeDraftID;
    if(state.activeDraft===id)checkpoint();else resetEditorHistory(state);
    restoreHistoryDraft(p,id);state.activeDraft=id;state.selected=null;state.multiSelected=[];
    if(Array.isArray(p.pageDraftIDs)&&!p.pageDraftIDs.includes(id))
      p.pageDraftIDs=p.pageDraftIDs.map(pageID=>pageID===previousPageID?id:pageID);
    state.fabricInspectorOpen=false;saveProject();render();break;
  }
  case 'fabric-history-rename-draft':{
    const p=state.activeProject,entry=p?.drafts.find(d=>d.id===id);if(!entry)break;
    const name=prompt('历史记录名称',historyTitle(entry,p.drafts.indexOf(entry)));
    if(name===null)break;renameHistory(entry,name);saveProject();render();break;
  }
  case 'fabric-history-delete-draft':{
    const p=state.activeProject,entry=p?.drafts.find(d=>d.id===id);if(!entry)break;
    if(workPageIDs(p).includes(id)){toast('请在页面总览中管理或删除页面');break;}
    if(!confirm(`删除历史记录「${historyTitle(entry,p.drafts.indexOf(entry))}」？`))break;
    deleteDraft(p,id);state.activeDraft=p.activeDraftID;state.selected=null;state.multiSelected=[];
    resetEditorHistory(state);saveProject();render();break;
  }
  case 'fabric-history-restore-auto':{
    const p=state.activeProject;if(!p||!confirm('恢复自动快照会替换当前编辑画面，是否继续？'))break;
    makeAutoSceneSnapshot(p,{reason:'before-restore',force:true});
    const restored=restoreAutoSceneSnapshot(p,id);p.drafts=restored.drafts;
    p.activeDraftID=restored.activeDraftID;state.activeDraft=restored.activeDraftID;
    p.pageDraftIDs=(restored.pageDraftIDs||p.pageDraftIDs||[])
      .filter(pageID=>p.drafts.some(page=>page.id===pageID));
    if(!p.pageDraftIDs.includes(p.activeDraftID))p.pageDraftIDs.unshift(p.activeDraftID);
    state.selected=null;state.multiSelected=[];resetEditorHistory(state);saveProject();render();break;
  }
  case 'fabric-history-rename-auto':{
    const p=state.activeProject,entry=p?.autoSceneSnapshots?.find(s=>s.id===id);if(!entry)break;
    const name=prompt('历史记录名称',entry.title||new Date(entry.at).toLocaleString());
    if(name===null)break;entry.title=String(name).trim().slice(0,80)||entry.title;
    saveProject();render();break;
  }
  case 'fabric-history-delete-auto':{
    const p=state.activeProject,entry=p?.autoSceneSnapshots?.find(s=>s.id===id);if(!entry)break;
    if(!confirm(`删除历史记录「${entry.title||new Date(entry.at).toLocaleString()}」？`))break;
    p.autoSceneSnapshots=p.autoSceneSnapshots.filter(s=>s.id!==id);
    if(!p.autoSceneSnapshots.some(s=>s.hash===entry.hash))delete p.autoSceneSnapshotStore?.[entry.hash];
    saveProject();render();break;
  }
  case 'fabric-add-shape':{
    const d=current();if(!d)break;
    checkpoint();
    const shape=typeof id==='string'?configureShape(primitive(id,d),id):
      {...structuredClone(id),id:uid(),locked:false,hidden:false};
    shape.x=d.canvas.width/2;shape.y=d.canvas.height/2;
    shape.type='shape';shape.zIndex=Math.max(0,...d.layers.map(node=>node.zIndex||0))+1;
    insertSceneLayer(d,shape,{policy:USER_SCENE_POLICY});
    state.selected=shape.id;state.multiSelected=[shape.id];state.tool='select';saveProject();render();break;
  }
  case 'fabric-prepare-matching':{
    if(state.route==='editor')void prepareMatchingVectorIndex();
    break;
  }
  case 'fabric-add-material':{
    const a=asset(id),d=current();if(!a||!d)break;
    if(a.kind!=='tape'&&!a.isCreativePreset&&d.items.some(item=>item.assetID===a.id)){
      toast('此方案已取用这件素材；可以编辑或裁切已有素材');break;
    }
    if(!(a.physicalWidthMM>0&&a.physicalHeightMM>0)){
      toast('请先确认素材实物尺寸');break;
    }
    if(a.kind==='seal'&&!confirmedImprint(a)){
      await ensureCreationImprint(a);
      if(state.route!=='editor'||current()!==d||asset(id)!==a||!confirmedImprint(a)||
        d.items.some(item=>item.assetID===a.id))break;
    }
    if(value?.pageID&&value.pageID!==d.id)break;
    const point=value?.placement;
    if(point&&!(Number.isFinite(point.x)&&Number.isFinite(point.y)&&point.x>=0&&
      point.y>=0&&point.x<=d.canvas.width&&point.y<=d.canvas.height))break;
    const n=value?.continuous?d.items.filter(i=>!i.isParked).length%9:0;
    const x=point?.x??d.canvas.width*(.5+[0,1,-1][n%3]*.18);
    const y=point?.y??d.canvas.height*(.5+[0,1,-1][Math.floor(n/3)]*.16);
    const item=creationMaterial(a,d,x,y,
      Math.max(0,...d.layers.map(node=>node.zIndex||0))+1);
    checkpoint();
    item.materialUnitIndex=a.kind==='tape'||a.isCreativePreset
      ?Math.max(-1,...d.items.filter(existing=>existing.assetID===a.id)
        .map(existing=>existing.materialUnitIndex??0))+1:0;
    insertSceneLayer(d,item,{policy:USER_SCENE_POLICY});
    if(value?.keepPicker){
      state.selected=null;state.multiSelected=[];state.fabricSelectionBounds=null;
    }else if(!['pen','highlighter','eraser'].includes(state.tool)){
      state.selected=item.id;state.multiSelected=[item.id];state.tool='select';
    }
    saveProject();render();break;
  }
  case 'fabric-start-tape':{
    const a=asset(id);if(a?.kind!=='tape'||!current())break;
    if(!(a.physicalWidthMM>0&&a.physicalHeightMM>0)){
      toast('请先在素材详情确认胶带的真实宽度和样段长度');break;
    }
    const width=tapeDimensions(a).widthMM;
    if(width<.5||width>200){toast('胶带宽度须在 0.5–200 mm 之间，请检查素材尺寸和方向');break;}
    state.tapeAssetID=a.id;state.tapeEditID=null;
    state.tapeOptions={limitSample:true,widthMM:width,
      textureMode:a.tapeRepeatMode==='repeatablePattern'?'repeat':
        a.tapeRepeatMode==='stretch'?'stretch':'sample',
      startCap:'square',endCap:'square'};
    state.tool=state.toolHighlight='tape';
    state.selected=null;state.multiSelected=[];render();
    toast(state.tapeOptions.textureMode==='sample'?'拖动铺贴胶带，最长为实拍段长度':'用手指或笔在画布上拖动铺贴胶带');break;
  }
  case 'fabric-place-tape':{
    const a=asset(state.tapeAssetID),d=current();if(!a||!d)break;
    try{
      const original=state.tapeEditID?d.items.find(item=>item.id===state.tapeEditID):null;
      const item=original?reshapeTapeStrip(original,a,d,id,state.tapeOptions):
        createTapeStrip(a,d,id,Math.max(0,...d.layers.map(node=>node.zIndex||0))+1,state.tapeOptions);
      if(!original)item.materialUnitIndex=Math.max(-1,...d.items.filter(existing=>existing.assetID===a.id)
        .map(existing=>existing.materialUnitIndex??0))+1;
      const trial=attachSceneV2(structuredClone(d));
      if(original)Object.assign(trial.items.find(node=>node.id===original.id),structuredClone(item));
      else trial.items.push(structuredClone(item));
      validateUserSceneEdit(d,trial,state.assets);
      checkpoint();if(original){reshapeEditableTape(d,original.id,a,id,state.tapeOptions,state.assets,{policy:USER_SCENE_POLICY});state.tapeEditID=null;state.tool='select';
        state.selected=original.id;state.multiSelected=[original.id];}
      else insertSceneLayer(d,item,{policy:USER_SCENE_POLICY});
      saveProject();render();
    }catch(error){toast(error.message||'胶带段未生成');}
    break;
  }
  case 'fabric-tape-option':{
    const a=asset(state.tapeAssetID);if(!a)break;
    const next={...(state.tapeOptions||{})};
    if(id==='widthMM'||id==='sourceOffsetMM'||id==='sourceWindowMM'||id==='capDepthMM'){
      const number=Number(value);if(!Number.isFinite(number))break;next[id]=number;
      if(id==='widthMM'&&(number<.5||number>200))break;
    }else if(['textureMode','startCap','endCap'].includes(id))next[id]=value;
    else if(id==='reverseTexture')next[id]=!!value;
    else break;
    state.tapeOptions=next;render();break;
  }
  case 'fabric-tape-redraw':{
    const d=current(),node=d?.items.find(item=>item.id===state.selected);
    const a=node&&asset(node.assetID);if(!node?.tapeStrip||!a)break;
    state.tapeAssetID=a.id;state.tapeEditID=node.id;
    state.tapeOptions={...node.tapeStrip,widthMM:node.tapeStrip.physicalWidthMM};
    state.tool=state.toolHighlight='tape';render();
    toast('在画布上重画胶带中心线；完成后更新同一胶带段');break;
  }
  case 'fabric-replace-material':{
    const d=current(),selectedID=state.selected;if(!d||!selectedID)break;
    if(value?.targetID&&(value.targetID!==selectedID||value.pageID!==d.id))break;
    try{
      const trial=attachSceneV2(structuredClone(d));
      const change=page=>value?.asShape
        ?replaceMaterialWithShape(page,selectedID,id,state.assets)
        :replaceEditableMaterial(page,selectedID,id,state.assets,{policy:USER_SCENE_POLICY});
      change(trial);
      validateUserSceneEdit(d,trial,state.assets);
      checkpoint();change(d);
      saveProject();render();toast(value?.asShape?'已替换为可编辑图形':'素材已更换，位置与层级已保留');
    }catch(error){toast(error.message||'无法更换素材');}
    break;
  }
  case 'fabric-unpark':{
    const d=current(),item=d&&findSceneNode(d,id);if(!item)break;
    if(value?.pageID&&value.pageID!==d.id)break;
    if(item.isParked){checkpoint();
      if(value?.placement&&!item.isLocked)setWorldPosition(d,item.id,value.placement);
      else if(state.activeProject?.matchingTemporary&&!materialTouchesPaper(d,item,asset(item.assetID)))
        setWorldPosition(d,item.id,{x:d.canvas.width/2,y:d.canvas.height/2});
      applySceneNodePatch(d,item.id,{isParked:false},{policy:USER_SCENE_POLICY});saveProject();}
    state.selected=item.id;state.multiSelected=[item.id];state.tool='select';render();break;
  }
  case 'fabric-paper':{
    const d=current();if(!d)break;
    if(id==='pattern'&&['plain','grid','lines','dots'].includes(value)){
      if(d.paperPattern===value)break;
      checkpoint();applyScenePagePatch(d,{paperPattern:value},{policy:USER_SCENE_POLICY});
    }else if(id==='columns'&&typeof value==='boolean'){
      if(d.paperColumns===value)break;
      checkpoint();applyScenePagePatch(d,{paperColumns:value},{policy:USER_SCENE_POLICY});
    }else if(id==='color'&&/^#[0-9a-f]{6}$/i.test(value)){
      if(d.paperColor===value)break;
      checkpoint();applyScenePagePatch(d,{paperColor:value},{policy:USER_SCENE_POLICY});
    }else if(['color-left','color-right'].includes(id)&&d.pageMode==='spread'&&/^#[0-9a-f]{6}$/i.test(value)){
      const side=id==='color-left'?'left':'right';
      if(paperColorFor(d,side)===value)break;
      checkpoint();applyScenePagePatch(d,{paperColors:{left:paperColorFor(d,'left'),right:paperColorFor(d,'right'),[side]:value}},{policy:USER_SCENE_POLICY});
    }else break;
    saveProject();render();break;
  }
  case 'tool':{
    // A tool click selects its mode. A scene object is created only by an
    // explicit canvas placement or picker choice, never by this fallback.
    state.tool=value;
    if(value==='material'){openMaterialPicker();break;}
    render();break;
  }
  case 'zoom-in':await actionStore.dispatch({type:'editor/zoom',payload:{delta:.15}});break;case 'zoom-out':await actionStore.dispatch({type:'editor/zoom',payload:{delta:-.15}});break;
  case 'paper-menu':state.editorPanel=!state.editorPanel;state.selected=null;render();break;
  case 'undo':case 'redo':{
    const session=state.cutSession||state.inspectorSession;
    if(session){
      if(state.inspectorSession)flushInspectorSnapshot();
      if(state.cutPreview){state.cutPreview=null;render();break;}
      const selected=stepSceneEditSession(session,action);
      if(selected!==null){state.selected=selected;state.multiSelected=selected?[selected]:[];render();}
    }else await actionStore.dispatch({type:'editor/'+action});
    break;
  }
   case 'flip':editSelected((e,d)=>{applySceneNodePatch(d,e.value.id,{isFlippedHorizontally:!e.value.isFlippedHorizontally},{policy:USER_SCENE_POLICY});});break;
  case 'front':editSelected((e,d)=>{const parent=e.parents?.at(-1);moveEditableScene(d,e.value.id,{parentID:parent?.id||null},{policy:USER_SCENE_POLICY});});break;
  case 'delete-object':{
    const d=current(),node=d&&findSceneNode(d,state.selected);
    if(node?.type==='ink'){
      assertSceneEditable(d,node.id);
      checkpoint();deleteSceneLasso(d,[node.id],{policy:USER_SCENE_POLICY});state.selected=null;state.multiSelected=[];
      state.fabricSelectionBounds=null;saveProject();render();break;
    }
    editSelected((e,d)=>{const key=e.kind==='material'?'items':e.kind==='shape'?'primitives':'textBlocks';if(e.kind==='material'&&retireSplitPiece(d,state.selected)){state.selected=null;return;}removeEditableScene(d,state.selected,{policy:USER_SCENE_POLICY});state.selected=null;});break;
  }
  case 'restore-baseline':editSelected((e,d)=>{restoreMaterialBaseline(d,e.value.id,state.assets,{policy:USER_SCENE_POLICY});});break;
  case 'park':editSelected((e,d)=>{if(e.kind==='material'){applySceneNodePatch(d,e.value.id,{isParked:true},{policy:USER_SCENE_POLICY});state.selected=null;}});break;
  case 'unpark':editSelected((e,d)=>{const item=d.items.find(x=>x.id===id);if(item)applySceneNodePatch(d,item.id,{isParked:false},{policy:USER_SCENE_POLICY});});break;
  case 'save-work':{const p=state.activeProject,offline=state.offlineEditingReturnID===p?.id;
    p.isDraft=false;
    saveProject();await flushSave();
    saveAISnapshotInBackground(p);
    if(offline){await matchingSession.reflectProject(p);
      state.offlineEditingReturnID=null;navigateBack('matching');}
    toast(cloudEnabled?'作品已暂存，正在后台同步':'作品已保存');break;}
  case 'match-open-result':await matchingSession.open(id);break;
  case 'match-restore':{const restored=await matchingSession.restoreDeleted(id);if(restored)toast('作品已按你的选择恢复');break;}
  case 'match-stop':matchingSession.stop();break;
  case 'export-png':await exportPNG();break;case 'print':await printPage();break;
  case 'export-pdf':await exportPDF();break;
  case 'export-work-images':await exportPageImages(workPages(state.activeProject),state.activeProject.title);break;
  case 'export-goodnotes':await exportGoodnotesPages(workPages(state.activeProject),state.activeProject.title+'.goodnotes');break;
  case 'export-pptx':await exportPowerPointPages(workPages(state.activeProject),state.activeProject.title+'.pptx');break;
  case 'creative-json':openCreativeJSON();break;
  case 'import-save-defaults':{
    state.preferences=savePreferences({...state.preferences,
      paperSize:state.paperSize,paperOrientation:state.paperOrientation,
      orientation:state.paperOrientation,wholePaper:true,balanceLight:state.balanceLight,
      recognition:state.importRecognition||state.preferences.recognition,
      mergeSharedCarrier:state.importMergeSharedCarrier!==false,
      recognitionFillMaskHoles:state.importFillMaskHoles!==false,
      recognitionShapeRegularization:true,
      recognitionApertures:state.importApertures!==false,
      materialColorMode:state.importMaterialColorMode||'auto',
      customPaperWidth:state.customImportWidth,customPaperHeight:state.customImportHeight});
    if(cloudEnabled)await db.put('meta',cloudPreferencesRecord(state.preferences));
    toast('已设为以后导入的默认参数');break;
  }
  case 'reset-all-account-data':case 'dev-reset-cloud':{
    if(!cloudEnabled)throw Error('请先登录 CloudBase 账号');
    const healthResponse=await cloudApiRequest('/api/platform-health',{method:'GET'});
    const health=await healthResponse.json();
    if(!healthResponse.ok||!health.accountReset)
      throw Error('CloudBase 账号清空迁移尚未部署，未修改任何资料');
    if(!confirm('将清空这个账号的所有素材、作品、设置和最近删除，并删除本机待同步资料；登录身份仍保留。此操作无法恢复。继续吗？'))break;
    if(prompt('再次确认：请输入“清空账号”')!=='清空账号')break;
    const operationId=crypto.randomUUID();let accepted=null,knownRejected=false,requestStarted=false;
    resetWorkflowActive=true;
    openOverlay(createElement(AccountResetProgress,{phase:'正在停止旧同步并核对云端版本…'}));
    try{
      await db.runExclusiveAccountReset(async()=>{
        const baseline=await db.accountResetBaseline();
        openOverlay(createElement(AccountResetProgress,{phase:'正在提交账号清空事务…'}));
        try{
          requestStarted=true;
          const response=await cloudApiRequest('/api/account-reset',{method:'POST',
            body:JSON.stringify({...baseline,operation_id:operationId,confirmation:'清空账号'})});
          const result=await response.json();
          if(!response.ok)throw Object.assign(Error(result.error||'账号清空未获云端确认'),
            {status:response.status});
          if(result.accepted!==true||!result.resetId)throw Error('云端清空结果无效，需重新核对');
          accepted=result;
        }catch(error){
          // A lost response can follow a committed reset. Never resume old
          // outbox writes until a fresh server read proves nonacceptance.
          const {data,error:probeError}=await cloudClient().from('shiye_records').select('record')
            .eq('user_id',state.accountId).eq('store','meta')
            .eq('id','shiye-reset-barrier').maybeSingle();
          if(probeError)throw Error('清空结果暂无法确认，请重新打开页面；旧同步已暂停');
          if(data?.record?.operationId===operationId)
            accepted={accepted:true,resetId:data.record.resetId};
          else{
            // Only a definite validation/conflict response proves the
            // server rejected the mutation. Timeout/5xx are indeterminate.
            knownRejected=[400,401,403,409].includes(Number(error.status));
            throw error;
          }
        }
      });
      if(!accepted?.resetId)throw Error('账号清空结果尚未确认');
      openOverlay(createElement(AccountResetProgress,{phase:'云端资料已清空，正在删除本机旧缓存…'}));
      await db.purgeLocalAfterCloudReset();
      const result=await eraseSiteAppData({preserveAuthentication:true});
      if(result.errors.length)throw Error('云端已清空，但本机缓存未能完全删除：'+result.errors.join('；'));
      localStorage.setItem(observedResetKey(state.accountId),accepted.resetId);
      location.reload();break;
    }catch(error){
      if(knownRejected||!requestStarted&&!String(error.message).includes('账号资料已重新开始')){
        db.abortExclusiveAccountReset();resetWorkflowActive=false;closeOverlay();
      }
      else openOverlay(createElement(AccountResetProgress,{phase:'清空状态仍需核对。请重新打开页面；旧同步保持暂停。'}));
      throw error;
    }
  }
  case 'backup':await backup();break;case 'restore':backupInput.click();break;case 'export-app-diagnostics':exportAppDiagnostics();break;case 'backup-emergency':{await flushSave();const blob=await db.createEmergencyBackup();download(blob,'拾页待同步应急包-'+new Date().toISOString().slice(0,10)+'.shiyerecovery');toast('应急包已导出，请妥善保存，包含私人图片和文字');break;}case 'restore-emergency':emergencyInput.click();break;
  case 'restore-trash':await restoreTrash(id);break;
  case 'purge-trash-item':{
    if(!confirm('移除这项恢复记录？素材及云端图片可能仍被已有作品引用。此操作无法撤销。'))break;
    await changeTrash({db,state,ids:[id]});render();break;
  }
  case 'purge-all-trash':{
    if(!state.trash.length||!confirm('移除最近删除中的所有恢复记录？此操作无法撤销。'))break;
    await changeTrash({db,state,ids:state.trash.map(item=>item.id)});render();break;
  }
  case 'clean-unused-images':{
    if(!cloudEnabled)throw Error('请先登录 CloudBase 账号');
    const response=await cloudApiRequest('/api/account-gc',{method:'POST',body:'{}'});
    const result=await response.json();
    if(!response.ok)throw Error(result.error||'云端图片核查暂不可用');
    toast(result.deleted?`本轮已回收 ${result.deleted} 个云端文件；后台会继续核查`:
      '云端图片已核查；无达到保留期的可回收文件');break;
  }
  case 'tutorial':showTutorial(false);break;
  case 'help':{openOverlay(createElement(HelpDialog,{onClose:closeOverlay,onExport:async()=>{const {runtimeIssueReport}=await import('./runtime-diagnostics.js');download(new Blob([runtimeIssueReport()],{type:'application/json'}),'拾页运行诊断.json');}}));break;}case 'settings-open':if(publicSite&&value==='AI 与创作')break;captureSettings();await actionStore.dispatch({type:'settings/section',payload:{section:value}});break;case 'settings-back':if(state.settingsSection){captureSettings();await actionStore.dispatch({type:'settings/section',payload:{section:null}});}else navigateBack(settingsSession?.returnRoute||'series');break;case 'settings-save':{captureSettings();const cfg=state.aiSettings;if(!cfg.model.trim())throw Error('请输入模型 ID');const endpoint=new URL(cfg.endpoint);if(endpoint.protocol!=='https:')throw Error('API 地址必须使用 HTTPS');if(cfg.provider!=='custom'&&endpoint.host!==new URL(AI_PROVIDERS[cfg.provider].endpoint).host)throw Error('服务商与 API 地址不一致；自定义地址请选“自定义兼容接口”');const returnRoute=settingsSession?.returnRoute||'series';if(cloudEnabled){await db.transaction(['meta'],tx=>{tx.objectStore('meta').put(cloudPreferencesRecord(state.preferences));tx.objectStore('meta').put(cloudAISettingsRecord(cfg));});}state.aiSettings=saveAISettings(cfg);state.preferences=savePreferences(state.preferences);deferredSyncedPreferences=null;deferredSyncedAISettings=null;settingsSession=null;state.settingsSection=null;navigateBack(returnRoute);toast('设置已保存');break;}
}}catch(e){console.error(e);recordRuntimeIssue('handled',e,state.route,{phase:'action'});toast(e.message||'操作失败');}}
function visualCopyContext(draft,ids){
  const selected=new Set(ids),materials=sceneLayerEntries(draft,{hidden:true})
    .filter(entry=>entry.kind==='material'&&(selected.has(entry.value.id)||entry.parents.some(parent=>selected.has(parent.id))))
    .map(entry=>findSceneNode(draft,entry.value.id));
  return {policy:USER_SCENE_POLICY,...(materials.length?{confirmation:confirmSceneCapability(materials,'material.visualCopy')}:{})};
}
function editSelected(fn){const d=current(),e=editorEntry(d).find(x=>x.value.id===state.selected);if(!e&&state.selected)return;
  if(e)assertSceneEditable(d,e.value.id);
  checkpoint();fn(e,d);
  if(e&&findSceneNode(d,e.value.id)?.layoutConstraint)reconcileManualSceneMove(d,e.value.id);
  else solveSceneLayout(d);
  saveProject();render();}
function historyStep(from,to){view.flushInkCommit?.({renderUI:false,force:true});view.endTextEditing?.();const d=current(),snapshot=takeEditorHistoryStep(state,from,to,d);if(!snapshot)return false;for(const key of Object.keys(d))delete d[key];Object.assign(d,snapshot);state.activeDraft=snapshot.id;saveProject();return true;}

function captureMatchingDirection(){
  state.matchStyles=readMatchSelection('match-style',state.matchStyle);
  state.matchPurposes=readMatchSelection('match-purpose',state.matchPurpose);
  state.matchContentPolicy=view.querySelector('#match-content-policy')?.value||state.matchContentPolicy||'original';
  state.matchIntent=view.querySelector('#match-intent')?.value||'';
  state.matchMode=view.querySelector('#match-mode')?.value||state.matchMode;
  state.matchRatio=view.querySelector('#match-ratio')?.value||'a4';normalizeMatchingDirection(state);
}
function createMatchingProject(automatic=true,manualStage=false){
  const scope=matchingScope();
  const selectedIDs=state.basket.filter(id=>state.assets.some(asset=>asset.id===id&&!asset.isProjectInternal));
  if(automatic?!canStartCreation(state.matchCreationMode,scope.candidateAssetIDs.length):!selectedIDs.length)throw Error('请先选择素材');
  const p=matchingCreationProject(manualStage?{...state,matchMode:'spread'}:state,scope,selectedIDs,automatic);
  if(manualStage){p.drafts[0].matchingTwoPageWorkspace=true;
    p.drafts[0].inactivePageDimmed=state.matchMode==='single';}
  return p;
}
async function exportOfflineCreation({snapshot:rebuildSnapshot=null}={}){
  if(!rebuildSnapshot&&!canStartCreation(state.matchCreationMode,matchingScope().candidateAssetIDs.length)){toast('请先选择素材');return;}
  captureMatchingDirection();
  const button=view.querySelector('[data-act="match-export-gpt"]'),controller=new AbortController(),started=performance.now();
  const timing={},report={cacheHits:0,covers:0,materials:0};
  if(button){button.disabled=true;button.textContent='正在准备 AI 参考…';}
  const cancelExport=()=>{controller.abort(Error('已取消导出'));closeOverlay();};
  const progress=text=>openOverlay(createElement(OfflineHandoffLoading,{progress:text,onClose:cancelExport}));
  progress('正在检查素材…');
  const canceled=()=>{if(controller.signal.aborted)throw controller.signal.reason||Error('已取消导出');};
  const measured=async(name,task)=>{const now=performance.now();try{return await task();}finally{timing[name]=Math.round(performance.now()-now);}};
  try{
    const assetsSnapshot=structuredClone(state.assets),p=rebuildSnapshot?projectForReconstruction(rebuildSnapshot,assetsSnapshot):createMatchingProject(),aliases=materialAliases(p.candidateAssetIDs),previews=[],cfg={...structuredClone(state.aiSettings),...generationProfile(p.creationMode)};
    const account=await offlineTaskAccount();canceled();
    const all=Object.entries(aliases);report.materials=all.length;
    // Editable task packages include the current full-resolution source image;
    // image-only requests use a smaller cover for visual prompting.
    const materialWork=measured('materials',()=>mapOfflineExportLimited(all,3,async([alias,id])=>{
        const chosen=assetsSnapshot.find(item=>item.id===id);
        if(!chosen)throw Error('创作素材已变更，请重新导出任务包');
        if(cfg.deliveryMode==='image'){
          const row=await prepareOfflineMaterialPreview({asset:chosen,account,signal:controller.signal,
            loadVariant:(asset,edge)=>asset.staticPath
              ?fetch(asset.staticPath).then(response=>{if(!response.ok)throw Error('内置素材封面无法读取');return response.blob();})
              :loadOfflineMaterialCover(asset,edge,{preview:(id,pixels)=>db.previewBlob(id,pixels,{allowRemoteOriginal:false}),original:id=>db.get('blobs',id)})});
          if(row.cacheHit)report.cacheHits++;else report.covers++;
          return {alias,bytes:row.bytes};
        }
        // The editable Scene renders the same source pixels as the App. A
        // 480px cover cannot support reliable source crops or cut-out windows.
        let blob=chosen.staticPath?await fetch(chosen.staticPath).then(response=>{if(!response.ok)throw Error('内置素材原图无法读取');return response.blob();}):await loadOfflineMaterialOriginal(chosen,{
          readStored:id=>db.get('blobs',id),localURL:id=>urls.get(id),
          loadRemote:async id=>{const url=await privateImages.load(id,true);const response=await fetch(url,{signal:controller.signal});if(!response.ok)throw Error('云端素材原图无法读取');return response.blob();},
          signal:controller.signal});
        if(!(blob instanceof Blob)||!blob.size)throw Error('素材「'+chosen.title+'」的原图不可用');
        const bytes=new Uint8Array(await blob.arrayBuffer());
        report.covers++;
        return {alias,bytes,width:chosen.imageSize?.width||null,height:chosen.imageSize?.height||null,filename:chosen.originalFilename||chosen.title};
      },{signal:controller.signal,onDone:(done,total)=>progress('准备素材图片 '+done+'/'+total)}));
    const materialRows=await materialWork;
    canceled();previews.push(...materialRows);
    progress('正在校验内容并生成 ZIP 文件…');
    const referencePreview=rebuildSnapshot?new Uint8Array(await (await db.get('blobs',rebuildSnapshot.snapshotBlobId))?.data?.arrayBuffer()):null;
    if(rebuildSnapshot&&!referencePreview?.length)throw Error('原始成图尚未同步，不能导出空参考');
    const result=await measured('package',async()=>{const {createOfflineHandoff}=await import('./offline-creation.js');return createOfflineHandoff({project:p,assets:assetsSnapshot,aliases,previews,referencePreview,settings:{...cfg,includeThumbnails:true}});});
    canceled();
    p.offlineBundleId=result.source.bundleId;
    canceled();
    timing.total=Math.round(performance.now()-started);
    console.info('[shiye offline export timing]',{...timing,...report,packageBytes:result.packageBytes,imageBytes:result.imageBytes});
    const diagnostics='总耗时 '+timing.total+' ms · 素材 '+timing.materials+' ms · 打包 '+timing.package+' ms · 缓存命中 '+report.cacheHits+'/'+report.materials+' · 封面读取 '+report.covers;
    let prefetchStarted=false;
    const prefetchForImport=()=>{
      if(prefetchStarted||!cloudEnabled)return;
      prefetchStarted=true;
      const run=()=>void prefetchOfflineImportImages(assetsSnapshot.filter(item=>p.candidateAssetIDs.includes(item.id)),{
        loadVariant:(id,edge)=>privateImages.load(id,edge,{background:true,allowRemoteOriginal:false}),
        isCurrent:()=>state.accountId===account,
        onError:(error,id)=>console.warn('创作导入图片后台预载失败',id,error?.message)
      });
      if('requestIdleCallback' in window)requestIdleCallback(run,{timeout:2000});
      else setTimeout(run,200);
    };
    const openPackage=()=>{const url=URL.createObjectURL(result.blob),link=document.createElement('a');link.href=url;link.download=result.filename;link.target='_blank';link.rel='noopener';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),120000);prefetchForImport();};
    const copyPrompt=async(prompt,input)=>{
      input?.select();
      let copied=false;
      try{copied=!!document.execCommand('copy');}catch{}
      if(!copied)await navigator.clipboard.writeText(prompt);
      openPackage();
    };
    const sharePackage=async()=>{
      const file=new File([result.blob],result.filename,{type:'application/zip'});
      if(!navigator.canShare?.({files:[file]})){openPackage();toast('设备不支持文件分享，已打开任务包');return;}
      try{await navigator.share({files:[file]});prefetchForImport();}
      catch(error){if(error?.name!=='AbortError'){openPackage();toast('分享未完成，已打开任务包');}}
    };
    openOverlay(createElement(OfflineHandoffReady,{result,project:p,diagnostics,
      onClose:closeOverlay,onCopy:copyPrompt,onShare:sharePackage,
      onDownload:prefetchForImport,
      onImportFile:()=>{offlineSnapshotProject=p;creationResultInput.click();},
      onImportText:importOfflineText,onPaste:()=>readClipboardText(navigator.clipboard)}));
  }catch(error){if(!controller.signal.aborted){console.error(error);toast('AI 参考导出失败：'+error.message);closeOverlay();}}finally{if(button){button.disabled=false;button.textContent='导出给网页版 AI';}}
}
function openOfflineImportDialog(){
  openOverlay(createElement(OfflineImportDialog,{onClose:closeOverlay,
    onImport:importOfflineText,onPaste:()=>readClipboardText(navigator.clipboard),
    onFile:()=>{offlineSnapshotProject=null;creationResultInput.click();}}));
}
async function importOfflineProject(p,{aiGenerated=true}={}){await flushSave();if(aiGenerated)p.aiGenerated=true;p.isDraft=false;await db.stageProject(p);state.projects.push(p);state.activeProject=p;state.activeDraft=p.activeDraftID;resetEditorHistory(state);state.offlineEditingReturnID=null;state.tool='select';if(modal.open)modal.close();closeOverlay();route('editor');toast(p.creationVerification?.preview==='mismatch'?'已导入可编辑手帐；外部预览或清单有差异，请核对画面':'已导入可编辑手帐；请核对画面与正文');}
async function offlineTaskAccount(){return cloudEnabled?(await requireCloudUser()).id:'browser';}
async function importOfflineText(text){const accountID=state.accountId,{importEditableWork}=await import('./offline-creation.js');if(state.accountId!==accountID)throw Error('账号已变化，未导入旧任务');const p=importEditableWork(text,state.assets);if(p.creationMode==='hybrid'){const references=state.projects.filter(x=>x.isSnapshot&&x.imageCreation&&x.offlineBundleId===p.offlineBundleId);if(references.length===1){p.sourceSnapshotID=references[0].id;p.reconstruction.sourceSnapshotID=references[0].id;}}return importOfflineProject(p);}
function matchingCanvasProject(){
  const existing=state.matchCanvasProject,page=matchingCanvasPage(existing);
  if(page&&(page.pageMode===state.matchMode&&page.pageRatio===state.matchRatio||page.layers?.length)){
    // Restored sessions can briefly have stale controls. Preserve their
    // canonical Scene; an explicit mode change already confirms in the UI.
    state.matchMode=page.pageMode;state.matchRatio=page.pageRatio;
    if(addMissingMatchingMaterials(page,state.assets,state.basket)){
      reconcileMatchingMaterialPresence(page,state.assets);
      state.matchCanvasRevision=(state.matchCanvasRevision||0)+1;
      void matchingSession.persist().catch(console.warn);
    }
    return existing;
  }
  const p=matchingCreationProject(state,matchingScope(),state.basket,false);
  p.matchingTemporary=true;
  applyMatchingStage(p.drafts[0],state.assets,state.basket,state.matchPlacements);
  reconcileMatchingMaterialPresence(p.drafts[0],state.assets);
  // Old sessions stored positions separately. Once projected into Scene,
  // Scene alone owns the layout before, during, and after canvas editing.
  state.matchPlacements={};
  state.matchCanvasProject=p;
  void matchingSession.persist();
  return p;
}
async function prepareMatchingImprints(page,include=null){
  const placements=[];
  for(const node of page.items){
    if(include&&!include.has(node.assetID))continue;
    const a=asset(node.assetID);
    if(a?.kind!=='seal'||node.imprintPlacement||node.splitParentId||node.cropRect||node.materialMask)continue;
    await ensureCreationImprint(a);
    placements.push([node,confirmedImprint(a)]);
  }
  for(const [node,imprint] of placements)applyImprint(node,imprint);
  return placements.length;
}
async function applyPagePairing(initial,result){
  const project=state.matchCanvasProject,original=matchingCanvasPage(project);
  const check=()=>{
    if(!original||original!==initial.page||state.route!=='matching'||project!==state.matchCanvasProject||
      (state.accountId||'browser')!==initial.account||state.matchCanvasRevision!==initial.revision||
      JSON.stringify(original.layers)!==initial.signature)throw Error('画布已变化，请重新打开模板搭配');
    checkPairingStock(state.assets,state.inventoryRecords,result.newIDs);
  };
  check();
  const page=attachSceneV2(structuredClone(result.page));
  if(!result.undo){
    await prepareMatchingImprints(page,new Set(result.newIDs));
    check();
    validateUserSceneEdit(original,page,state.assets);
    reconcileMatchingMaterialPresence(page,state.assets);
  }
  const ids=new Set(sceneLayerEntries(page,{hidden:true}).filter(e=>e.kind==='material').map(e=>e.value.assetID));
  const restore={undo:true,page:original,newIDs:[],basket:state.basket,coreIDs:state.coreIDs};
  project.drafts[project.drafts.indexOf(original)]=page;
  state.basket=result.basket||[...ids];
  state.coreIDs=result.coreIDs||state.coreIDs.filter(id=>ids.has(id));
  state.matchCanvasRevision=(state.matchCanvasRevision||0)+1;
  updateMatchingRegions();
  return {account:initial.account,revision:state.matchCanvasRevision,page,signature:JSON.stringify(page.layers),restore};
}
async function enterMatchingCanvas(){
  captureMatchingDirection();
  const p=matchingCanvasProject();
  await prepareMatchingImprints(matchingCanvasPage(p));
  if(state.matchCanvasProject!==p)return;
  state.activeProject=p;state.activeDraft=p.activeDraftID;
  state.zoom=1;state.selected=null;state.multiSelected=[];
  state.offlineEditingReturnID=null;resetEditorHistory(state);state.tool='select';
  route('editor');
}
async function addMatchingCanvasToBook(targetID,{newBook=false}={}){
  const temporary=matchingCanvasProject(),source=matchingCanvasPage(temporary);
  await prepareMatchingImprints(source);
  if(state.matchCanvasProject!==temporary)return;
  let notebook=state.projects.find(work=>work.id===targetID);
  if(!notebook)throw Error('目标手帐本不存在');
  if(notebook.projectDocumentPath){
    notebook=await db.completeProject(notebook);
    if(!notebook)throw Error('手帐本正文尚未载入，请重试');
    state.projects=state.projects.map(work=>work.id===notebook.id?notebook:work);
  }
  const page=copyMatchingPageToNotebook(notebook,source,{replaceFirst:newBook});
  saveSpecificProject(notebook);await flushSave();
  await matchingSession.persist();
  closeOverlay();
  state.activeProject=notebook;state.activeDraft=page.id;state.zoom=1;
  state.offlineEditingReturnID=null;resetEditorHistory(state);state.tool='select';
  route('editor');
}
async function openMatchingDestination(){
  if(state.route==='matching')captureMatchingDirection();
  const source=matchingCanvasPage(matchingCanvasProject());
  openOverlay(createElement(MatchingTargetDialog,{page:source,projects:state.projects,
    onClose:closeOverlay,onChoose:id=>void addMatchingCanvasToBook(id).catch(error=>toast(error.message)),
    onCreate:()=>{
      closeOverlay();
      openOverlay(createElement(NewProjectDialog,{defaultSize:source.pageRatio,
        lockedRatio:source.pageRatio,lockedMode:source.pageMode,source:image,onClose:closeOverlay,
        onSave:async({title,introduction,ratio,mode,coverDesign,coverFile})=>{
          if(!coverFile&&!validCoverDesign(coverDesign))throw Error('请选择有效的封面');
          const coverBlob=coverFile?await prepareWorkCoverImage(coverFile):null;
          const p=project(title,{mode,ratio});p.isDraft=false;p.introduction=introduction;
          if(coverBlob){const blobId=uid();await db.put('blobs',{id:blobId,data:coverBlob});
            urls.set(blobId,URL.createObjectURL(coverBlob));p.coverDesign={kind:'image',blobId};}
          else p.coverDesign=coverDesign;
          state.projects.push(p);
          await addMatchingCanvasToBook(p.id,{newBook:true});
        }}));
    }}));
}
function openMaterialPicker(){
  openOverlay(createElement(MaterialPickerDialog,{assets:visibleMaterials(state.assets),source:image,
    onClose:closeOverlay,onPick:id=>{
      closeOverlay();handle('fabric-add-material',id);
    }}));
}
function openCreativeJSON(){
  const aliases=Object.entries(materialAliases(state.basket)).map(([key,id])=>`${key} = ${asset(id)?.title||id}`).join(' · ');
  openOverlay(createElement(CreativeJSONDialog,{aliases,onClose:closeOverlay,onApply:text=>{
    const result=applyToolCalls(text,current(),state.assets,materialAliases(state.basket));
    if(result.committed){checkpoint();const p=state.activeProject,index=p.drafts.findIndex(x=>x.id===state.activeDraft);p.drafts[index]=result.draft;saveProject();render();}
    return result.results.map(x=>`${x.ok?'✓':'×'} ${x.name}: ${x.detail}`).join('\n');
  }}));
}
async function modelImage(a,cropRect=null,maxPixels=512,transparent=false){
  const outputPixels=!cropRect&&maxPixels<=512?Math.min(maxPixels,COVER_EDGE):maxPixels;
  const sourceEdge=cropRect
    ?Math.min(1920,Math.max(COVER_EDGE,Math.ceil(maxPixels/Math.max(cropRect.width,cropRect.height))))
    :Math.max(COVER_EDGE,maxPixels>512?maxPixels:COVER_EDGE);
  const blob=await loadModelImageSource(a,{
    preview:(id,edge)=>db.previewBlob(id,edge,{allowRemoteOriginal:false}),
    fetchStatic:path=>fetch(path).then(r=>r.blob())
  },{edge:sourceEdge});
  const bitmap=await decodeImageBlob(blob);
  try{
    const canvas=document.createElement('canvas'),crop=cropRect||{x:0,y:0,width:1,height:1};
    const cw=crop.width*bitmap.width,ch=crop.height*bitmap.height;
    const scale=Math.min(1,outputPixels/Math.max(cw,ch));
    canvas.width=Math.max(1,Math.round(cw*scale));canvas.height=Math.max(1,Math.round(ch*scale));
    const ctx=canvas.getContext('2d');
    if(!transparent){ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);}
    ctx.drawImage(bitmap,crop.x*bitmap.width,crop.y*bitmap.height,cw,ch,0,0,canvas.width,canvas.height);
    return transparent?canvas.toDataURL('image/png'):canvas.toDataURL('image/jpeg',.78);
  }finally{bitmap.close?.();}
}
function readMatchSelection(id,fallback){const e=view.querySelector('#'+id);return e?[...e.selectedOptions].map(x=>x.value):fallback?[fallback]:[];}
let aiController=null,aiReport=null;
function openAICreation(){state.aiPanel=true;if(!state.aiPrompt)state.aiPrompt=state.matchIntent||'';render();view.querySelector('.inline-ai-panel')?.scrollIntoView({block:'nearest',behavior:'smooth'});}
function publishAIStatus(){
  window.dispatchEvent(new CustomEvent('shiye-ai-status',{detail:{
    busy:!!state.aiBusy,progress:state.aiProgress||'',hasReport:!!aiReport,previewURL:state.aiPreviewURL||null,resultDraftID:state.aiResultDraftID||null
  }}));
}
function handleAIPanelAction(action){
  if(action==='close'){state.aiPanel=false;render();}
  else if(action==='settings'){state.settingsSection='AI 与创作';route('settings');}
  else if(action==='start')void startAICreation();
  else if(action==='stop'){aiController?.abort(Error('已停止创作，之前成功的步骤已保存'));const id=state.activeProject?.creativeTask?.id;if(id&&['uploading','queued','running'].includes(state.activeProject.creativeTask.status))void backgroundCreation.cancel(id).catch(error=>toast(error.message));}
  else if(action==='result'&&state.aiResultDraftID){
    const p=state.activeProject,previousPageID=p.activeDraftID;
    state.activeDraft=state.aiResultDraftID;p.activeDraftID=state.activeDraft;
    if(Array.isArray(p.pageDraftIDs)&&!p.pageDraftIDs.includes(state.activeDraft))
      p.pageDraftIDs=p.pageDraftIDs.map(pageID=>pageID===previousPageID?state.activeDraft:pageID);
    state.selected=null;state.undo=[];state.redo=[];saveProject();render();}
  else if(action==='report'&&aiReport)download(new Blob([
    JSON.stringify(publicAIDiagnosticReport(aiReport),null,2)],{type:'application/json'}),
    `拾页AI诊断-${new Date().toISOString().slice(0,10)}.json`);
}
async function startAICreation(){
 if(state.aiBusy)return;
 const targetProject=state.activeProject,targetDraft=current();if(!targetProject||!targetDraft)return;
 const accountID=state.accountId,sourceProject=structuredClone(targetProject),sourceDraft=structuredClone(targetDraft),assetsSnapshot=structuredClone(state.assets),prompt=state.aiPrompt,cfg=structuredClone(state.aiSettings);
 const ids=creativeSourceIDs({project:sourceProject,draft:sourceDraft,basket:state.basket});
 try{assertCreativeSources(ids,assetsSnapshot);}catch(error){state.aiProgress=error.message;render();return;}
 if(cfg.deliveryMode==='image'){
  state.aiProgress='画面快照功能已关闭，请使用可编辑创作';render();return;
  sourceProject.candidateAssetIDs=ids;sourceProject.creationMode='draw';sourceProject.activeDraftID=sourceDraft.id;
  if(!ids.length){state.aiProgress='请先在素材搭配中选择素材。';render();return;}
  const controller=new AbortController();aiController=controller;state.aiBusy=true;state.aiProgress='正在准备图像生成…';render();
  try{const blob=await generatePageImage({settings:cfg,project:sourceProject,draft:sourceDraft,assets:assetsSnapshot,ids,theme:prompt,createImage:modelImage,signal:controller.signal,onProgress:message=>{state.aiProgress=message;publishAIStatus();}});if(controller.signal.aborted||state.accountId!==accountID)throw Error('创作已停止或账号已切换');await saveGeneratedImageSnapshot(blob,sourceProject);state.aiProgress='图片已由 GPT 图像模型直接生成，并保存到「画面快照」。当前可编辑画布未改变。';}
  catch(error){console.error(error);recordRuntimeIssue('handled',error,state.route,{phase:'ai'});state.aiProgress='图像生成失败：'+explainUserError(error,'图像创作');}
  finally{if(aiController===controller)aiController=null;state.aiBusy=false;if(state.route==='editor')render();}
  return;
 }
 const controller=new AbortController();aiController=controller;
 checkpoint();state.aiBusy=true;state.aiProgress='正在准备后台创作';state.aiPreviewURL=null;state.aiResultDraftID=null;aiReport=null;publishAIStatus();
 try{
  await backgroundCreation.generate({project:targetProject,draft:sourceDraft,assets:assetsSnapshot,ids,prompt,signal:controller.signal});
 }catch(error){if(state.accountId===accountID){recordRuntimeIssue('handled',error,state.route,{phase:'ai'});state.aiProgress=explainUserError(error,'后台创作');}}
 finally{if(aiController===controller)aiController=null;if(state.accountId===accountID){state.aiBusy=false;publishAIStatus();}}

}
async function flattenGeneratedPage(d,p=state.activeProject,persistProject=true){
 const canvas=await rasterize(d,2),blob=await new Promise((resolve,reject)=>canvas.toBlob(v=>v?resolve(v):reject(Error('整页成图失败')),'image/png')),id=uid(),blobId=uid();
 const a={id,blobId,title:p.title+' · 整页成图',
   ...initialMaterialClassification({kind:'photo',role:'background'}),reviewStatus:'ready',
   isProjectInternal:true,physicalWidthMM:d.canvas.width/d.canvas.height*d.physicalPageHeightMM,
   physicalHeightMM:d.physicalPageHeightMM,createdAt:new Date().toISOString()};
 const flattened=structuredClone(d);flattened.items=[itemFromAsset(a,d,d.canvas.width/2,d.canvas.height/2,0,true)];flattened.textBlocks=[];flattened.primitives=[];flattened.strokes=[];flattened.directPageOutput='flattened';
 const updated={...p,directEditableSource:structuredClone(d),drafts:p.drafts.map(x=>x.id===d.id?flattened:x)};
 await db.transaction(['assets','blobs','projects'],tx=>{tx.objectStore('assets').put(a);tx.objectStore('blobs').put({id:blobId,data:blob});if(persistProject)tx.objectStore('projects').put(updated);});state.assets.push(a);urls.set(blobId,URL.createObjectURL(blob));Object.assign(p,updated);
}
async function saveProjectSnapshot(source,{format='image/png',alsoEditable=false}={}){
 if(!source||source.isSnapshot)throw Error('请选择可编辑作品后再保存快照');
 const p=source.projectDocumentPath?await db.completeProject(source):source;
 const d=p.drafts.find(x=>x.id===p.activeDraftID)||p.drafts[0];if(!d)throw Error('作品页面无法读取');
 const scale=Math.min(2,4096/Math.max(d.canvas.width,d.canvas.height));
 const canvas=await rasterize(d,scale),preview=await new Promise((resolve,reject)=>canvas.toBlob(v=>v?resolve(v):reject(Error('无法生成快照')),'image/png'));
 const previewBlobId=uid(),documentBlobId=format==='application/pdf'?uid():null;
 const data=[{id:previewBlobId,data:preview}];
 if(documentBlobId){const {pagePDF,canvasPDFPage}=await import('./pdf-export.js');const height=d.physicalPageHeightMM||297,width=height*d.canvas.width/d.canvas.height;data.push({id:documentBlobId,data:await pagePDF([await canvasPDFPage(canvas,width,height)])});}
 const snapshot=snapshotRecord({title:p.title,previewBlobId,documentBlobId,format,width:d.canvas.width,height:d.canvas.height,sourceProjectID:p.id});
 snapshot.styleTags=[...(p.styleTags||[])];snapshot.tags=[...(p.tags||[])];snapshot.purpose=p.purpose;
 await db.stageImport({projects:[snapshot],blobs:data});
 urls.set(previewBlobId,URL.createObjectURL(preview));state.projects.push(snapshot);
 if(alsoEditable){source.isDraft=false;saveProject();}
 toast(cloudEnabled?'快照已暂存，正在后台同步':'快照已保存');
 void organizeSavedProjects([structuredClone(snapshot)]);
 if(state.route==='works')render();return snapshot;
}
async function saveGeneratedImageSnapshot(blob,source){
 const accountID=state.accountId,provenance=imageProvenance(source,state.assets);
 if(!(blob instanceof Blob)||blob.type!=='image/png')throw Error('图像模型没有返回 PNG');
 const bitmap=await createImageBitmap(blob);let width,height;try{width=bitmap.width;height=bitmap.height;}finally{bitmap.close();}
 const blobId=uid(),snapshot=snapshotRecord({title:source.title,previewBlobId:blobId,format:'image/png',width,height,sourceProjectID:source.id});
 snapshot.styleTags=[...(source.styleTags||[])];snapshot.tags=[...(source.tags||[])];snapshot.purpose=source.purpose;snapshot.aiGenerated=true;snapshot.imageCreation=provenance;
 if(state.accountId!==accountID)throw Error('账号已变化，未保存到另一个账号');
 await db.stageImport({projects:[snapshot],blobs:[{id:blobId,data:blob}]});if(state.accountId!==accountID)throw Error('账号已变化，未显示到另一个账号');urls.set(blobId,URL.createObjectURL(blob));state.projects.push(snapshot);
 if(state.route==='works')render();return snapshot;
}
async function restorePendingProjects(){const pending=await db.pendingProjects();
  const deleted=new Set(state.trash.filter(x=>x.kind==='project').map(x=>x.item?.id));
  for(const row of pending){if(deleted.has(row.record.id))continue;const index=state.projects.findIndex(p=>p.id===row.record.id);if(index<0)state.projects.push(row.record);else state.projects[index]=state.activeProject?.id===row.record.id?state.activeProject:row.record;}return pending.length;}
async function refresh({background=false,onlyChanged=false,skipCloudRefresh=false}={}){
  const sync=skipCloudRefresh?null:await db.refreshCloud();
  if(onlyChanged&&!sync?.changed)return;
  if(sync?.changed)privateImages.invalidate(sync.allBlobs?undefined:sync.blobIDs);
  const allStores=['assets','series','projects','trash','meta'];
  const changed=background&&onlyChanged&&sync?.incremental&&Array.isArray(sync.changedStores)
    ?new Set(sync.changedStores):null;
  const stores=changed?allStores.filter(store=>changed.has(store)):allStores;
  if(!stores.length)return; // A Blob-only commit has no catalog records to repaint.
  const values=await Promise.all(stores.map(db.all));
  const rows=Object.fromEntries(stores.map((store,index)=>[store,values[index]]));
  for(const store of stores){if(store==='meta'){
      state.userTemplates=journalTemplateRecords(rows.meta);
      state.books=journalBookRecords(rows.meta);
      state.folders=folderRecords(rows.meta);
      state.outsideSettings=rows.meta?.find(x=>x.id===OUTSIDE_META);
      state.inventoryRecords=inventoryRecords(rows.meta);
      if(state.openBookID&&!state.books.some(book=>book.id===state.openBookID))state.openBookID=null;
    }
    else state[store]=rows[store];}
  if(stores.includes('assets'))state.assets=state.assets.filter(entry=>!isCreativePreset(entry));
  const meta=rows.meta;
  // Authenticated account metadata synchronizes display and all AI settings,
  // including provider-specific keys. Never serialize credentials into task ZIPs.
  const syncedPreferences=cloudEnabled&&meta?cloudPreferencesFromMeta(meta):null;
  if(syncedPreferences){
    if(settingsSession)deferredSyncedPreferences=structuredClone(syncedPreferences);
    else{state.preferences=savePreferences(migrateStoredPreferences(syncedPreferences));deferredSyncedPreferences=null;}
  }
  const syncedMatch=cloudEnabled&&meta?cloudMatchingSettingsFromMeta(meta):null;
  if(syncedMatch&&!matchingDefaultsPending&&!matchingDefaultsLocalEdited){
    cloudMatchingDefaults=syncedMatch;
    if(state.route!=='matching')applyMatchingDefaults(state,syncedMatch);
  }
  const syncedAI=cloudEnabled&&meta?cloudAISettingsFromMeta(meta):null;
  if(syncedAI){
    if(settingsSession)deferredSyncedAISettings=structuredClone(syncedAI);
    else{state.aiSettings=saveAISettings(syncedAI);deferredSyncedAISettings=null;}
  }
  if(stores.includes('projects')||stores.includes('trash'))await restorePendingProjects();
  if(cloudEnabled&&stores.includes('projects')&&state.route==='editor'&&state.activeProject){
    const stillExists=state.projects.some(project=>project.id===state.activeProject.id);
    if(!stillExists&&!dirtyProjects.has(state.activeProject.id)&&savingProjects===0&&!state.activeProject.__remoteDeleted){
      state.activeProject.__remoteDeleted=true;
      toast('这本手帐已在另一台设备删除，将按最新云端状态更新。');
    }else if(stillExists&&state.activeProject.__remoteDeleted)delete state.activeProject.__remoteDeleted;
  }
  if(stores.includes('assets')){staticSources.clear();for(const a of state.assets)
    if(a.staticPath)staticSources.set(a.blobId,a.staticPath);}
  if(stores.some(k=>['assets','series','meta'].includes(k)))warmCovers(null,true);
  if(reconcileSelectedRecords(parity,state))
    window.dispatchEvent(new Event('shiye-selection-refresh'));
  if(background){if(shouldRepaintForCollections(state.route,stores,sync?.changedKeys)){
    backgroundViewPending=true;scheduleBackgroundReconcile();}}
  else actionStore.publish('collections/updated',{scope:'collections',keys:stores});
  return meta;
}
let trashSweepActive=false;
async function purgeExpiredTrash(){if(trashSweepActive)return;const entries=expiredTrash(state.trash);if(!entries.length)return;trashSweepActive=true;try{await changeTrash({db,state,ids:entries.map(entry=>entry.id)});if(parity.libraryTab==='trash'||parity.workTab==='trash')render();}catch(error){console.warn('最近删除到期清理待重试',error?.name||error?.message);}finally{trashSweepActive=false;}}
setInterval(()=>{if(foregroundRecentlyActive())void purgeExpiredTrash();},15*60*1000);
async function refineCandidateFrame(candidateFrame,request,{postprocessOnly=false}={}){
  const bitmap=await decodeImageBlob(candidateFrame);
  try{
    const fw=bitmap.width,fh=bitmap.height,maxDim=Math.max(900,Math.min(1600,Number(request.pixels)||900)),
      ratio=Math.min(1,maxDim/Math.max(fw,fh)),aw=Math.max(1,Math.round(fw*ratio)),ah=Math.max(1,Math.round(fh*ratio)),
      canvas=document.createElement('canvas');canvas.width=aw;canvas.height=ah;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(bitmap,0,0,aw,ah);
    const raw=ctx.getImageData(0,0,aw,ah),
      placement=request.placement||{x:0,y:0,width:request.frameWidth||fw,height:request.frameHeight||fh},
      p={x:placement.x*fw/(request.frameWidth||fw),y:placement.y*fh/(request.frameHeight||fh),
        width:placement.width*fw/(request.frameWidth||fw),
        height:placement.height*fh/(request.frameHeight||fh)},
      roughMask=new Uint8Array(request.mask),tw=Math.max(1,request.targetWidth),th=Math.max(1,request.targetHeight);
    // A user-edited rough mask is already defined in the original aligned
    // source coordinates. Without an independently detected physical contour,
    // a physical-only re-recognition must NEVER fill its bounding rectangle
    // (which would erase the user's fine alpha edits).
    if(!postprocessOnly&&request.method==='physical')
      return {mask:roughMask,method:'physical',edgeMethod:'manual-mask-preserved',
        shapeModel:null,apertureCount:0};
    let ml=tw,mt=th,mr=0,mb=0;
    for(let y=0;y<th;y++)for(let x=0;x<tw;x++)if(roughMask[y*tw+x]>0){ml=Math.min(ml,x);mt=Math.min(mt,y);mr=Math.max(mr,x+1);mb=Math.max(mb,y+1);}
    if(mr<=ml||mb<=mt){ml=0;mt=0;mr=tw;mb=th;}
    const localWidth=mr-ml,localHeight=mb-mt,localMask=new Uint8Array(localWidth*localHeight);
    for(let y=0;y<localHeight;y++)
      localMask.set(roughMask.subarray((mt+y)*tw+ml,(mt+y)*tw+mr),y*localWidth);
    const bx=p.x+p.width*ml/tw,by=p.y+p.height*mt/th,bw=p.width*localWidth/tw,bh=p.height*localHeight/th,
      candidate={x:bx/fw,y:by/fh,w:bw/fw,h:bh/fh,fillRatio:.5,seedDensity:.5,recognitionConfidence:0,
        mask:{width:localWidth,height:localHeight,alpha:localMask,topologyPreserved:true}},
      paperWidthMM=request.paperWidthMM||210,paperHeightMM=request.paperHeightMM||297;
    let region;
    if(postprocessOnly){
      let current=request.postprocess?.fillMaskHoles!==false?fillCandidateMaskHoles(candidate):candidate;
      if(request.postprocess?.shapeRegularization!==false){
        const shaped=await visionTask('material-boundary-refine',{pixels:raw.data,width:aw,height:ah,candidates:[current],mode:'postprocess',
          postprocess:{edgePolish:false,shapeRegularization:true,curveSmooth:false,apertures:false},
          chromaEdges:request.preprocess?.chromaEdges!==false});
        current=shaped?.[0]||current;
      }
      if(request.postprocess?.apertures!==false){
        const holed=await visionTask('restore-repeated-apertures',{pixels:raw.data,width:aw,height:ah,candidates:[current],paperWidthMM,paperHeightMM});
        current=holed?.[0]||current;
      }
      region=current;
    }else{
      const pre=request.preprocess||{},
        needs=pre.illumination===true||pre.denoise===true||pre.localContrast===true,
        processed=needs?await visionTask('balance',{pixels:raw.data,width:aw,height:ah,options:pre}):null,
        frame=processed?{data:processed.pixels}:raw,
        profile=recognitionProfile(request.method,request.pixels),
        noPost={fillMaskHoles:false,shapeRegularization:false,apertures:false},
        refined=await profile.refineCandidates({candidates:[candidate],frame,sourceFrame:raw,width:aw,height:ah,paperWidthMM,paperHeightMM,preprocess:pre,postprocess:noPost,onProgress:()=>{}});
      region=refined?.[0];
    }
    if(!region?.mask?.alpha?.length)throw Error(postprocessOnly?'自动修整没有返回可用边界':'没有得到可靠的新边界');

    const full=document.createElement('canvas');full.width=fw;full.height=fh;const fx=full.getContext('2d'),
      mc=document.createElement('canvas');mc.width=region.mask.width;mc.height=region.mask.height;
    const mx=mc.getContext('2d'),mi=mx.createImageData(mc.width,mc.height);
    for(let i=0;i<region.mask.alpha.length;i++){mi.data[i*4]=mi.data[i*4+1]=mi.data[i*4+2]=255;mi.data[i*4+3]=region.mask.alpha[i];}
    mx.putImageData(mi,0,0);
    const rx=Math.round(region.x*fw),ry=Math.round(region.y*fh),rw=Math.max(1,Math.round(region.w*fw)),rh=Math.max(1,Math.round(region.h*fh));
    fx.drawImage(mc,rx,ry,rw,rh);
    const local=document.createElement('canvas');local.width=request.targetWidth;local.height=request.targetHeight;
    const lx=local.getContext('2d',{willReadFrequently:true});lx.drawImage(full,p.x,p.y,p.width,p.height,0,0,local.width,local.height);
    const alpha=lx.getImageData(0,0,local.width,local.height).data,out=new Uint8Array(local.width*local.height);
    for(let i=0;i<out.length;i++)out[i]=alpha[i*4+3];
    if((request.preserveManualEdits===true||request.postprocess?.preserveManualEdits===true)&&
        request.manualBaseMask?.length===roughMask.length)
      for(let i=0;i<out.length;i++)if(Math.abs(roughMask[i]-request.manualBaseMask[i])>15)
        out[i]=roughMask[i];
    return {mask:out,method:postprocessOnly?'postprocess-only':request.method,shapeModel:region.shapeModel||null,edgeMethod:region.edgeMethod||null,apertureCount:region.apertureCount||0};
  }finally{bitmap.close();}
}

async function openCutoutCheck(id,candidate=null){
  const a=candidate?{title:candidate.title}:asset(id);if(!a)return;
  // Native <dialog> stays in the top layer throughout loading and editing.
  // WebKit may render only a backdrop if close() and showModal() are called
  // in the same frame while transitioning from asset-detail settings.
  if(modal.open){
    modal.close();
    await new Promise(resolve=>requestAnimationFrame(resolve));
  }
  // Bind the inspection scale to this material's original segmentation,
  // rather than a global setting the user may have changed after import.
  const importedPixels=(candidate?.processingRecord||a.processingRecord)?.recognitionPixels;
  const wantedPixels=importedPixels||state.preferences.recognitionPixels;
  const editPixels=[900,1200,1600].includes(Number(wantedPixels))
    ?Number(wantedPixels):900;
  let cancelled=false,loadingRoot=createRoot(body);
  const releaseLoading=()=>{if(loadingRoot){loadingRoot.unmount();loadingRoot=null;}};
  const cancelLoading=()=>{cancelled=true;modal.close();queueMicrotask(releaseLoading);};
  const phase=message=>{if(loadingRoot)flushSync(()=>loadingRoot.render(createElement(CutoutLoadingPanel,{pixels:editPixels,phase:message,onCancel:cancelLoading})));};
  phase('');
  modal.classList.remove('cutout-dialog','material-editor-dialog');
  modal.classList.add('cutout-loading-dialog');
  if(!modal.open)showDialog(modal);
  lockPageForDialog(modal);
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  if(cancelled)return;
  try{
  const readTimeout=async promise=>Promise.race([
    promise,new Promise((_,reject)=>setTimeout(()=>
      reject(Error('素材读取超时，请检查 COS 图片和同步状态')),22000))
  ]);
  // Open promptly from a preview, then load the original candidate for the
  // inspection canvas without increasing the brush mask's working size.
  const stored=async blobId=>blobId?readTimeout(cloudEnabled
    ?db.previewBlob(blobId,editPixels)
    :db.get('blobs',blobId).then(row=>row?.data)):null;
  const loadMaskBlob=async blobId=>blobId?readTimeout(db.get('blobs',blobId).then(row=>row?.data)):null;
  const compact=candidate
    ?!!candidate.finalMaskBlob&&!!candidate.candidateFrameBlob
    :!!a.candidateFrameBlobId&&
      (!!a.finalMaskBlobId||Math.abs(a.processingRecord?.displayRotationDegrees||0)<.01);
  const modern=compact&&!!(candidate?.finalMaskBlob||a.finalMaskBlobId);
  // Dispatch all required Blob IDs in the same turn. The cloud store
  // batches simultaneous metadata lookups, rather than serializing 2–4 COS
  // reads before a blank editor can be rendered.
  let [saved,original,recognition,candidateFrame,storedMask]=await Promise.all([
    modern?Promise.resolve(null):Promise.resolve(candidate?.blob||stored(a.blobId)),
    compact?Promise.resolve(null):Promise.resolve(candidate?.originalBlob||stored(a.originalBlobId)),
    compact?Promise.resolve(null):Promise.resolve(candidate?.originalCutoutBlob||stored(a.originalCutoutBlobId)),
    Promise.resolve(candidate?.candidateFrameBlob||stored(a.candidateFrameBlobId)),
    modern?Promise.resolve(candidate?.finalMaskBlob||loadMaskBlob(a.finalMaskBlobId)):Promise.resolve(null)
  ]);
  let finalMaskBlob=modern?storedMask:
    compact&&saved instanceof Blob?await extractAlphaMask(saved):null;
  if(!compact){
    if(!saved&&a.staticPath){const response=await fetch(a.staticPath);if(!response.ok)throw Error('素材图像未能加载，请重试');saved=await response.blob();}
    original||=saved;recognition||=saved;candidateFrame||=original;
    if(!(saved instanceof Blob)||saved.size<8)
      throw Error('原始抠图尚未从云端恢复，不能安全编辑。请在同步完成后重试');
    if(!(original instanceof Blob)||original.size<8)
      throw Error('候选框原始图片未保存完整；为防止颜色或边缘被覆盖，未打开手动抠图');
  }else if(!(candidateFrame instanceof Blob)||candidateFrame.size<8||
            !(finalMaskBlob instanceof Blob)||!finalMaskBlob.size)
    throw Error('候选框 RGB 或最终蒙版尚未完整同步，已保留旧素材，请检查同步后重试');
  if(cancelled||!modal.open)return;
  // Keep one native dialog in the top layer throughout the transition.
  // Closing it here and reopening inside showCutoutEditor can lose the
  // second showModal() on iOS Safari, leaving only the grey backdrop.
  const processing=candidate?.processingRecord||a.processingRecord||{},baseWidth=processing.sourceWidthMM||candidate?.width||a.physicalWidthMM,baseHeight=processing.sourceHeightMM||candidate?.height||a.physicalHeightMM,
    localMethods=recognitionMethodDetails,
    preferredMethod=localMethods.some(item=>item.id===(processing.rerecognition?.method||state.preferences.recognition))?(processing.rerecognition?.method||state.preferences.recognition):'auto';
  const sourceRecord=candidate?state.importRecords.find(record=>
    record.candidateData?.includes(candidate)||record.selectedCandidates?.includes(candidate)||
    record.candidateData?.some(item=>item.region===candidate.region)||
    record.selectedCandidates?.some(item=>item.region===candidate.region)):null;
  const loadFullFrame=async()=>{
    if(candidate?.previewOnly&&sourceRecord?.file){
      let task=cutoutFullFrameJobs.get(candidate);
      if(!task){
        task=(async()=>{
          const resolver=createHighResCandidateResolver();
          try{return (await resolver.resolve(sourceRecord,candidate)).candidateFrameBlob;}
          finally{resolver.dispose();}
        })();
        cutoutFullFrameJobs.set(candidate,task);
        task.catch(()=>{if(cutoutFullFrameJobs.get(candidate)===task)cutoutFullFrameJobs.delete(candidate);});
      }
      return task;
    }
    if(candidate?.candidateFrameBlob instanceof Blob)return candidate.candidateFrameBlob;
    if(candidate?.originalBlob instanceof Blob)return candidate.originalBlob;
    const blobId=a.candidateFrameBlobId||a.originalBlobId;
    return blobId?(await readTimeout(db.get('blobs',blobId)))?.data:null;
  };
  const loadBackgroundPhoto=async()=>{
    if(!processing.backgroundCrop)return null;
    if(sourceRecord?.correctedBitmap)return createImageBitmap(sourceRecord.correctedBitmap);
    if(!a.photoBlobId)return null;
    return (await readTimeout(db.get('blobs',a.photoBlobId)))?.data||null;
  };
  const openEditor=()=>{if(cancelled)return Promise.resolve();releaseLoading();return showCutoutEditor({
    body,modal,original,saved,recognition,candidateFrame,finalMaskBlob,title:a.title,processing,toast,
    editPixels,loadFullFrame,loadBackgroundPhoto,
    isCancelled:()=>cancelled,
    onPhase:phase,
    onLoadInitialMask:compact&&!candidate?async()=>{
      const oldBlob=a.initialMaskBlobId?await loadMaskBlob(a.initialMaskBlobId):
        await stored(a.originalCutoutBlobId)||saved;
      if(!(oldBlob instanceof Blob))throw Error('初始蒙版尚未可用');
      return readAlphaMask(a.initialMaskBlobId?oldBlob:await extractAlphaMask(oldBlob));
    }:null,
    recognitionUI:{methods:localMethods,pixels:recognitionPixelOptions,method:preferredMethod,pixelsValue:editPixels,preprocess:recognitionPreprocessOptions(),postprocess:recognitionPostprocessOptions()},
    onRerecognize:async request=>{
      if(!cloudEnabled)throw Error('细化抠图需要连接云端 SAM2');
      const width=request.targetWidth,height=request.targetHeight;
      const jobId=await submitMaskRefinementJob(request.sourceBlob,request.mask,width,height);
      const regions=await waitForSegmentationJob(jobId);
      const region=regions[0];
      if(regions.length!==1||!region?.mask?.alpha?.length)throw Error('SAM2 没有返回可用的细化结果');
      const resultCanvas=document.createElement('canvas');resultCanvas.width=width;resultCanvas.height=height;
      const maskCanvas=document.createElement('canvas');maskCanvas.width=region.mask.width;maskCanvas.height=region.mask.height;
      const context=maskCanvas.getContext('2d'),pixels=context.createImageData(maskCanvas.width,maskCanvas.height);
      for(let i=0;i<region.mask.alpha.length;i++){
        pixels.data[i*4]=pixels.data[i*4+1]=pixels.data[i*4+2]=255;
        pixels.data[i*4+3]=region.mask.alpha[i];
      }
      context.putImageData(pixels,0,0);
      const x=Math.round(region.x*width),y=Math.round(region.y*height),w=Math.max(1,Math.round(region.w*width)),h=Math.max(1,Math.round(region.h*height));
      resultCanvas.getContext('2d').drawImage(maskCanvas,x,y,w,h);
      const alpha=resultCanvas.getContext('2d').getImageData(0,0,width,height).data,
        out=new Uint8Array(width*height);
      for(let i=0;i<out.length;i++){
        out[i]=alpha[i*4+3];
        if(request.manualBaseMask?.length===out.length&&Math.abs(request.mask[i]-request.manualBaseMask[i])>15)
          out[i]=request.mask[i];
      }
      return {mask:out,method:'sam2-small'};
    },
    onPostprocess:request=>refineCandidateFrame(candidateFrame,request,{postprocessOnly:true}),
    onApply:async(blob,record,originalRecognition,maskBlob)=>{
    const sizeWidth=record.sourceWidthMM??baseWidth,sizeHeight=record.sourceHeightMM??baseHeight;
    const rad=record.displayRotationDegrees*Math.PI/180,width=sizeWidth&&sizeHeight?Math.abs(sizeWidth*Math.cos(rad))+Math.abs(sizeHeight*Math.sin(rad)):null,height=sizeWidth&&sizeHeight?Math.abs(sizeHeight*Math.cos(rad))+Math.abs(sizeWidth*Math.sin(rad)):null;
    const nextProcessing={...record,backgroundCrop:processing.backgroundCrop||null,
      sourceWidthMM:sizeWidth,sourceHeightMM:sizeHeight,
      segmentationMethod:candidate?.region?.segmentationMethod||processing.segmentationMethod||null};
    // Only on deliberate Apply fetch the original high-resolution candidate.
    // Opening the editor never downloads a large RGB PNG and never uploads
    // a high-resolution mask. The 900/1200/1600px alpha is mapped back here.
    const fullRGB=candidate
      ?await loadFullFrame()||candidate.candidateFrameBlob||candidate.originalBlob
      :await db.get('blobs',a.candidateFrameBlobId||a.originalBlobId||a.blobId).then(row=>row?.data);
    if(!(fullRGB instanceof Blob)||!fullRGB.size)
      throw Error('完整候选框原图尚未同步完成；未降低原始素材清晰度');
    let completeFrame=fullRGB;
    if(nextProcessing.backgroundCrop){
      const background=await loadBackgroundPhoto();
      try{completeFrame=await restoreCandidateFrameBlob(fullRGB,background,nextProcessing.backgroundCrop);}
      finally{if(!(background instanceof Blob))background?.close?.();}
    }
    const completePNG=await renderHighResolutionCutout(completeFrame,maskBlob,nextProcessing);
    blob=completePNG;
    if(candidate){
      candidate.originalCutoutBlob||=originalRecognition;candidate.candidateFrameBlob=completeFrame;candidate.finalMaskBlob=maskBlob;candidate.processingRecord=nextProcessing;candidate.blob=blob;candidate.previewOnly=false;URL.revokeObjectURL(candidate.url);candidate.url=URL.createObjectURL(blob);if(width&&height){candidate.width=width;candidate.height=height;}
      for(const rec of state.importRecords){const index=rec.candidateData?.findIndex(c=>c===candidate||c.region===candidate.region);if(index>=0){Object.assign(rec.candidateData[index],candidate);rec.candidateURLs[index]=candidate.url;rec.manualEdits=true;if(state.importStep==='inspect')rec.confirmed=false;}}
      if(state.importRecords[state.importIndex]?.candidateData===state.importCandidateData)state.importCandidateURLs=state.importCandidateData.map(c=>c.url);
      saveActiveImportRecord();
    }else{
      const storedMaterial=await materialStorageBlobs(
        completePNG,completeFrame,width||sizeWidth,height||sizeHeight);
      blob=storedMaterial.cutout;
      const frameId=a.candidateFrameBlobId||uid();
      // Existing imports can retain their original recognition PNG as a
      // lazy baseline. Never download it merely because the user pressed
      // Apply. Fresh imports already have an immutable initial mask.
      const baselineId=a.initialMaskBlobId||
        (a.originalCutoutBlobId?null:uid()),
        nextMaskId=uid();
      const baselineBlob=baselineId&&!a.initialMaskBlobId
        ?finalMaskBlob||await extractAlphaMask(recognition||saved):null;
      const updated={...a,processingRecord:nextProcessing,
        imageHash:'sha256:'+await sha256Hex(await blob.arrayBuffer()),
        physicalWidthMM:width||a.physicalWidthMM,physicalHeightMM:height||a.physicalHeightMM,
        candidateFrameBlobId:frameId,initialMaskBlobId:baselineId,finalMaskBlobId:nextMaskId,
        updatedAt:new Date().toISOString()};
      await refreshImageAttributes(updated,blob);
      await db.transaction(['assets','blobs'],tx=>{
        tx.objectStore('assets').put(updated);
        tx.objectStore('blobs').put({id:a.blobId,data:blob});
        tx.objectStore('blobs').put({id:nextMaskId,data:maskBlob});
        if(baselineBlob)tx.objectStore('blobs').put({id:baselineId,data:baselineBlob});
        tx.objectStore('blobs').put({id:frameId,data:storedMaterial.frame});
      });
      candidateFrame=storedMaterial.frame;
      Object.assign(a,updated);if(urls.has(a.blobId))URL.revokeObjectURL(urls.get(a.blobId));urls.set(a.blobId,URL.createObjectURL(blob));
      const indexAccount=state.accountId;
      if(cloudEnabled)void db.flushProjects().then(()=>
        state.accountId===indexAccount?enqueueMaterialFeatureIndex([a.id]):null)
        .catch(error=>console.warn('素材特征将在下次匹配时补建',error));
    }
    render();toast('素材外观已更新');
  }});};
  try{
    await openEditor();
  }catch(error){
    // After an iOS restart, a local Blob may be present but corrupt while
    // the full original is still recoverable from the private COS
    // object. Retry once with VERIFIED server bytes. Never modify metadata
    // or silently replace the user's already saved cutout.
    if(candidate||!cloudEnabled||!/检查抠图暂无法打开|不可解码|图片原始字节|蒙版.*尺寸/.test(error?.message||''))
      throw error;
    const recover=async(id,current)=>{
      if(!id)return current;
      const fresh=await db.reloadCloudBlob(id);
      return fresh?.data||current;
    };
    try{
      if(compact){
        [candidateFrame,finalMaskBlob]=await Promise.all([
          recover(a.candidateFrameBlobId,candidateFrame),
          modern?recover(a.finalMaskBlobId,finalMaskBlob):
            Promise.resolve(saved instanceof Blob?extractAlphaMask(saved):finalMaskBlob)
        ]);
      }else [saved,original,recognition,candidateFrame]=await Promise.all([
        recover(a.blobId,saved),recover(a.originalBlobId,original),
        recover(a.originalCutoutBlobId,recognition),
        recover(a.candidateFrameBlobId,candidateFrame)
      ]);
      await openEditor();
    }catch(retryError){
      throw Error('重新从云端读取素材原图后仍无法检查抠图：'+
        (retryError?.message||'图片数据损坏')+
        '。当前已保存素材不受影响；请检查同步详情。');
    }
  }
  }catch(error){
    if(!cancelled&&modal.open){
      // Keep the error in a VISIBLE dialog. A toast behind an open modal
      // appears to iPhone users as an endless dark overlay with no page.
      modal.classList.remove('cutout-dialog','material-editor-dialog');
      modal.classList.add('cutout-loading-dialog');
      releaseLoading();
      loadingRoot=createRoot(body);
      flushSync(()=>loadingRoot.render(createElement(CutoutLoadError,{error,onClose:()=>{modal.close();queueMicrotask(releaseLoading);}})));
      console.warn('打开素材抠图失败',error);
    }else if(!cancelled)throw error;
  }
}
function openDetail(id){
  const opened=state.assets.find(item=>item.id===id);if(!opened)return;
  if(isCreativePreset(opened)){toast('预设素材为公共图库，加入创作后可在画布中编辑');return;}
  openOverlay(createElement(AssetEditorDialog,{asset:opened,series:state.series,
    used:usedAssetIDs(state.assets).has(id),
    src:image(opened.blobId)||opened.staticPath,
    onClose:closeOverlay,onSave:async values=>{
      const record=asset(id)||opened;
      const next=assetEditorValue(record,values);
      if(next===record){toast('素材信息未变化');return;}
      const typeChanged=Boolean(next.nonConsumable)!==Boolean(record.nonConsumable);
      const conversion=typeChanged&&record.inventoryRecordTracking!==true?
        planLegacyInventoryConversion(record,state.inventoryRecords,state.projects,next.nonConsumable):null;
      if(conversion&&next.processingRecord?.displayRotationDegrees!==record.processingRecord?.displayRotationDegrees)
        throw Error('请先单独保存显示角度，再切换耗材类型');
      const withInventory=conversion?{...applyMaterialConsumptionMode(next,next.nonConsumable),
        inventoryRecordTracking:true}:next;
      if(conversion)delete withInventory.stockCount;
      const rotated=await applyMaterialDisplayRotation(db,record,withInventory);
      if(conversion){
        const operations=[{store:'assets',action:'put',item:rotated.asset},
          {store:'meta',action:'put',item:conversion.backup},
          ...conversion.removedRecords.map(item=>({store:'meta',action:'delete',id:item.id})),
          ...conversion.revisedRecords.map(item=>({store:'meta',action:'put',item})),
          ...conversion.records.map(item=>({store:'meta',action:'put',item}))];
        await db.stageImport({names:['assets','meta'],operations});
        const removed=new Set(conversion.removedRecords.map(item=>item.id));
        const revisedRecords=new Map(conversion.revisedRecords.map(item=>[item.id,item]));
        state.inventoryRecords=[...state.inventoryRecords.filter(item=>!removed.has(item.id))
          .map(item=>revisedRecords.get(item.id)||item),...conversion.records];
        delete record.stockCount;
      }else if(!rotated.blob)await db.put('assets',next);
      else{
        refreshRotatedMaterial(record.blobId,rotated.blob);
        const indexAccount=state.accountId;
        if(cloudEnabled)void db.flushProjects().then(()=>
          state.accountId===indexAccount?enqueueMaterialFeatureIndex([record.id]):null)
          .catch(error=>console.warn('旋转素材特征将在下次匹配时补建',error));
      }
      Object.assign(record,rotated.asset);
      render();toast('素材信息已保存');
    }}));
}
async function saveMaterialProcessing(id,request){
  const current=asset(id);
  if(!current)throw Error('素材已不存在');
  if(materialProcessingSource(current)!==request.source)
    throw Error('素材抠图已改变，请重新打开素材处理');
  const blobId=request.type==='imprint'?uid():null;
  const result=request.type==='imprint'?{...request.value,blobId}:{...request.value};
  const base=request.type==='tape'&&result.syncKind?
    userMaterialClassification(current,{kind:'tape',kindDetail:null}):current;
  if(request.type==='tape')delete result.syncKind;
  const next=mergeMaterialProcessing(base,request.type,result,request.source);
  const operations=blobId?[{store:'blobs',action:'put',item:{id:blobId,data:request.blob}}]:[];
  operations.push({store:'assets',action:'put',item:next});
  await db.stageImport({names:blobId?['blobs','assets']:['assets'],operations});
  if(blobId){urls.set(blobId,URL.createObjectURL(request.blob));
    void privateImages.primeLocal(blobId,request.blob).catch(console.warn);}
  Object.assign(current,next);
}

const imprintJobs=new WeakMap();
async function ensureCreationImprint(record){
  if(confirmedImprint(record))return;
  if(imprintJobs.has(record))return imprintJobs.get(record);
  const source=materialProcessingSource(record),account=state.accountId;
  const job=(async()=>{
    const url=record.blobId?await privateImages.load(record.blobId,true):record.staticPath;
    if(!url)throw Error('印章原图尚未同步，请稍后重试');
    const raw=await decodeSceneImage(url);
    const request=await prepareCreationImprint(raw,record.kindDetail,source);
    if(state.accountId!==account||asset(record.id)!==record||record.kind!=='seal')
      throw Error('素材已变化，请重新选择');
    if(!confirmedImprint(record))await saveMaterialProcessing(record.id,request);
  })();
  imprintJobs.set(record,job);
  try{await job;}finally{imprintJobs.delete(record);}
}

async function openMaterialProcessing(id){
  const record=asset(id);if(!record?.blobId||!['tape','seal'].includes(record.kind))return;
  const row=await db.get('blobs',record.blobId);
  if(!(row?.data instanceof Blob))throw Error('素材原图尚未同步，暂时无法处理');
  const source=URL.createObjectURL(row.data);
  const close=()=>{closeOverlay();URL.revokeObjectURL(source);};
  openOverlay(createElement(MaterialPostprocessDialog,{asset:record,source,onClose:close,
    onSave:async request=>{
      await saveMaterialProcessing(id,request);
      render();toast(request.type==='imprint'?'印章图案已保存':'胶带纹样已保存');
    }}));
}
function openSeriesEditor(id,folderID=null){
  const virtual=id===OUTSIDE;
  const existing=virtual?outsideSeries(state.outsideSettings):state.series.find(item=>item.id===id);
  const members=virtual?catalogIndex(state).members.get(OUTSIDE):existing?state.assets.filter(item=>item.seriesID===id&&!item.isProjectInternal):[];
  openOverlay(createElement(SeriesEditorDialog,{series:existing,members,
    defaultCoverLayout:state.preferences.seriesCoverLayout,
    source:image,onClose:closeOverlay,onSave:async values=>{
      if(virtual){
        const settings={id:OUTSIDE_META,kind:'libraryOutsideSettings',introduction:values.introduction,
          styleTags:parseTags(values.styleTags),semanticTags:parseTags(values.semanticTags),
          coverLayout:values.coverLayout,coverAssetIDs:values.coverAssetIDs,updatedAt:new Date().toISOString()};
        await db.put('meta',settings);
        state.outsideSettings=settings;render();toast('系列已保存');return;
      }
      const next={folderID,...existing,id:existing?.id||uid(),
        createdAt:existing?.createdAt||new Date().toISOString(),
        title:values.title,introduction:values.introduction,
        styleTags:parseTags(values.styleTags),semanticTags:parseTags(values.semanticTags),
        coverAssetIDs:values.coverAssetIDs,coverAssetID:values.coverAssetID,coverLayout:values.coverLayout,
        updatedAt:new Date().toISOString()};
      await db.put('series',next);
      state.series=existing?state.series.map(item=>item===existing?next:item):[...state.series,next];
      render();toast('系列已保存');
    }}));
}
function openProjectMetadata(){
  const project=state.projects.find(item=>item.id===state.previewProjectID);
  if(!project||project.isDraft)return;
  openOverlay(createElement(ProjectMetadataDialog,{
    project,source:image,onClose:closeOverlay,
    onDelete:()=>moveProjectsToTrash([project.id]),
    onSave:async({title,introduction,coverDesign,coverFile})=>{
      if(!title)throw Error('请填写手帐名称');
      if(!coverFile&&!validCoverDesign(coverDesign))throw Error('请选择有效的封面');
      if(!coverFile&&title===project.title&&introduction===(project.introduction||'')&&
        JSON.stringify(coverDesign)===JSON.stringify(workCoverDesign(project))){
        toast('手帐信息未变化');return;
      }
      const account=state.accountId;
      const coverBlob=coverFile?await prepareWorkCoverImage(coverFile):null;
      if(account!==state.accountId)throw Error('账号已变化，请重新打开手帐信息');
      const blobId=coverBlob?uid():null;
      const next={...project,title,introduction,
        coverDesign:blobId?{kind:'image',blobId}:coverDesign,
        updatedAt:new Date().toISOString()};
      delete next.isTemplate;
      if(coverBlob)await db.transaction(['blobs','projects'],tx=>{
        tx.objectStore('blobs').put({id:blobId,data:coverBlob});
        tx.objectStore('projects').put(next);
      });
      else await db.put('projects',next);
      if(account!==state.accountId)throw Error('账号已变化，请重新打开手帐信息');
      if(coverBlob)urls.set(blobId,URL.createObjectURL(coverBlob));
      Object.assign(project,next);
      render();toast('手帐信息已保存');
    }
  }));
}
async function restoreTrash(id){if(!await changeTrash({db,state,ids:[id],recover:true,awaitStage:awaitTrashStages}))return;render();toast('已恢复');}
function saveActiveImportRecord(){
  const rec=state.importRecords[state.importIndex];if(!rec)return;
  Object.assign(rec,{bitmap:state.importBitmap,file:state.importFile,url:state.importURL,box:structuredClone(state.importBox),corners:state.paperCorners?structuredClone(state.paperCorners):null,correctedBitmap:state.correctedBitmap,correctedURL:state.correctedURL,candidates:state.importCandidates||[],candidateURLs:state.importCandidateURLs||[],candidateData:state.importCandidateData||[],selection:[...(state.importCandidateSelection||[])],wholePaper:state.wholePaper,paperSize:state.paperSize,paperOrientation:state.paperOrientation,balanceLight:state.balanceLight,recognition:state.importRecognition,importMergeSharedCarrier:state.importMergeSharedCarrier,importFillMaskHoles:state.importFillMaskHoles,importShapeRegularization:state.importShapeRegularization,importApertures:state.importApertures,importMaterialColorMode:state.importMaterialColorMode,customImportWidth:state.customImportWidth,customImportHeight:state.customImportHeight});
}
const importPrefetchJobs=new WeakMap();
const importMatchJobs=new WeakMap();
const importPreparedCandidatePromises=new WeakMap();
const cutoutFullFrameJobs=new WeakMap();
let importMatchIndexReady=null;
const importPrefetchControllers=new Set();
const importPrefetchWaiters=new WeakSet();
let importPrefetchRunning=0;
let importBackgroundMatchRunning=0;
let importBatchRevision=0;
async function extractImportCandidate(source,box,region,{mode,widthMM,heightMM,calibrated,index,sourceName='',sourceIndex=0,lighting=null}){
  // Geometry/mask discovery uses the unchanged rectified photo. Both the
  // visible cutout AND the unmasked editing frame use the same output-only RGB
  // correction. Otherwise hand-restoring masked pixels reverts their colours.
  const {cutout,fullColor}=await extractEditableCandidateRGB(source,box,region,{lighting,crop:cropBitmap});
  // alignMaterialPreview rotates and crops both inputs with identical geometry.
  // originalBlob is the editable full-colour source, not the raw camera RGB.
  const aligned=mode==='work'
    ?{blob:cutout,originalBlob:fullColor,candidateFrameBlob:fullColor,candidateFramePlacement:null,degrees:0,widthRatio:1,heightRatio:1}
    :await alignMaterialPreview(cutout,fullColor,initialMaterialRotation(region));
  const crop=candidateCropBounds(source.width,source.height,box,region);
  const width=calibrated?Math.round(((region.orientedBox?.autoDeskew?region.orientedBox.width:region.w))*widthMM*10)/10:null,
    height=calibrated?Math.round(((region.orientedBox?.autoDeskew?region.orientedBox.height:region.h))*heightMM*10)/10:null;
  return {blob:aligned.blob,originalBlob:aligned.originalBlob,candidateFrameBlob:aligned.candidateFrameBlob||aligned.originalBlob,
    url:URL.createObjectURL(aligned.blob),title:importDefaultTitle(sourceName,'material',{sourceIndex,candidateIndex:index}),width,height,alignment:aligned.degrees,
    widthRatio:aligned.widthRatio,heightRatio:aligned.heightRatio,
    processingRecord:{automaticCorrectionDegrees:aligned.degrees,sourceWidthMM:width,sourceHeightMM:height,
      backgroundCrop:{x:crop.x/source.width,y:crop.y/source.height,
        width:crop.w/source.width,height:crop.h/source.height,
        cropWidth:crop.w,cropHeight:crop.h,
        frameWidth:aligned.candidateFramePlacement?.frameWidth||crop.w,
        frameHeight:aligned.candidateFramePlacement?.frameHeight||crop.h,
        rotation:aligned.degrees||0},
      segmentationMethod:region.segmentationMethod||null,
      ...(region.serverContour?{serverContour:true}:{}),
      recognitionPixels:[900,1200,1600].includes(Number(state.preferences.recognitionPixels))
        ?Number(state.preferences.recognitionPixels):900,
      candidateFramePlacement:aligned.candidateFramePlacement||null},region,selected:true};
}
function createHighResCandidateResolver(){
  const prepared=new Map();
  const page=record=>{
    if(!prepared.has(record))prepared.set(record,(async()=>{
      const corners=record.corners||record.autoPaperCorners;
      if(!corners)throw Error('高清素材提取缺少已确认的纸张四角');
      const raw=record.bitmap?.width?record.bitmap:await decodeRecognitionImage(record.file,{research:(record.recognitionDecodeMode||'research')==='research'});
      const ownRaw=raw!==record.bitmap;
      const [pw,ph]=importPaperDimensions({...record,bitmap:raw,corners});
      const existing=record.correctedBitmap?.width>=3500?record.correctedBitmap:null;
      const corrected=existing?null:await rectifyA4Frame(raw,corners,4096,pw/ph);
      const source=existing||corrected.canvas;
      return {source,pw,ph,photoBlob:corrected?.blob||null,dispose:()=>{
        if(corrected?.canvas instanceof HTMLCanvasElement){corrected.canvas.width=0;corrected.canvas.height=0;}
        if(ownRaw){raw.close?.();if(raw instanceof HTMLCanvasElement){raw.width=0;raw.height=0;}}
      }};
    })());
    return prepared.get(record);
  };
  const resolve=async(record,candidate)=>{
    const preparedPage=await page(record),index=(record.selectedCandidates||[]).indexOf(candidate);
    const lighting=record.importMaterialColorMode==='original'?null:await(
      preparedPage.lightingPromise||=(async()=>estimatePageLighting(preparedPage.source,
        (record.selectedCandidates||[]).filter(item=>item.selected).map(item=>item.region)))());
    const extracted=await extractImportCandidate(preparedPage.source,{x:0,y:0,w:1,h:1},candidate.region,{
      mode:state.importMode,widthMM:preparedPage.pw,heightMM:preparedPage.ph,calibrated:true,
      index,sourceName:record.file.name,sourceIndex:state.importRecords.indexOf(record),lighting});
    URL.revokeObjectURL(extracted.url);
    return {...candidate,blob:extracted.blob,originalBlob:extracted.originalBlob,
      candidateFrameBlob:extracted.candidateFrameBlob,processingRecord:extracted.processingRecord,
      previewOnly:false};
  };
  const photo=async record=>{
    if(!(record.corners||record.autoPaperCorners))return record.file;
    const preparedPage=await page(record);
    if(preparedPage.photoBlob)return preparedPage.photoBlob;
    return new Promise((resolve,reject)=>preparedPage.source.toBlob(blob=>
      blob?resolve(blob):reject(Error('校正后照片保存失败')),'image/png'));
  };
  return {resolve,photo,dispose:()=>{for(const value of prepared.values())void value.then(page=>page.dispose()).catch(()=>{});}};
}
async function prepareImportCandidatesInBackground(){
  // Start the final high-resolution extraction while the user reviews the
  // batch. Saving reuses an in-flight result instead of extracting it twice.
  const revision=importBatchRevision,account=state.accountId;
  await new Promise(resolve=>setTimeout(resolve,0));
  for(const record of state.importRecords){
    if(revision!==importBatchRevision||account!==state.accountId)return;
    const candidates=(record.selectedCandidates||[]).filter(item=>item.selected);
    if(!candidates.length)continue;
    const resolver=createHighResCandidateResolver();
    try{
    record.correctedPhotoBlobPromise=resolver.photo(record);
    record.correctedPhotoBlobPromise.catch(error=>console.warn('校正后照片将在保存时重试',error));
    await boundedMap(candidates,2,async candidate=>{
      const originalBlob=candidate.blob,originalRegion=candidate.region;
      const task=(candidate.previewOnly?resolver.resolve(record,candidate):Promise.resolve(null)).then(prepared=>{
        if(revision===importBatchRevision&&account===state.accountId&&
          record.selectedCandidates?.includes(candidate)&&candidate.blob===originalBlob&&
          candidate.region===originalRegion&&candidate.previewOnly&&prepared){
          Object.assign(candidate,{blob:prepared.blob,originalBlob:prepared.originalBlob,
            candidateFrameBlob:prepared.candidateFrameBlob,processingRecord:prepared.processingRecord,
            previewOnly:false});
        }
      }).catch(error=>{console.warn('高清素材将在保存时准备',error);});
      importPreparedCandidatePromises.set(candidate,task);
      await task;
      if(!candidate.previewOnly&&revision===importBatchRevision&&account===state.accountId)
        await primeImportCandidateStorage(candidate,state.preferences?.recognitionPixels)
          .catch(error=>{console.warn('素材保存数据将在保存时准备',error);});
      await new Promise(resolve=>setTimeout(resolve,0));
    });}finally{resolver.dispose();}
  }
}
function importPrefetchSettings(rec){
  return {paperSize:rec.paperSize||state.preferences.paperSize,paperOrientation:rec.paperOrientation||state.preferences.orientation,
    customImportWidth:rec.customImportWidth??state.preferences.customPaperWidth??210,customImportHeight:rec.customImportHeight??state.preferences.customPaperHeight??297,
    wholePaper:true,balanceLight:rec.balanceLight??state.preferences.balanceLight,
    recognition:isUseMaterialsMode(state.importMode)?'auto':rec.recognition||state.preferences.recognition,
    candidateDiscovery:isUseMaterialsMode(state.importMode)?'legacy':rec.candidateDiscovery||state.preferences.candidateDiscovery||'unified',pixels:state.preferences.recognitionPixels||900,
    denoise:state.preferences.recognitionDenoise===true,localContrast:state.preferences.recognitionLocalContrast===true,
    chromaEdges:state.preferences.recognitionChromaEdges!==false,fillMaskHoles:rec.importFillMaskHoles??(state.preferences.recognitionFillMaskHoles!==false),
    mergeSharedCarrier:rec.importMergeSharedCarrier??(state.preferences.mergeSharedCarrier!==false),materialColorMode:rec.importMaterialColorMode||state.preferences.materialColorMode||'auto',mode:state.importMode,
    samPointsPerSide:state.preferences.samPointsPerSide,samCropNLayers:state.preferences.samCropNLayers,
    samGranularity:state.preferences.samGranularity};
}
const isUseMaterialsMode=mode=>mode==='match';
function updateImportPrefetchLabel(rec){
  const index=state.importRecords.indexOf(rec),label=index>=0?view.querySelector(`.queue-item[data-id="${index}"] small`):null;
  if(label&&!rec.confirmed)label.textContent=isUseMaterialsMode(state.importMode)
    ?rec.prefetchStatus==='ready'?'照片已准备':rec.prefetchStatus==='running'?rec.prefetchLabel||'后台校正中':'待校正'
    :rec.prefetchStatus==='ready'?`${rec.candidates.length} 件已预识别`:rec.prefetchStatus==='running'?rec.prefetchLabel||'后台识别中':'待识别';
  if(importPrefetchWaiters.has(rec)&&state.importRecords[state.importIndex]===rec&&rec.prefetchPhase){
    state.importProcessing=rec.prefetchPhase;
    const status=view.querySelector('.import-processing');if(status)status.textContent=rec.prefetchPhase;
  }
}
function setImportPrefetchPhase(rec,phase,label=phase){rec.prefetchPhase=phase;rec.prefetchLabel=label;updateImportPrefetchLabel(rec);}
function wholePhotoCorners(){return [{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];}
async function prefetchImportRecord(rec,settings,revision,signal){
  let bitmap,correctedBitmap,correctedURL,correctedTransportBlob,candidateURLs=[];
  let tick=performance.now();
  const timings={source:'background'};
  const mark=phase=>{const now=performance.now();timings[phase]=Math.round(now-tick);tick=now;rec.processingTimings=timings;};
  const valid=()=>!signal.aborted&&revision===importBatchRevision&&state.importRecords.includes(rec)&&state.route==='import';
  try{
    bitmap=await decodeRecognitionImage(rec.file,{research:settings.candidateDiscovery==='unified',
      onPhase:phase=>{if(valid())setImportPrefetchPhase(rec,phase==='decode'?'正在解码照片…':'正在读取照片…',phase==='decode'?'解码中':'读取中');}});if(!valid())return;
    mark('readAndDecodeMs');
    setImportPrefetchPhase(rec,'正在寻找纸张四角…','找纸角中');
    const initial=importPaperDimensions({...settings,bitmap,corners:null});
    const suggested=(rec.corners||['none','custom'].includes(settings.paperSize))?null:
      await suggestPaperCorners(bitmap,initial[0]/initial[1]).catch(()=>null);
    const preciseCorners=isUseMaterialsMode(settings.mode)?materialMatchPaperCorners(suggested):suggested;
    const detectedCorners=rec.corners||selectCapturedPaperCorners(rec.cameraCorners,preciseCorners);if(!valid())return;
    const corners=detectedCorners||(settings.wholePaper&&settings.paperSize!=='none'&&
      !isUseMaterialsMode(settings.mode)?wholePhotoCorners():null);
    mark('paperCornersMs');
    const [pw,ph]=importPaperDimensions({...settings,bitmap,corners});
    if((corners&&settings.paperSize!=='none')||
      (isUseMaterialsMode(settings.mode)&&settings.wholePaper)){
      // Material-use matching needs a compact page. Full-resolution material
      // extraction is reserved for workflows that actually import cutouts.
      setImportPrefetchPhase(rec,'正在校正纸张…','校正中');
      const correction=rectifyA4Frame(bitmap,corners||wholePhotoCorners(),isUseMaterialsMode(settings.mode)?1800:isComputeRecognition(settings.recognition)?1024:4096,
        pw>0&&ph>0?pw/ph:bitmap.width/bitmap.height);
      queueMicrotask(scheduleImportPrefetch);
      const corrected=await correction;
      correctedBitmap=corrected.canvas;correctedTransportBlob=corrected.blob;
      correctedURL=URL.createObjectURL(corrected.blob);if(!valid())return;
    }
    mark('rectifyMs');
    const source=correctedBitmap||bitmap,box=correctedBitmap?{x:0,y:0,w:1,h:1}:rec.box||{x:0,y:0,w:1,h:1};
    let candidates;
    if(isUseMaterialsMode(settings.mode)){
      // Both material-use routes verify locations against the indexed library.
      // Full-page SAM and candidate previews are unnecessary for this review.
      candidates=[];
      mark('matchPreparationMs');
    }else if(isComputeRecognition(settings.recognition)){
      if(!correctedBitmap)throw Error('分割模型识别需要先完成页面矫正');
      const paperRatio=pw/ph,imageRatio=source.width/source.height;
      if(settings.paperSize!=='custom'&&Math.abs(imageRatio-paperRatio)/paperRatio>.03)throw Error('预识别的纸张长短边方向不一致');
      const inputSize=samInputSize(source.width,source.height);
      const correctedBlob=source.width===inputSize.width&&source.height===inputSize.height
        ?correctedTransportBlob:(await samInputBlob(source)).blob;
      if(!valid())return;
      const options={model:settings.recognition,pointsPerSide:settings.samPointsPerSide,
        cropNLayers:settings.samCropNLayers,granularity:settings.samGranularity,
        preprocessing:{illumination:settings.balanceLight,denoise:settings.denoise,localContrast:settings.localContrast}};
      setImportPrefetchPhase(rec,'正在上传矫正图…','上传中');
      const jobId=await submitSegmentationJob(correctedBlob,{...options,
        encodePage:correctedBlob===correctedTransportBlob?()=>losslessPageBlob(source,correctedBlob):null});
      mark('submitMs');
      rec.computeJobId=jobId;rec.computeJobSignature=JSON.stringify(options);
      rec.computeJobBitmap=source;rec.computeSourceJobId=jobId;rec.computeSourceBitmap=source;
      rec.computeSourceSignature=JSON.stringify(corners)+'|'+source.width+'x'+source.height;
      rec.computeInputSize=inputSize;
      // Release the large camera decode while CloudBase/GPU work continues.
      bitmap?.close?.();if(bitmap instanceof HTMLCanvasElement){bitmap.width=0;bitmap.height=0;}
      bitmap=null;
      queueMicrotask(scheduleImportPrefetch);
      setImportPrefetchPhase(rec,'拾页计算服务器正在分割…','分割中');
      candidates=await waitForSegmentationJob(jobId,{signal,onStatus:status=>{
        if(!valid())return;
        const phase=status==='queued'?['任务已提交，等待计算服务器…','排队中']:
          status==='running'?['拾页计算服务器正在分割…','分割中']:
          status==='completed'?['正在下载分割结果…','下载结果中']:
          status==='waiting-for-network'?['网络中断，等待恢复…','等待网络']:
          status==='wake-failed'?['任务已排队，计算服务器通知暂不可用，正在重试…','等待通知']:
          status==='wake-auth-required'?['登录已过期，任务已保存；请重新登录后继续','请重新登录']:null;
        if(phase&&rec.prefetchPhase!==phase[0])setImportPrefetchPhase(rec,...phase);
      }});
      mark('serverAndResultMs');
      rec.computeBackgrounds=candidates.backgrounds||[];
      if(!valid())return;
      setImportPrefetchPhase(rec,'正在整理分割区域…','整理中');
      rec.computeRawCandidates=[...candidates];rec.computeHiddenCandidates=[...candidates];
      candidates=postprocessSamCandidates(rec.computeRawCandidates,{
        mergeSharedCarrier:settings.mergeSharedCarrier,smart:settings.fillMaskHoles,
        backgrounds:rec.computeBackgrounds});
      if(!valid())return;
      mark('postprocessMs');
      rec.computeJobId=null;
    }else{
      setImportPrefetchPhase(rec,'正在识别素材…','识别中');
      candidates=await detectPaperCandidates(source,box,6,{balanceLight:settings.balanceLight,paperRectified:!!correctedBitmap,paperWidthMM:pw,paperHeightMM:ph,
        recognition:settings.recognition,candidateDiscovery:settings.candidateDiscovery,recognitionPixels:settings.pixels,
        recognitionSource:correctedBitmap&&corners?{bitmap,corners}:null,
        recognitionPreprocess:{illumination:settings.balanceLight,denoise:settings.denoise,localContrast:settings.localContrast,chromaEdges:settings.chromaEdges},
        recognitionPostprocess:{fillMaskHoles:settings.fillMaskHoles,shapeRegularization:settings.fillMaskHoles,apertures:settings.fillMaskHoles},mergeSharedCarrier:settings.mergeSharedCarrier,
        onDiagnostic:trace=>{if(valid())rec.recognitionDiagnostic=trace;},
        onAnalysis:analysis=>{if(valid())rec.recognitionAnalysis=analysis;}});if(!valid())return;
      mark('recognitionMs');
    }
    // The hybrid model already applies its own proposal policy. A second
    // physical-size cutoff here silently hid narrow black-card materials.
    if(!isComputeRecognition(settings.recognition))candidates=filterAutomaticMaterialBoxes(candidates,
      {paperWidthMM:pw,paperHeightMM:ph,enabled:importHasMeasuredPaper(settings)});
    // Build compact review thumbnails while this page is in the background.
    // Waiting until it is opened made a pre-recognized 21-item page take eight
    // more seconds to inspect on the live site. Final save still re-extracts
    // SAM materials from the original photo at full resolution.
    const sam=isComputeRecognition(settings.recognition);
    setImportPrefetchPhase(rec,isUseMaterialsMode(settings.mode)?'正在准备素材匹配…':'正在生成素材预览…',
      isUseMaterialsMode(settings.mode)?'准备匹配中':'生成预览中');
    const calibrated=importHasMeasuredPaper(settings)&&(correctedBitmap||settings.wholePaper);
    const lighting=!isUseMaterialsMode(settings.mode)&&settings.materialColorMode!=='original'&&correctedBitmap
      ?await estimatePageLighting(source,candidates):null;
    const candidateData=await boundedMap(candidates,3,async(region,index)=>{
      if(!valid())return null;
      const candidate=await extractImportCandidate(source,box,region,{mode:settings.mode,widthMM:pw,heightMM:ph,calibrated,index,sourceName:rec.file.name,sourceIndex:state.importRecords.indexOf(rec),lighting});
      if(sam)candidate.previewOnly=true;
      candidateURLs[index]=candidate.url;
      return candidate;
    });
    if(!valid())return;
    mark('previewsMs');
    const keepBitmap=!sam&&!isUseMaterialsMode(settings.mode);
    Object.assign(rec,{bitmap:keepBitmap?bitmap:null,recognitionDecodeMode:settings.candidateDiscovery==='unified'?'research':'legacy',autoPaperCorners:corners&&!rec.corners?structuredClone(corners):null,correctedBitmap,correctedURL,
      appliedCorners:correctedBitmap?JSON.stringify(corners):null,
      appliedPaperRatio:correctedBitmap?(pw>0&&ph>0?pw/ph:bitmap?.width/bitmap?.height):null,backgroundDetected:!!correctedBitmap,
      candidates,candidateData,candidateURLs,selection:candidates.map((_,i)=>i),prefetchStatus:'ready',prefetchPhase:null,prefetchLabel:null});
    if(keepBitmap)bitmap=null;
    correctedBitmap=correctedURL=null;candidateURLs=[];updateImportPrefetchLabel(rec);
  }finally{
    bitmap?.close?.();if(bitmap instanceof HTMLCanvasElement){bitmap.width=0;bitmap.height=0;}
    correctedBitmap?.close?.();if(correctedURL)URL.revokeObjectURL(correctedURL);
    for(const url of candidateURLs)URL.revokeObjectURL(url);
  }
}
function scheduleImportPrefetch(){
  if(importPrefetchRunning>=2)return;
  if(state.route!=='import'||state.importStep!=='inspect'||state.importMode==='snapshot')return;
  // Queue every remaining page, one compact upload at a time. The GPU keeps
  // working while the user reviews any photo; results stay on their records.
  const rec=state.importRecords.find((item,index)=>index!==state.importIndex&&
    !item.confirmed&&item.prefetchStatus!=='ready'&&!item.candidateData?.length&&
    // Foreground matching already owns this corrected photo. Re-prefetching it
    // replaces the object URL and invalidates the match cache on revisit.
    !(isUseMaterialsMode(state.importMode)&&item.correctedURL)&&!importPrefetchJobs.has(item));
  if(!rec||rec.confirmed||rec.candidateData?.length||importPrefetchJobs.has(rec))return;
  const settings=importPrefetchSettings(rec),revision=importBatchRevision;
  const controller=new AbortController();
  importPrefetchControllers.add(controller);importPrefetchRunning++;
  rec.prefetchStatus='running';updateImportPrefetchLabel(rec);
  setImportPrefetchPhase(rec,'正在读取照片…','读取中');
  const promise=prefetchImportRecord(rec,settings,revision,controller.signal).catch(error=>{if(revision===importBatchRevision&&!controller.signal.aborted){rec.prefetchStatus='failed';updateImportPrefetchLabel(rec);console.warn('下一张照片后台识别失败，切换时重试',error);}}).finally(()=>{
    importPrefetchControllers.delete(controller);importPrefetchRunning--;
    if(revision===importBatchRevision){
      queueMicrotask(scheduleImportPrefetch);
      queueMicrotask(scheduleImportBackgroundMatch);
    }
  });
  importPrefetchJobs.set(rec,{promise,signature:JSON.stringify(settings)});
  // Fill both background slots immediately. Previously the second photo
  // waited for the first background photo to finish unless another UI event
  // happened to schedule the queue again.
  queueMicrotask(scheduleImportPrefetch);
}
function scheduleImportBackgroundMatch(){
  if(importBackgroundMatchRunning>=2||state.route!=='import'||
    state.importStep!=='inspect'||!isUseMaterialsMode(state.importMode))return;
  const record=state.importRecords.find((item,index)=>index!==state.importIndex&&
    !item.confirmed&&item.correctedURL&&item.prefetchStatus==='ready'&&
    !item.matchResult&&item.matchStatus!=='failed'&&!importMatchJobs.has(item));
  if(!record)return;
  const revision=importBatchRevision;
  importBackgroundMatchRunning++;
  void Promise.resolve(startImportJournalMatch(record)).catch(error=>{
    console.warn('下一张照片后台匹配失败，打开时可重试',error);
  }).finally(()=>{
    if(revision!==importBatchRevision)return;
    importBackgroundMatchRunning--;
    queueMicrotask(scheduleImportBackgroundMatch);
  });
  queueMicrotask(scheduleImportBackgroundMatch);
}
function resetImportBatch(){
  state.fileContinuation=null;
  // Dispose only photo-owned resources, not the shared model/Worker. Saved
  // library images have independent object URLs maintained by the store.
  state.importLoadGeneration=(state.importLoadGeneration||0)+1;
  importBatchRevision++;
  importMatchIndexReady=null;
  importBackgroundMatchRunning=0;
  for(const controller of importPrefetchControllers)controller.abort();
  discardPaperPreview();
  const bitmaps=new Set(),objectURLs=new Set();
  for(const r of state.importRecords){for(const b of [r.bitmap,r.correctedBitmap])if(b)bitmaps.add(b);for(const u of [r.url,r.correctedURL,...(r.candidateURLs||[])])if(u)objectURLs.add(u);}
  for(const b of bitmaps)b.close?.();for(const u of objectURLs)URL.revokeObjectURL(u);
  Object.assign(state,{importStep:'inspect',importDirect:false,importExitPending:false,importRecords:[],importIntake:{batch:{mode:'per-photo'},photos:{}},importIndex:0,importFile:null,importBitmap:null,importURL:null,correctedBitmap:null,correctedURL:null,paperCorners:null,paperAdjustmentOriginalCorners:null,importCandidates:[],importCandidateURLs:[],importCandidateData:[],importCandidateSelection:new Set(),importSamDisplayMode:'boxes',importSamMerging:false,importSamMergeSelection:new Set(),importRegionDraft:null,importProcessing:'',importOrganizing:false,importSavedCount:0,showManualBox:false,showCorrectionPreview:false,editingPaperCorners:false,importBatchSeriesID:null,importBatchDeductStock:state.preferences.matchDeductStockDefault!==false,importBatchWorkSaveAssets:false,importBatchWorkPaperPattern:'plain',importBatchWorkPaperColor:'#fcfaf0'});
}
function openImportGallery(mode){
  const returnRoute=state.route;
  const direct=mode==='direct',importMode=direct?'material':mode;
  if(state.importMode===importMode&&state.importDirect===direct&&state.importStep==='inspect'&&state.importRecords.length){
    state.importReturnRoute=returnRoute;route('import');return;
  }
  if((state.importMode!==importMode||state.importDirect!==direct)&&state.importStep!=='done'&&state.importRecords.length&&
    !confirm('上一批照片尚未保存。开始另一种导入会放弃上一批，继续吗？'))return;
  resetImportBatch();state.importMode=importMode;state.importDirect=direct;state.importReturnRoute=returnRoute;
  preparePhotoImport();
  if(direct)state.importIntake={batch:{mode:'new',lastBatchMode:'new'},photos:{}};
  route('import');
}
async function switchImportRecord(index,skipSave=false){
  if(!skipSave)saveActiveImportRecord();const rec=state.importRecords[index];if(!rec)return;
  const generation=state.importLoadGeneration=(state.importLoadGeneration||0)+1,isCurrent=()=>state.route==='import'&&state.importLoadGeneration===generation;
  state.importIndex=index;state.importFile=rec.file;state.importBitmap=rec.bitmap||null;state.importURL=rec.url;state.importBox=rec.box||{x:0,y:0,w:1,h:1};
  state.wholePaper=true;state.paperSize=rec.paperSize==='none'?'custom':rec.paperSize||state.preferences.paperSize;state.paperOrientation=rec.paperOrientation||state.preferences.orientation;state.balanceLight=rec.balanceLight??state.preferences.balanceLight;state.importMergeSharedCarrier=rec.importMergeSharedCarrier??(state.preferences.mergeSharedCarrier!==false);state.importFillMaskHoles=rec.importFillMaskHoles??(state.preferences.recognitionFillMaskHoles!==false);state.importShapeRegularization=true;state.importApertures=rec.importApertures??(state.preferences.recognitionApertures!==false);state.importMaterialColorMode=rec.importMaterialColorMode||state.preferences.materialColorMode||'auto';state.importRecognition=isUseMaterialsMode(state.importMode)?'auto':publicSite?'fastsam-sam2-small':rec.recognition||state.preferences.recognition;state.customImportWidth=rec.paperSize==='none'?0:rec.customImportWidth??state.preferences.customPaperWidth??210;state.customImportHeight=rec.paperSize==='none'?0:rec.customImportHeight??state.preferences.customPaperHeight??297;
  state.paperCorners=rec.corners||null;
  state.correctedBitmap=rec.correctedBitmap||null;state.correctedURL=rec.correctedURL||null;state.importCandidates=rec.candidates||[];state.importCandidateURLs=rec.candidateURLs||[];state.importCandidateData=rec.candidateData||[];state.importCandidateSelection=new Set(rec.selection||[]);state.showManualBox=false;state.showCorrectionPreview=false;state.editingPaperCorners=false;discardPaperPreview();
  state.importSamMergeSelection=new Set();state.importSamMerging=false;
  state.importRegionDraft=null;state.paperAdjustmentOriginalCorners=null;
  const progress=message=>{state.importProcessing=message;const status=view.querySelector('.import-processing');if(status)status.textContent=message;};
  let tick=performance.now();
  const timings={source:'foreground'};
  const mark=phase=>{const now=performance.now();timings[phase]=Math.round(now-tick);tick=now;rec.processingTimings=timings;};
  state.importProcessing=state.importMode==='snapshot'?'正在读取页面…':isComputeRecognition(state.importRecognition)?'正在读取照片…':'正在读取照片并加载本机识别引擎…';render();
  // Paint the selected photo before decoding, engine initialization or warp.
  await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
  tick=performance.now();
  try{
  const job=importPrefetchJobs.get(rec);
  if(job){
    importPrefetchWaiters.add(rec);
    progress(rec.prefetchPhase||'正在等待后台识别…');
    try{await job.promise;}finally{importPrefetchWaiters.delete(rec);}
    if(rec.processingTimings?.source==='background')rec.processingTimings.switchWaitMs=Math.round(performance.now()-tick);
    if(!isCurrent())return;
    if(job.signature!==JSON.stringify(importPrefetchSettings(rec))){
      rec.bitmap?.close?.();rec.correctedBitmap?.close?.();if(rec.correctedURL)URL.revokeObjectURL(rec.correctedURL);
      for(const url of rec.candidateURLs||[])URL.revokeObjectURL(url);
      Object.assign(rec,{bitmap:null,correctedBitmap:null,correctedURL:null,autoPaperCorners:null,candidates:[],candidateData:[],candidateURLs:[],selection:[],prefetchStatus:null,recognitionAnalysis:null});
    }
    importPrefetchJobs.delete(rec);
    state.paperCorners=rec.corners||rec.autoPaperCorners||null;state.correctedBitmap=rec.correctedBitmap||null;state.correctedURL=rec.correctedURL||null;
    state.importCandidates=rec.candidates||[];state.importCandidateData=rec.candidateData||[];state.importCandidateURLs=rec.candidateURLs||[];state.importCandidateSelection=new Set(rec.selection||[]);
  }
  const researchDecode=!isUseMaterialsMode(state.importMode)&&(state.preferences.candidateDiscovery||'unified')==='unified';
  const decodeMode=researchDecode?'research':'legacy';
  if(rec.bitmap&&rec.recognitionDecodeMode!==decodeMode){
    rec.bitmap.close?.();rec.correctedBitmap?.close?.();
    if(rec.correctedURL)URL.revokeObjectURL(rec.correctedURL);
    for(const url of rec.candidateURLs||[])URL.revokeObjectURL(url);
    Object.assign(rec,{bitmap:null,correctedBitmap:null,correctedURL:null,autoPaperCorners:null,candidates:[],candidateData:[],candidateURLs:[],selection:[],prefetchStatus:null,recognitionAnalysis:null});
    Object.assign(state,{importBitmap:null,correctedBitmap:null,correctedURL:null,importCandidates:[],importCandidateData:[],importCandidateURLs:[],importCandidateSelection:new Set()});
  }
  const bitmap=rec.bitmap||await decodeRecognitionImage(rec.file,{research:researchDecode,
    onPhase:phase=>{if(isCurrent())progress(phase==='decode'?'正在解码照片…':'正在读取照片…');}});rec.bitmap=bitmap;
  if(rec.processingTimings?.source==='background')rec.processingTimings.switchDecodeMs=Math.round(performance.now()-tick);
  else mark('readAndDecodeMs');
  rec.recognitionDecodeMode=decodeMode;if(!isCurrent())return;state.importBitmap=bitmap;
  progress('正在自动寻找纸张四角…');
  const suggested=(rec.corners||rec.autoPaperCorners||['none','custom'].includes(state.paperSize)||
    isUseMaterialsMode(state.importMode)&&rec.prefetchStatus==='ready'&&rec.correctedBitmap)?null:
    await suggestPaperCorners(bitmap,(()=>{const [pw,ph]=paperDimensions();return pw/ph;})()).catch(()=>null);
  const preciseCorners=isUseMaterialsMode(state.importMode)?materialMatchPaperCorners(suggested):suggested;
  const detectedCorners=rec.corners||rec.autoPaperCorners||selectCapturedPaperCorners(rec.cameraCorners,preciseCorners);if(!isCurrent())return;
  state.paperCorners=detectedCorners||(state.wholePaper&&state.paperSize!=='none'&&
    !isUseMaterialsMode(state.importMode)?wholePhotoCorners():null);
  if(rec.processingTimings?.source!=='background')mark('paperCornersMs');
  if(!rec.corners&&state.paperCorners)rec.autoPaperCorners=structuredClone(state.paperCorners);
  progress('正在进行透视校正…');
  if(!state.correctedBitmap&&((state.paperCorners&&state.paperSize!=='none')||
    (isUseMaterialsMode(state.importMode)&&state.wholePaper))){
    const [pw,ph]=paperDimensions();
    const correction=rectifyA4Frame(state.importBitmap,state.paperCorners||wholePhotoCorners(),
      isUseMaterialsMode(state.importMode)?1800:isComputeRecognition(state.importRecognition)?1024:4096,
      pw>0&&ph>0?pw/ph:state.importBitmap.width/state.importBitmap.height);
    queueMicrotask(scheduleImportPrefetch);
    const {canvas,blob}=await correction;
    if(!isCurrent())return;
    state.correctedBitmap=canvas;state.correctedURL=URL.createObjectURL(blob);rec.appliedCorners=JSON.stringify(state.paperCorners);rec.appliedPaperRatio=pw>0&&ph>0?pw/ph:state.importBitmap.width/state.importBitmap.height;rec.backgroundDetected=true;
    rec.computeInputBlob=blob;rec.computeInputBitmap=canvas;
  }
  if(rec.processingTimings?.source!=='background')mark('rectifyMs');
  if(!isCurrent())return;
  if(state.importMode==='snapshot'){
    state.importCandidates=[];state.importCandidateData=[];state.importCandidateURLs=[];
    state.importCandidateSelection=new Set();
    saveActiveImportRecord();render();
  }else{
    progress(isUseMaterialsMode(state.importMode)?'正在准备素材匹配…':'正在识别并提取素材…');saveActiveImportRecord();render();
    if(isUseMaterialsMode(state.importMode)){
      state.importCandidates=[];state.importCandidateData=[];state.importCandidateURLs=[];
      state.importCandidateSelection=new Set();saveActiveImportRecord();render();
    }else if(rec.prefetchStatus==='ready'&&state.importCandidates.length&&!state.importCandidateData.length&&state.importStep==='inspect')
      await refreshImportCandidates(state.importCandidates);
    else if(rec.prefetchStatus!=='ready'&&!state.importCandidates.length&&state.importStep==='inspect')await previewCrop();
    if(rec.processingTimings?.source!=='background')mark('recognitionAndPreviewsMs');
  }
  }finally{if(isCurrent()){state.importProcessing='';render();queueMicrotask(scheduleImportPrefetch);
    if(isUseMaterialsMode(state.importMode)&&rec.correctedURL)void startImportJournalMatch(rec);}}
}
function discardPaperPreview(){if(state.paperPreviewBitmap!==state.correctedBitmap)state.paperPreviewBitmap?.close?.();if(state.paperPreviewURL&&state.paperPreviewURL!==state.correctedURL)URL.revokeObjectURL(state.paperPreviewURL);state.paperPreviewBitmap=null;state.paperPreviewURL=null;state.paperPreviewApplied=false;}
function cancelPaperAdjustment(){
  discardPaperPreview();
  state.paperCorners=state.paperAdjustmentOriginalCorners?structuredClone(state.paperAdjustmentOriginalCorners):null;
  state.paperAdjustmentOriginalCorners=null;
  state.showCorrectionPreview=false;state.editingPaperCorners=false;
  saveActiveImportRecord();render();
}
async function rotateImportPhoto(){
  if(!state.importBitmap)return;const rec=state.importRecords[state.importIndex];
  if(rec.manualEdits&&!confirm('旋转会重新识别这张照片并舍弃候选编辑，继续吗？'))return;
  const bitmap=state.importBitmap,canvas=document.createElement('canvas');canvas.width=bitmap.height;canvas.height=bitmap.width;const ctx=canvas.getContext('2d');ctx.translate(canvas.width,0);ctx.rotate(Math.PI/2);ctx.drawImage(bitmap,0,0);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error('旋转图像失败');
  const old=state.paperCorners;
  resetPaperCorrection(state);
  state.editingPaperCorners=false;
  for(const url of rec.candidateURLs||[])URL.revokeObjectURL(url);
  importPrefetchJobs.delete(rec);
  Object.assign(rec,{correctedBitmap:null,correctedURL:null,appliedCorners:null,appliedPaperRatio:null,autoPaperCorners:null,
    candidates:[],candidateData:[],candidateURLs:[],selection:[],prefetchStatus:null,
    computeJobId:null,computeJobBitmap:null,computeSourceJobId:null,computeSourceBitmap:null,
    computeInputBlob:null,computeInputBitmap:null,computeBackgrounds:[],recognitionAnalysis:null,
    backgroundDetected:false});
  rec.originalFile||=rec.file;
  const rotatedName=rec.file.name.replace(/\.[^.]+$/, '')+'.png';
  rec.file=new File([blob],rotatedName,{type:'image/png'});
  const oldURL=rec.url;rec.url=URL.createObjectURL(blob);
  state.paperCorners=old?[old[3],old[0],old[1],old[2]].map(p=>({x:1-p.y,y:p.x})):null;
  if(state.paperOrientation==='landscape')state.paperOrientation='portrait';
  else if(state.paperOrientation==='portrait')state.paperOrientation='landscape';
  state.importBitmap=canvas;rec.bitmap=canvas;
  rec.recognitionDecodeMode=(state.preferences.candidateDiscovery||'unified')==='unified'?'research':'legacy';
  state.importFile=rec.file;state.importURL=rec.url;state.importCandidates=[];state.importCandidateData=[];state.importCandidateURLs=[];state.importCandidateSelection=new Set();rec.confirmed=false;rec.manualEdits=false;
  rec.recognitionAnalysis=null;rec.computeRawCandidates=null;rec.computeHiddenCandidates=null;rec.computeBackgrounds=[];
  rec.matchResult=null;rec.matchSelected=null;rec.matchInventorySelected=null;rec.matchSignature=null;
  rec.matchUseOverrides={};rec.matchOverrides={};rec.matchAddedAssetIds=new Set();
  saveActiveImportRecord();
  bitmap.close?.();
  if(bitmap instanceof HTMLCanvasElement){bitmap.width=0;bitmap.height=0;}
  try{await switchImportRecord(state.importIndex,true);}
  finally{URL.revokeObjectURL(oldURL);}
}
async function previewCorrection(){
  if(!state.importBitmap)return;discardPaperPreview();const [pw,ph]=paperDimensions();
  const rec=state.importRecords[state.importIndex];
  if(correctionMatches(rec)&&state.correctedBitmap){
    state.paperPreviewBitmap=state.correctedBitmap;state.paperPreviewURL=state.correctedURL;
    state.showCorrectionPreview=true;state.editingPaperCorners=false;state.paperPreviewApplied=true;render();return;
  }
  const {canvas,blob}=await rectifyA4Frame(state.importBitmap,state.paperCorners,
    isUseMaterialsMode(state.importMode)?1800:isComputeRecognition(state.importRecognition)?1536:4096,pw/ph);state.paperPreviewBitmap=canvas;state.paperPreviewURL=URL.createObjectURL(blob);state.showCorrectionPreview=true;state.editingPaperCorners=false;state.paperPreviewApplied=false;render();
}
async function applyPaperPreview(){
  const rec=state.importRecords[state.importIndex];if(!state.paperPreviewBitmap)return;
  if(correctionMatches(rec)&&state.correctedBitmap){state.showCorrectionPreview=false;state.editingPaperCorners=false;state.paperAdjustmentOriginalCorners=null;discardPaperPreview();render();return;}
  if(rec.manualEdits&&!confirm('重新校正会舍弃本照片的名称、手动选框和修补结果并重新识别，继续吗？'))return;
  state.correctedBitmap?.close?.();if(state.correctedURL)URL.revokeObjectURL(state.correctedURL);
  const [pw,ph]=paperDimensions();
  state.correctedBitmap=state.paperPreviewBitmap;state.correctedURL=state.paperPreviewURL;state.paperPreviewBitmap=null;state.paperPreviewURL=null;state.paperPreviewApplied=false;state.showCorrectionPreview=false;state.editingPaperCorners=false;state.paperAdjustmentOriginalCorners=null;rec.correctedBitmap=state.correctedBitmap;rec.correctedURL=state.correctedURL;rec.appliedCorners=JSON.stringify(state.paperCorners);rec.appliedPaperRatio=pw/ph;rec.backgroundDetected=true;rec.manualEdits=false;rec.confirmed=false;
  if(isUseMaterialsMode(state.importMode)){
    rec.matchResult=null;rec.matchSignature=null;rec.matchStatus='matching';
    rec.matchSelected=null;rec.matchInventorySelected=null;rec.matchUseOverrides={};
    rec.matchOverrides={};rec.matchAddedAssetIds=new Set();
    rec.manualMatchBoxes=[];
    rec.computeSourceJobId=null;
  }
  rec.recognitionAnalysis=null;rec.computeRawCandidates=null;rec.computeHiddenCandidates=null;rec.computeBackgrounds=[];
  state.importProcessing=state.importMode==='snapshot'?'正在更新校正后的页面…':
    isUseMaterialsMode(state.importMode)?'正在按新校正结果匹配…':'正在按新校正结果识别…';render();
  try{if(state.importMode!=='snapshot')await previewCrop();toast(state.importMode==='snapshot'?'已使用校正结果':
    isUseMaterialsMode(state.importMode)?'已使用校正结果，正在重新匹配':'已使用校正结果，候选素材已更新');}
  finally{state.importProcessing='';if(state.route==='import')render();}
}
async function openManualImportBox(){
  if(state.importMode==='snapshot')return;
  if(state.paperPreviewBitmap)await applyPaperPreview();
  if(state.paperPreviewBitmap)return;
  const rec=state.importRecords[state.importIndex];
  if(isUseMaterialsMode(state.importMode)&&!rec?.correctedURL){
    toast('请先完成页面矫正，再调整匹配框');return;
  }
  if(isComputeRecognition(state.importRecognition)&&!correctionMatches(rec)){
    toast('请先预览并应用当前纸张四角，再手动补框');return;
  }
  state.showManualBox=true;render();
}
async function mergeSelectedImportRegions(){
  if(state.importProcessing)return;
  const selected=[...(state.importSamMergeSelection||[])];
  if(selected.length<2){toast('请至少点选两个彩色区域');return;}
  try{
    const record=state.importRecords[state.importIndex];
    state.importRegionDraft=planRegionMerge(state.importCandidates,selected,record.computeBackgrounds||[],
      state.correctedBitmap||state.importBitmap,state.importFillMaskHoles!==false);
    state.importSamDisplayMode='regions';render();
  }catch(error){toast('区域合并失败：'+error.message);}
}
function beginSplitImportRegion(){
  const selected=[...(state.importSamMergeSelection||[])];
  if(selected.length!==1){toast('请先选中一件素材');return;}
  state.importRegionDraft=planRegionSplit(state.importCandidates,selected[0],state.importFillMaskHoles!==false)||{
    kind:'minimum',message:'没有找到可单独拆出的素材，可用「调整框选」手动补框。'};
  state.importSamDisplayMode='regions';render();
}
function cancelImportRegionAction(){
  state.importRegionDraft=null;render();
}
async function confirmImportRegionAction(){
  const draft=state.importRegionDraft;
  if(!draft)return;
  if(draft.kind==='minimum')return;
  const record=state.importRecords[state.importIndex];
  state.importProcessing=`正在确认${draft.kind==='merge'?'合并':'拆分'}结果…`;render();
  try{
    const highlighted=new Set(draft.highlight);
    const regions=draft.regions.map((region,index)=>highlighted.has(index)&&region.manuallyMerged
      ?{...region,maskAntialias:state.importShapeRegularization!==false}:region);
    if(await refreshImportCandidates(regions)===false)return;
    // refreshImportCandidates preserves the import choice for untouched regions.
    // Editing targets are a separate selection; newly edited regions are added
    // to the import choice without deselecting any existing materials.
    state.importCandidateSelection=new Set([...state.importCandidateSelection,...draft.highlight]);
    state.importCandidateData.forEach((item,index)=>item.selected=state.importCandidateSelection.has(index));
    state.importSamMergeSelection=new Set(draft.highlight);
    state.importRegionDraft=null;
    record.computeRawCandidates=[...state.importCandidates];
    record.manualEdits=true;record.confirmed=false;saveActiveImportRecord();
    toast('已更新区域，可继续编辑');
  }catch(error){toast('区域更新失败：'+error.message);}
  finally{state.importProcessing='';if(state.route==='import')render();}
}
async function refreshImportCandidates(regions,{manual=false}={}){
  const source=state.correctedBitmap||state.importBitmap,b=state.correctedBitmap?{x:0,y:0,w:1,h:1}:state.importBox,previous=state.importCandidateData||[],record=state.importRecords[state.importIndex];
  for(let i=0;i<previous.length;i++)previous[i].selected=state.importCandidateSelection?.has(i)===true;
  const matchedPrevious=new Set();
  const sameCandidate=region=>{
    const same=previous.find(item=>!matchedPrevious.has(item)&&item.region===region);
    if(same){matchedPrevious.add(same);return same;}
    if(region.manuallyMerged)return null;
    let best=null,bestScore=0;
    for(const item of previous){
      if(matchedPrevious.has(item)||!item.region||item.region.manualGeometry!==region.manualGeometry)continue;
      const a=item.region,x=Math.max(a.x,region.x),y=Math.max(a.y,region.y),
        overlap=Math.max(0,Math.min(a.x+a.w,region.x+region.w)-x)*Math.max(0,Math.min(a.y+a.h,region.y+region.h)-y),
        areaA=a.w*a.h,areaB=region.w*region.h,score=overlap/Math.max(1e-9,areaA+areaB-overlap);
      if(score>bestScore){best=item;bestScore=score;}
    }
    if(bestScore<.45)return null;
    matchedPrevious.add(best);return best;
  };
  const next=[];const [pw,ph]=paperDimensions(),calibrated=importHasMeasuredPaper(state)&&(state.correctedBitmap||state.wholePaper);
  const plans=manual?await refineManualBoxes(regions,previous,async(box,index)=>{
    toast('正在按候选框分割 '+(index+1)+' / '+regions.length);
    const chosen=state.importRecognition||state.preferences.recognition;
    if(isComputeRecognition(chosen)){
      if(!state.correctedBitmap)throw Error('手动画框需要先完成整页矫正');
      const polygon=[[box.x,box.y],[box.x+box.w,box.y],[box.x+box.w,box.y+box.h],[box.x,box.y+box.h]];
      const promptBox=[Math.max(0,Math.floor(box.x*source.width)),
        Math.max(0,Math.floor(box.y*source.height)),
        Math.min(source.width,Math.ceil((box.x+box.w)*source.width)),
        Math.min(source.height,Math.ceil((box.y+box.h)*source.height))];
      const signature=JSON.stringify(state.paperCorners)+'|'+source.width+'x'+source.height;
      const sourceJobId=record?.computeSourceSignature===signature&&record.computeInputSize
        ?record.computeSourceJobId:null;
      const inputSize=sourceJobId?record.computeInputSize:samInputSize(source.width,source.height);
      const correctedBlob=sourceJobId?null:(await samInputBlob(source)).blob;
      const jobId=await submitSegmentationJob(correctedBlob,{model:chosen,sourceJobId,
        recreateInput:sourceJobId?async()=>(await samInputBlob(source)).blob:null,
        pointsPerSide:state.preferences.samPointsPerSide,cropNLayers:state.preferences.samCropNLayers,
        granularity:state.preferences.samGranularity,kind:'material-segmentation',
        box:samInputBox(promptBox,{width:source.width,height:source.height},inputSize),
        preprocessing:recognitionPreprocessOptions()});
      const [candidate]=await waitForSegmentationJob(jobId);
      if(!candidate?.mask?.alpha?.length)throw Error('分割模型未在手动画框内找到素材，请调整框选位置');
      return {...selectSmartContour(candidate,recognitionPostprocessOptions().fillMaskHoles),
        manualGeometry:true,manualSearchBoundary:polygon,orientedBox:null};
    }
    const limit=state.preferences.recognitionPixels||900,
      scale=Math.min(1,limit/Math.max(source.width*b.w,source.height*b.h)),
      aw=Math.max(1,Math.round(source.width*b.w*scale)),
      ah=Math.max(1,Math.round(source.height*b.h*scale));
    const pixels=await analysisPixels(source,b,aw,ah);
    const manualRegion=manualPhysicalRegion(box,aw,ah);
    if(!hasManualForegroundEvidence(pixels,aw,ah,manualRegion))
      throw Error('框内没有可区分的素材边缘或颜色，请贴近素材外沿重新框选');
    const method=manualSegmentationMethod(state.importRecognition||state.preferences.recognition);
    const [candidate]=await visionTask('process-material-boxes',{
      pixels,sourcePixels:pixels,width:aw,height:ah,
      boxes:[manualRegion],method,paperWidthMM:pw,paperHeightMM:ph,
      mergeSharedCarrier:true,shapeRegularization:false,apertures:false
    });
    if(!candidate?.mask?.alpha?.length||candidate.segmentationFailed)
      throw Error('手动框未能生成透明分割 Mask；请贴近素材外沿调整框，或在设置中更换 Mask 分割算法');
    // Preserve the user-defined angle; minAreaRect can re-express e.g. 60°
    // as -30° with swapped axes, which is not the frame the user confirmed.
    return {...candidate,manualGeometry:true,
      manualSearchBoundary:manualRegion.physicalBoundary,
      physicalBoundary:method==='physical'?manualRegion.physicalBoundary:null,
      orientedBox:manualRegion.orientedBox};
  }):regions.map(region=>({region,original:null}));
  if(record!==state.importRecords[state.importIndex]||state.route!=='import')return false;
  const lighting=state.importMaterialColorMode!=='original'&&state.correctedBitmap
    ?await estimatePageLighting(source,plans.map(plan=>plan.region)):null;
  let completed=0;
  const created=[];
  try{
    // Only small, automatic page previews use the wider pool. Full-resolution
    // export and manually edited frames keep their existing memory budget.
    const parallel=!manual&&Math.max(source.width,source.height)<=1024&&
      isComputeRecognition(state.importRecognition||state.preferences.recognition)?4:2;
    next.push(...await boundedMap(plans,parallel,async({region,original},index)=>{
      if(original){matchedPrevious.add(original);return original;}
      const old=sameCandidate(region);
      // A merge changes one carrier while every untouched region keeps its
      // existing mask and thumbnail. Re-extracting those previews made a
      // two-region merge wait for the whole page again.
      if(old?.region===region)return old;
      const regenerated=await extractImportCandidate(source,b,region,{mode:state.importMode,widthMM:pw,heightMM:ph,calibrated,index,sourceName:record.file.name,sourceIndex:state.importIndex,lighting});
      if(isComputeRecognition(state.importRecognition||state.preferences.recognition))regenerated.previewOnly=true;
      // Changing only colour must not reset manual names, tags, dimensions or
      // choices, and must never cause the segmentation algorithm to rerun.
      if(old)for(const key of ['title','selected','tags','seriesID','kind','role','reviewStatus','reviewStatusSource','dimensionSource','width','height','importQuantity']){
        if(old[key]!==undefined)regenerated[key]=structuredClone(old[key]);
      }
      // A newly drawn or adjusted box represents a new user-confirmed cutout.
      // Keep untouched choices as they were, but import this new result by default.
      if(manual)regenerated.selected=true;
      created.push(regenerated);
      toast('正在提取素材 '+(++completed)+' / '+plans.length);
      return regenerated;
    }));
  }catch(error){for(const item of created)URL.revokeObjectURL(item.url);throw error;}
  if(record!==state.importRecords[state.importIndex]){for(const c of next)if(!previous.includes(c))URL.revokeObjectURL(c.url);return false;}
  for(const c of previous)if(!next.includes(c))URL.revokeObjectURL(c.url);
  state.importCandidates=plans.map(plan=>plan.region);state.importCandidateData=next;state.importCandidateURLs=next.map(c=>c.url);state.importCandidateSelection=new Set(next.flatMap((c,i)=>c.selected?[i]:[]));state.importSamMergeSelection=new Set();saveActiveImportRecord();return true;
}
async function previewCrop(){
  if(!state.importBitmap||state.importMode==='snapshot')return;
  if(isUseMaterialsMode(state.importMode)){
    const record=state.importRecords[state.importIndex];
    if(record?.correctedURL)void startImportJournalMatch(record);
    return;
  }
  const record=state.importRecords[state.importIndex],source=state.correctedBitmap||state.importBitmap,b=state.correctedBitmap?{x:0,y:0,w:1,h:1}:state.importBox,[pw,ph]=paperDimensions();
  const selectedRecognition=state.importRecognition||state.preferences.recognition;
  let regions;
  if(isComputeRecognition(selectedRecognition)){
    if(!state.correctedBitmap)throw Error('分割模型识别需要先完成页面矫正，请检查纸张四角');
    const paperRatio=pw/ph,imageRatio=source.width/source.height;
    if(state.paperSize!=='custom'&&Math.abs(imageRatio-paperRatio)/paperRatio>.03)throw Error('矫正图方向与纸张长短边不一致，请重新检查校正方向');
    state.importProcessing='正在上传矫正后的整页图像…';render();
    const inputSize=samInputSize(source.width,source.height);
    const correctedBlob=record.computeInputBitmap===source&&record.computeInputBlob&&
      source.width===inputSize.width&&source.height===inputSize.height
      ?record.computeInputBlob:(await samInputBlob(source)).blob;
    if(record!==state.importRecords[state.importIndex]||state.route!=='import')return;
    const options={model:selectedRecognition,pointsPerSide:state.preferences.samPointsPerSide,
      cropNLayers:state.preferences.samCropNLayers,granularity:state.preferences.samGranularity,
      preprocessing:recognitionPreprocessOptions()};
    const signature=JSON.stringify(options);
    const jobId=record.computeJobId&&record.computeJobSignature===signature&&record.computeJobBitmap===source
      ?record.computeJobId:await submitSegmentationJob(correctedBlob,{...options,
        encodePage:correctedBlob===record.computeInputBlob?()=>losslessPageBlob(source,correctedBlob):null});
    Object.assign(record,{computeJobId:jobId,computeJobSignature:signature,computeJobBitmap:source});
    record.computeSourceJobId=jobId;record.computeSourceBitmap=source;record.computeInputSize=inputSize;
    record.computeSourceSignature=JSON.stringify(state.paperCorners)+'|'+source.width+'x'+source.height;
    // Indexing only depends on the existing library. Begin it while the
    // compute host segments this page, and reuse the promise for this batch.
    if(state.importMode==='match')void prepareImportMatchIndex(record).catch(()=>{});
    queueMicrotask(scheduleImportPrefetch);
    state.importProcessing='拾页计算服务器正在分割整页素材…';render();
    regions=await waitForSegmentationJob(jobId,{onStatus:status=>{
      if(state.route!=='import'||record!==state.importRecords[state.importIndex])return;
      const message=status==='queued'?'任务已提交，等待计算服务器…':
        status==='running'?'拾页计算服务器正在分割整页素材…':
        status==='completed'?'正在下载分割结果…':
        status==='waiting-for-network'?'网络中断，等待恢复…':
        status==='wake-failed'?'任务已排队，计算服务器通知暂不可用，正在重试…':
        status==='wake-auth-required'?'登录已过期，任务已保存；请重新登录后继续':null;
      if(message&&state.importProcessing!==message){
        state.importProcessing=message;
        const label=view.querySelector('.import-processing');if(label)label.textContent=message;
      }
    }});
    record.computeBackgrounds=regions.backgrounds||[];
    record.computeJobId=null;
    record.computeRawCandidates=[...regions];record.computeHiddenCandidates=[...regions];
    // The corrected page is already on the compute host. Let index lookup
    // and matching overlap with local material-preview preparation.
    if(isUseMaterialsMode(state.importMode))void startImportJournalMatch(record);
    regions=postprocessSamCandidates(record.computeRawCandidates,{
      mergeSharedCarrier:state.importMergeSharedCarrier!==false,
      smart:recognitionPostprocessOptions().fillMaskHoles,backgrounds:record.computeBackgrounds});
  }else regions=await detectPaperCandidates(source,b,6,{balanceLight:state.balanceLight,paperRectified:!!state.correctedBitmap,paperWidthMM:pw,paperHeightMM:ph,recognition:selectedRecognition,candidateDiscovery:state.preferences.candidateDiscovery||'unified',recognitionPixels:state.preferences.recognitionPixels,
    recognitionSource:state.correctedBitmap&&state.paperCorners?{bitmap:state.importBitmap,corners:state.paperCorners}:null,
    recognitionPreprocess:recognitionPreprocessOptions(),recognitionPostprocess:recognitionPostprocessOptions(),mergeSharedCarrier:state.importMergeSharedCarrier!==false,onDiagnostic:trace=>{record.recognitionDiagnostic=trace;},
    onAnalysis:analysis=>{record.recognitionAnalysis=analysis;},onProgress:p=>{
    if(state.route!=='import'||record!==state.importRecords[state.importIndex])return;
        const text=p.status==='inference'?'浏览器模型正在细化素材边缘…'
          :p.status==='fallback'?(Number.isFinite(p.count)?`${p.count} 个模型结果不可靠，保留传统识别边缘，请检查`:'边缘识别未完成，正在检查候选结果…')
          :p.status==='contour-refinement'?`正在细化 ${p.total||''} 个不确定素材边缘…`
          :p.status==='boundary-postprocess'?`正在进行 ${p.total||''} 个素材的边缘与孔洞后处理…`
          :'正在优化素材边缘…';
    state.importProcessing=text;const label=view.querySelector('.import-processing');if(label)label.textContent=text;toast(text);
  }});
  if(state.route!=='import'||record!==state.importRecords[state.importIndex])return;
  if(regions.length&&regions.every(region=>!region.mask?.alpha?.length))
    throw Error('素材边缘分割未完成，请联网刷新后重试识别；当前候选框尚未生成可用素材。');
  if(!isComputeRecognition(selectedRecognition))regions=filterAutomaticMaterialBoxes(regions,
    {paperWidthMM:pw,paperHeightMM:ph,enabled:importHasMeasuredPaper(state)});
  // Swift leaves unreliable automatic results empty; work import still saves
  // the page as its locked base, without inventing a full-page material.
  if(await refreshImportCandidates(regions)){
    if(record.computeRawCandidates?.length===0&&!regions.length)record.prefetchStatus='ready';
    // No expensive work remains. Unlock before the first candidate render;
    // users must not wait for another full-page render to confirm the photo.
    state.importProcessing='';render();
  }
  if(isUseMaterialsMode(state.importMode))void startImportJournalMatch(record);
}
function recalibrateImport(){
  const [pw,ph]=paperDimensions(),calibrated=importHasMeasuredPaper(state)&&(state.correctedBitmap||state.wholePaper),rec=state.importRecords[state.importIndex];
  for(const c of state.importCandidateData||[]){if(c.dimensionSource==='manual'&&calibrated)continue;c.width=calibrated?Math.round(((c.region.orientedBox?.autoDeskew?c.region.orientedBox.width:c.region.w))*pw*10)/10:null;c.height=calibrated?Math.round(((c.region.orientedBox?.autoDeskew?c.region.orientedBox.height:c.region.h))*ph*10)/10:null;c.dimensionSource=calibrated?'paper':'unmeasured';if(c.processingRecord){c.processingRecord.sourceWidthMM=c.width;c.processingRecord.sourceHeightMM=c.height;}}
  if(rec)rec.confirmed=false;saveActiveImportRecord();render();
}
async function recalibrateAndRecognizeImport(){
  const record=state.importRecords[state.importIndex];
  if(state.importMode==='snapshot'||state.importProcessing&&!(record?.prefetchStatus==='ready'&&!record?.prefetchPhase))return;
  const bitmap=state.importBitmap;
  if(!record||!bitmap){toast('请先等待照片准备完成');return;}
  const [width,height]=paperDimensions(),ratio=width>0&&height>0?width/height:bitmap.width/bitmap.height;
  const corners=state.paperCorners||wholePhotoCorners(),
    previous={bitmap:state.correctedBitmap,url:state.correctedURL,
      jobId:record.computeJobId,jobBitmap:record.computeJobBitmap,
      raw:record.computeRawCandidates,hidden:record.computeHiddenCandidates,
      background:record.computeBackgrounds,
      appliedCorners:record.appliedCorners,appliedPaperRatio:record.appliedPaperRatio};
  state.importProcessing='正在按当前宽高比重新校正照片…';render();
  let corrected=null,correctedURL=null;
  try{
    const result=await rectifyA4Frame(bitmap,corners,
      isComputeRecognition(state.importRecognition||state.preferences.recognition)?1024:4096,ratio);
    corrected=result.canvas;correctedURL=URL.createObjectURL(result.blob);
    state.correctedBitmap=record.correctedBitmap=corrected;
    state.correctedURL=record.correctedURL=correctedURL;
    record.appliedCorners=JSON.stringify(corners);record.appliedPaperRatio=ratio;
    record.computeJobId=null;record.computeJobBitmap=null;
    record.computeRawCandidates=null;record.computeHiddenCandidates=null;record.computeBackgrounds=[];
    await previewCrop();
    if(previous.url&&previous.url!==correctedURL)URL.revokeObjectURL(previous.url);
    if(previous.bitmap&&previous.bitmap!==corrected){previous.bitmap.close?.();
      if(previous.bitmap instanceof HTMLCanvasElement){previous.bitmap.width=0;previous.bitmap.height=0;}}
    record.confirmed=false;saveActiveImportRecord();
  }catch(error){
    if(correctedURL)URL.revokeObjectURL(correctedURL);
    if(corrected){corrected.close?.();if(corrected instanceof HTMLCanvasElement){corrected.width=0;corrected.height=0;}}
    state.correctedBitmap=record.correctedBitmap=previous.bitmap;
    state.correctedURL=record.correctedURL=previous.url;
    record.computeJobId=previous.jobId;record.computeJobBitmap=previous.jobBitmap;
    record.computeRawCandidates=previous.raw;record.computeHiddenCandidates=previous.hidden;
    record.computeBackgrounds=previous.background;
    record.appliedCorners=previous.appliedCorners;record.appliedPaperRatio=previous.appliedPaperRatio;
    toast('重新校正识别失败：'+(error?.message||'请稍后重试'));
  }finally{state.importProcessing='';render();}
}
function changeImportCalibration(key,value){
  state.importRegionDraft=null;
  const resumeWholePhoto=key==='wholePaper'&&value&&!state.correctedBitmap&&!!state.importBitmap&&state.paperSize!=='none';
  if(key==='paperSize'&&value==='custom'&&state.paperSize!=='custom'){
    state.customImportWidth=0;state.customImportHeight=0;
  }
  if(key==='customImportSize'){
    const width=Number(value?.width),height=Number(value?.height);
    if(!Number.isFinite(width)||!Number.isFinite(height)||width<0||height<0||width>10000||height>10000){
      toast('背景宽高为 0–10000 mm');return;
    }
    state.paperSize='custom';state.customImportWidth=width;state.customImportHeight=height;
  }else if(key==='customImportWidth'||key==='customImportHeight'){
    const n=Number(value);
    if(!Number.isFinite(n)||n<0||n>10000){toast('背景宽高为 0–10000 mm');return;}
    state[key]=n;
  }else state[key]=value;
  if(resumeWholePhoto){
    state.paperCorners=wholePhotoCorners();
    const rec=state.importRecords[state.importIndex];
    if(rec)rec.autoPaperCorners=structuredClone(state.paperCorners);
  }
  if(key==='paperOrientation'&&state.paperSize!=='custom'&&
    state.correctedBitmap&&!correctionMatches(state.importRecords[state.importIndex]))state.editingPaperCorners=true;
  recalibrateImport();
  if(resumeWholePhoto)void switchImportRecord(state.importIndex).catch(error=>{
    console.error(error);recordRuntimeIssue('handled',error,'import',{phase:'whole-photo-fallback'});
    toast(explainUserError(error,'照片处理'));
  });
}
async function changeImportRecognitionSetting(key,value){
  if(state.importProcessing)return;
  state.importRegionDraft=null;
  const before=state[key],record=state.importRecords[state.importIndex];
  if(key==='importMaterialColorMode'){
    state[key]=value;if(record)record[key]=value;
    if(!state.importCandidates?.length){render();return;}
    state.importProcessing='正在更新高清颜色…';render();
    try{await refreshImportCandidates(state.importCandidates);}
    catch(error){state[key]=before;if(record)record[key]=before;toast('颜色更新失败：'+error.message);}
    finally{state.importProcessing='';if(state.route==='import')render();}
    return;
  }
  const shape=key==='importFillMaskHoles'||key==='importShapeRegularization'||key==='importApertures';
  const reuse=shape||key==='importMergeSharedCarrier';
  if(!reuse&&state.importCandidateData?.length&&!confirm('更改光照会重新识别候选并重置当前候选标注，继续？')){
    render();return;
  }
  state[key]=!!value;
  if(record)record[key]=state[key];
  state.importProcessing=shape?'正在切换轮廓…':key==='importMergeSharedCarrier'?'正在切换分割颗粒度…':
    state.importMode==='snapshot'?'正在调整页面颜色…':'正在均衡光照并重新识别…';
  saveActiveImportRecord();render();
  try{
    if(state.importMode!=='snapshot'){
      if(shape&&isComputeRecognition(state.importRecognition||state.preferences.recognition)&&state.importCandidateData?.length){
        // Switch only the active candidates, preserving manual edits and removals.
        const smart=recognitionPostprocessOptions().fillMaskHoles;
        await refreshImportCandidates(state.importCandidateData.map(item=>selectSmartContour(item.region,smart)));
      }else if(reuse&&isComputeRecognition(state.importRecognition||state.preferences.recognition)&&record?.computeRawCandidates?.length){
        state.importSamMergeSelection=new Set();
        const regions=postprocessSamCandidates(record.computeRawCandidates,{
          mergeSharedCarrier:state.importMergeSharedCarrier!==false,
          smart:recognitionPostprocessOptions().fillMaskHoles,backgrounds:record.computeBackgrounds});
        await refreshImportCandidates(regions);
      }else if(reuse&&record?.recognitionAnalysis){
        const regions=await reprocessPaperCandidates(record.recognitionAnalysis,{
          mergeSharedCarrier:state.importMergeSharedCarrier!==false,
          postprocess:recognitionPostprocessOptions()
        });
        const [pw,ph]=paperDimensions();
        const automatic=filterAutomaticMaterialBoxes(regions,{
          paperWidthMM:pw,paperHeightMM:ph,enabled:importHasMeasuredPaper(state)
        });
        const manual=state.importCandidateData.filter(item=>item.region?.manualGeometry).map(item=>item.region);
        await refreshImportCandidates([...automatic,...manual]);
      }else await previewCrop();
    }
  }
  catch(error){state[key]=before;if(record)record[key]=before;toast(error.message);}
  finally{state.importProcessing='';if(state.route==='import')render();}
}
async function removeImportRecord(index){
  if(!Number.isInteger(index)||index<0||index>=state.importRecords.length)return;
  if(!confirm('从本批中移除这张照片？'))return;
  if(!state.importDirect)saveActiveImportRecord();
  const [record]=state.importRecords.splice(index,1);
  URL.revokeObjectURL(record.url);record.bitmap?.close?.();record.correctedBitmap?.close?.();
  if(state.importDirect){
    state.importIndex=Math.min(state.importIndex,Math.max(0,state.importRecords.length-1));
    if(!state.importRecords.length)state.importStep='inspect';
    render();return;
  }
  if(!state.importRecords.length){
    state.importFile=null;state.importBitmap=null;state.importCandidates=[];render();
  }else await switchImportRecord(Math.min(state.importIndex,state.importRecords.length-1),true);
}
function editImportReviewCandidate(recordIndex,candidateIndex,changes){
  const record=state.importRecords[recordIndex];
  const candidate=record?.selectedCandidates?.[candidateIndex];
  if(!candidate)throw Error('复核素材不存在');
  if(changes.width!==candidate.width||changes.height!==candidate.height)
    candidate.dimensionSource='manual';
  Object.assign(candidate,changes);
  record.manualEdits=true;
  render();
}

async function chooseCandidate(index){if(index>=0){state.importCandidateSelection=new Set([index]);render();}else await previewCrop();}
function paperDimensions(){return importPaperDimensions({paperSize:state.paperSize,paperOrientation:state.paperOrientation,bitmap:state.importBitmap,corners:state.paperCorners,customImportWidth:state.customImportWidth,customImportHeight:state.customImportHeight});}
function correctionMatches(record){
  return !!record?.appliedCorners&&record.appliedCorners===JSON.stringify(state.paperCorners);
}
async function confirmImportPhoto(){
  if(state.importProcessing)return;
  const record=state.importRecords[state.importIndex];
  // A paper size edit recalibrates millimetres only. The extracted pixels and
  // applied corner correction stay valid until the corners themselves change.
  if(state.paperCorners&&state.correctedBitmap&&!correctionMatches(record)){
    toast('纸张边框或方向已调整，请先“预览矫正”并使用校正结果，再确认素材');return;
  }
  const selected=[...(state.importCandidateSelection||[])];if(!selected.length&&state.importMode==='material'){toast('请选择至少一件素材，或使用手动补框');return;}
  const rec=state.importRecords[state.importIndex];rec.selectedCandidates=reviewedImportCandidates(
    state.importCandidateData||[],state.importCandidateSelection);rec.confirmed=true;saveActiveImportRecord();
  if(isUseMaterialsMode(state.importMode)){
    // The reviewed 1800 px correction is enough for a usage receipt. Rewarping
    // the camera photo to 4096 px here added a large CPU/memory stall.
    rec.correctedPhotoBlobPromise=fetch(rec.correctedURL||rec.url).then(response=>{
      if(!response.ok)throw Error('匹配照片已不可用');
      return response.blob();
    });
    rec.correctedPhotoBlobPromise.catch(error=>console.warn('匹配照片将在保存时重试',error));
  }
  // Review/save no longer needs the 900 px analysis rasters. Keep extracted
  // candidate Blobs, but release this transient workspace on mobile devices.
  rec.recognitionAnalysis=null;
  // Material review/save uses the extracted candidate Blobs, not either full
  // photo raster. A corrected 4096 px canvas plus its pinned RGBA buffer can
  // exceed 100 MB; retaining one per confirmed photo exhausts iPad Safari in
  // a twelve-photo batch. Keep the File and candidate Blobs so revisiting a
  // photo can decode it again without losing any selection or manual edits.
  if(state.importMode==='material'){
    for(const bitmap of new Set([rec.bitmap,rec.correctedBitmap])){
      bitmap?.close?.();
      if(bitmap instanceof HTMLCanvasElement){bitmap.width=0;bitmap.height=0;}
    }
    if(rec.correctedURL)URL.revokeObjectURL(rec.correctedURL);
    rec.bitmap=null;rec.correctedBitmap=null;rec.correctedURL=null;
    rec.computeJobBitmap=null;rec.computeSourceBitmap=null;
    rec.computeInputBitmap=null;rec.computeInputBlob=null;
    state.importBitmap=null;state.correctedBitmap=null;state.correctedURL=null;
  }else if(isUseMaterialsMode(state.importMode)&&rec.bitmap&&rec.bitmap!==rec.correctedBitmap){
    rec.bitmap.close?.();
    if(rec.bitmap instanceof HTMLCanvasElement){rec.bitmap.width=0;rec.bitmap.height=0;}
    rec.bitmap=null;state.importBitmap=null;
  }
  const next=state.importRecords.findIndex(r=>!r.confirmed);if(next>=0)await switchImportRecord(next,true);else{
    state.importStep=isUseMaterialsMode(state.importMode)?'match':'review';render();
    window.scrollTo(0,0);
    if(state.importMode==='material')void prepareImportCandidatesInBackground();
  }
}
function prepareImportMatchIndex(record){
  if(!state.accountId||!state.assets.some(asset=>!asset.isProjectInternal&&!asset.isCreativePreset))
    return Promise.resolve();
  const account=state.accountId;
  importMatchIndexReady??=prepareMaterialFeatureIndex({onProgress:message=>{
    if(state.accountId===account&&state.importRecords.includes(record)&&record.matchStatus!=='skipped'){
      record.matchStatus=message;refreshImportJournalMatch();
    }
  }}).catch(error=>{importMatchIndexReady=null;throw error;});
  return importMatchIndexReady;
}
async function startImportJournalMatch(record,{retry=false}={}){
  if(!isUseMaterialsMode(state.importMode)||!record?.correctedURL)return;
  if(record.matchStatus==='skipped'&&!retry)return;
  const signature=`${record.computeSourceJobId||''}|${record.correctedURL||record.url}|${JSON.stringify(record.manualMatchBoxes||[])}`;
  if(importMatchJobs.has(record))return;
  if(record.matchResult&&record.matchSignature===signature&&!retry)return;
  if(retry||record.matchSignature!==signature){
    // Keep the reviewed result and the user's choices visible while the box
    // refinement runs. A failed request must leave that work intact as well.
    record.matchStatus='matching';record.matchError=null;
  }
  if(!state.accountId){
    record.matchStatus='empty';refreshImportJournalMatch();return;
  }
  const run=(async()=>{
    const account=state.accountId;
    const started=performance.now(),timings={};
    let phaseStarted=started;
    const mark=phase=>{const now=performance.now();timings[phase]=Math.round(now-phaseStarted);
      timings.totalMs=Math.round(now-started);phaseStarted=now;record.matchTimings=timings;};
    try{
      record.matchStatus='indexing';refreshImportJournalMatch();
      // A single index check serves the whole batch. On the active photo it
      // was started before segmentation, so this wait is often already done.
      const inputURL=record.correctedURL,canvas=record.correctedBitmap;
      const prior=record.lastMatchInput;
      const sourceJobId=record.computeSourceJobId||
        (prior?.account===account&&prior?.url===inputURL?prior.jobId:null);
      const original=canvas&&canvas===record.computeInputBitmap&&record.computeInputBlob;
      const png=original?Promise.resolve(original):fetch(inputURL).then(response=>response.blob());
      // Keep the local PNG for manual coordinates. Skip encoding on a cache hit.
      let transport;
      const encodePage=()=>transport??=png.then(blob=>losslessPageBlob(canvas,blob,{matching:true}));
      if(!sourceJobId)void encodePage().catch(()=>{});
      const [page]=await Promise.all([png,prepareImportMatchIndex(record)]);
      mark('indexWaitMs');
      if(state.accountId!==account||!state.importRecords.includes(record)||record.matchStatus==='skipped'||
        record.correctedURL!==inputURL)return;
      record.matchStatus='matching';refreshImportJournalMatch();
      if(!page&&!record.computeSourceJobId)throw Error('校正图已不可用，请返回检查照片');
      const manualBoxes=[];
      if(record.manualMatchBoxes?.length){
        if(!page)throw Error('校正图已不可用，请返回检查照片');
        const header=new DataView(await page.slice(0,24).arrayBuffer());
        if(header.byteLength<24||header.getUint32(0)!==0x89504e47||
          header.getUint32(12)!==0x49484452)throw Error('手动匹配需要 PNG 校正图');
        const width=header.getUint32(16),height=header.getUint32(20);
        for(const box of record.manualMatchBoxes)manualBoxes.push([
          Math.max(0,Math.floor(box.x*width)),Math.max(0,Math.floor(box.y*height)),
          Math.min(width,Math.ceil((box.x+box.w)*width)),
          Math.min(height,Math.ceil((box.y+box.h)*height))]);
      }
      const manualOnly=Boolean(manualBoxes.length&&record.matchResult);
      // A manual adjustment of the same rectification reuses its upload.
      // Never copy the input of an older crop or a different account.
      const jobId=await submitJournalMaterialMatch(page,{sourceJobId,manualBoxes,manualOnly,encodePage,
        expectedUserID:account});
      record.lastMatchInput={account,url:inputURL,jobId};
      mark('submitMs');
      record.matchJobId=jobId;
      const result=await waitForJournalMaterialMatch(jobId,{manualOnly,onStatus:status=>{
        if(status==='running'&&!timings.queueMs)timings.queueMs=Math.round(performance.now()-phaseStarted);
        if(status==='completed'&&!timings.computeMs)
          timings.computeMs=Math.round(performance.now()-phaseStarted-(timings.queueMs||0));
      }});
      mark('serverAndResultMs');
      if(state.accountId!==account||!state.importRecords.includes(record)||record.matchStatus==='skipped'||
        signature!==`${record.computeSourceJobId||''}|${record.correctedURL||record.url}|${JSON.stringify(record.manualMatchBoxes||[])}`)return;
      const reconciled=reconcileJournalMatch(record.matchResult,result,{
        selected:record.matchSelected,inventorySelected:record.matchInventorySelected,
        addedAssetIds:record.matchAddedAssetIds,
        assetIds:state.assets.filter(asset=>!asset.hidden&&!asset.isProjectInternal&&
          !asset.isCreativePreset).map(asset=>asset.id)});
      record.matchResult=reconciled.result;
      record.matchSelected=reconciled.selected;
      record.matchInventorySelected=reconciled.inventorySelected;
      record.matchAddedAssetIds=reconciled.addedAssetIds;
      record.matchSignature=signature;
      record.workPaperColor||=Array.isArray(result.pageColor)?'#'+result.pageColor.map(value=>value.toString(16).padStart(2,'0')).join(''):'#fcfaf0';
      record.matchStatus='ready';refreshImportJournalMatch();
    }catch(error){
      timings.totalMs=Math.round(performance.now()-started);record.matchTimings=timings;
      if(state.accountId!==account||!state.importRecords.includes(record)||record.matchStatus==='skipped')return;
      record.matchStatus='failed';record.matchError=error.message||'素材库匹配失败';refreshImportJournalMatch();
    }finally{importMatchJobs.delete(record);
      if(isUseMaterialsMode(state.importMode)&&state.importRecords.includes(record)&&record.correctedURL&&
        signature!==`${record.computeSourceJobId||''}|${record.correctedURL||record.url}|${JSON.stringify(record.manualMatchBoxes||[])}`)
        queueMicrotask(()=>void startImportJournalMatch(record));}
  })();
  importMatchJobs.set(record,run);
  return run;
}
function refreshImportJournalMatch(){
  if(state.route==='import'&&state.importStep==='inspect')
    window.dispatchEvent(new Event('shiye-import-refresh'));
  else render();
}
function skipImportJournalMatch(record){
  if(!record)return;
  const image=record.correctedBitmap||record.bitmap;
  record.matchResult={width:image?.width||1,height:image?.height||1,
    pageColor:[252,250,240],matches:[],regions:[],textBoxes:[]};
  record.matchSelected=new Set();record.matchInventorySelected=new Set();
  record.matchSignature=`${record.computeSourceJobId||''}|${record.correctedURL||''}`;
  record.matchStatus='skipped';
}
async function organizeSavedProjects(projects){
  if(!state.preferences.autoOrganizeWorks||!projects?.length)return;
  const account=state.accountId;
  try{
    await db.flushProjects();
    const results=await Promise.allSettled(projects.map(source=>classificationQueue.schedule(async()=>{
      if(state.accountId!==account)return;
      const complete=await db.get('projects',source.id);
      if(!complete||complete.updatedAt!==source.updatedAt||complete.autoOrganized)return;
      const result=await classifyCloudProject(source.id,{db,skipFlush:true});
      if(state.accountId!==account)return;
      const latest=await db.get('projects',source.id);
      if(!latest||latest.updatedAt!==source.updatedAt||latest.autoOrganized)return;
      const preserveTitle=latest.titleEvidence?.source==='user'||
        !/^(新作品|未命名|照片\s*\d*|快照\s*\d*)$/u.test(String(latest.title||'').trim());
      const updated={...latest,autoOrganized:true,title:preserveTitle?latest.title:result.title||latest.title,
        styleTags:result.tags.slice(0,5),updatedAt:new Date().toISOString()};
      if(updated.isSnapshot)await db.put('projects',updated);
      else await db.stageProject(updated);
      const live=state.projects.find(p=>p.id===source.id);
      if(live&&live.updatedAt===source.updatedAt)Object.assign(live,updated);
    },{priority:'background'})));
    if(state.route==='works')render();
    const failure=results.find(result=>result.status==='rejected');
    if(failure)throw failure.reason;
  }catch(error){recordRuntimeIssue('handled',error,state.route,{phase:'ai'});console.warn('作品自动整理待重试，原始作品仍保留',error);if(state.accountId===account)toast(explainUserError(error,'作品自动整理'));}
}
async function organizeSavedAssets(records,{projects=[]}={}){
  if(projects.length)void organizeSavedProjects(projects);
  const indexAccount=state.accountId;
  if(cloudEnabled&&records.length)void db.flushProjects()
    .then(()=>state.accountId===indexAccount?
      enqueueMaterialFeatureIndex(records.map(record=>record.id)):null)
    .catch(error=>console.warn('素材特征将在下次匹配时补建',error));
  if(state.preferences.autoOrganize&&records.length){
    const accountID=state.accountId;let warned=false;
    void runAutoOrganization(records,{db,state,assetOrganization,onError:error=>{
      recordRuntimeIssue('handled',error,state.route,{phase:'ai'});
      if(state.accountId===accountID&&!warned){warned=true;toast(explainUserError(error,'素材自动整理'));}
    }}).catch(error=>{
      recordRuntimeIssue('handled',error,state.route,{phase:'ai'});
      if(state.accountId===accountID)toast(explainUserError(error,'素材自动整理'));
    });
  }
}


async function removeWhite(blob){const bitmap=await createImageBitmap(blob),canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;const c=canvas.getContext('2d',{willReadFrequently:true});c.drawImage(bitmap,0,0);const im=c.getImageData(0,0,canvas.width,canvas.height);for(let i=0;i<im.data.length;i+=4){const r=im.data[i],g=im.data[i+1],b=im.data[i+2],min=Math.min(r,g,b);if(min>247)im.data[i+3]=0;else if(min>230)im.data[i+3]=Math.round(im.data[i+3]*(247-min)/17);}c.putImageData(im,0,0);bitmap.close();return new Promise(resolve=>canvas.toBlob(resolve,'image/png'));}
async function backup(){
  const filename=`拾页PWA完整备份-${new Date().toISOString().slice(0,10)}.shiyepwa`;
  // Must request the picker immediately while the click's user activation is
  // live. All later reads, hashing and ZIP work are asynchronous.
  let handle=null;
  if(typeof window.showSaveFilePicker==='function'){
    try{handle=await window.showSaveFilePicker({suggestedName:filename,
      types:[{description:'拾页 ZIP 完整备份',accept:{'application/zip':['.shiyepwa']}}]});}
    catch(error){if(error?.name==='AbortError')return;throw error;}
  }
  let writer=null;
  try{
    await flushSave();saveStatus('正在导出备份…');
    if(handle)writer=await handle.createWritable();
    const result=await db.createBackup({
      onChunk:writer?bytes=>writer.write(bytes):undefined,
      onProgress:p=>{if(p.stage==='image')saveStatus('正在备份素材 '+p.current+'/'+p.total);}
    });
    if(writer){await writer.close();writer=null;}
    else{
      const blob=result,file=new File([blob],filename,{type:'application/zip'});
      if(navigator.canShare?.({files:[file]})){
        try{await navigator.share({files:[file],title:'拾页完整备份'});saveStatus('备份已导出');return;}
        catch(error){if(error.name==='AbortError')return;}
      }
      download(blob,filename);
    }
    saveStatus('完整备份已导出');
  }catch(error){
    if(writer)await writer.abort().catch(()=>{});
    saveStatus('备份未完成 · 原始资料未更改');
    throw error;
  }
}
function download(blob,filename){const link=document.createElement('a'),url=URL.createObjectURL(blob);link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}
// Render a finished 720px cover from the full editable document. This path
// deliberately does not rely on the active editor, route or hydrated DOM;
// it fetches ONLY 720px material previews, never original large images.
// Reuse the already-rendered local 720px Blob while uploading to COS.
setCloudProjectPreview(project=>localWorkCovers.ensure(project));
async function exportPNG(){const d=current(),canvas=await rasterize(d,2);canvas.toBlob(blob=>download(blob,(state.activeProject.title||'拾页作品')+'.png'),'image/png');}
async function exportPDF(){
  await exportPDFPages(workPages(state.activeProject),state.activeProject.title+'.pdf');
}
async function exportPDFPages(selectedPages,filename,{share=false}={}){
  await flushSave();
  const {pagePDF,canvasPDFPage}=await import('./pdf-export.js');
  const pages=[];
  for(const entry of selectedPages){
    const d=entry.page||entry,side=entry.side||'page',
      height=d.physicalPageHeightMM||297,
      width=height*d.canvas.width/d.canvas.height/(side==='page'?1:2);
    const scale=Math.min(height*300/25.4/d.canvas.height,8192/Math.max(d.canvas.width,d.canvas.height));
    pages.push(await canvasPDFPage(await rasterizeExportPage(entry,scale),width,height));
  }
  const blob=await pagePDF(pages);
  if(share&&typeof File!=='undefined'&&navigator.canShare&&navigator.share){
    const file=new File([blob],filename,{type:'application/pdf'});
    if(navigator.canShare({files:[file]})){
      try{await navigator.share({files:[file],title:filename});return;}
      catch(error){if(error?.name==='AbortError')return;}
    }
  }
  download(blob,filename);
}
function goodnotesLayerTrees(nodes,parents=[]){
  const result=[];
  for(const display of sceneDisplaySiblings(nodes)){
    const node=display.__sceneProjection?{...display,craftDisplaySlices:undefined}:display;
    if(node.hidden||node.isHidden||node.isParked||node.parked)continue;
    if(node.type==='group'&&!(node.opacity!==undefined&&node.opacity!==1)&&
      !node.vectorMask&&!node.shadow&&node.blendMode!=='multiply'){
      result.push(...goodnotesLayerTrees(node.children||[],[...parents,node]));
    }else result.push({node,parents});
  }
  return result;
}
function goodnotesSingleTree(node,parents){
  return parents.reduceRight((children,parent)=>[{...parent,children}], [node]);
}
function goodnotesNativeText(node,parents){
  return !parents.length&&node.type==='text'&&Math.abs(node.rotation||0)<.001&&
    !node.curveHeight&&(!node.textWidthScale||node.textWidthScale===1)&&!node.shadow&&!node.vectorMask&&
    !node.graphicGradient&&!node.closedBacking&&!node.textEffect&&
    Number.isFinite(node.fontSize)&&node.fontSize>0;
}
async function goodnotesLayerImage(page,node,parents,scale,pointScale){
  const source={...page,layers:goodnotesSingleTree(node,parents)};
  const rendered=await rasterize(source,scale,{drawBackground:false}),ctx=rendered.getContext('2d',{willReadFrequently:true});
  let bounds;
  try{bounds=worldBox(page,node.id);}catch{bounds=null;}
  const rotation=(bounds?.rotation||0)*Math.PI/180,
    bw=bounds?Math.abs(bounds.w*Math.cos(rotation))+Math.abs(bounds.h*Math.sin(rotation)):page.canvas.width,
    bh=bounds?Math.abs(bounds.h*Math.cos(rotation))+Math.abs(bounds.w*Math.sin(rotation)):page.canvas.height,
    extra=40;
  const left=Math.max(0,Math.floor(((bounds?.cx??page.canvas.width/2)-bw/2-extra)*scale)),
    top=Math.max(0,Math.floor(((bounds?.cy??page.canvas.height/2)-bh/2-extra)*scale)),
    right=Math.min(rendered.width,Math.ceil(((bounds?.cx??page.canvas.width/2)+bw/2+extra)*scale)),
    bottom=Math.min(rendered.height,Math.ceil(((bounds?.cy??page.canvas.height/2)+bh/2+extra)*scale));
  if(right<=left||bottom<=top)return null;
  const pixels=ctx.getImageData(left,top,right-left,bottom-top),data=pixels.data;
  let minX=pixels.width,minY=pixels.height,maxX=-1,maxY=-1;
  for(let y=0;y<pixels.height;y++)for(let x=0;x<pixels.width;x++)if(data[(y*pixels.width+x)*4+3]>2){
    if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y;
  }
  if(maxX<minX)return null;
  const x=left+minX,y=top+minY,w=maxX-minX+1,h=maxY-minY+1;
  const crop=document.createElement('canvas');crop.width=w;crop.height=h;
  crop.getContext('2d').drawImage(rendered,x,y,w,h,0,0,w,h);
  const blob=await new Promise(resolve=>crop.toBlob(resolve,'image/png'));
  if(!blob)throw Error('Goodnotes 素材图像生成失败');
  return {kind:'image',data:new Uint8Array(await blob.arrayBuffer()),format:'png',
    x:x/scale*pointScale,y:y/scale*pointScale,w:w/scale*pointScale,h:h/scale*pointScale};
}
async function editableExportElements(page,pointScale){
  const elements=[];
  for(const {node,parents} of goodnotesLayerTrees(page.layers)){
    if(goodnotesNativeText(node,parents)){
      elements.push({kind:'text',x:(node.x-node.width/2)*pointScale,y:(node.y-node.height/2)*pointScale,
        w:node.width*pointScale,h:node.height*pointScale,text:String(node.content||''),
        fontSize:node.fontSize*pointScale,fontName:node.fontName,color:node.color,
        bold:node.bold,italic:node.italic,alignment:node.alignment});
    }else{
      const image=await goodnotesLayerImage(page,node,parents,Math.min(2,4096/Math.max(page.canvas.width,page.canvas.height)),pointScale);
      if(image)elements.push(image);
    }
  }
  return elements;
}
async function exportGoodnotesPages(selectedPages,filename){
  await flushSave();
  const {PDFDocument}=await import('pdf-lib'),{createGoodnotesNative,createGoodnotesBackup}=await import('./goodnotes-native.js');
  const pages=[];
  for(const entry of selectedPages){
    const page=entry.page||entry,side=entry.side||'page';
    if(side!=='page')throw Error('Goodnotes 导出需要完整页面');
    const heightMM=page.physicalPageHeightMM||297,
      height=heightMM*72/25.4,width=height*page.canvas.width/page.canvas.height,
      pointScale=height/page.canvas.height;
    const paper=await rasterize({...page,layers:[]},Math.min(1.5,4096/Math.max(page.canvas.width,page.canvas.height)));
    const paperPdf=await PDFDocument.create(),pdfPage=paperPdf.addPage([width,height]);
    const paperJpeg=await new Promise(resolve=>paper.toBlob(resolve,'image/jpeg',.9));
    if(!paperJpeg)throw Error('Goodnotes 纸张生成失败');
    const jpegBytes=new Uint8Array(await paperJpeg.arrayBuffer());
    const pdfImage=await paperPdf.embedJpg(jpegBytes);
    pdfPage.drawImage(pdfImage,{x:0,y:0,width,height});
    let thumbnail=null;
    if(!pages.length){
      const preview=await rasterize(page,Math.min(1,144/Math.max(page.canvas.width,page.canvas.height)),{preview:true});
      const thumb=document.createElement('canvas');thumb.width=96;thumb.height=144;
      const thumbContext=thumb.getContext('2d');thumbContext.fillStyle='#fff';thumbContext.fillRect(0,0,96,144);
      const fit=Math.min(96/preview.width,144/preview.height);
      thumbContext.drawImage(preview,(96-preview.width*fit)/2,(144-preview.height*fit)/2,
        preview.width*fit,preview.height*fit);
      thumbnail=await new Promise(resolve=>thumb.toBlob(resolve,'image/jpeg',.8));
    }
    const elements=await editableExportElements(page,pointScale);
    pages.push({width,height,paperPdf:new Uint8Array(await paperPdf.save()),elements,
      thumbnailJpeg:thumbnail?new Uint8Array(await thumbnail.arrayBuffer()):null});
  }
  const native=createGoodnotesNative({title:filename.replace(/\.goodnotes$/i,'')||'拾页手帐',pages});
  const backup=await createGoodnotesBackup(native,filename);
  download(backup.blob,backup.filename);
  toast('ZIP 已下载；请先解压，再导入 Goodnotes');
}
async function exportPowerPointPages(selectedPages,filename){
  await flushSave();
  const {createEditablePptx}=await import('./pptx-export.js');
  const pages=[];
  for(const entry of selectedPages){
    const page=entry.page||entry,side=entry.side||'page';
    if(side!=='page')throw Error('PowerPoint 导出需要完整页面');
    const height=(page.physicalPageHeightMM||297)*72/25.4,
      width=height*page.canvas.width/page.canvas.height,
      pointScale=height/page.canvas.height;
    const paper=await rasterize({...page,layers:[]},Math.min(1.5,4096/Math.max(page.canvas.width,page.canvas.height)));
    const paperBlob=await new Promise(resolve=>paper.toBlob(resolve,'image/jpeg',.9));
    if(!paperBlob)throw Error('PowerPoint 纸张生成失败');
    const elements=await editableExportElements(page,pointScale);
    pages.push({width,height,paperJpeg:new Uint8Array(await paperBlob.arrayBuffer()),elements});
  }
  const blob=await createEditablePptx(pages,{title:filename.replace(/\.pptx$/i,'')});
  download(blob,filename);
}
async function exportPageImages(selectedPages,basename){
  await flushSave();
  if(selectedPages.length===1){
    const page=selectedPages[0].page||selectedPages[0];
    const canvas=await rasterizeExportPage(selectedPages[0],Math.min(3,4096/Math.max(page.canvas.width,page.canvas.height)));
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!blob)throw Error('图像生成失败');
    download(blob,basename+'.png');return;
  }
  const {zipSync}=await import('fflate'),files={};
  for(let index=0;index<selectedPages.length;index++){
    const page=selectedPages[index].page||selectedPages[index],scale=Math.min(3,4096/Math.max(page.canvas.width,page.canvas.height));
    const canvas=await rasterizeExportPage(selectedPages[index],scale);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!blob)throw Error(`第 ${index+1} 页图像生成失败`);
    files[String(index+1).padStart(3,'0')+'.png']=new Uint8Array(await blob.arrayBuffer());
  }
  download(new Blob([zipSync(files,{level:0})],{type:'application/zip'}),basename+'-图像.zip');
}
async function rasterizeExportPage(entry,scale){
  const page=entry.page||entry,side=entry.side||'page',whole=await rasterize(page,scale);
  if(side==='page')return whole;
  const canvas=document.createElement('canvas'),half=whole.width/2;
  canvas.width=Math.round(half);canvas.height=whole.height;
  canvas.getContext('2d').drawImage(whole,side==='left'?0:half,0,half,whole.height,
    0,0,canvas.width,canvas.height);
  return canvas;
}
async function printPage(){const d=current(),canvas=await rasterize(d,2),url=canvas.toDataURL('image/png');const child=window.open('','_blank');if(!child){toast('请允许打开打印预览窗口');return;}child.document.write(`<html><head><title>${esc(state.activeProject.title)}</title><style>@page{size:A4;margin:0}body{margin:0}img{width:100%;height:auto}</style></head><body><img src="${url}" onload="window.print()"></body></html>`);child.document.close();}
async function rasterize(d,scale,{preview=false,drawBackground=true,interactive=false}={}){
 const sources=editorEntry(d).filter(e=>e.kind==='material').map(e=>e.value);
 const ids=[...new Set(sources.filter(node=>!node.sourceStaticPath&&!(!node.sourceBlobId&&asset(node.assetID)?.staticPath))
   .map(node=>node.sourceBlobId||asset(node.assetID)?.blobId).filter(Boolean))],release=privateImages.retain(ids);
 try{await Promise.all(ids.map(id=>privateImages.load(id,preview?false:true)));const result=await renderSceneCanvas(d,{scale,drawBackground,backgroundYield:interactive?()=>new Promise(resolve=>requestAnimationFrame(resolve)):yieldToForeground,loadMaterialImage:async(id,node)=>{const a=asset(id),staticPath=node?.sourceStaticPath||(!node?.sourceBlobId&&a?.staticPath);if(staticPath)return decodeSceneImage(staticPath);const blobId=node?.sourceBlobId||a?.blobId;if(!blobId)throw Error('作品引用的素材图片不存在：'+id);return decodeSceneImage(preview?imagePlaceholder(blobId):(urls.get(blobId)||image(blobId)));}});return result.canvas;}finally{release();}
}
async function receiveImportPhotos(files,{cameraCorners=[],pages=[]}={}){const images=[...files].filter(f=>f.type.startsWith('image/')).slice(0,Math.max(0,12-state.importRecords.length));if(!images.length)return false;try{
  if(state.importDirect){
    const start=state.importRecords.length;
    for(const [offset,file] of images.entries()){
      const url=URL.createObjectURL(file),candidate={blob:file,originalBlob:file,candidateFrameBlob:file,
        url,title:importDefaultTitle(file.name,'material',{sourceIndex:start+offset,candidateIndex:0}),
        kind:'photo',region:{x:0,y:0,w:1,h:1},selected:true,importQuantity:1,
        nonConsumable:true,
        processingRecord:{segmentationMethod:'direct-photo'}};
      state.importRecords.push({file,url,confirmed:true,selectedCandidates:[candidate],
        selection:[0],candidates:[],candidateData:[candidate],candidateURLs:[]});
    }
    state.importIndex=start;state.importStep='review';state.route='import';render();window.scrollTo(0,0);
    return true;
  }
  // Overlap a single prepare request with local decode and perspective correction.
  if(cloudEnabled&&state.importMode!=='snapshot'&&(publicSite||isUseMaterialsMode(state.importMode)||
      isComputeRecognition(state.importRecognition||state.preferences.recognition)))prepareCompute();
  saveActiveImportRecord();const start=state.importRecords.length;for(const [offset,file] of images.entries())state.importRecords.push({file,url:URL.createObjectURL(file),confirmed:false,selectedCandidates:[],selection:[],candidates:[],
  ...(pages[offset]?.width?{corners:wholePhotoCorners(),paperSize:'custom',paperOrientation:'auto',
    customImportWidth:pages[offset].width,customImportHeight:pages[offset].height,balanceLight:false}:{}),
  cameraCorners:validCameraCorners(cameraCorners[offset])?structuredClone(cameraCorners[offset]):null,
  // Existing-material use only needs a corrected photo and the indexed library.
  ...(isUseMaterialsMode(state.importMode)?{recognition:'auto',candidateDiscovery:'legacy'}:
    publicSite?{recognition:'fastsam-sam2-small'}:{})});state.importStep='inspect';state.route='import';
  // Build any missing reusable feature index while the first photo is being
  // decoded and corrected. Matching waits for it before ranking assets.
  if(state.importMode==='match')void prepareImportMatchIndex(state.importRecords[start])
    .catch(error=>console.warn('素材特征预热待匹配时重试',error));
  await switchImportRecord(start,true);return true;}catch(e){console.error(e);recordRuntimeIssue('handled',e,'import',{phase:'import'});toast(explainUserError(e,'照片处理'));return false;}}
async function receiveAlbum(files){
  if(state.importMode!=='material')return receiveImportPhotos(files);
  const photos=files.filter(file=>file.type.startsWith('image/'));
  const room=Math.max(0,12-state.importRecords.length);
  if(photos.length>room&&state.fileContinuation){
    toast('请先完成当前文件的剩余批次，再添加这组照片。');return;
  }
  const album=photos.slice(room);
  if(album.length){
    state.fileContinuation={album,count:album.length};
    toast('本批先处理 '+room+' 张，完成后可继续导入剩余 '+album.length+' 张。');
  }
  return receiveImportPhotos(photos.slice(0,room));
}
async function prepareMaterialFiles(selection,resuming=false){
  const batch=state.importRecords,account=state.accountId;
  const valid=()=>state.route==='import'&&state.importMode==='material'&&state.importRecords===batch&&state.accountId===account;
  const {MaterialFiles}=await import('./react-material-files.jsx');
  if(!valid())return;
  openOverlay(createElement(MaterialFiles,{limit:12-batch.length,onClose:closeOverlay,
    selection,onFinish:async(rows,rest,ignored)=>{
      if(rest&&state.fileContinuation&&!resuming)throw Error('请先完成上一份文件的剩余批次。');
      if(!valid()||rows.length+batch.length>12)throw Error('导入批次已变化，请重新选择。');
      if(resuming||rest)state.fileContinuation=rest;
      closeOverlay();
      const notice=[ignored&&('已跳过 '+ignored+' 个非图片文件'),rest&&('还有 '+rest.count+' 项将在后续批次导入')].filter(Boolean);
      if(notice.length)toast(notice.join('，'));
      await receiveImportPhotos(rows.map(row=>row.file),{pages:rows});
    }}));
}
async function receivePickedFiles(files){
  if(!files.length)return;
  try{
    if(state.importMode!=='material'||files.every(f=>/^image\/(png|jpeg|webp)$/i.test(f.type)&&!/\.(pdf|zip)$/i.test(f.name)))
      return await receiveAlbum(files);
    await prepareMaterialFiles({files});
  }catch(error){toast(explainUserError(error,'读取素材文件'));}
}
fileInput.onchange=()=>{const files=[...(fileInput.files||[])];fileInput.value='';void receivePickedFiles(files);};
function acceptMaterialTransfer(event){
  const data=event.clipboardData||event.dataTransfer;
  if(!data||state.route!=='import'||state.importMode!=='material'||state.importSaving||
    !document.querySelector('#view [data-val="gallery"]:not(:disabled)')||
    document.querySelector('.cloud-admin-backdrop')||event.target.closest?.('input,textarea,[contenteditable=true]'))return;
  if(event.type==='dragover'){
    if([...data.types].includes('Files'))event.preventDefault();
  }else if(data.files.length){
    event.preventDefault();void receivePickedFiles([...data.files]);
  }
}
for(const type of ['dragover','drop','paste'])document.addEventListener(type,acceptMaterialTransfer);
workFileInput.onchange=async()=>{const file=workFileInput.files?.[0];workFileInput.value='';if(!file)return;if(file.type.startsWith('image/')){await receiveImportPhotos([file]);return;}
  try{await importEditableFile(file);}
  catch(error){console.error(error);toast('可编辑作品导入失败：'+error.message);}
};
creationResultInput.addEventListener('cancel',()=>{offlineSnapshotProject=null;});
creationResultInput.onchange=async()=>{
  const file=creationResultInput.files?.[0],matchingProject=offlineSnapshotProject;
  creationResultInput.value='';offlineSnapshotProject=null;
  if(!file)return;
  try{await importEditableFile(file,{matchingProject});}
  catch(error){console.error(error);toast('作品文件导入失败：'+error.message);}
};
async function importEditableFile(file,{matchingProject=null}={}){
  const detected=await classifyCreationFile(file);
  if(detected.kind==='image')throw Error('画面快照功能已关闭；请导入可编辑作品文件，或使用“导入手账”识别照片');
  if(detected.kind==='zip')throw Error('不再导入 .shiyeproject.zip 工程包；请选择可编辑 JSON 作品文件');
  // Standard Scene JSON shares the saved Draft with the manual editor.
  const contents=await file.text();
  let input;try{input=JSON.parse(contents.replace(/^\uFEFF/,'').trim());}catch{}
  if(input?.format==='shiye-native-project'){
    const {importNativeProjectDocument}=await import('./native-project-package.js');
    await importOfflineProject(importNativeProjectDocument(input,state.assets),{aiGenerated:false});return;
  }
  if(input?.format==='shiye-scene'){
    const imported=importSceneDocument(input,state.assets);
    await flushSave();await db.stageProject(imported);
    state.projects.push(imported);state.activeProject=imported;state.activeDraft=imported.activeDraftID;
    resetEditorHistory(state);state.tool='select';if(modal.open)modal.close();route('editor');
    toast('Scene 已通过物理尺寸与图层校验，可继续编辑');return;
  }
  await importOfflineText(contents);
}
const pendingEditableHandles=[];
let editableImportReady=false;
async function consumeEditableHandles(){if(!editableImportReady)return;while(pendingEditableHandles.length){const handle=pendingEditableHandles.shift();try{await importEditableFile(await handle.getFile());}catch(error){console.error(error);toast('可编辑作品导入失败：'+error.message);}}}
if('launchQueue' in window)window.launchQueue.setConsumer(params=>{if(params.files?.length){pendingEditableHandles.push(...params.files);void consumeEditableHandles();}});
emergencyInput.onchange=async()=>{
  const file=emergencyInput.files?.[0];emergencyInput.value='';if(!file)return;
  if(!confirm('恢复待同步应急包会把未上传修改加入本机队列，不会替换云端资料。请确认此文件属于当前账号。'))return;
  try{await flushSave();const counts=await db.restoreEmergencyBackup(file);alert('已恢复 '+(counts[0]+counts[1])+' 项本机待同步资料。将重新打开页面以重新加载队列。');location.reload();}
  catch(error){console.error(error);toast('应急恢复失败（原待同步资料未被覆盖）：'+error.message);}
};
backupInput.onchange=async()=>{const file=backupInput.files?.[0];backupInput.value='';if(!file)return;
  let plan;try{plan=await db.prepareBackupRestore(file);const n=plan.counts;
    const repaired=plan.repairs.length?`另有 ${plan.repairs.length} 个不能跨账号使用的派生封面引用将移除；作品正文和素材不变，封面打开时重新生成。`:'';
    if(!confirm(`备份预检通过：${n.assets} 件素材、${n.series} 个系列、${n.projects} 件作品、${n.blobs} 份图片、${n.trash} 条最近删除。${repaired}恢复会替换当前全部资料。继续吗？`)){await plan.dispose?.();return;}
    await flushSave();await db.flushProjects();await plan.apply();state.activeProject=null;state.basket=[];await refresh();toast('完整备份已恢复');}
  catch(e){console.error(e);toast('恢复失败：'+e.message);}finally{await plan?.dispose?.();}
};
// A long uninterrupted editing session also creates a recovery point,
// even when the user pauses without making another stroke.
setInterval(()=>{
  const p=state.route==='editor'?state.activeProject:null;
  if(!p?.sceneOperationsSinceSnapshot)return;
  const since=Date.parse(p.lastAutoSceneSnapshotAt||p.sceneFirstUnsnapshottedAt||'');
  if(Number.isFinite(since)&&Date.now()-since>=5*60*1000)
    snapshotEditedScene('5-minutes');
},30000);
window.addEventListener('pagehide',()=>{snapshotEditedScene('pagehide');if(saveTimer)flushSave().catch(console.error);});
// Redo remains available to keyboard users without adding a sixth app-bar item.
document.addEventListener('keydown',event=>{
  if(state.route!=='editor'||!(event.ctrlKey||event.metaKey)||event.altKey||
    event.target?.closest?.('input,textarea,[contenteditable="true"]'))return;
  if(event.key.toLowerCase()==='y'||event.shiftKey&&event.key.toLowerCase()==='z'){
    event.preventDefault();void handle('redo');
  }
});
window.addEventListener('beforeunload',event=>{
  if(saveTimer||savingProjects||dirtyProjects.size||pendingUnsavedInputs().length||
    settingsSession?.dirty||state.route==='import'&&state.importRecords.length||
    state.editingTextID){event.preventDefault();event.returnValue='';}
});
// Logout requires a durable local checkpoint, not a successful network round
// trip. Unacknowledged edits remain in the account-scoped outbox for re-login.
window.addEventListener('shiye-flush-before-logout',event=>event.detail.tasks.push(flushSave()));
let lastSyncError;
window.addEventListener('shiye-cloud-superseded',()=>{
  // Local stale changes were dropped in favour of a newer cloud record.
  // Preserve active import/matching selections; their next route exit forces
  // an immediate pull rather than replacing their draft UI.
  if(!shouldPullCloudForRoute(state.route))return;
  void backgroundCloudCheck({force:true});
});
window.addEventListener('shiye-sync-project-replaced',event=>{
  const {sourceID,sourceSessionID,sourceFingerprint,target}=event.detail||{};
  const current=state.activeProject;
  if(!target?.id||current?.id!==sourceID||current.__cloudSessionId!==sourceSessionID)return;
  const hasLaterEdits=projectSemanticFingerprint(current)!==sourceFingerprint;
  const next=hasLaterEdits?current:target;
  if(hasLaterEdits){
    current.__cloudBaseRevision=target.__cloudBaseRevision;
    current.__cloudBaseSceneFingerprint=target.__cloudBaseSceneFingerprint;
    current.__cloudBaseMetadata=target.__cloudBaseMetadata;
  }
  dirtyProjects.delete(sourceID);
  saveVersions.set(sourceID,(saveVersions.get(sourceID)||0)+1);
  state.activeProject=next;
  state.activeDraft=next.activeDraftID;
  state.projects=state.projects.map(project=>project.id===sourceID?next:project);
  projectSaveFingerprints.delete(sourceID);
  projectSceneFingerprints.delete(sourceID);
  if(hasLaterEdits)saveSpecificProject(next);
  else rememberProjectSaveBaseline(next);
  render();
  if(hasLaterEdits)toast('编辑期间又有新修改，已保留在当前手帐本并继续同步。');
});
window.addEventListener('shiye-sync-project-committed',event=>{
  const {id,sessionID,revision,sceneFingerprint,metadata}=event.detail||{};
  const current=state.activeProject;
  if(current?.id!==id||current.__cloudSessionId!==sessionID)return;
  current.__cloudBaseRevision=revision;
  current.__cloudBaseSceneFingerprint=sceneFingerprint;
  current.__cloudBaseMetadata=metadata;
});
window.addEventListener('shiye-project-sync',event=>{const {pending,error,conflicts=0,uploading=false,progress=null}=event.detail;syncDisplay.pending=pending;syncDisplay.progress=progress;syncDisplay.error=error;syncDisplay.conflicts=conflicts;syncDisplay.uploading=uploading;syncDisplay.checking=false;if(!dirtyProjects.size&&!savingProjects)syncDisplay.localPending=false;updateSyncIndicator();if(error&&!uploading){saveStatus('待同步 · 修改已保留在本机');const message=error.name==='AbortError'||/abort|timed? ?out/i.test(error.message||'')?'网络请求中断，本机修改已保留，将自动重试同步':describeSyncError(error);if(lastSyncError!==message)toast(message);lastSyncError=message;}else{const recovered=!!lastSyncError&&!error;if(!error)lastSyncError=null;saveStatus(conflicts?'部分资料有冲突 · 其他资料已继续同步':pending?'修改已暂存 · 后台同步中':'已保存到云端');if(recovered)privateImages.retryMissing();}});
let cloudCheck,cloudCheckAt=0,cloudSessionReady=false,cloudCheckAgain=false;
const CLOUD_POLL_MS=300000,REALTIME_FALLBACK_MS=15*60_000;
let revisionRealtimeReady=false;
let stopRevisionRealtime=()=>{};
function subscribeAccountRevision(userID){
  stopRevisionRealtime();stopRevisionRealtime=()=>{};revisionRealtimeReady=false;
  if(!cloudEnabled)return;
  try{stopRevisionRealtime=startEmqxRevisionRealtime({
    userID,
    onChange:()=>backgroundCloudCheck({force:true}),
    onReady:()=>{revisionRealtimeReady=true;backgroundCloudCheck({force:true});},
    onError:error=>{revisionRealtimeReady=false;console.warn('账号实时通知暂不可用；仍会定期核对云端版本',error?.message);}
  });}catch(error){revisionRealtimeReady=false;console.warn('账号实时通知未建立；仍会定期核对云端版本',error?.message);}
}
let syncPausedByUser=false,resetWorkflowActive=false;
const cloudResumer=createSyncResumer({flush:()=>db.flushProjects({background:true}),canRun:()=>cloudEnabled&&cloudSessionReady&&navigator.onLine!==false,onError:error=>console.warn('后台同步待重试',error?.message)});
function backgroundCloudCheck({force=false}={}){
  if(!cloudEnabled||!cloudSessionReady||document.visibilityState==='hidden'||
    !force&&!foregroundRecentlyActive())return;
  if(!force&&!foregroundIsIdle(state.route==='editor'?1800:1000))return;
  if(!canPollDuringEditing({route:state.route,gestureActive:!!activeViewPointers.size,
    inputFocused:!!document.activeElement?.matches('input,textarea,[contenteditable="true"]'),
    idleMS:Date.now()-lastViewInputAt}))return;
  // Keep remote reads moving during a long upload, but do not compete with
  // every image chunk. A forced pull after another device's commit still runs.
  if(syncDisplay.uploading&&!force&&Date.now()-cloudCheckAt<30000)return;
  if(cloudCheck){if(force)cloudCheckAgain=true;return;}
  if(!force&&Date.now()-cloudCheckAt<(revisionRealtimeReady?REALTIME_FALLBACK_MS:CLOUD_POLL_MS))return;
  cloudCheckAt=Date.now();
  // Matching and Import keep their local workspace, but still read the same
  // revision/epoch row so a reset on another device is not missed there.
  cloudCheck=(shouldPullCloudForRoute(state.route)
    ?refresh({background:true,onlyChanged:true}):db.checkCloudVersion())
    .catch(error=>{if(error.code==='ACCOUNT_EPOCH_CHANGED')return;
      recordRuntimeIssue('handled',error,state.route,{phase:'background'});console.warn('后台版本检查失败；保留已验证缓存',error);})
    .finally(()=>{
      cloudCheck=null;
      if(cloudCheckAgain){
        cloudCheckAgain=false;
        queueMicrotask(()=>backgroundCloudCheck({force:true}));
      }
    });
}
// Cloud sync is bidirectional: poll lightweight version metadata while the
// document remains visible, not only when focus/online events happen.
setInterval(backgroundCloudCheck,30000);
setInterval(()=>{if(state.route==='matching')void prepareMatchingVectorIndex();},30000);
// Detect complete UI stalls even when no sync promise rejects. The timer
// resumes after a main-thread block and records its duration locally.
let lastMainThreadTick=performance.now();
let lastMainThreadVisibility=document.visibilityState;
setInterval(()=>{
  const now=performance.now(),lag=Math.round(now-lastMainThreadTick-2000);
  lastMainThreadTick=now;
  const visible=document.visibilityState==='visible'&&lastMainThreadVisibility==='visible';
  lastMainThreadVisibility=document.visibilityState;
  if(cloudEnabled&&visible&&lag>1200)db.recordSyncDiagnostic({action:'main-thread-lag',kind:'queue',
    cloudRevision:null,pending:syncDisplay.pending,durationMs:lag});
},2000);
document.addEventListener('visibilitychange',()=>{
  lastMainThreadTick=performance.now();lastMainThreadVisibility=document.visibilityState;
});
let lastAutoOrganizationResume=0;
function resumePendingAutoOrganization({force=false}={}){
  if(!cloudEnabled||!cloudSessionReady||resetWorkflowActive||
    navigator.onLine===false||document.visibilityState==='hidden')return;
  const now=Date.now();
  if(!force&&now-lastAutoOrganizationResume<10000)return;
  const pending=pendingAutoOrganizations(state.assets).filter(asset=>
    !['queued','running'].includes(assetOrganization.status(asset.id)));
  if(!pending.length)return;
  lastAutoOrganizationResume=now;
  void runAutoOrganization(pending,{db,state,assetOrganization,
    onError:error=>recordRuntimeIssue('handled',error,state.route,{phase:'ai'})})
    .catch(error=>recordRuntimeIssue('handled',error,state.route,{phase:'ai'}));
}
window.addEventListener('focus',()=>{backgroundCloudCheck();privateImages.retryMissing();void cloudResumer.wake();resumePendingAutoOrganization();});
document.addEventListener('visibilitychange',()=>{backgroundCloudCheck();if(document.visibilityState==='hidden'){view.flushInkCommit?.({renderUI:false,force:true});snapshotEditedScene('app-background');if(dirtyProjects.size||dirtyUsageAssets.size)void flushSave().catch(console.error);}if(document.visibilityState==='visible'){privateImages.retryMissing();void cloudResumer.wake();resumePendingAutoOrganization();}});
window.addEventListener('online',()=>{backgroundCloudCheck();privateImages.retryMissing();void cloudResumer.wake({force:true});resumePendingAutoOrganization({force:true});});
window.addEventListener('offline',updateSyncIndicator);
window.addEventListener('online',updateSyncIndicator);
async function runAccountStorageMigration(){
  if(!cloudEnabled)return;
  try{
    const {prepareStorageMigration}=await import('./data-migrations/registry.js');
    const inventory=await db.scanLegacyAccountData();
    const plan=await prepareStorageMigration(inventory.collections,{
      assets:inventory.collections.assets,
      resolveProject:record=>db.readOriginalLegacyProject(record)
    });
    openOverlay(createElement(SyncMigrationDialog,{plan,onClose:()=>{closeOverlay();if(!syncPausedByUser&&!resetWorkflowActive)void cloudResumer.resume();},
      onApply:async()=>{
        const result=await db.commitLegacyAccountMigration({expectedRevision:inventory.revision,changes:plan.changes});
        await refresh({background:true});return result;
      }}));
  }catch(error){
    recordRuntimeIssue('handled',error,state.route,{phase:'storage-migration'});
    openOverlay(createElement(SyncErrorDialog,{kind:'details',error:error.message,onClose:closeOverlay,
      onDiagnostics:exportSyncDiagnostics}));
  }
}
function exportAppDiagnostics(){
  const report={format:'shiye-app-error-diagnostics',version:2,createdAt:new Date().toISOString(),
    scope:'本机最近七天的脱敏运行摘要；仅在主动导出时生成文件',
    environment:{mode:cloudEnabled?'cloud':'browser',online:navigator.onLine!==false},
    runtime:runtimeIssueSnapshot(),images:imageLoadingSnapshot(),sync:cloudEnabled?db.syncDiagnosticReport({online:navigator.onLine}):null};
  download(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),
    '拾页应用错误诊断-'+new Date().toISOString().slice(0,10)+'.json');
  toast('已导出应用错误诊断；不含作品、图片、账号或密钥');
}
function exportSyncDiagnostics(){
  const report=db.syncDiagnosticReport({online:navigator.onLine});
  if(!report){toast('当前不是云端同步模式');return;}
  download(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),
    '拾页同步诊断-'+new Date().toISOString().slice(0,10)+'.json');
  toast('已导出本机当天的同步诊断；不含作品、图片、账号标识或原始报错');
}
async function syncDetailsSnapshot(){
  const details=await db.pendingSyncDetails(),projects=details.projects||[],
    batches=details.batches||[],local=[...dirtyProjects.values()],quarantined=details.quarantined||0;
  const status=syncPausedByUser?'已暂停 · 本机修改仍保留':syncDisplay.uploading?
    (syncDisplay.progress?`上传中 · ${syncDisplay.progress.phase} ${syncDisplay.progress.done}/${syncDisplay.progress.total} 项`:'上传中'):
    syncDisplay.conflicts?'正在处理版本差异':syncDisplay.error?'等待自动重试':
    syncDisplay.pending||local.length?'等待上传':'已同步';
  return {details,projects,batches,local,quarantined,status,conflicts:syncDisplay.conflicts,
    error:syncDisplay.error?describeSyncError(syncDisplay.error):null};
}
async function openSyncDetails(){
  if(!cloudEnabled)return;
  try{
    // Opening the status sheet must not enumerate a potentially huge durable
    // outbox on the same main thread as the editor.
    const details={error:null},projects=[],batches=[],local=[...dirtyProjects.values()],
      quarantined=db.syncDiagnosticReport({online:navigator.onLine})?.state?.quarantined||0,
      status=syncPausedByUser?'已暂停 · 本机修改仍保留':syncDisplay.uploading?'上传中':
        syncDisplay.pending||local.length?'等待上传':'已同步';
    openOverlay(createElement(SyncDetailsDialog,{details,projects,batches,local,quarantined,
      pendingCount:syncDisplay.pending,
      onRefresh:syncDetailsSnapshot,legacyCount:db.legacyProjectInfo?.()?.length||0,
      error:syncDisplay.error?describeSyncError(syncDisplay.error):null,status,conflicts:syncDisplay.conflicts,
      onClose:()=>{closeOverlay();if(!syncPausedByUser&&!resetWorkflowActive)void cloudResumer.resume();},
      onDiagnostics:exportSyncDiagnostics,
      onMigrate:()=>void runAccountStorageMigration(),onBackupLegacy:()=>void handle('backup-legacy-projects'),
      onWipe:()=>void handle('reset-all-account-data'),
      onRetry:async()=>{
        syncPausedByUser=false;
        await flushSave();
        void cloudResumer.resume();
        const current=db.syncDiagnosticReport({online:navigator.onLine})?.state;
        return {remaining:current?.pending??syncDisplay.pending,
          conflicts:current?.conflicts??syncDisplay.conflicts};
      },onRebuild:async()=>{
        syncPausedByUser=false;
        await flushSave();
        await db.rebuildPendingSync({projects:state.projects,
          assets:state.assets.filter(entry=>!isCreativePreset(entry)),
          series:state.series,trash:state.trash});
        void cloudResumer.resume();
        const current=db.syncDiagnosticReport({online:navigator.onLine})?.state;
        const remaining=current?.pending??syncDisplay.pending;
        if(!remaining)toast('已同步到云端');
        return {remaining,conflicts:current?.conflicts??syncDisplay.conflicts};
      },onPause:()=>{
        syncPausedByUser=!syncPausedByUser;
        if(syncPausedByUser){cloudResumer.suspend();saveStatus('已暂停后台重试 · 本机修改保留');}
        closeOverlay();if(!syncPausedByUser)void cloudResumer.resume();
      },onEmergency:async()=>{
        try{await flushSave();const backup=await db.createEmergencyBackup();
          if(!(backup instanceof Blob)||!backup.size)throw Error('应急备份为空');
          download(backup,'拾页-待同步应急备份-'+new Date().toISOString().slice(0,10)+'.shiyerecovery');
          toast('已导出含原始字节的待同步应急备份，请妥善保存');
        }catch(error){toast('导出应急备份失败：'+error.message);}
      }}));
  }catch(error){
    console.warn('同步详情读取失败',error);recordRuntimeIssue('handled',error,state.route,{phase:'sync-details'});
    openOverlay(createElement(SyncErrorDialog,{kind:'details',error:error.message,
      onClose:()=>{closeOverlay();if(!syncPausedByUser&&!resetWorkflowActive)void cloudResumer.resume();},
      onDiagnostics:exportSyncDiagnostics}));toast(explainUserError(error,'同步详情读取'));
  }
}
let viewportTimer;
// Rebuilding the page during an active pointer gesture drops native capture.
// In particular, delayed viewport events must not interrupt lasso or ink.
const editorPointers=new Set();
document.addEventListener('pointerdown',e=>{if(state.route==='editor'&&e.target.closest?.('#canvas-page'))editorPointers.add(e.pointerId);},true);
for(const event of ['pointerup','pointercancel'])document.addEventListener(event,e=>editorPointers.delete(e.pointerId),true);
window.addEventListener('blur',()=>editorPointers.clear());
const editorTyping=()=>state.editingTextID||document.activeElement?.isContentEditable||
  document.activeElement?.matches?.('textarea[data-fabric="textarea"], .canvas-inline-text');
const refitEditor=()=>{if(state.route!=='editor'||editorTyping())return;clearTimeout(viewportTimer);viewportTimer=setTimeout(()=>{if(state.route!=='editor'||editorTyping())return;if(editorPointers.size){refitEditor();return;}view.editorLayoutSize={width:window.innerWidth,height:window.innerHeight};render();},120);};
window.addEventListener('resize',refitEditor);
// Desktop file drop is equivalent to the regular import path; no drag
// target overlays the editing canvas or iPad/Pencil UI.
setShellActions({
  navigate:target=>navigateMain(target),
  clearNavigation:clearReturnNavigation,
  preparePhotoImport,
  unavailable:()=>toast('功能开发中，敬请期待'),
  startImport:mode=>openImportGallery(mode),
  basket:()=>route('matching'),settings:()=>route('settings'),
  sync:()=>void openSyncDetails(),save:()=>{if(cloudEnabled)void openSyncDetails();},
  diagnostics:()=>{void import('./runtime-diagnostics.js').then(({runtimeIssueReport})=>
    download(new Blob([runtimeIssueReport()],{type:'application/json'}),'拾页运行诊断.json'));},
  update:()=>{
    updateShell({updateStatus:'正在准备更新…'});
    void Promise.resolve(safeUpdateRegistration).then(registration=>{
      if(!registration)throw Error('更新服务暂不可用，请稍后重试');
      return registration.activate();
    }).catch(error=>{updateShell({updateStatus:''});toast('更新未完成：'+error.message);});
  }
});
let safeUpdateRegistration=null;
function checkForSafeUpdate(){
  if(!('serviceWorker' in navigator)||location.protocol!=='https:'||safeUpdateRegistration)return;
  safeUpdateRegistration=import('./app-update.js').then(({registerSafeUpdate})=>registerSafeUpdate({
    flushLocal:async()=>{
      view.flushInkCommit?.({renderUI:false,force:true});
      view.endTextEditing?.();
      await flushSave();
    },
    isBusy:()=>!!(state.importProcessing||state.aiBusy||state.route==='import'&&state.importRecords.length||
      settingsSession?.dirty||pendingUnsavedInputs().length||activeViewPointers.size||editorPointers.size||modal.open),
    onError:error=>toast('更新未完成，当前页面和资料保持不变：'+error.message),
    onReady:ready=>updateShell({updateReady:ready}),
    onStatus:updateStatus=>updateShell({updateStatus})
  })).catch(error=>{safeUpdateRegistration=null;console.warn('更新检查暂不可用',error);});
}
async function init(user,{resetPending=false,afterAccountReset=false,onFirstView=()=>{}}={}){
  previewPrewarmEpoch++;
  stopRevisionRealtime();stopRevisionRealtime=()=>{};
  let cachedShown=false,tutorialMeta;
  cloudSessionReady=!resetPending;
  if(resetPending)cloudResumer.suspend();
  const accountId=user?.id||'browser';
  if(state.accountId&&state.accountId!==accountId){
    state.fileContinuation=null;
    closeTutorial();
    backgroundCreation.dispose();state.aiBusy=false;state.aiProgress='';state.aiPreviewURL=null;state.aiResultDraftID=null;
    navigationScope=null;
    mainNavigation.reset();
    matchingScrollMemory=null;
    parity.libraryTab='series';parity.workTab='all';
    state.catalogKindFilter='all';state.catalogStatusFilter='all';
    parity.selected.clear();parity.selectionMode=null;parity.showOnlySelected=false;
    clearCatalogPages();routeScroll.clear();
    state.route='series';state.query='';state.kind='all';state.status='all';state.sort='newest';
    state.seriesID='all';state.detailAssetID=null;state.previewProjectID=null;
    state.similarReturnStack=[];state.similarReturnToken=0;
    similarIndexSignature=null;similarIndexPromise=null;similarFirstSyncPromise=null;similarResultCache.clear();
    state.activeProject=null;state.activeDraft=null;
    state.assets=[];state.outsideSettings=null;state.folders=[];state.series=[];parity.locationID=null;parity.libraryView=null;state.projects=[];state.books=[];state.inventoryRecords=[];state.openBookID=null;state.trash=[];state.basket=[];
    privateImages.invalidate();staticSources.clear();
    deferredSyncedPreferences=null;deferredSyncedAISettings=null;
    clearTimeout(matchingDefaultsTimer);matchingDefaultsTimer=null;
    matchingDefaultsPending=false;matchingDefaultsLocalEdited=false;cloudMatchingDefaults=null;
    assetOrganization.clear();clearJournalTemplateImages();clearJournalPresetImages();
    state.userTemplates=[];
    renderReactPage(createElement('section',{className:'empty'},
      createElement('strong',null,'正在读取当前账号资料…')));
  }
  state.accountId=accountId;
  try{
  await db.storageMode();state.selfHosted=false;checkForSafeUpdate();
  // startCloudSession has validated Auth and the allowlist before this runs.
  const cached=await db.cachedCollections();if(cached){
    const {meta:cachedMeta,...collections}=cached;
    Object.assign(state,collections);state.accountId=accountId;
    state.assets=state.assets.filter(entry=>!isCreativePreset(entry));
    if(cachedMeta){
      state.books=journalBookRecords(cachedMeta);
      state.folders=folderRecords(cachedMeta);
      state.outsideSettings=cachedMeta.find(x=>x.id===OUTSIDE_META);
      state.inventoryRecords=inventoryRecords(cachedMeta);
      const preferences=cloudPreferencesFromMeta(cachedMeta);
      const aiSettings=cloudAISettingsFromMeta(cachedMeta);
      const matching=cloudMatchingSettingsFromMeta(cachedMeta);
      if(preferences)state.preferences=savePreferences(migrateStoredPreferences(preferences));
      if(aiSettings)state.aiSettings=saveAISettings(aiSettings);
      if(matching){cloudMatchingDefaults=matching;applyMatchingDefaults(state,matching);}
    }
    await restorePendingProjects();
    for(const a of state.assets)if(a.staticPath)staticSources.set(a.blobId,a.staticPath);
    render();activateNavigation();cachedShown=true;
    // A stale cache may predate completion on another device.
    tutorialMeta=cachedMeta;
    if(tutorialStatus(accountId,cachedMeta)!=='required')onFirstView();
    saveStatus('本机缓存 · 正在核对云端');
  }
  const initialSync=await db.refreshCloud();if(initialSync?.changed)privateImages.invalidate(initialSync.allBlobs?undefined:initialSync.blobIDs);
  tutorialMeta=await refresh({background:cachedShown,skipCloudRefresh:true});
  activateNavigation();onFirstView();
  if(!resetPending&&accountId===state.accountId)checkTutorial(accountId,tutorialMeta);
  if(!resetPending&&!afterAccountReset)void purgeExpiredTrash();await matchingSession.restore();if(!resetPending&&!afterAccountReset)void retireLegacyDrafts();if(cloudMatchingDefaults)applyMatchingDefaults(state,cloudMatchingDefaults);if(state.route==='matching')updateMatchingRegions([],{persist:false});editableImportReady=true;void consumeEditableHandles();saveStatus(cloudEnabled?'已连接 CloudBase':'已保存到本机');if(cloudEnabled){syncDisplay.checking=false;updateSyncIndicator();if(!resetPending){subscribeAccountRevision(accountId);void cloudResumer.wake();void recoverBackgroundCreation();const pending=pendingReclassifications(state.assets);if(pending.length)void runAssetReclassification(pending,{db,state,assetOrganization,render,background:true}).catch(error=>recordRuntimeIssue('handled',error,state.route,{phase:'ai'}));resumePendingAutoOrganization({force:true});}else saveStatus('云端已清空 · 正在后台清理旧图片（暂只读）');}
  }catch(e){console.error(e);recordRuntimeIssue('handled',e,state.route,{phase:'auth'});const auth=e.status===401;if(auth)cloudSessionReady=false;
  if(cachedShown&&!auth){onFirstView();if(!resetPending&&accountId===state.accountId&&tutorialStatus(accountId,tutorialMeta)==='required')showTutorial(true);saveStatus('云端核对失败 · 缓存仅供查看');toast('云端连接失败，未改为本机保存：'+e.message);if(cloudEnabled)void cloudResumer.wake();return;}
  if(auth){renderReactPage(createElement('div',{className:'empty'},
    createElement('strong',null,'登录状态失效'),
    createElement('p',null,'请重新登录 CloudBase；本机待同步资料仍然保留。'),
    createElement('button',{className:'btn',onClick:()=>location.reload()},'重新登录')));
  }else{renderReactPage(createElement('div',{className:'empty'},
    createElement('strong',null,'无法读取资料'),
    createElement('p',null,e.message||'请检查设备剩余空间和数据服务连接。'),
    createElement('button',{className:'btn',id:'storage-retry',onClick:()=>init()},'重试连接')));
  }saveStatus('存储不可用');}}
mountIcons(document);
const backgroundCreation=createBackgroundCreationSession({
  getAccount:()=>state.accountId,getAssets:()=>state.assets,
  getProject:async id=>{
    const p=state.activeProject?.id===id?state.activeProject:state.projects.find(item=>item.id===id);
    if(!p)return null;
    if(p.projectDocumentPath){const full=await db.completeProject(p),index=state.projects.findIndex(item=>item.id===id);if(index>=0)state.projects[index]=full;return full;}
    return p;
  },
  persist:async p=>{if(!state.projects.some(item=>item.id===p.id))state.projects.push(p);saveSpecificProject(p);await flushSave();},
  onUpdate:event=>{
    if(event.project)void matchingSession.reflectProject(event.project);
    if(state.activeProject?.id!==event.projectID)return;
    state.aiBusy=['uploading','queued','running','disconnected'].includes(event.status);state.aiProgress=event.message;
    if(event.previewURL)state.aiPreviewURL=event.previewURL;
    if(event.status==='completed')state.aiResultDraftID=event.project?.creativeCompletedJobs?.[event.jobID]||null;
    publishAIStatus();
  }
});
let creativeRecovery=null;
function recoverBackgroundCreation(){
  if(!cloudEnabled||!cloudSessionReady||!state.accountId||document.visibilityState==='hidden')return Promise.resolve();
  if(!creativeRecovery)creativeRecovery=backgroundCreation.recover().catch(error=>console.warn('后台创作恢复待重试',error.name)).finally(()=>{creativeRecovery=null;});
  return creativeRecovery;
}
window.addEventListener('online',()=>void recoverBackgroundCreation());
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void recoverBackgroundCreation();});
const matchingSession=createMatchingSession({state,db,uid,asset,modelImage,rasterize,backgroundCreation,
  discardBlankProject:async id=>{const p=state.projects.find(item=>item.id===id);if(!p)return true;
    if(!isBlankEditableProject(p))return false;
    await moveProjectsToTrash([id],{silent:true});return true;},
  createProject:()=>createMatchingProject(),saveSnapshotFromDraft:saveProjectSnapshot,
  saveGeneratedImageSnapshot,generatePageImage,runCreativeAgent,createAIRecorder,
  supportsVision,flushSave,route,toast});
function recordTutorial(account){
  if(account!==state.accountId)return;
  void saveCompletion(account,db.put).then(()=>{
    if(account===state.accountId)return cloudResumer.wake({force:true});
  }).catch(()=>{
    toast('教程已完成，联网后下次打开时重试同步。');
  });
}
// Returning via Settings after an early exit can still complete the first run.
let tutorialDueFor=null;
function showTutorial(required){
  const account=state.accountId;
  if(required)tutorialDueFor=account;
  openTutorial({required,onComplete:()=>{
    if(tutorialDueFor!==account||account!==state.accountId)return;
    tutorialDueFor=null;
    recordTutorial(account);
  },onExit:action=>{
    if(account!==state.accountId)return;
    if(action==='settings'){if(state.route!=='settings')route('settings');}
    else route('series');
  }});
}
function checkTutorial(account,meta){
  const status=tutorialStatus(account,meta);
  if(status==='required')showTutorial(true);
  if(status==='pending'&&meta)recordTutorial(account);
}
startCloudSession(init).catch(error=>{recordRuntimeIssue('handled',error,state.route,{phase:'auth'});document.querySelector('#app').hidden=true;renderLoginGate({visible:false,status:'暂时无法打开，请重试',retryReady:true,onRetry:()=>location.reload(),onLogin:async()=>{}});console.warn(error.name);});
import {createMatchingSession} from './matching-session.js';
import {createBackgroundCreationSession} from './background-creation-session.js';
