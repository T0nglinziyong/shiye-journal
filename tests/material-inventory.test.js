import test from 'node:test';
import assert from 'node:assert/strict';
import {stockCount,setStockCount,consumeMatchedAssets,materialUsageCount} from '../src/material-inventory.js';

const matchId='16c82090-08f3-4765-8ea8-7ee6576df07d';
test('legacy materials have one copy; the editor accepts only whole nonnegative stock',()=>{
  assert.equal(stockCount({id:'a'}),1);
  assert.equal(setStockCount({id:'a'},0).stockCount,0);
  for(const invalid of ['',null,-1,1.5,100000])
    assert.throws(()=>setStockCount({id:'a'},invalid));
});

test('one confirmed journal consumes each selected material once, even on retry',()=>{
  const assets=[{id:'a',title:'卡片',stockCount:2},{id:'b',title:'贴纸',stockCount:1}];
  const updated=consumeMatchedAssets(assets,['a','a','b'],matchId);
  assert.deepEqual(updated.map(item=>item.stockCount),[1,0]);
  assert.deepEqual(consumeMatchedAssets(updated,['a','b'],matchId),[]);
  assert.deepEqual(assets.map(item=>item.stockCount),[2,1]);
  assert.throws(()=>consumeMatchedAssets(updated,['b'],'2f12a225-2af9-4ac1-aab4-820475863d61'),/库存不足/);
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
