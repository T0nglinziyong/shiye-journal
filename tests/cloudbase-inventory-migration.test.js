import test from 'node:test';
import assert from 'node:assert/strict';
import {applyMigrationOperations,consolidationOperations,migrationOperations,migrationSQL,selectRows}
  from '../scripts/cloudbase-migrate-inventory.mjs';
import {planLegacyInventoryBatchConversion,planLegacyPhotoIntakeConsolidation}
  from '../src/legacy-inventory-conversion.js';
import {createInventoryRecord} from '../src/inventory-records.js';

test('cloud migration backs up before replacing shared inventory rows',()=>{
  const shared=createInventoryRecord({direction:'intake',lines:[
    {assetId:'old',quantity:2},{assetId:'new',quantity:1}]});
  const plan=planLegacyInventoryBatchConversion([{id:'old',stockCount:3}],
    [shared],[]);
  const operations=migrationOperations(plan);
  assert.deepEqual(operations.map(op=>[op.store,op.action]),[
    ['meta','put'],['assets','put'],['meta','put'],['meta','put']]);
  assert.equal(operations[0].item.kind,'inventoryLegacyBackup');
  assert.deepEqual(operations[2].item.lines,[{assetId:'new',quantity:1}]);
  const sql=migrationSQL("user'one",'7','01234567-89ab-cdef-0123-456789abcdef',operations);
  assert.match(sql,/user''one/);
  assert.match(sql,/FOR UPDATE/);
  assert.match(sql,/INSERT INTO public\.shiye_changes/);
  assert.match(sql,/DELETE FROM public\.shiye_changes/);
});

test('CloudBase empty SELECT pages end pagination without hiding malformed results',()=>{
  assert.deepEqual(selectRows({Columns:null,Rows:null}),[]);
  assert.deepEqual(selectRows({Columns:['id'],Rows:null}),[]);
  assert.deepEqual(selectRows({Columns:['id'],Rows:['["one"]']}),[{id:'one'}]);
  assert.throws(()=>selectRows({Columns:null,Rows:['["one"]']}),/invalid row set/);
});

test('cloud migration updates a deleted material restore card in the same transaction',()=>{
  const asset={id:'deleted',stockCount:2,isProjectInternal:true,
    hiddenFromLibraryAt:'2026-12-01T00:00:00.000Z'};
  const trash={id:'trash-1',kind:'asset',item:{id:'deleted',stockCount:2}};
  const plan=planLegacyInventoryBatchConversion([asset],[],[],[trash]);
  const operations=migrationOperations(plan);
  assert.deepEqual(operations.map(op=>[op.store,op.action]),[
    ['meta','put'],['assets','put'],['trash','put'],['meta','put']]);
  assert.equal(operations[2].item.item.inventoryRecordTracking,true);
  assert.equal(operations[0].item.trashEntries[0].item.stockCount,2);
});

test('account snapshot advances after each atomic batch without a full reread',()=>{
  const original={revision:'42',epoch:'01234567-89ab-cdef-0123-456789abcdef',
    assets:[{id:'one',stockCount:2,sourcePageID:'photo'}],projects:[],trash:[],records:[]};
  const plan=planLegacyInventoryBatchConversion(original.assets);
  const operations=migrationOperations(plan);
  const next=applyMigrationOperations(original,operations);
  assert.equal(next.revision,'43');
  assert.equal(next.assets[0].inventoryRecordTracking,true);
  assert.equal(next.records.length,1);
  const grouped=consolidationOperations({revisedRecord:next.records[0],removedRecords:[]});
  assert.deepEqual(grouped.map(op=>op.action),['put']);
  assert.match(migrationSQL('user','43',original.epoch,grouped),/current_revision IS DISTINCT FROM 43/);
});

test('photo grouping repairs records even when one import spans multiple migration batches',()=>{
  let snapshot={revision:'1',epoch:'01234567-89ab-cdef-0123-456789abcdef',
    assets:Array.from({length:25},(_,i)=>({id:`asset-${i}`,stockCount:i+1,
      importBatchID:'batch',sourcePageIndex:0})),projects:[],trash:[],records:[]};
  while(snapshot.assets.some(asset=>asset.inventoryRecordTracking!==true)){
    const batch=snapshot.assets.filter(asset=>asset.inventoryRecordTracking!==true).slice(0,12);
    const plan=planLegacyInventoryBatchConversion(batch,snapshot.records);
    snapshot=applyMigrationOperations(snapshot,migrationOperations(plan));
  }
  assert.equal(snapshot.records.filter(row=>row.direction==='intake').length,3);
  const consolidation=planLegacyPhotoIntakeConsolidation(snapshot.assets,snapshot.records);
  assert.equal(consolidation.changes.length,1);
  snapshot=applyMigrationOperations(snapshot,consolidationOperations(consolidation.changes[0]));
  assert.equal(snapshot.records.length,1);
  assert.equal(snapshot.records[0].lines.length,25);
  assert.equal(snapshot.records[0].lines.reduce((sum,line)=>sum+line.quantity,0),325);
});
