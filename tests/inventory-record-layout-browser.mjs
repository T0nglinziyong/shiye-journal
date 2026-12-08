import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const asset={id:'inventory-layout-asset',title:'测试纸张',kind:'paper',reviewStatus:'ready',
  physicalWidthMM:50,physicalHeightMM:70,stockCount:1,
  staticPath:'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="20" height="30"/%3E'};
const browser=await browserHarness('shiye-inventory-record-layout',
  process.env.SHIYE_TEST_URL||'http://127.0.0.1:5185',async({command})=>{
    await command('Page.addScriptToEvaluateOnNewDocument',{
      source:`(${installUiCloudBase.toString()})(window,{assets:${JSON.stringify([asset])}});`});
  });
try{
  await browser.wait('.series-grid');
  for(const [width,height] of [[320,700],[390,844],[768,1024],[1024,768]]){
    await browser.command('Emulation.setDeviceMetricsOverride',{
      width,height,deviceScaleFactor:1,mobile:width<700});
    await browser.click('[data-route="data"]','.inventory-data-page');
    await browser.click('.inventory-data-actions button','.inventory-record-dialog');
    await browser.click('.inventory-record-choice','.inventory-record-line');
    const layout=await browser.evaluate(`(()=>{
      const selectors=['.inventory-record-backdrop','.inventory-record-dialog',
        '.inventory-record-dialog .asset-inventory-head','.inventory-record-dialog .asset-inventory-scroll',
        '.inventory-record-fields','.inventory-record-lines','.inventory-record-line'];
      const scroll=document.querySelector('.inventory-record-dialog .asset-inventory-scroll');
      const edge=scroll.getBoundingClientRect().right;
      return {viewport:innerWidth,document:document.documentElement.scrollWidth,
        overflowing:[...scroll.querySelectorAll('*')].map(element=>({tag:element.tagName,
          className:typeof element.className==='string'?element.className:'',
          right:element.getBoundingClientRect().right})).filter(row=>row.right>edge+1).slice(0,15),
        parts:selectors.map(selector=>{const element=document.querySelector(selector),box=element.getBoundingClientRect();
          return {selector,left:box.left,right:box.right,clientWidth:element.clientWidth,
            scrollWidth:element.scrollWidth};})};
    })()`);
    assert.ok(layout.document<=layout.viewport+1,JSON.stringify({width,layout}));
    for(const part of layout.parts){
      assert.ok(part.left>=-1&&part.right<=layout.viewport+1,JSON.stringify({width,part}));
      assert.ok(part.scrollWidth<=part.clientWidth+1,JSON.stringify({width,part,overflowing:layout.overflowing}));
    }
    await browser.click('.inventory-record-dialog .asset-inventory-head button:first-child');
    assert.equal(await browser.evaluate('!!document.querySelector(".inventory-record-dialog")'),false);
  }
  assert.deepEqual(browser.errors,[]);
  console.log('Inventory record layout and direct return passed');
}finally{await browser.close();}
