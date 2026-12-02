import test from 'node:test';
import assert from 'node:assert/strict';
import {recordMaterialInventory,materialUsageCount,stockCount} from '../src/material-inventory.js';

test('manual intake, use and corrections retain their original history',()=>{
  const original={id:'asset',stockCount:2,createdAt:'2026-12-01T00:00:00.000Z',
    initialImportQuantity:2};
  const intake=recordMaterialInventory(original,{kind:'intake',quantity:3,
    at:'2026-12-02T09:00:00.000Z'},0);
  const used=recordMaterialInventory(intake,{kind:'use',quantity:2,
    at:'2026-12-02T10:00:00.000Z',note:'贴在手账里'},0);
  const corrected=recordMaterialInventory(used,{kind:'correct-stock',quantity:4,
    at:'2026-12-02T11:00:00.000Z'},materialUsageCount(used));
  assert.equal(stockCount(corrected),4);
  assert.equal(materialUsageCount(corrected),2);
  assert.deepEqual(corrected.inventoryLedger.map(event=>event.kind),['intake','use','correct-stock']);
  assert.equal(corrected.inventoryLedger[1].note,'贴在手账里');
  assert.throws(()=>recordMaterialInventory(corrected,{kind:'use',quantity:5},2),/库存不足/);
});
