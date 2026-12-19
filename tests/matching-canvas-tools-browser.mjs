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
  assert.equal(await evaluate('document.querySelector(".match-stage-section h2").textContent'),'临时画布');
  await click('.match-shelf-tabs [role="tab"]:nth-child(2)');
  await click('[data-match-asset="lower-red"] [data-act="basket"]');
  await click('[data-match-asset="upper-blue"] [data-act="basket"]');
  await click('[data-act="match-canvas-enter"]','#canvas-page');
  await wait('.upper-canvas');
  await sleep(350);
  // Locate the blue material independently of automatic placement.
  const blue=()=>evaluate(`(()=>{const c=document.querySelector('#canvas-page .lower-canvas');
    const b=c.getBoundingClientRect(),p=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let n=0,x=0,y=0;
    for(let i=0;i<p.length;i+=4)if(p[i+2]>p[i+1]+100){
      n++;x+=i/4%c.width;y+=Math.floor(i/4/c.width);
    }
    return {n,x:b.x+b.width*x/n/c.width,y:b.y+b.height*y/n/c.height}})()`);
  const pos=await blue();
  assert.ok(pos.n,JSON.stringify(pos));
  const center={x:pos.x,y:pos.y};
  for(const type of ['mousePressed','mouseReleased'])await command('Input.dispatchMouseEvent',
    {type,...center,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});
  await wait('.fabric-selected-actions [aria-label="编辑对象"]');
  const scissors='.fabric-selected-actions [aria-label="剪切选中对象"]';
  assert.ok(await evaluate(`!!document.querySelector('.fabric-selected-actions [aria-label="找搭配"]')`));
  await evaluate('window.confirm=()=>{window.prompted=true;return false}');
  await click(scissors,'.fabric-cut-panel');
  await click('.fabric-cut-presets button:first-child','.fabric-cut-actions button.primary:enabled');
  await click('.fabric-cut-actions button.primary');
  await sleep(150);
  await click('.fabric-cut-panel .floating-scene-panel-actions button.primary');
  await sleep(500);
  assert.equal(await evaluate('!!document.querySelector(".fabric-cut-panel")'),false);
  const cut=await blue();
  assert.ok(cut.n>pos.n*.3&&cut.n<pos.n*.8,JSON.stringify({cut,pos}));
  await click('[data-act="back-works"]','.match-canvas-scene .lower-canvas');
  await sleep(420);
  await click('[data-act="match-canvas-enter"]','#canvas-page .upper-canvas');
  await sleep(420);
  assert.ok(Math.abs((await blue()).n-cut.n)<pos.n*.03,"cut area survives return without selection handles");
  for(const type of ['mousePressed','mouseReleased'])await command('Input.dispatchMouseEvent',
    {type,x:center.x,y:center.y-24,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});
  await click('[aria-label="复制对象"]');
  await sleep(350);
  assert.ok(await evaluate('!window.prompted'));
  assert.ok((await blue()).n>cut.n);
  await click('[data-act="undo"]');
  await sleep(250);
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
  await sleep(200);
  await click('.mobile-editor-more','.mobile-editor-more-menu');
  await click('.mobile-editor-more-menu>button:first-child','.matching-target-list');
  await click('.matching-target-list + button','#blank-create-confirm');
  await click('#blank-create-confirm','.editor-page-overview-trigger');
  await sleep(600);
  assert.ok(Math.abs((await blue()).n-cut.n)<pos.n*.03,'notebook keeps the same visible fragments');
  assert.deepEqual(browser.errors,[]);
}finally{await browser.close();}
