import test from 'node:test';
import assert from 'node:assert/strict';
import {migrationOperations,migrationSQL,selectRows} from '../scripts/cloudbase-migrate-inventory.mjs';
import {planLegacyInventoryBatchConversion} from '../src/legacy-inventory-conversion.js';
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
