import test from 'node:test';
import assert from 'node:assert/strict';
import {createInventoryRecord,editInventoryRecord,applyInventoryRecordMutation,
  mergeInventoryRecordValues,mergeInventoryRecordForAsset,recordedOutflowCount,
  createMatchedInventoryRecord,recordedIntakeCount,applyMaterialConsumptionMode,
  inventoryRecordSummary} from '../src/inventory-records.js';
import {materialUsageCount,stockCount} from '../src/material-inventory.js';

const assets=[{id:'a',title:'贴纸',stockCount:5},{id:'b',title:'底纸',stockCount:3}];
const record=(direction,lines,extras={})=>createInventoryRecord({direction,lines,...extras});

test('入库记录摘要组合已填写的购买信息，均未填写时显示备注',()=>{
  const lines=[{assetId:'a',quantity:1}];
  assert.equal(inventoryRecordSummary(record('intake',lines,{purchaseMerchant:'纸铺',purchaseMethod:'taobao',purchaseAmountCents:1200,note:'旧备注'})),
    '纸铺 · 淘宝／天猫 · ¥12.00');
  assert.equal(inventoryRecordSummary(record('intake',lines,{purchaseMethod:'network-resource'})),'网络资源');
  assert.equal(inventoryRecordSummary(record('intake',lines,{purchaseAmountCents:0})),'¥0.00');
  assert.equal(inventoryRecordSummary(record('intake',lines,{note:'导入时自动建立'})),'导入时自动建立');
  assert.equal(inventoryRecordSummary(record('outflow',lines,{reason:'损耗'})),'损耗');
});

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
  assert.throws(()=>record('intake',[{assetId:'a',quantity:1.005}]),/两位小数/);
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

test('自动识别生成一笔多素材消耗记录，编辑数量同步调整库存和使用次数',()=>{
  const matchId='16c82090-08f3-4765-8ea8-7ee6576df07d';
  const matched=createMatchedInventoryRecord(['a','a','b'],matchId,
    {correctedPhotoBlobId:'corrected-photo'});
  assert.deepEqual(matched.lines,[{assetId:'a',quantity:2},{assetId:'b',quantity:1}]);
  assert.deepEqual(matched.sourceMatchJobIds,[matchId]);
  assert.deepEqual(matched.photoBlobIds,['corrected-photo']);
  assert.deepEqual(applyInventoryRecordMutation([{before:null,after:matched}],assets)
    .map(asset=>[asset.id,asset.stockCount]),[['a',3],['b',2]]);
  const work={sourceMatchJobId:matchId,usedAssetIDs:['a'],drafts:[]};
  assert.equal(materialUsageCount(assets[0],[work],[matched]),2);
  const revised=editInventoryRecord(matched,{lines:[{assetId:'a',quantity:1},{assetId:'b',quantity:1}]});
  assert.deepEqual(applyInventoryRecordMutation([{before:matched,after:revised}],
    [{...assets[0],stockCount:3},{...assets[1],stockCount:2}])
    .map(asset=>[asset.id,asset.stockCount]),[['a',4]]);
  assert.equal(materialUsageCount(assets[0],[work],[revised]),1);
});

test('只计使用次数的识别记录可编辑且不改变库存',()=>{
  const record=createMatchedInventoryRecord(['a','a'],
    '16c82090-08f3-4765-8ea8-7ee6576df07d',{deductStock:false});
  assert.deepEqual(applyInventoryRecordMutation([{before:null,after:record}],assets),[]);
  assert.equal(materialUsageCount(assets[0],[],[record]),2);
  const revised=editInventoryRecord(record,{deductStock:true});
  assert.equal(applyInventoryRecordMutation([{before:record,after:revised}],assets)[0].stockCount,3);
});

test('当前格式耗材的入库、消耗与余量由同一组记录决定，允许负余量',()=>{
  const original={id:'a',title:'贴纸',inventoryRecordTracking:true,nonConsumable:false,stockCount:0};
  const intake=record('intake',[{assetId:'a',quantity:2}]);
  const outflow=record('outflow',[{assetId:'a',quantity:3}],{deductStock:false});
  assert.deepEqual(applyInventoryRecordMutation([{before:null,after:intake}],[original]),[]);
  assert.deepEqual(applyInventoryRecordMutation([{before:null,after:outflow}],[original]),[]);
  assert.equal(recordedIntakeCount('a',[intake,outflow]),2);
  assert.equal(materialUsageCount(original,[],[intake,outflow]),3);
  assert.equal(stockCount(original,[intake,outflow]),-1);
  const revised=editInventoryRecord(outflow,{lines:[{assetId:'a',quantity:4}]});
  assert.deepEqual(applyInventoryRecordMutation([{before:outflow,after:revised}],[original]),[]);
  assert.equal(stockCount(original,[intake,revised]),-2);
});

test('非耗材保留入库余量，同时消耗记录数量照常统计',()=>{
  const intake=record('intake',[{assetId:'a',quantity:2}]);
  const outflow=record('outflow',[{assetId:'a',quantity:3}]);
  const consumed={id:'a',inventoryRecordTracking:true,nonConsumable:false,stockCount:-1};
  const reusable=applyMaterialConsumptionMode(consumed,true,[intake,outflow]);
  assert.equal(stockCount(reusable,[intake,outflow]),2);
  assert.equal(materialUsageCount(reusable,[],[intake,outflow]),3);
  assert.deepEqual(applyInventoryRecordMutation([{before:null,after:outflow}],[reusable]),[]);
  assert.equal(stockCount(applyMaterialConsumptionMode(reusable,false,[intake,outflow]),[intake,outflow]),-1);
});

test('fractional rolls remain exact across matching, repeated consumption and aggregation',()=>{
  const a={id:'a',inventoryRecordTracking:true};
  const rows=[record('intake',[{assetId:'a',quantity:.1},{assetId:'a',quantity:.2}])];
  assert.equal(recordedIntakeCount('a',rows),.3);
  rows.push(createMatchedInventoryRecord([{assetId:'a',uses:.29}],crypto.randomUUID()));
  assert.equal(stockCount(a,rows),.01);
  rows.push(record('outflow',[{assetId:'a',quantity:.01}]));
  assert.equal(stockCount(a,rows),0);
  assert.equal(materialUsageCount(a,[],rows),.3);
  assert.throws(()=>record('outflow',[{assetId:'a',quantity:.001}]),/两位小数/);
});
