import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const svg=color=>'data:image/svg+xml,'+encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="${color}"/></svg>`);
const assets=[['red','#ed2828'],['blue','#2850ed']].map(([id,color])=>({
  id,title:id,kind:'sticker',staticPath:svg(color),physicalWidthMM:42,physicalHeightMM:42,
  reviewStatus:'ready',tags:[],supply:{quantity:1},createdAt:'2026-12-07T00:00:00.000Z'
}));
const browser=await browserHarness('shiye-matching-visibility',
  process.env.SHIYE_TEST_URL||'http://127.0.0.1:5175',async({command})=>{
    await command('Page.addScriptToEvaluateOnNewDocument',{
      source:`(${installUiCloudBase.toString()})(window,{assets:${JSON.stringify(assets)}});`
    });
  });
const {command,evaluate,wait,click,sleep}=browser;
const colors=()=>evaluate(`(()=>{
  const canvas=document.querySelector('.match-canvas-scene canvas.lower-canvas');
  if(!canvas)return {red:0,blue:0};
  const {data}=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
  let red=0,blue=0;
  for(let i=0;i<data.length;i+=16){
    if(data[i]>190&&data[i+1]<90&&data[i+2]<90)red++;
    if(data[i+2]>170&&data[i]<90&&data[i+1]<130)blue++;
  }
  return {red,blue};
})()`);
const waitColors=async(keys)=>{
  for(let attempt=0;attempt<100;attempt++){
    const result=await colors();
    if(keys.every(key=>result[key]>20))return result;
    await sleep(100);
  }
  throw Error('搭配画布素材未绘制：'+JSON.stringify(await colors()));
};
try{
  await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await wait('.series-grid');
  await click('[data-route="matching"]','.matching-page');
  await click('.match-rec[data-match-asset="red"] [data-act="basket"]');
  await waitColors(['red']);
  await click('[data-route="library"]','.series-grid');
  await click('.swift-tabs button:nth-child(2)','.asset-grid');
  await click('[data-act="detail"][data-id="blue"]','[data-act="detail-add"]');
  await click('[data-act="detail-add"]');
  await click('[data-route="matching"]','.matching-page');
  await waitColors(['red','blue']);
  assert.ok(await evaluate('document.querySelector(".match-stage-section .match-panel-head small")?.textContent.includes("2")'));
  for(const [width,height] of [[768,1024],[1024,768],[1440,900]]){
    await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    assert.deepEqual(Object.keys(await waitColors(['red','blue'])),['red','blue']);
  }
  assert.deepEqual(browser.errors,[]);
  console.log('Shelf and library additions remain visible on matching canvas across phone, tablet, and desktop.');
}catch(error){
  console.error('Matching browser state',await evaluate('document.body.innerText.slice(0,900)'),browser.errors,browser.consoleMessages.slice(-8));
  throw error;
}finally{await browser.close();}
