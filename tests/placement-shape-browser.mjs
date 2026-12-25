import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const asset=(id,title,color)=>({id,blobId:id,title,kind:'paper',role:'background',reviewStatus:'ready',
  physicalWidthMM:35,physicalHeightMM:35,supply:{quantity:1},tags:[],
  staticPath:`data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="80" height="80"%3E%3Crect width="80" height="80" fill="%23${color}"/%3E%3C/svg%3E`});
const assets=[asset('lower-red','红色素材','ed3333'),asset('upper-blue','蓝色素材','3344ed')];
const browser=await browserHarness('shiye-placement-shape',
  process.env.SHIYE_TEST_URL||'http://127.0.0.1:5789',async({command})=>{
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
  await click('.fabric-selected-actions [aria-label="找搭配"]','select[aria-label=搭配依据]');
  await evaluate(`(()=>{const el=document.querySelector('select[aria-label=搭配依据]');
    el.value='replace';el.dispatchEvent(new Event('change',{bubbles:true}));window.confirm=()=>false;})()`);
  const pick='button[aria-label=替换为打底纸]';
  await wait(pick,2500);await click(pick);
  await wait(pick);
  await evaluate('window.confirm=()=>true');
  await wait(pick,2500);await click(pick);
  await sleep(350);
  assert.ok(await evaluate('document.body.textContent.includes("已替换为可编辑图形")'));
  await click('[data-act=undo]');
  await sleep(300);
  assert.ok((await blue()).n);
  assert.deepEqual(browser.errors,[]);
  console.log('Shape suggestion, cancel, apply and undo passed.');
}catch(e){console.log(await evaluate("document.body.innerText.slice(-340)"));throw e;}finally{await browser.close();}
