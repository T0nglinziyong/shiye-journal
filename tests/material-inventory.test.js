import test from 'node:test';
import assert from 'node:assert/strict';
import {stockCount,setStockCount,consumeMatchedAssets,materialUsageCount,setMaterialUsageCount} from '../src/material-inventory.js';

const matchId='16c82090-08f3-4765-8ea8-7ee6576df07d';
test('legacy materials have one copy; the editor accepts nonnegative stock in hundredths',()=>{
  assert.equal(stockCount({id:'a'}),1);
  assert.equal(setStockCount({id:'a'},0).stockCount,0);
  for(const invalid of ['',null,-1,1.005,100000])
    assert.throws(()=>setStockCount({id:'a'},invalid));
});

test('each confirmed placement consumes one copy, and retry is idempotent',()=>{
  const assets=[{id:'a',title:'卡片',stockCount:2},{id:'b',title:'贴纸',stockCount:1}];
  const updated=consumeMatchedAssets(assets,['a','a','b'],matchId);
  assert.deepEqual(updated.map(item=>item.stockCount),[0,0]);
  assert.deepEqual(updated[0].inventoryMatchUses,[{matchId,quantity:2,deductStock:true,
    at:updated[0].inventoryMatchUses[0].at,stockBefore:2,stockAfter:0}]);
  assert.deepEqual(consumeMatchedAssets(updated,['a','b'],matchId),[]);
  assert.deepEqual(assets.map(item=>item.stockCount),[2,1]);
  assert.throws(()=>consumeMatchedAssets(updated,['b'],'2f12a225-2af9-4ac1-aab4-820475863d61'),/库存不足/);
});

test('count-only match increments usage without changing stock',()=>{
  const asset={id:'a',title:'卡片',stockCount:0};
  const [updated]=consumeMatchedAssets([asset],['a','a'],matchId,undefined,{deductStock:false});
  assert.equal(updated.stockCount,0);
  assert.equal(materialUsageCount(updated,[]),2);
  assert.deepEqual(consumeMatchedAssets([updated],['a'],matchId,undefined,{deductStock:false}),[]);
});
test('a match audit retains the corrected journal reference and stock transition',()=>{
  const [asset]=consumeMatchedAssets([{id:'a',stockCount:3}],['a','a'],matchId,
    '2026-12-01T00:00:00.000Z',{correctedPhotoBlobId:'corrected-photo'});
  assert.deepEqual(asset.inventoryMatchUses[0],{matchId,quantity:2,deductStock:true,
    at:'2026-12-01T00:00:00.000Z',stockBefore:3,stockAfter:1,
    correctedPhotoBlobId:'corrected-photo'});
});

test('hidden work-internal material cannot be consumed as available inventory',()=>{
  assert.throws(()=>consumeMatchedAssets([{id:'a',title:'内部素材',hidden:true,
    isProjectInternal:true,stockCount:1}],['a'],matchId),/可用素材库/);
});

test('usage count includes finished works and avoids counting their inventory deduction twice',()=>{
  const asset={id:'a',inventoryMatchIds:[matchId]};
  const imported={source:'imported',sourceMatchJobId:matchId,isDraft:false,
    usedAssetIDs:['a'],drafts:[]};
  const created={source:'created',isDraft:false,drafts:[{layers:[{type:'material',assetID:'a'}]}]};
  const draft={isDraft:true,drafts:[{layers:[{type:'material',assetID:'a'}]}]};
  assert.equal(materialUsageCount(asset,[imported,created,draft]),2);
  assert.equal(materialUsageCount(asset,[]),1);
});

test('manual usage count correction keeps future recorded uses additive',()=>{
  const original={id:'a',inventoryMatchUses:[{matchId,quantity:2,deductStock:false}]};
  const corrected=setMaterialUsageCount(original,5,materialUsageCount(original,[]));
  assert.equal(materialUsageCount(corrected,[]),5);
  const later={...corrected,inventoryMatchUses:[...corrected.inventoryMatchUses,
    {matchId:'2f12a225-2af9-4ac1-aab4-820475863d61',quantity:1,deductStock:false}]};
  assert.equal(materialUsageCount(later,[]),6);
  assert.throws(()=>setMaterialUsageCount(original,-1,2),/使用次数/);
});
