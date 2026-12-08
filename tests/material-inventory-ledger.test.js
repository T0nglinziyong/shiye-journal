import test from 'node:test';
import assert from 'node:assert/strict';
import {recordMaterialInventory,materialUsageCount,stockCount} from '../src/material-inventory.js';
import {previousPurchaseDetails,purchaseAmountCents} from '../src/purchase-details.js';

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

test('each intake freezes its own merchant, method and item amount without changing earlier purchases',()=>{
  const original={id:'asset',stockCount:1};
  const first=recordMaterialInventory(original,{kind:'intake',quantity:2,
    purchaseMerchant:'  第一家店  ',purchaseMethod:'taobao',totalAmount:'12.30'},0);
  const second=recordMaterialInventory(first,{kind:'intake',quantity:3,
    purchaseMerchant:'第二家店',purchaseMethod:'offline',totalAmount:'0'},0);
  assert.deepEqual(first.inventoryLedger[0].purchaseMerchant,'第一家店');
  assert.equal(first.inventoryLedger[0].purchaseAmountCents,1230);
  assert.equal(second.inventoryLedger[0].purchaseMethod,'taobao');
  assert.equal(second.inventoryLedger[1].purchaseAmountCents,0);
  assert.deepEqual(previousPurchaseDetails(second),{
    purchaseMerchant:'第二家店',purchaseMethod:'offline'});
  assert.equal(stockCount(second),6);
});

test('amount is optional but rejects invalid precision; usage entries never acquire purchase details',()=>{
  assert.equal(purchaseAmountCents(''),null);
  assert.throws(()=>purchaseAmountCents('12.345'),/两位小数/);
  assert.throws(()=>purchaseAmountCents('-1'),/购入金额/);
  const used=recordMaterialInventory({id:'asset',stockCount:2},{kind:'use',quantity:1,
    purchaseMerchant:'不应保存',purchaseMethod:'taobao',totalAmount:'90'},0);
  assert.equal(used.inventoryLedger[0].purchaseMerchant,undefined);
  assert.equal(used.inventoryLedger[0].purchaseAmountCents,undefined);
});
