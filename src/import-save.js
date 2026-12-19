import {validInventoryQuantity} from './inventory-quantity.js';
import {project,uid} from './domain.js';
import {paperDimensions} from './paper-sizes.js';
import {markProjectAssetsUsed} from './library-model.js';
import {snapshotRecord} from './work-collections.js';
import {neutralizePaperChroma} from './paper-chroma-preprocess.js';
import {extractAlphaMask} from './alpha-mask-blob.js';
import {materialStorageBlobs} from './material-storage-resolution.js';
import {sha256Hex} from './task-fingerprint.js';
import {importDefaultTitle} from './import-default-names.js';
import {initialMaterialClassification,defaultKindDetail} from './material-classification.js';
import {materialImageAttributes} from './material-image-attributes.js';
import {boundedMap} from './bounded-map.js';
import {createInventoryRecord,editInventoryRecord} from './inventory-records.js';
import {NETWORK_RESOURCE_PURCHASE_METHOD} from './purchase-details.js';

const preparedStorage=new WeakMap();
export function primeImportCandidateStorage(candidate,recognitionPixels=900){
  const maxEdge=[900,1200,1600].includes(Number(recognitionPixels))?Number(recognitionPixels):900;
  const frame=candidate.candidateFrameBlob||candidate.originalBlob||candidate.blob;
  const prior=preparedStorage.get(candidate);
  if(prior&&prior.blob===candidate.blob&&prior.frame===frame&&
    prior.width===candidate.width&&prior.height===candidate.height&&prior.maxEdge===maxEdge)
    return prior.promise;
  const promise=(async()=>{
    const stored=await materialStorageBlobs(candidate.blob,frame,candidate.width,candidate.height);
    const [systemAttributes,imageHash,encodedMask]=await Promise.all([
      materialImageAttributes(stored.cutout).catch(()=>({fileSizeBytes:stored.cutout.size,
        cutoutState:'mask_applied',imageState:'derived'})),
      stored.cutout.arrayBuffer().then(bytes=>sha256Hex(bytes)).then(hash=>'sha256:'+hash),
      extractAlphaMask(stored.cutout,{maxEdge})
    ]);
    if(systemAttributes.colorDistribution)systemAttributes.colorDistribution.imageHash=imageHash;
    return {stored,systemAttributes,imageHash,encodedMask};
  })();
  preparedStorage.set(candidate,{blob:candidate.blob,frame,width:candidate.width,
    height:candidate.height,maxEdge,promise});
  promise.catch(()=>{if(preparedStorage.get(candidate)?.promise===promise)preparedStorage.delete(candidate);});
  return promise;
}

