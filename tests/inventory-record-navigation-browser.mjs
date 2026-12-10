import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const assets=Array.from({length:125},(_,index)=>({
  id:`stock-asset-${index}`,title:`素材 ${index+1}`,kind:'paper',reviewStatus:'ready',
  physicalWidthMM:30,physicalHeightMM:40,stockCount:1,
}));
const records=Array.from({length:40},(_,index)=>({
  id:`inventory:record-${index}`,kind:'inventoryRecord',direction:'intake',
  at:new Date(Date.now()-index*864e5).toISOString(),note:`记录 ${index+1}`,
  lines:[{assetId:`stock-asset-${index}`,quantity:1}],
}));
const browser=await browserHarness('shiye-inventory-record-navigation',
  process.env.SHIYE_TEST_URL||'http://127.0.0.1:5185',async({command})=>{
    await command('Page.addScriptToEvaluateOnNewDocument',{
      source:`(${installUiCloudBase.toString()})(window,{assets:${JSON.stringify(assets)},meta:${JSON.stringify(records)}});`,
    });
  });
try{
  await browser.wait('.series-grid',8000);
  await browser.command('Emulation.setDeviceMetricsOverride',{
    width:1440,height:900,deviceScaleFactor:1,mobile:false,
  });
  await browser.click('[data-route="data"]','.inventory-data-page');
  await browser.click('.inventory-data-actions button:first-child','.inventory-record-choices');
  assert.equal(await browser.evaluate('document.querySelectorAll(".inventory-record-choice").length'),60);
  await browser.evaluate(`(()=>{const list=document.querySelector('.inventory-record-choices');
    list.scrollTop=list.scrollHeight;list.dispatchEvent(new Event('scroll',{bubbles:true}));})()`);
  await browser.wait('.inventory-record-choice:nth-child(120)');
  assert.equal(await browser.evaluate('document.querySelectorAll(".inventory-record-choice").length'),120);
  await browser.click('.inventory-record-dialog .asset-inventory-head button:first-child','.inventory-data-page');
  await browser.click('.inventory-data-actions button:nth-child(2)','.inventory-record-list');
  const listTop=await browser.evaluate(`(()=>{const list=document.querySelector('.inventory-record-list');
    list.scrollTop=300;return list.scrollTop;})()`);
  assert.ok(listTop>0);
  await browser.click('.inventory-record-detail-heading button','.inventory-record-editor-form');
  assert.equal(await browser.evaluate('document.querySelector(".inventory-record-editor-form").scrollTop'),0);
  await browser.click('.inventory-record-dialog .asset-inventory-head button:first-child','.inventory-record-list');
  assert.ok(Math.abs(await browser.evaluate('document.querySelector(".inventory-record-list").scrollTop')-listTop)<2);
  assert.deepEqual(browser.errors,[]);
  console.log('Inventory picker loads beyond 60 and record editor restores the list position');
}finally{await browser.close();}
