import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const asset=(id,title,color)=>({id,blobId:id,title,kind:'sticker',reviewStatus:'ready',
  physicalWidthMM:35,physicalHeightMM:35,supply:{quantity:1},tags:[],
  staticPath:`data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="80" height="80"%3E%3Crect width="80" height="80" fill="%23${color}"/%3E%3C/svg%3E`});
const assets=[asset('lower-red','红色素材','ed3333'),asset('upper-blue','蓝色素材','3344ed')];
const browser=await browserHarness('shiye-matching-canvas-tools',
  process.env.SHIYE_TEST_URL||'http://127.0.0.1:5192',async({command})=>{
    await command('Page.addScriptToEvaluateOnNewDocument',{
      source:`(${installUiCloudBase.toString()})(window,{assets:${JSON.stringify(assets)}});`});
  });
const {command,evaluate,wait,click,sleep}=browser;
try{
  await wait('.series-grid');
  await click('[data-route="matching"]','.matching-page');
  await click('.match-shelf-tabs [role="tab"]:nth-child(2)');
  await click('[data-match-asset="lower-red"] [data-act="basket"]');
  await click('[data-match-asset="upper-blue"] [data-act="basket"]');
  await click('[data-act="match-canvas-enter"]','#canvas-page');
  await wait('.upper-canvas');
  await sleep(350);
  // Locate the blue material independently of automatic placement.
  const pos=await evaluate(`(()=>{const c=document.querySelector('#canvas-page .lower-canvas');
    const b=c.getBoundingClientRect(),p=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let n=0,x=0,y=0;
    for(let i=0;i<p.length;i+=4)if(p[i+2]>p[i+1]+100){
      n++;x+=i/4%c.width;y+=Math.floor(i/4/c.width);
    }
    return {n,x:b.x+b.width*x/n/c.width,y:b.y+b.height*y/n/c.height}})()`);
  assert.ok(pos.n,JSON.stringify(pos));
  const center={x:pos.x,y:pos.y};
  for(const type of ['mousePressed','mouseReleased'])await command('Input.dispatchMouseEvent',
    {type,...center,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});
  await wait('.fabric-selected-actions [aria-label="编辑对象"]');
  const scissors='.fabric-selected-actions [aria-label="剪切选中对象"]';
  assert.ok(await evaluate(`!!document.querySelector('.fabric-selected-actions [aria-label="找搭配"]')`));
  assert.ok(await evaluate(`getComputedStyle(document.querySelector('${scissors}[aria-disabled="true"]')).opacity<1`));
  await click(scissors);
  assert.match(await evaluate('document.querySelector("#toast").textContent'),/进入手帐本/);
  assert.equal(await evaluate('!!document.querySelector(".fabric-cut-panel")'),false);
  await click('[data-val="lasso"]');
  await sleep(250);
  const lasso=await evaluate(`(()=>{const b=document.querySelector('.upper-canvas').getBoundingClientRect();
    return [[.01,.01],[.99,.01],[.99,.65],[.01,.65]].map(([x,y])=>({x:b.x+x*b.width,y:b.y+y*b.height}))})()`);
  await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...lasso[0]});
  for(const point of [...lasso.slice(1),lasso[0]])await command('Input.dispatchMouseEvent',{
    type:'mouseMoved',button:'left',buttons:1,...point});
  await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,...lasso[0]});
  await click('[aria-label="组合所选对象"]:enabled','[aria-label="解开组合"]');
  await click('[aria-label="解开组合"]','[aria-label="组合所选对象"]:enabled');
  assert.deepEqual(browser.errors,[]);
}finally{await browser.close();}
