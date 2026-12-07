import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const asset=(id,title,color)=>({id,blobId:id,title,kind:'sticker',reviewStatus:'ready',
  physicalWidthMM:35,physicalHeightMM:35,supply:{quantity:1},tags:[],
  staticPath:`data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="80" height="80"%3E%3Crect width="80" height="80" fill="%23${color}"/%3E%3C/svg%3E`});
const assets=[asset('lower-red','红色素材','ed3333'),asset('upper-blue','蓝色素材','3344ed')];
const browser=await browserHarness('shiye-matching-temp-layer-order',
  process.env.SHIYE_TEST_URL||'http://127.0.0.1:5192',async({command})=>{
    await command('Page.addScriptToEvaluateOnNewDocument',{
      source:`(${installUiCloudBase.toString()})(window,{assets:${JSON.stringify(assets)}});`});
  });
const {command,evaluate,wait,click,sleep}=browser;
const centerPixel=()=>evaluate(`(()=>{const canvas=document.querySelector('#canvas-page .lower-canvas');
  if(!canvas)return null;const p=canvas.getContext('2d').getImageData(canvas.width/2,canvas.height/2,1,1).data;
  return [...p].slice(0,3)})()`);
try{
  await wait('.series-grid');
  await click('[data-route="matching"]','.matching-page');
  await click('.match-shelf-tabs [role="tab"]:nth-child(2)');
  await click('[data-match-asset="lower-red"] [data-act="basket"]');
  await click('[data-match-asset="upper-blue"] [data-act="basket"]');
  await click('[data-act="match-canvas-enter"]','#canvas-page');
  await sleep(160);
  const initial=await centerPixel();
  assert.ok(initial[2]>initial[0]+80,`the last inserted blue material must be above red: ${initial}`);
  await click('[data-val="layers"]','.scene-layer-tree');
  const first=await evaluate(`[...document.querySelectorAll('.scene-layer-tree > .scene-layer-branch > [data-scene-node]')]
    .map(row=>row.querySelector('.scene-layer-pick span:last-child')?.textContent.trim())`);
  assert.deepEqual(first,['蓝色素材','红色素材']);
  const drag=await evaluate(`(()=>{const rows=[...document.querySelectorAll('.scene-layer-tree > .scene-layer-branch > [data-scene-node]')];
    const from=rows[1].querySelector('.scene-layer-grip').getBoundingClientRect(),to=rows[0].getBoundingClientRect();
    return {from:{x:from.left+from.width/2,y:from.top+from.height/2},
      to:{x:to.left+to.width/2,y:to.top+5}}})()`);
  await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...drag.from});
  for(let step=1;step<=7;step++)await command('Input.dispatchMouseEvent',{
    type:'mouseMoved',button:'left',buttons:1,
    x:drag.from.x+(drag.to.x-drag.from.x)*step/7,
    y:drag.from.y+(drag.to.y-drag.from.y)*step/7});
  await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,...drag.to});
  await sleep(800);
  const reordered=await evaluate(`[...document.querySelectorAll('.scene-layer-tree > .scene-layer-branch > [data-scene-node]')]
    .map(row=>row.querySelector('.scene-layer-pick span:last-child')?.textContent.trim())`);
  assert.deepEqual(reordered,['红色素材','蓝色素材'],'temporary page layer tree must persist the drag order');
  const visible=await centerPixel();
  assert.ok(visible[0]>visible[2]+80,
    `temporary page paint order must change with the layer tree: ${JSON.stringify({initial,visible})}`);
  await click('[data-act="back-works"]','.matching-page');
  await click('[data-act="match-canvas-enter"]','#canvas-page');
  await sleep(120);
  assert.deepEqual(await centerPixel(),visible,'temporary page paint order must survive canvas exit and return');
  assert.deepEqual(browser.errors,[]);
  console.log('Temporary matching canvas layer order changes visible overlap and survives return');
}finally{await browser.close();}
