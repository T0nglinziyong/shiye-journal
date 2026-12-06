import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const asset={id:'standby-test',blobId:'standby-test',title:'备选贴纸',kind:'sticker',
  staticPath:'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="40" height="40"%3E%3Crect width="40" height="40" fill="%2388a897"/%3E%3C/svg%3E',
  reviewStatus:'ready',physicalWidthMM:30,physicalHeightMM:30,tags:[],supply:{quantity:1}};
const browser=await browserHarness('shiye-matching-scene-standby',
  process.env.SHIYE_TEST_URL||'http://127.0.0.1:5192',async({command})=>{
    await command('Page.addScriptToEvaluateOnNewDocument',{
      source:`(${installUiCloudBase.toString()})(window,{assets:${JSON.stringify([asset])}});`});
  });
const {command,evaluate,wait,click,sleep}=browser;
try{
  await wait('.series-grid');
  await wait('#sync-indicator[data-status="synced"]');
  await click('[data-route="matching"]','.matching-page');
  await click('.match-rec [data-act="basket"]','.match-stage-item');
  const point=await evaluate(`(()=>{
    const item=document.querySelector('.match-stage-item').getBoundingClientRect();
    const page=document.querySelector('.match-stage-paper').getBoundingClientRect();
    return {from:{x:item.x+item.width/2,y:item.y+item.height/2},
      to:{x:page.x+page.width*.75,y:page.y+page.height*.5}};
  })()`);
  await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...point.from});
  await command('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,...point.to});
  await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,...point.to});
  await sleep(150);
  const parkedX=await evaluate(`(()=>{
    const item=document.querySelector('.match-stage-item').getBoundingClientRect();
    const page=document.querySelector('.match-stage-paper').getBoundingClientRect();
    return (item.x+item.width/2-page.x)/page.width;
  })()`);
  assert.ok(parkedX>.6,`material must remain on the dimmed half: ${parkedX}`);
  await click('[data-act="match-canvas-enter"]','#canvas-page');
  await click('[data-val="material"]','.swift-material-picker');
  await click('.swift-material-picker .swift-segments button:nth-child(2)',
    '[data-material-id="standby-test"]');
  await click('[data-act="back-works"]','.matching-page');
  await wait('.match-stage-item');
  const returnedX=await evaluate(`(()=>{
    const item=document.querySelector('.match-stage-item').getBoundingClientRect();
    const page=document.querySelector('.match-stage-paper').getBoundingClientRect();
    return (item.x+item.width/2-page.x)/page.width;
  })()`);
  assert.ok(Math.abs(returnedX-parkedX)<.02,'canvas entry/exit preserves standby position');
  await click('.match-stage-item','.match-stage-selection');
  assert.ok(await evaluate('!!document.querySelector(".match-stage-item.active .match-stage-transform")'),
    'returning from canvas retains the resize affordance');
  assert.deepEqual(browser.errors,[]);
  console.log('Matching Scene keeps standby position and selection across canvas entry/exit');
}finally{await browser.close();}
