import test from 'node:test';
import assert from 'node:assert/strict';
import {buildMatchedJournalWork} from '../src/journal-match-work.js';

test('matched journal preserves recognized ink silhouettes instead of typesetting OCR text',()=>{
 const polygon=[[20,10],[120,10],[120,90],[20,90]];
 const result={width:400,height:200,pageColor:[245,242,232],matches:[
  {assetId:'paper',polygon,geometryScore:20,inliers:22,inlierRatio:.8,sourceCoverage:.4}],
  textBoxes:[{bbox:[180,25,250,50],text:'已核对文字',confidence:.95,
    inkColor:'#243347',vectorPaths:[[[0,0],[1,0],[.5,1]]]}],
  regions:[{bbox:[280,80,320,120],regularShape:'circle',rgbMedian:[90,150,190]}]};
 const record={matchResult:result,matchSelected:new Set(['paper']),matchTextSelected:new Set([0]),matchTextEdits:{0:'用户校对文字'},
  matchShapeSelected:new Set([0]),paperSize:'a4',paperOrientation:'landscape',
  bitmap:{width:1200,height:600},workPaperColor:'#ffeecc',workPaperColorLeft:'#ffddbb',workPaperColorRight:'#ddffaa'};
 const asset={id:'paper',blobId:'blob',title:'纸张',physicalWidthMM:38,physicalHeightMM:45};
 const work=buildMatchedJournalWork(record,[asset],'手账');
 const draft=work.drafts[0];
 assert.equal(draft.pageMode,'spread');
 assert.equal(draft.paperColor,'#ffeecc');
 assert.deepEqual(draft.paperColors,{left:'#ffddbb',right:'#ddffaa'});
 assert.equal(draft.items.length,1);
 assert.equal(draft.items[0].assetID,'paper');
 assert.equal(draft.items[0].width,38/210*1000);
 assert.equal(draft.items[0].height,45/210*1000);
 assert.equal(draft.textBlocks.length,0);
 const ink=draft.primitives.find(item=>item.kind==='vector');
 assert.equal(ink.fill,'#243347');
 assert.deepEqual(ink.vectorPaths,[[[0,0],[1,0],[.5,1]]]);
 assert.ok(draft.primitives.some(item=>item.kind==='ellipse'));
 assert.equal(work.initialEditorSnapshot.drafts[0].layers.length,3);
});

test('unlocated candidate is kept as a work candidate without invented placement',()=>{
 const result={width:400,height:200,pageColor:[255,255,255],matches:[{assetId:'card',score:.9}],
  regions:[{bbox:[50,50,140,140],candidates:[{assetId:'card',score:.82},{assetId:'other',score:.61}]}],textBoxes:[]};
 const record={matchResult:result,matchSelected:new Set(['card']),paperSize:'a4',paperOrientation:'landscape',bitmap:{width:400,height:200}};
 const work=buildMatchedJournalWork(record,[{id:'card',physicalWidthMM:20,physicalHeightMM:20}]);
 assert.deepEqual(work.candidateAssetIDs,['card']);
 assert.equal(work.drafts[0].items.length,0);
});

test('user replacement keeps the position while a manually added material stays on the candidate shelf',()=>{
 const polygon=[[20,10],[100,10],[100,90],[20,90]];
 const record={matchResult:{width:400,height:200,pageColor:[255,255,255],
   matches:[{assetId:'original',polygon,geometryScore:16,inliers:18,inlierRatio:.7,sourceCoverage:.3}],
   regions:[],textBoxes:[]},matchOverrides:{original:'replacement'},
   matchAddedAssetIds:new Set(['extra']),matchSelected:new Set(['replacement','extra']),
   paperSize:'a4',paperOrientation:'landscape',bitmap:{width:400,height:200}};
 const assets=['original','replacement','extra'].map(id=>({id,blobId:id,kind:'paper',
   physicalWidthMM:30,physicalHeightMM:30}));
 const work=buildMatchedJournalWork(record,assets);
 assert.deepEqual(work.drafts[0].items.map(item=>item.assetID),['replacement']);
 assert.deepEqual(work.candidateAssetIDs,['extra']);
});

test('a material remains in the imported work when its empty stock deduction is skipped',()=>{
 const polygon=[[20,10],[100,10],[100,90],[20,90]];
 const record={matchJobId:'16c82090-08f3-4765-8ea8-7ee6576df07d',
  matchResult:{width:400,height:200,pageColor:[255,255,255],regions:[],textBoxes:[],
    matches:[{assetId:'empty',polygon,geometryScore:16,inliers:18,inlierRatio:.7,sourceCoverage:.3}]},
  matchSelected:new Set(['empty']),matchInventorySelected:new Set(),paperSize:'a4',
  paperOrientation:'landscape',bitmap:{width:400,height:200}};
 const work=buildMatchedJournalWork(record,[{id:'empty',stockCount:0,kind:'paper',
   physicalWidthMM:30,physicalHeightMM:30}]);
 assert.equal(work.drafts[0].items[0].assetID,'empty');
 assert.deepEqual(work.usedAssetIDs,['empty']);
 assert.equal(record.matchInventorySelected.size,0);
});
