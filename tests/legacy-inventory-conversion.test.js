import test from 'node:test';
import assert from 'node:assert/strict';
import {isLegacyMaterialCandidate,planLegacyInventoryConversion,planLegacyInventoryBatchConversion,
  planLegacyPhotoIntakeConsolidation} from '../src/legacy-inventory-conversion.js';
import {materialUsageCount,stockCount} from '../src/material-inventory.js';
import {createInventoryRecord} from '../src/inventory-records.js';

test('explicit old-material conversion preserves its displayed consumable balance and usage',()=>{
  const asset={id:'old',title:'旧贴纸',stockCount:3,
    inventoryMatchUses:[{matchId:'old-match',quantity:2,deductStock:true}]};
  const plan=planLegacyInventoryConversion(asset,[],[],false);
  assert.equal(plan.backup.asset.stockCount,3);
  assert.equal(plan.asset.stockCount,undefined);
  assert.equal(stockCount(plan.asset,plan.records),3);
  assert.equal(materialUsageCount(plan.asset,[],plan.records),2);
  assert.deepEqual(plan.records.map(row=>[row.direction,row.lines[0].quantity]),
    [['intake',5],['outflow',2]]);
  assert.equal(stockCount({...plan.asset,nonConsumable:true},plan.records),5);
});

test('old record details are replaced by one intake and one outflow summary',()=>{
  const asset={id:'old',stockCount:2};
  const existing=[createInventoryRecord({direction:'intake',lines:[{assetId:'old',quantity:4}]}),
    createInventoryRecord({direction:'outflow',lines:[{assetId:'old',quantity:2}]})];
  const plan=planLegacyInventoryConversion(asset,existing);
  assert.deepEqual(plan.records.map(row=>[row.direction,row.lines[0].quantity]),
    [['intake',4],['outflow',2]]);
  assert.equal(stockCount(plan.asset,plan.records),2);
  assert.equal(plan.backup.records.length,2);
  assert.deepEqual(plan.removedRecords,existing);
  const shared=createInventoryRecord({direction:'intake',lines:[
    {assetId:'old',quantity:1},{assetId:'another',quantity:1}]});
  const sharedPlan=planLegacyInventoryConversion(asset,[shared]);
  assert.equal(sharedPlan.removedRecords.length,0);
  assert.deepEqual(sharedPlan.revisedRecords[0].lines,[{assetId:'another',quantity:1}]);
});

test('batch conversion creates no duplicate history for each old material',()=>{
  const assets=[{id:'a',stockCount:3,inventoryMatchUses:[{matchId:'m',quantity:1}]},
    {id:'b',stockCount:2},{id:'current',inventoryRecordTracking:true}];
  const plan=planLegacyInventoryBatchConversion(assets,[],[]);
  assert.equal(plan.assets.length,2);
  assert.deepEqual(plan.records.filter(row=>row.lines[0].assetId==='a').map(row=>row.direction),
    ['intake','outflow']);
  assert.deepEqual(plan.records.filter(row=>row.lines[0].assetId==='b').map(row=>row.direction),
    ['intake']);
  assert.equal(plan.backups.length,2);
});

test('batch conversion detaches all old lines once from shared records',()=>{
  const shared=createInventoryRecord({direction:'intake',lines:[
    {assetId:'a',quantity:1},{assetId:'b',quantity:2},{assetId:'new',quantity:3}]});
  const plan=planLegacyInventoryBatchConversion([
    {id:'a',stockCount:1},{id:'b',stockCount:2},{id:'new',inventoryRecordTracking:true}],
  [shared],[]);
  assert.equal(plan.removedRecords.length,0);
  assert.deepEqual(plan.revisedRecords[0].lines,[{assetId:'new',quantity:3}]);
  assert.deepEqual(plan.records.filter(row=>row.direction==='intake').map(row=>row.lines[0].quantity),[1,2]);
});