export function importHasMeasuredPaper(record){
  return record.paperSize!=='none'&&(record.paperSize!=='custom'||
    Number(record.customImportWidth)>0&&Number(record.customImportHeight)>0);
}
export function importPaperDimensions(record) {
  const unmeasured=record.paperSize==='custom'&&!importHasMeasuredPaper(record);
  const ratio=(record.bitmap?.width||1)/(record.bitmap?.height||1);
  const size=unmeasured?{width:210*ratio,height:210}:record.paperSize==='custom'
    ?{width:Number(record.customImportWidth),height:Number(record.customImportHeight)}:
    paperDimensions(record.paperSize)||paperDimensions('a4');
  let [w,h]=[size.width,size.height];
  if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0||w>10000||h>10000)throw Error('背景宽高需同时为 0，或都在 0–10000 mm 之间');
  const bitmap=record.bitmap;
  const distance=(a,b)=>Math.hypot((a.x-b.x)*(bitmap?.width||1),(a.y-b.y)*(bitmap?.height||1)),corners=record.corners;
  const landscape=corners?distance(corners[0],corners[1])+distance(corners[3],corners[2])>distance(corners[0],corners[3])+distance(corners[1],corners[2]):bitmap?.width>bitmap?.height;
  if(record.paperOrientation==='landscape'||record.paperOrientation==='auto'&&landscape)[w,h]=[Math.max(w,h),Math.min(w,h)];
  else [w,h]=[Math.min(w,h),Math.max(w,h)];
  return [w,h];
}
export function candidateMetadata(c,record,batchSeriesID) {
  if(c.width!=null&&(!Number.isFinite(c.width)||c.width<=0)||c.height!=null&&(!Number.isFinite(c.height)||c.height<=0))throw Error('素材宽高必须是正数或留空');
  const choice=c.seriesID??record.seriesID??batchSeriesID;
  const classification=initialMaterialClassification({kind:c.kind||'other',role:c.role||'focal',tags:c.tags||[]});
  if(c.kindDetail)classification.kindDetail=c.kindDetail;
  else classification.kindDetail=defaultKindDetail(classification.kind);
  if(c.kindSource==='user')classification.categoryEvidence.kind={source:'user',confidence:1};
  if(c.roleSource==='user')classification.categoryEvidence.role={source:'user',confidence:1};
  const stockCount=Number(c.importQuantity??1);
  if(!validInventoryQuantity(stockCount)||stockCount<=0||stockCount>99999)
    throw Error('导入数量须为 0.01 到 99999，最多两位小数');
  const electronicText=[c.title,...(c.tags||[]),...(c.contentTags||[]),...(c.themeTags||[])]
    .filter(value=>typeof value==='string').join(' ');
  const electronic=/(?:电子|数字|数码)(?:手帐|手账)?(?:素材|贴纸|胶带|纸张|图片|图案|模板)|digital\s*(?:material|asset|sticker|paper)/i.test(electronicText);
  return {title:c.title?.trim()||'新素材',...classification,
    titleEvidence:c.titleSource==='user'?{source:'user',confidence:1}:undefined,
    palette:[],physicalWidthMM:c.width??null,physicalHeightMM:c.height??null,
    dimensionSource:c.width&&c.height?(c.dimensionSource||'paper'):'unmeasured',processingRecord:c.processingRecord?structuredClone(c.processingRecord):null,reviewStatus:'pendingReview',
    reviewStatusSource:'import',usageStatus:'unused',stockCount,
    inventoryRecordTracking:true,nonConsumable:c.nonConsumable===true||electronic||classification.kind==='seal',
    nonConsumableSource:'import-default',
    seriesID:choice==='__none__'||choice==='__no_library__'?null:choice||null};
}
export function reviewedImportCandidates(candidates,selection){
  return candidates.map((candidate,index)=>({...candidate,selected:selection.has(index),
    reviewStatus:'pendingReview',reviewStatusSource:'import'}));
}
export async function saveImportBatch({state,db,urls,render,onSaved,resolveCandidate=async(_record,c)=>c,
  resolveCorrectedPhoto=async record=>record.correctedPhotoBlobPromise?await record.correctedPhotoBlobPromise:null}) {
  if(state.importSaving||state.importStep==='done')return;
  state.importSaving=true;
  state.importSaveProgress='正在准备素材…';render();
  try {
  // Let the progress state paint before high-resolution cutout work begins.
  await new Promise(resolve=>setTimeout(resolve,0));
  const assets=[],blobs=[],projects=[],now=new Date().toISOString(),importBatchID=uid();let savedCount=0;
  const totalCandidates=state.importRecords.reduce((count,record)=>count+
    (record.selectedCandidates||[]).filter(candidate=>candidate.selected).length,0);
  let preparedCandidates=0;
  const prepared=()=>{preparedCandidates++;
    if(preparedCandidates===1||preparedCandidates===totalCandidates||preparedCandidates%3===0){
      state.importSaveProgress=`正在准备素材 ${preparedCandidates}/${totalCandidates}…`;
      if(typeof document!=='undefined'&&typeof document.querySelector==='function'){
        const status=document.querySelector('.import-review .import-save-progress');
        if(status)status.textContent=state.importSaveProgress;
      }
    }
  };
  for(const [sourcePageIndex,record] of state.importRecords.entries()) {
    const sourcePageID=uid();
    if(!record.confirmed)throw Error('请先检查所有照片');
    const chosen=await boundedMap((record.selectedCandidates||[]).filter(c=>c.selected),2,
      candidate=>candidate.previewOnly?resolveCandidate(record,candidate):candidate);
    const correctedPhoto=state.importMode==='material'&&!state.importDirect&&chosen.length
      ?await resolveCorrectedPhoto(record):null;
    const photoBlobId=correctedPhoto instanceof Blob&&correctedPhoto.size?uid():null;
    if(photoBlobId)blobs.push({id:photoBlobId,data:correctedPhoto});
    if(state.importMode==='snapshot') {
      // Snapshots are single full pages, not segmented or library-classified.
      // Render exactly the corrected page; never reuse the original perspective
      // photo when the user has accepted the corrected geometry.
      const source=record.correctedBitmap||record.bitmap;
      if(!source)throw Error('校正后的快照页面尚未准备好');
      const canvas=document.createElement('canvas');
      canvas.width=source.width;canvas.height=source.height;
      const ctx=canvas.getContext('2d',{willReadFrequently:record.balanceLight===true});
      ctx.drawImage(source,0,0);
      if(record.balanceLight===true){
        const frame=ctx.getImageData(0,0,canvas.width,canvas.height);
        const balanced=neutralizePaperChroma(frame.data,canvas.width,canvas.height);
        if(balanced!==frame.data){frame.data.set(balanced);ctx.putImageData(frame,0,0);}
      }
      const image=await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('快照页面导出失败')),'image/png'));
      const blobId=uid(),p=snapshotRecord({
        title:importDefaultTitle(record.file.name,'snapshot',{sourceIndex:sourcePageIndex}),
        previewBlobId:blobId,format:'image/png',width:canvas.width,height:canvas.height
      });
      projects.push(p);blobs.push({id:blobId,data:image});savedCount++;
    } else if(state.importMode==='work') {
      const source=record.correctedBitmap||record.bitmap;
      const [paperWidth,paperHeight]=importPaperDimensions(record),ratio=source.width/source.height;
      const p=project(record.workTitle?.trim()||importDefaultTitle(record.file.name,'work',{sourceIndex:sourcePageIndex}),{mode:ratio>1.1?'spread':'single',style:'imported'}),d=p.drafts[0];
      d.canvas={width:1000*ratio,height:1000};d.physicalPageHeightMM=paperHeight;
      d.pageRatio='custom:'+Math.round(paperWidth/(d.pageMode==='spread'?2:1))+'x'+Math.round(paperHeight);
      // The background is editable paper metadata, NEVER a reconstructed
      // flattened photo. No inpainting and no locked full-page photo layer.
      const paperPattern=record.workPaperPattern||state.importBatchWorkPaperPattern||'plain';
      d.paperPattern=paperPattern==='columns'?'plain':paperPattern;
      d.paperColumns=record.workPaperColumns===true||paperPattern==='columns';
      d.paperColor=record.workPaperColor||state.importBatchWorkPaperColor||'#fcfaf0';
      d.items=[];
      p.isDraft=false;p.source='imported';p.isUsed=false;
      const elements=chosen.filter(c=>c.region.w<.98||c.region.h<.98);
      // Each selected element already carries its aligned candidate RGB frame.
      // The whole photo is not used when that element is re-cut or re-masked;
      // keeping it here added a large, shared upload to every work import.
      p.candidateAssetIDs=[];
      const choice=record.seriesID&&record.seriesID!==''?record.seriesID:state.importBatchSeriesID||null;
      const copyToLibrary=choice!=='__no_library__';
      p.seriesID=choice==='__none__'||choice==='__no_library__'?null:choice||null;
      for(const [sourceCandidateIndex,c] of elements.entries()) {
        const id=uid(),blobId=uid(),maskId=uid(),candidateFrameBlobId=uid(),region=c.region;
        const {stored,systemAttributes,imageHash,encodedMask}=await primeImportCandidateStorage(
          c,state.preferences?.recognitionPixels);
        assets.push({...candidateMetadata(c,record,state.importBatchSeriesID),id,blobId,imageHash,systemAttributes,
          initialMaskBlobId:maskId,finalMaskBlobId:maskId,candidateFrameBlobId,
          isProjectInternal:!copyToLibrary,
          usageStatus:copyToLibrary?'used':'unused',usageUpdatedAt:copyToLibrary?now:null,
          seriesID:copyToLibrary?(choice==='__none__'?null:choice||null):null,
          createdAt:now,importBatchID,sourcePageID,sourcePageIndex,sourceCandidateIndex,
          initialImportQuantity:Number(c.importQuantity??1),
          sourceIdentifier:'imported-work-element'});
        blobs.push({id:maskId,data:encodedMask},
          {id:candidateFrameBlobId,data:stored.frame},
          {id:blobId,data:stored.cutout});p.candidateAssetIDs.push(id);
        d.items.push({id:uid(),assetID:id,x:(region.x+region.w/2)*d.canvas.width,y:(region.y+region.h/2)*1000,
          width:region.w*d.canvas.width,height:region.h*1000,rotation:region.rotation||0,zIndex:d.items.length,isLocked:false,isParked:false,opacity:1});
        prepared();
      }
      // Import establishes the first editable baseline, including paper,
      // detected cutouts and their physical placements.
      p.initialEditorSnapshot={drafts:[structuredClone(d)],activeDraftID:d.id};
      p.draftHistorySnapshots={[d.id]:structuredClone(d)};
      projects.push(p);savedCount++;
    }else {
      if(!chosen.length)continue;
      // Material editing/re-recognition needs only the candidate frame, not the
      // whole imported photograph. Keep the aligned source pixels plus the full
      // candidate-box frame so storage stays local and compact.
      const preparedAssets=await boundedMap(chosen,2,async(c,sourceCandidateIndex)=>{
        const id=uid(),blobId=uid(),maskId=uid(),candidateFrameBlobId=uid();
        const {stored,systemAttributes,imageHash,encodedMask}=await primeImportCandidateStorage(
          c,state.preferences?.recognitionPixels);
        const asset={...candidateMetadata(c,record,state.importBatchSeriesID),id,blobId,imageHash,systemAttributes,
          candidateFrameBlobId,initialMaskBlobId:maskId,finalMaskBlobId:maskId,
          createdAt:now,importBatchID,sourcePageID,sourcePageIndex,sourceCandidateIndex,
          ...(photoBlobId?{photoBlobId}:{}),photoCorrectionApplied:!!(record.corners||record.autoPaperCorners),
          initialImportQuantity:Number(c.importQuantity??1)};
        prepared();
        return {asset,blobs:[{id:maskId,data:encodedMask},
          {id:candidateFrameBlobId,data:stored.frame},
          {id:blobId,data:stored.cutout}]};
      });
      for(const item of preparedAssets){assets.push(item.asset);blobs.push(...item.blobs);savedCount++;}
    }
  }
  if(!savedCount)throw Error('请选择至少一件素材或一个页面');
  const intakeChanges=[];
  if(state.importMode==='material'){
    const config=state.importIntake||{},batch=config.batch||{mode:'per-photo'};
    const groups=new Map();
    for(const row of assets){
      const photo=config.photos?.[row.sourcePageIndex];
      const selected=batch.mode==='per-photo'?photo||{mode:'new'}:batch;
      const existing=selected.mode==='existing';
      const key=existing?`existing:${selected.recordId}`:
        batch.mode==='per-photo'?`photo:${row.sourcePageIndex}`:'batch';
      if(existing&&!selected.recordId)throw Error('请选择要关联的入库记录');
      if(!groups.has(key))groups.set(key,{selected,assets:[]});
      groups.get(key).assets.push(row);
    }
    for(const group of groups.values()){
      const lines=group.assets.map(asset=>({assetId:asset.id,quantity:asset.stockCount}));
      const photoBlobIds=[...new Set(group.assets.map(asset=>asset.photoBlobId).filter(Boolean))];
      let before=null,after;
      if(group.selected.mode==='existing'){
        before=state.inventoryRecords?.find(row=>row.id===group.selected.recordId&&row.direction==='intake');
        if(!before)throw Error('关联的入库记录已经不存在');
        after=editInventoryRecord(before,{lines:[...before.lines,...lines],
          photoBlobIds:[...(before.photoBlobIds||[]),...photoBlobIds]});
      }else{
        const fields=group.selected.fields||{};
        const automatic=!Object.values(fields).some(value=>String(value??'').trim());
        const groupSeries=group.assets.map(asset=>state.series?.find(series=>series.id===asset.seriesID));
        const commonSeriesValue=key=>{
          const values=groupSeries.map(series=>series?.[key]||'');
          return values.length&&values[0]&&values.every(value=>value===values[0])?values[0]:'';
        };
        const purchaseMerchant=fields.purchaseMerchant||commonSeriesValue('purchaseMerchant');
        const purchaseMethod=fields.purchaseMethod||commonSeriesValue('purchaseMethod');
        after=createInventoryRecord({...fields,purchaseMerchant,purchaseMethod,
          lines,photoBlobIds,createdAt:now,
          note:automatic?'导入时自动建立':fields.note||'',
          fieldSources:{at:fields.at?'user':'default',note:automatic?'default':fields.note?'user':'default',
            purchaseMerchant:fields.purchaseMerchant?'user':'default',
            purchaseMethod:fields.purchaseMethod?'user':'default',
            purchaseAmountCents:fields.totalAmount!==undefined&&String(fields.totalAmount).trim()?'user':'default'}});
      }
      if(after.purchaseMethod===NETWORK_RESOURCE_PURCHASE_METHOD)
        for(const asset of group.assets)asset.nonConsumable=true;
      intakeChanges.push({before,after});
    }
    // The record is authoritative; the temporary import quantity has already
    // been copied into its line and must not become a second stock balance.
    for(const asset of assets)delete asset.stockCount;
  }
  // Keep unfinished automatic organization with the imported records, so a
  // closed tab can reconcile cloud results or resume requests on next login.
  if(state.preferences?.autoOrganize&&onSaved)for(const asset of assets){
    if(!asset.isProjectInternal)asset.autoOrganizationPendingAt=now;
  }
  // Commit the whole batch once. A failed transaction never leaves a partly
  // imported batch that would be duplicated when the user retries.
  // Import-completed must never be displayed for a candidate whose saved
  // cutout/original/frame bytes are missing. Those Blob IDs are required for
  // reliable editing after a later reload on iOS.
  const invalid=blobs.find(row=>!(row.data instanceof Blob)||row.data.size<8);
  if(invalid)throw Error('素材原图或抠图字节尚未准备完整，未保存当前批次；请重新识别后再试');
  state.importSaveProgress='正在保存到本机…';render();
  const operations=[...assets.map(item=>({store:'assets',action:'put',item})),
    ...blobs.map(item=>({store:'blobs',action:'put',item})),
    ...projects.map(item=>({store:'projects',action:'put',item})),
    ...intakeChanges.map(({after})=>({store:'meta',action:'put',item:after}))];
  const names=[...new Set(operations.map(op=>op.store))];
  const result=db.stageImport?await db.stageImport({names,operations}):await db.transaction(names,tx=>{
    for(const op of operations)tx.objectStore(op.store).put(op.item);
  });
  state.assets.push(...assets);state.projects.push(...projects);for(const b of blobs)urls.set(b.id,URL.createObjectURL(b.data));
  for(const {after} of intakeChanges){
    const index=state.inventoryRecords?.findIndex(row=>row.id===after.id)??-1;
    if(index>=0)state.inventoryRecords[index]=after;else (state.inventoryRecords||=[]).push(after);
  }
  state.importSavedCount=savedCount;state.importPending=!!result?.pending;state.importStep='done';state.importSaveProgress='';render();
  // The import is already durable on this device. Let the completed screen
  // paint before starting its larger cloud batch, bypassing the edit delay.
  if(result?.pending&&db.flushProjects)setTimeout(()=>{
    void db.flushProjects().catch(error=>console.warn('导入上传待自动重试',error));
  },250);
  // Remote enrichment starts only after the entire batch is safely committed.
  // It must not block the success screen or the next import batch.
  if(onSaved)void Promise.resolve().then(()=>onSaved(
    assets.filter(a=>!a.isProjectInternal).map(a=>structuredClone(a)),
    {projects:projects.map(p=>structuredClone(p)),waitForSave:()=>db.flushProjects?db.flushProjects():Promise.resolve()}
  )).catch(error=>console.warn('导入后的自动整理待重试',error));
  } finally {state.importSaving=false;if(state.importSaveProgress){state.importSaveProgress='';render();}}
}
