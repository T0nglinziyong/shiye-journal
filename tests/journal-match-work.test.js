import test from 'node:test';
import assert from 'node:assert/strict';
import {buildMatchedJournalWork} from '../src/journal-match-work.js';

test('matched journal creates editable physical assets, reviewed text and shapes',()=>{
 const polygon=[[20,10],[120,10],[120,90],[20,90]];
 const result={width:400,height:200,pageColor:[245,242,232],matches:[
  {assetId:'paper',polygon,geometryScore:20,inliers:22,inlierRatio:.8,sourceCoverage:.4}],
  textBoxes:[{bbox:[180,25,250,50],text:'已核对文字',confidence:.95}],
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
 assert.equal(draft.textBlocks[0].content,'用户校对文字');
 assert.equal(draft.primitives[0].kind,'ellipse');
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
