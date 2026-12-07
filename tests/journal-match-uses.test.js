import test from 'node:test';
import assert from 'node:assert/strict';
import {matchRecordDeductsStock,selectedMatchUses} from '../src/journal-match-uses.js';

test('each photo may override the batch inventory choice',()=>{
  assert.equal(matchRecordDeductsStock({},true),true);
  assert.equal(matchRecordDeductsStock({},false),false);
  assert.equal(matchRecordDeductsStock({matchDeductStock:false},true),false);
  assert.equal(matchRecordDeductsStock({matchDeductStock:true},false),true);
});

test('the same asset in separate page positions is reviewed once but used twice',()=>{
  const located={geometryScore:12,inliers:20,inlierRatio:.7,sourceCoverage:.3};
  const record={matchSelected:new Set(['paper','manual']),matchResult:{width:120,height:120,matches:[
    {...located,assetId:'paper',polygon:[[0,0],[20,0],[20,20],[0,20]]},
    {...located,assetId:'paper',polygon:[[40,0],[60,0],[60,20],[40,20]]},
    {...located,assetId:'paper',polygon:[[1,1],[21,1],[21,21],[1,21]]},
    {...located,assetId:'unselected',polygon:[[80,0],[100,0],[100,20],[80,20]]}]}};
  assert.deepEqual(selectedMatchUses(record),[{assetId:'paper',uses:2},{assetId:'manual',uses:1}]);
  record.matchUseOverrides={paper:4,manual:3};
  assert.deepEqual(selectedMatchUses(record),[{assetId:'paper',uses:4},{assetId:'manual',uses:3}]);
});

test('a review-only extra position does not silently add stock use',()=>{
  const record={matchSelected:new Set(['sticker']),matchResult:{width:200,height:100,matches:[
    {assetId:'sticker',geometryScore:12,inliers:20,inlierRatio:.7,sourceCoverage:.3,
      polygon:[[0,0],[30,0],[30,30],[0,30]]},
    {assetId:'sticker',reviewOnly:true,geometryScore:2.5,inliers:6,
      inlierRatio:.3,sourceCoverage:.03,
      polygon:[[100,0],[130,0],[130,30],[100,30]]}]}};
  assert.deepEqual(selectedMatchUses(record),[{assetId:'sticker',uses:1}]);
});
