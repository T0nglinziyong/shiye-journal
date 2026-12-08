import test from 'node:test';
import assert from 'node:assert/strict';
import {createInventoryRecord,editInventoryRecord,applyInventoryRecordMutation,
  mergeInventoryRecordValues,mergeInventoryRecordForAsset,recordedOutflowCount} from '../src/inventory-records.js';

const assets=[{id:'a',title:'贴纸',stockCount:5},{id:'b',title:'底纸',stockCount:3}];
const record=(direction,lines,extras={})=>createInventoryRecord({direction,lines,...extras});

test('一笔入库或消耗可关联多素材，编辑只应用差额',()=>{
  const intake=record('intake',[{assetId:'a',quantity:2},{assetId:'b',quantity:1}]);
  assert.deepEqual(applyInventoryRecordMutation([{before:null,after:intake}],assets)
    .map(asset=>[asset.id,asset.stockCount]),[['a',7],['b',4]]);
  const revised=editInventoryRecord(intake,{lines:[{assetId:'a',quantity:3},{assetId:'b',quantity:1}]});
  assert.deepEqual(applyInventoryRecordMutation([{before:intake,after:revised}],assets)
    .map(asset=>[asset.id,asset.stockCount]),[['a',6]]);
  const outflow=record('outflow',[{assetId:'a',quantity:2},{assetId:'b',quantity:1}]);
  assert.deepEqual(applyInventoryRecordMutation([{before:null,after:outflow}],assets)
    .map(asset=>[asset.id,asset.stockCount]),[['a',3],['b',2]]);
  assert.equal(recordedOutflowCount('a',[intake,outflow]),2);
});

test('消耗不能使库存为负，记录至少关联一种素材',()=>{
  const outflow=record('outflow',[{assetId:'b',quantity:4}]);
  assert.throws(()=>applyInventoryRecordMutation([{before:null,after:outflow}],assets),/库存数量/);
  assert.throws(()=>record('intake',[]),/至少需要关联/);
  assert.throws(()=>record('intake',[{assetId:'a',quantity:1.5}]),/整数/);
});

test('合并保留手填来源，冲突要求核对，金额相加或保持未知',()=>{
  const left=record('intake',[{assetId:'a',quantity:2}],{
    purchaseMerchant:'默认店铺',purchaseAmountCents:1200,
    fieldSources:{purchaseMerchant:'default',purchaseAmountCents:'user',at:'default'}});
  const right=record('intake',[{assetId:'b',quantity:1}],{
    purchaseMerchant:'真实店铺',purchaseAmountCents:800,
    fieldSources:{purchaseMerchant:'user',purchaseAmountCents:'user',at:'default'}});
  const merged=mergeInventoryRecordValues(left,right);
  assert.deepEqual(merged.conflicts,[]);
  assert.equal(merged.record.purchaseMerchant,'真实店铺');
  assert.equal(merged.record.purchaseAmountCents,2000);
  assert.deepEqual(merged.record.lines,[{assetId:'a',quantity:2},{assetId:'b',quantity:1}]);
  const missing=record('intake',[{assetId:'a',quantity:1}],{purchaseAmountCents:null});
  assert.equal(mergeInventoryRecordValues(left,missing).record.purchaseAmountCents,null);
  const conflicting=editInventoryRecord(left,{purchaseMerchant:'另一家',fieldSources:{purchaseMerchant:'user'}});
  assert.deepEqual(mergeInventoryRecordValues(conflicting,right).conflicts.map(item=>item.field),['purchaseMerchant']);
});

test('拆分记录的两笔变动相互抵消',()=>{
  const original=record('intake',[{assetId:'a',quantity:5}],{purchaseAmountCents:1500});
  const kept=editInventoryRecord(original,{lines:[{assetId:'a',quantity:2}],purchaseAmountCents:600});
  const moved=record('intake',[{assetId:'a',quantity:3}],{purchaseAmountCents:900});
  assert.deepEqual(applyInventoryRecordMutation([
    {before:original,after:kept},{before:null,after:moved}],assets),[]);
});

test('从素材详情合并只移动该素材，保留其他素材和金额',()=>{
  const target=record('intake',[{assetId:'a',quantity:1}],
    {purchaseAmountCents:200,fieldSources:{at:'default'}});
  const source=record('intake',[{assetId:'a',quantity:2},{assetId:'b',quantity:3}],
    {purchaseAmountCents:1000,fieldSources:{at:'default'}});
  const result=mergeInventoryRecordForAsset(target,source,'a',{allocatedAmountCents:400});
  assert.deepEqual(result.conflicts,[]);
  assert.deepEqual(result.changes[0].after.lines,[{assetId:'a',quantity:3}]);
  assert.equal(result.changes[0].after.purchaseAmountCents,600);
  assert.deepEqual(result.changes[1].after.lines,[{assetId:'b',quantity:3}]);
  assert.equal(result.changes[1].after.purchaseAmountCents,600);
  assert.deepEqual(applyInventoryRecordMutation(result.changes,assets),[]);
  assert.throws(()=>mergeInventoryRecordForAsset(target,source,'a'),/分配金额/);
});
