import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {saveImportBatch} from '../src/import-save.js';
import {createInventoryRecord} from '../src/inventory-records.js';

const photo=()=>new Blob(['jpeg-fixture-bytes'],{type:'image/jpeg'});
const piece=()=>new Blob(['opaque-png-fixture'],{type:'image/png'});
async function withCutoutPixels(run){
 const bitmap=globalThis.createImageBitmap,document=globalThis.document;
 globalThis.createImageBitmap=async()=>({width:2,height:2,close(){}});
 globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({drawImage(){},getImageData:()=>({data:new Uint8ClampedArray(16).fill(255)})})})};
 try{return await run();}finally{if(bitmap===undefined)delete globalThis.createImageBitmap;else globalThis.createImageBitmap=bitmap;
   if(document===undefined)delete globalThis.document;else globalThis.document=document;}
}
function fixture(copyToLibrary){
 const original=photo(),cutout=piece();
 const c={selected:true,title:'纸片 1',blob:cutout,originalBlob:cutout,
    width:32,height:55,kind:'paper',region:{x:.15,y:.2,w:.24,h:.29,rotation:0}};
 const state={
  importMode:'work',importStep:'review',importSaving:false,importRecords:[{
    confirmed:true,file:{name:'upload.jpg'},originalFile:original,
    bitmap:{width:800,height:1200},paperSize:'a4',paperOrientation:'portrait',
    workTitle:'十月手帐',workPaperPattern:'grid',workPaperColumns:true,workPaperColor:'#faf1ea',
    workSaveAssets:copyToLibrary,seriesID:copyToLibrary?'series-A':'__no_library__',selectedCandidates:[c]
  }],
  importBatchSeriesID:'series-B',importBatchWorkSaveAssets:false,assets:[],projects:[]
 };
 const batches=[],db={stageImport:async batch=>{
   const saved={...batch};
   for(const store of ['assets','blobs','projects','meta'])
     saved[store]=(batch.operations||[]).filter(op=>op.store===store&&op.action==='put').map(op=>op.item);
   batches.push(saved);return {pending:true};}};
 return {state,batches,db};
}

