import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const assets=Array.from({length:48},(_,index)=>({
  id:`insight-asset-${index}`,title:`测试素材 ${index+1}`,kind:'paper',reviewStatus:'ready',
  physicalWidthMM:30,physicalHeightMM:40,stockCount:1,
  contentTags:[`主题${index%16}`],
  staticPath:'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="30" height="40"/%3E',
}));
const browser=await browserHarness('shiye-inventory-insights-scroll',
  process.env.SHIYE_TEST_URL||'http://127.0.0.1:5185',async({command})=>{
    await command('Page.addScriptToEvaluateOnNewDocument',{
      source:`(${installUiCloudBase.toString()})(window,{assets:${JSON.stringify(assets)}});`,
    });
  });
try{
  await browser.wait('.series-grid',8000);
  for(const [width,height] of [[320,700],[390,844],[768,1024],[1024,768]]){
    await browser.command('Emulation.setDeviceMetricsOverride',{
      width,height,deviceScaleFactor:1,mobile:width<700,
    });
    await browser.click('[data-route="data"]','.inventory-insight-results');
    await browser.click('[aria-label="素材类型显示方式"] button:first-child','.inventory-kind-legend');
    await browser.click('.inventory-kind-legend button');
    await browser.sleep(80);
    const before=await browser.evaluate(`(()=>{
      const cards=[...document.querySelectorAll('.inventory-insight-section')];
      const list=document.querySelector('.inventory-insight-results .inventory-insight-scroll');
      return {heights:cards.map(card=>card.getBoundingClientRect().height),
        bodyHeights:cards.map(card=>card.querySelector('.inventory-insight-scroll').clientHeight),
        count:list.querySelectorAll('.inventory-insight-asset').length,
        overflow:list.scrollHeight>list.clientHeight,
        documentWidth:document.documentElement.scrollWidth};
    })()`);
    assert.equal(before.heights.length,4);
    assert.ok(before.heights.every(value=>Math.abs(value-(width<700?430:420))<1),JSON.stringify({width,before}));
    assert.ok(before.bodyHeights.every(value=>value>0),JSON.stringify({width,before}));
    assert.equal(before.count,24,JSON.stringify({width,before}));
    assert.ok(before.overflow,JSON.stringify({width,before}));
    assert.ok(before.documentWidth<=width+1,JSON.stringify({width,before}));
    await browser.evaluate(`(()=>{const list=document.querySelector('.inventory-insight-results .inventory-insight-scroll');
      list.scrollTop=list.scrollHeight;list.dispatchEvent(new Event('scroll',{bubbles:true}));})()`);
    await browser.wait(`.inventory-insight-asset:nth-child(${before.count+1})`);
    const after=await browser.evaluate(`(()=>({
      height:document.querySelector('.inventory-insight-results').getBoundingClientRect().height,
      count:document.querySelectorAll('.inventory-insight-asset').length,
    }))()`);
    assert.equal(after.count,assets.length,JSON.stringify({width,before,after}));
    assert.ok(Math.abs(after.height-before.heights[3])<1,JSON.stringify({width,before,after}));
    await browser.click('[aria-label="关键词显示方式"] button:nth-child(2)','.inventory-keyword-ranking');
    await browser.click('[aria-label="素材类型显示方式"] button:nth-child(2)','.inventory-kind-list');
    const lists=await browser.evaluate(`(()=>({
      keyword:document.querySelector('.inventory-keyword-ranking').closest('.inventory-insight-scroll')?.clientHeight,
      kind:document.querySelector('.inventory-kind-list').closest('.inventory-insight-scroll')?.clientHeight,
    }))()`);
    assert.ok(lists.keyword>0&&lists.kind>0,JSON.stringify({width,lists}));
  }
  assert.deepEqual(browser.errors,[]);
  console.log('Inventory insight cards keep fixed heights while their lists scroll');
}catch(error){
  console.error(await browser.evaluate('({url:location.href,text:document.body.innerText.slice(0,700)})'));
  console.error(browser.errors);
  throw error;
}finally{await browser.close();}