test('already nonconsumable old material keeps its visible balance',()=>{
  const asset={id:'reusable',stockCount:2,nonConsumable:true,
    inventoryMatchUses:[{matchId:'job',quantity:3}]};
  const plan=planLegacyInventoryConversion(asset);
  assert.equal(stockCount(plan.asset,plan.records),2);
  assert.equal(materialUsageCount(plan.asset,[],plan.records),3);
  assert.deepEqual(plan.records.map(row=>row.lines[0].quantity),[2,3]);
});

test('deleted material and its restore card convert together',()=>{
  const deleted={id:'deleted',title:'旧素材',stockCount:2,isProjectInternal:true,
    hiddenFromLibraryAt:'2026-12-01T00:00:00.000Z'};
  const internal={id:'internal',isProjectInternal:true,stockCount:1};
  const trash=[{id:'trash-1',kind:'asset',item:{id:'deleted',title:'旧素材',stockCount:2}}];
  const plan=planLegacyInventoryBatchConversion([deleted,internal],[],[],trash);
  assert.deepEqual(plan.assets.map(asset=>asset.id),['deleted']);
  assert.equal(plan.revisedTrash[0].item.inventoryRecordTracking,true);
  assert.equal(plan.revisedTrash[0].item.stockCount,undefined);
  assert.equal(plan.backups[0].trashEntries[0].item.stockCount,2);
  assert.equal(stockCount(plan.assets[0],plan.records),2);
});

test('legacy string false flags stay in the CloudBase conversion scope',()=>{
  const asset={id:'legacy-flags',stockCount:1,isProjectInternal:'false',
    isCreativePreset:'false'};
  assert.equal(isLegacyMaterialCandidate(asset),true);
  assert.deepEqual(planLegacyInventoryBatchConversion([asset]).assets.map(row=>row.id),['legacy-flags']);
  assert.equal(isLegacyMaterialCandidate({...asset,isProjectInternal:'true'}),false);
  assert.equal(isLegacyMaterialCandidate({...asset,isCreativePreset:'true'}),false);
});

test('old materials from the same imported photo share one intake record',()=>{
  const assets=[
    {id:'a',stockCount:2,sourcePageID:'photo-one',createdAt:'2026-01-01T00:00:00Z'},
    {id:'b',stockCount:3,sourcePageID:'photo-one',createdAt:'2026-01-01T00:00:01Z'},
    {id:'c',stockCount:4,sourcePageID:'photo-two'},
    {id:'d',stockCount:5},
  ];
  const plan=planLegacyInventoryBatchConversion(assets);
  const intakes=plan.records.filter(row=>row.direction==='intake');
  assert.equal(intakes.length,3);
  assert.deepEqual([...intakes.find(row=>row.lines.length===2).lines].sort((left,right)=>left.assetId.localeCompare(right.assetId)),
    [{assetId:'a',quantity:2},{assetId:'b',quantity:3}]);
  for(const asset of assets)assert.equal(stockCount(plan.assets.find(row=>row.id===asset.id),intakes),asset.stockCount);
});

test('interrupted migration records from one photo consolidate without changing amounts',()=>{
  const assets=[{id:'a',stockCount:2,sourcePageID:'same'},
    {id:'b',stockCount:3,sourcePageID:'same'}];
  const first=planLegacyInventoryConversion(assets[0]).records[0];
  const second=planLegacyInventoryConversion(assets[1]).records[0];
  const plan=planLegacyPhotoIntakeConsolidation(assets,[first,second]);
  assert.equal(plan.revisedRecords.length,1);
  assert.equal(plan.removedRecords.length,1);
  assert.deepEqual([...plan.revisedRecords[0].lines].sort((left,right)=>left.assetId.localeCompare(right.assetId)),
    [{assetId:'a',quantity:2},{assetId:'b',quantity:3}]);
  assert.equal(planLegacyPhotoIntakeConsolidation(assets,plan.revisedRecords).changes.length,0);
  assert.equal(planLegacyPhotoIntakeConsolidation(assets,
    [first,{...second,purchaseMerchant:'用户填写'}]).changes.length,0);
});