test('imported work saves editable paper metadata instead of inpainted photo background',async()=>{
 const {state,batches,db}=fixture(false);
 await withCutoutPixels(()=>saveImportBatch({state,db,urls:new Map(),render:()=>{}}));
 assert.equal(batches.length,1);
 const saved=batches[0],p=saved.projects[0],d=p.drafts[0];
 assert.equal(d.paperPattern,'grid');assert.equal(d.paperColumns,true);assert.equal(d.paperColor,'#faf1ea');
 assert.equal(p.seriesID,null);assert.equal(p.isDraft,false);
 assert.equal(p.source,'imported');assert.equal(d.items.length,1);
 assert.equal(saved.assets.length,1,'No internal full-sheet photo may be added');
 assert.equal(saved.assets[0].isProjectInternal,true);
 assert.equal(saved.blobs.filter(x=>x.data.type==='image/jpeg').length,0,
   'Editable work retains each candidate frame, never the full source photo');
 assert.equal(p.originalImportPhotoBlobID,undefined);
 assert.equal(saved.assets[0].photoBlobId,undefined);
 assert.ok(saved.assets[0].candidateFrameBlobId);
 assert.deepEqual(p.initialEditorSnapshot.drafts[0].layers,d.layers);
 assert.equal(state.importStep,'done');
});
test('per-photo library choice overrides batch default without changing physical positions',async()=>{
 const {state,batches,db}=fixture(true);
 await withCutoutPixels(()=>saveImportBatch({state,db,urls:new Map(),render:()=>{}}));
 assert.equal(batches[0].assets[0].isProjectInternal,false);
 const element=batches[0].projects[0].drafts[0].items[0];
 assert.ok(element.x>0&&element.y>0);
 assert.equal(element.isLocked,false);
});
test('material import keeps the candidate frame without embedding unused source pixels in metadata',async()=>{
 const {state,batches,db}=fixture(true);
 state.importMode='materials';
 state.importRecords[0].selectedCandidates[0].region.sourcePixels='x'.repeat(1000);
 await withCutoutPixels(()=>saveImportBatch({state,db,urls:new Map(),render:()=>{}}));
 const saved=batches[0];
 assert.equal(saved.assets.length,1);
 assert.equal(saved.assets[0].sourceRegion,undefined);
 assert.ok(saved.assets[0].candidateFrameBlobId);
 assert.equal(saved.blobs.length,3);
});
test('material import retains the corrected sheet and its initial quantity for later audits',async()=>{
 const {state,batches,db}=fixture(true);
 state.importMode='material';
 state.importRecords[0].correctedPhotoBlobPromise=Promise.resolve(photo());
 state.importRecords[0].selectedCandidates[0].importQuantity=4;
 await withCutoutPixels(()=>saveImportBatch({state,db,urls:new Map(),render:()=>{}}));
 const saved=batches[0],asset=saved.assets[0];
 assert.equal(asset.stockCount,undefined);
 assert.equal(asset.inventoryRecordTracking,true);
 assert.equal(asset.initialImportQuantity,4);
 assert.equal(saved.meta.length,1);
 assert.deepEqual(saved.meta[0].lines,[{assetId:asset.id,quantity:4}]);
 assert.ok(asset.photoBlobId);
 assert.equal(saved.blobs.find(row=>row.id===asset.photoBlobId)?.data.type,'image/jpeg');
 assert.equal(asset.importBatchID.length,36);
 assert.ok(asset.createdAt);
});
test('two import photos can share one editable intake record',async()=>{
 const {state,batches,db}=fixture(true);
 state.importMode='material';
 state.importRecords.push({...state.importRecords[0],file:{name:'second.jpg'},
   originalFile:photo(),selectedCandidates:[{...state.importRecords[0].selectedCandidates[0]}]});
 state.importIntake={batch:{mode:'new',fields:{purchaseMerchant:'纸品店',totalAmount:'25.50'}}};
 await withCutoutPixels(()=>saveImportBatch({state,db,urls:new Map(),render:()=>{}}));
 const saved=batches[0];
 assert.equal(saved.assets.length,2);
 assert.equal(saved.meta.length,1);
 assert.equal(saved.meta[0].lines.length,2);
 assert.equal(saved.meta[0].purchaseMerchant,'纸品店');
 assert.equal(saved.meta[0].purchaseAmountCents,2550);
});
test('network-resource intake makes only its imported photo materials non-consumable',async()=>{
 const {state,batches,db}=fixture(true);
 state.importMode='material';
 state.importRecords.push({...state.importRecords[0],file:{name:'second.jpg'},
   selectedCandidates:[{...state.importRecords[0].selectedCandidates[0]}]});
 state.importIntake={batch:{mode:'per-photo'},photos:{
   0:{mode:'new',fields:{purchaseMethod:'network-resource'}},
   1:{mode:'new',fields:{purchaseMethod:'taobao'}}}};
 await withCutoutPixels(()=>saveImportBatch({state,db,urls:new Map(),render:()=>{}}));
 assert.deepEqual(batches[0].assets.map(asset=>asset.nonConsumable),[true,false]);
 assert.deepEqual(batches[0].meta.map(record=>record.purchaseMethod),['network-resource','taobao']);
});
test('whole-batch network-resource intake marks every imported material non-consumable',async()=>{
 const {state,batches,db}=fixture(true);
 state.importMode='material';
 state.importRecords.push({...state.importRecords[0],file:{name:'second.jpg'},
   selectedCandidates:[{...state.importRecords[0].selectedCandidates[0]}]});
 state.importIntake={batch:{mode:'new',fields:{purchaseMethod:'network-resource'}}};
 await withCutoutPixels(()=>saveImportBatch({state,db,urls:new Map(),render:()=>{}}));
 assert.deepEqual(batches[0].assets.map(asset=>asset.nonConsumable),[true,true]);
 assert.equal(batches[0].meta.length,1);
});
test('import can attach new materials to an existing intake record',async()=>{
 const {state,batches,db}=fixture(true);
 state.importMode='material';
 const prior=createInventoryRecord({lines:[{assetId:'existing',quantity:2}],note:'上次购买',
   purchaseMethod:'network-resource'});
 state.inventoryRecords=[prior];
 state.importIntake={batch:{mode:'existing',recordId:prior.id}};
 await withCutoutPixels(()=>saveImportBatch({state,db,urls:new Map(),render:()=>{}}));
 const saved=batches[0];
 assert.equal(saved.meta.length,1);
 assert.equal(saved.meta[0].id,prior.id);
 assert.deepEqual(saved.meta[0].lines.map(line=>line.quantity),[2,1]);
 assert.equal(saved.assets[0].nonConsumable,true);
});
test('imported work material assigned to library is used, and internal elements remain editable',async()=>{
  const {state,db,batches}=fixture(true);
  await withCutoutPixels(()=>saveImportBatch({state,db,urls:new Map(),render:()=>{}}));
  const candidate=batches[0].assets[0];
  assert.equal(candidate.isProjectInternal,false);
  assert.equal(candidate.usageStatus,'used');
  assert.equal(candidate.seriesID,'series-A');
  assert.equal(batches[0].projects[0].drafts[0].items[0].assetID,candidate.id);
});
test('work import leaves inventory untouched and saves selected cutouts independently',async()=>{
  const {state,db,batches}=fixture(true);
  const source={id:'existing-paper',title:'已有纸张',stockCount:2,inventoryMatchIds:[],
    physicalWidthMM:35,physicalHeightMM:50};
  state.assets.push(source);
  state.importRecords[0].matchJobId='12345678-1234-1234-1234-123456789abc';
  state.importRecords[0].selectedCandidates[0].matchedAssetId=source.id;
  await withCutoutPixels(()=>saveImportBatch({state,db,urls:new Map(),render:()=>{}}));
  const batch=batches[0];
  const stock=batch.assets.find(item=>item.id===source.id);
  assert.equal(batch.assets.filter(item=>item.matchedSourceAssetId===source.id).length,0);
  assert.equal(stock,undefined);
  const placed=batch.projects[0].drafts[0].items[0];
  assert.notEqual(placed.assetID,source.id);
  assert.ok(Math.abs(placed.width-.24*800/1200*1000)<.001);
  assert.equal(placed.height,.29*1000);
  assert.equal(state.assets.find(item=>item.id===source.id).stockCount,2);
});
test('work import does not treat uncertain OCR and circles as confirmed editable layers',async()=>{
  const {state,db,batches}=fixture(true);
  state.importRecords[0].selectedCandidates=[];
  state.importRecords[0].matchResult={width:100,height:100,matches:[],pageColor:[250,250,245],
    regions:[{bbox:[70,70,80,80],regularShape:'circle',rgbMedian:[118,160,190]}],
    textBoxes:[{bbox:[10,10,30,20],confidence:.94,text:'手写',
      vectorPaths:[[[.1,.1],[.9,.1],[.5,.9]]]}]};
  await withCutoutPixels(()=>saveImportBatch({state,db,urls:new Map(),render:()=>{}}));
  const batch=batches[0],draft=batch.projects[0].drafts[0];
  assert.equal(batch.assets.length,0);
  assert.equal(draft.items.length,0);
  assert.equal(draft.primitives.length,0);
});
test('snapshot save stores one corrected full-page PNG and no materials',async()=>{
  const {state,db,batches}=fixture(true);state.importMode='snapshot';
  state.importRecords[0].balanceLight=false;
  state.importRecords[0].correctedBitmap={width:500,height:700};
  const originalDocument=globalThis.document;
  globalThis.document={createElement:()=>({width:0,height:0,getContext(){return {drawImage(){}};},
    toBlob(fn){fn(new Blob(['corrected page'],{type:'image/png'}));}})};
  try{
    await saveImportBatch({state,db,urls:new Map(),render:()=>{}});
    assert.equal(batches[0].assets.length,0);
    assert.equal(batches[0].projects.length,1);
    assert.equal(batches[0].projects[0].isSnapshot,true);
    assert.equal(batches[0].projects[0].snapshotWidth,500);
    assert.equal(batches[0].blobs[0].data.type,'image/png');
  }finally{globalThis.document=originalDocument;}
});
