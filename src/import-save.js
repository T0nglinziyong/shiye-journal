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
import {consumeMatchedAssets} from './material-inventory.js';
import {journalPageAnnotations} from './journal-import-match.js';

export function importPaperDimensions(record) {
  const size=record.paperSize==='custom'?{width:record.customImportWidth,height:record.customImportHeight}:paperDimensions(record.paperSize)||paperDimensions('a4');
  let [w,h]=[size.width,size.height];
  if(!Number.isFinite(w)||!Number.isFinite(h)||w<1||h<1||w>10000||h>10000)throw Error('纸张宽高需要是 1–10000 mm');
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
  const classification=initialMaterialClassification({kind:c.kind||'sticker',role:c.role||'focal',tags:c.tags||[]});
  if(c.kindDetail)classification.kindDetail=c.kindDetail;
  else classification.kindDetail=defaultKindDetail(classification.kind);
  if(c.kindSource==='user')classification.categoryEvidence.kind={source:'user',confidence:1};
  if(c.roleSource==='user')classification.categoryEvidence.role={source:'user',confidence:1};
  return {title:c.title?.trim()||'新素材',...classification,
    titleEvidence:c.titleSource==='user'?{source:'user',confidence:1}:undefined,
    palette:[],physicalWidthMM:c.width??null,physicalHeightMM:c.height??null,
    dimensionSource:c.width&&c.height?(c.dimensionSource||'paper'):'unmeasured',processingRecord:c.processingRecord?structuredClone(c.processingRecord):null,reviewStatus:c.reviewStatus||'pendingReview',
    reviewStatusSource:c.reviewStatusSource==='user'?'user':'import',usageStatus:'unused',seriesID:choice==='__none__'||choice==='__no_library__'?null:choice||null};
}
export function reviewedImportCandidates(candidates,selection){
  return candidates.map((candidate,index)=>({...candidate,selected:selection.has(index),
    reviewStatus:candidate.reviewStatusSource==='user'?candidate.reviewStatus:'ready'}));
}
export async function saveImportBatch({state,db,urls,render,onSaved,resolveCandidate=async(_record,c)=>c}) {
  if(state.importSaving||state.importStep==='done')return;
  state.importSaving=true;
  try {
  const assets=[],blobs=[],projects=[],now=new Date().toISOString(),importBatchID=uid();let savedCount=0;
  for(const [sourcePageIndex,record] of state.importRecords.entries()) {
    const sourcePageID=uid();
    if(!record.confirmed)throw Error('请先检查所有照片');
    const chosen=await boundedMap((record.selectedCandidates||[]).filter(c=>c.selected),2,
      candidate=>candidate.previewOnly&&!candidate.matchedAssetId?
        resolveCandidate(record,candidate):candidate);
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
        const region=c.region;
        if(c.matchedAssetId){
          const sourceAsset=state.assets.find(asset=>asset.id===c.matchedAssetId);
          if(!sourceAsset)throw Error('匹配的库内素材已不可用，请返回匹配步骤重新选择');
          const match=record.matchResult?.matches?.find(item=>
            item.assetId===sourceAsset.id&&item.polygon?.length===4);
          const polygon=match?.polygon;
          const center=polygon?
            {x:polygon.reduce((sum,point)=>sum+point[0],0)/(4*record.matchResult.width),
              y:polygon.reduce((sum,point)=>sum+point[1],0)/(4*record.matchResult.height)}:
            {x:region.x+region.w/2,y:region.y+region.h/2};
          const angle=polygon?Math.atan2(polygon[1][1]-polygon[0][1],
            polygon[1][0]-polygon[0][0])*180/Math.PI:region.rotation||0;
          d.items.push({id:uid(),assetID:sourceAsset.id,
            x:center.x*d.canvas.width,y:center.y*1000,
            width:sourceAsset.physicalWidthMM>0?sourceAsset.physicalWidthMM/paperHeight*1000:
              region.w*d.canvas.width,
            height:sourceAsset.physicalHeightMM>0?sourceAsset.physicalHeightMM/paperHeight*1000:
              region.h*1000,
            rotation:angle,zIndex:d.items.length,isLocked:false,isParked:false,opacity:1});
          p.candidateAssetIDs.push(sourceAsset.id);
          continue;
        }
        const id=uid(),blobId=uid(),maskId=uid(),candidateFrameBlobId=uid();
        const candidateToLibrary=copyToLibrary&&!c.matchedAssetId;
        const stored=await materialStorageBlobs(c.blob,c.candidateFrameBlob||c.originalBlob||c.blob,c.width,c.height);
        const systemAttributes=await materialImageAttributes(stored.cutout).catch(()=>({fileSizeBytes:stored.cutout.size,
          cutoutState:'mask_applied',imageState:'derived'}));
        const imageHash='sha256:'+await sha256Hex(await stored.cutout.arrayBuffer());
        const encodedMask=await extractAlphaMask(stored.cutout,{
          maxEdge:[900,1200,1600].includes(Number(state.preferences?.recognitionPixels))
            ?Number(state.preferences.recognitionPixels):900
        });
        assets.push({...candidateMetadata(c,record,state.importBatchSeriesID),id,blobId,imageHash,systemAttributes,
          initialMaskBlobId:maskId,finalMaskBlobId:maskId,candidateFrameBlobId,
          isProjectInternal:!candidateToLibrary,
          ...(c.matchedAssetId?{matchedSourceAssetId:c.matchedAssetId}:{}),
          usageStatus:candidateToLibrary?'used':'unused',usageUpdatedAt:candidateToLibrary?now:null,
          seriesID:candidateToLibrary?(choice==='__none__'?null:choice||null):null,
          createdAt:now,importBatchID,sourcePageID,sourcePageIndex,sourceCandidateIndex,
          sourceIdentifier:'imported-work-element'});
        blobs.push({id:maskId,data:encodedMask},
          {id:candidateFrameBlobId,data:stored.frame},
          {id:blobId,data:stored.cutout});p.candidateAssetIDs.push(id);
        d.items.push({id:uid(),assetID:id,x:(region.x+region.w/2)*d.canvas.width,y:(region.y+region.h/2)*1000,
          width:region.w*d.canvas.width,height:region.h*1000,rotation:region.rotation||0,zIndex:d.items.length,isLocked:false,isParked:false,opacity:1});
      }
      // Reconstruct page marks as editable vector ink and shapes. They never create
      // library inventory rows and are not counted as a consumed material.
      const annotations=journalPageAnnotations(record.selectedCandidates||[],record.matchResult);
      for(const shape of annotations.shapes){
        const {box,rgb}=shape;
        const fill=Array.isArray(rgb)&&rgb.length===3&&rgb.every(Number.isFinite)?
          '#'+rgb.map(channel=>Math.max(0,Math.min(255,channel)).toString(16).padStart(2,'0')).join(''):'#b8cdd0';
        d.primitives.push({id:uid(),type:'shape',kind:shape.kind==='highlight'?'roundedRectangle':'ellipse',
          x:(box.x0+box.x1)/2*d.canvas.width,y:(box.y0+box.y1)/2*1000,
          width:(box.x1-box.x0)*d.canvas.width,height:(box.y1-box.y0)*1000,
          rotation:0,zIndex:shape.kind==='highlight'?500:.5,fill,stroke:'transparent',lineWidth:0,
          cornerRadius:shape.kind==='highlight'?.12:0,
          fillOpacity:1,strokeOpacity:0,opacity:shape.kind==='highlight'?.7:1});
      }
      for(const text of annotations.texts){
        const {box}=text;
        if(!text.vectorPaths?.length)continue;
        // OCR can return more contours than the editor permits in one shape.
        // Split them without changing their shared normalized coordinate box.
        for(let offset=0;offset<text.vectorPaths.length;offset+=48)
          d.primitives.push({id:uid(),type:'shape',kind:'vector',
            vectorPaths:text.vectorPaths.slice(offset,offset+48),
            x:(box.x0+box.x1)/2*d.canvas.width,y:(box.y0+box.y1)/2*1000,
            width:Math.max(1,(box.x1-box.x0)*d.canvas.width),
            height:Math.max(1,(box.y1-box.y0)*1000),
            fill:'#262b28',stroke:'transparent',lineWidth:0,
            fillOpacity:1,strokeOpacity:0,opacity:1,zIndex:1000,rotation:0});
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
      for(const [sourceCandidateIndex,c] of chosen.entries()) {
        const id=uid(),blobId=uid(),maskId=uid(),candidateFrameBlobId=uid();
        const stored=await materialStorageBlobs(c.blob,c.candidateFrameBlob||c.originalBlob||c.blob,c.width,c.height);
        const systemAttributes=await materialImageAttributes(stored.cutout).catch(()=>({fileSizeBytes:stored.cutout.size,
          cutoutState:'mask_applied',imageState:'derived'}));
        const imageHash='sha256:'+await sha256Hex(await stored.cutout.arrayBuffer());
        const encodedMask=await extractAlphaMask(stored.cutout,{
          maxEdge:[900,1200,1600].includes(Number(state.preferences?.recognitionPixels))
            ?Number(state.preferences.recognitionPixels):900
        });
        assets.push({...candidateMetadata(c,record,state.importBatchSeriesID),id,blobId,imageHash,systemAttributes,
          candidateFrameBlobId,initialMaskBlobId:maskId,finalMaskBlobId:maskId,
          createdAt:now,importBatchID,sourcePageID,sourcePageIndex,sourceCandidateIndex});
        blobs.push({id:maskId,data:encodedMask},
          {id:candidateFrameBlobId,data:stored.frame},
          {id:blobId,data:stored.cutout});savedCount++;
      }
    }
  }
  if(!savedCount)throw Error('请选择至少一件素材或一个页面');
  // Inventory changes and the reconstructed work share one local/cloud commit.
  // A retry with the same match job cannot consume the same physical copy twice.
  const stockSource=state.assets.map(item=>({...item})),stockUpdates=new Map();
  for(const record of state.importRecords){
    if(!record.matchJobId)continue;
    const used=(record.selectedCandidates||[]).filter(item=>item.selected&&item.matchedAssetId)
      .map(item=>item.matchedAssetId);
    if(!used.length)continue;
    for(const change of consumeMatchedAssets(stockSource,used,record.matchJobId,now)){
      stockUpdates.set(change.id,change);
      Object.assign(stockSource.find(item=>item.id===change.id),change);
    }
  }
  // Commit the whole batch once. A failed transaction never leaves a partly
  // imported batch that would be duplicated when the user retries.
  // Import-completed must never be displayed for a candidate whose saved
  // cutout/original/frame bytes are missing. Those Blob IDs are required for
  // reliable editing after a later reload on iOS.
  const invalid=blobs.find(row=>!(row.data instanceof Blob)||row.data.size<8);
  if(invalid)throw Error('素材原图或抠图字节尚未准备完整，未保存当前批次；请重新识别后再试');
  const committedAssets=[...assets,...stockUpdates.values()];
  const result=db.stageImport?await db.stageImport({assets:committedAssets,blobs,projects}):await db.transaction(['assets','blobs','projects'],tx=>{for(const a of committedAssets)tx.objectStore('assets').put(a);for(const b of blobs)tx.objectStore('blobs').put(b);for(const p of projects)tx.objectStore('projects').put(p);});
  state.assets.push(...assets);
  for(const change of stockUpdates.values())Object.assign(state.assets.find(item=>item.id===change.id),change);
  state.projects.push(...projects);for(const b of blobs)urls.set(b.id,URL.createObjectURL(b.data));
  state.importSavedCount=savedCount;state.importPending=!!result?.pending;state.importStep='done';render();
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
  } finally {state.importSaving=false;}
}
