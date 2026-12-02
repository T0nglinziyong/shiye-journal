// Run after `npm run build:ui` with Vite preview serving dist.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {browserHarness} from './browser-harness.mjs';

const fixture=await build({entryPoints:['tests/fixtures/ui-cloudbase-harness.mjs'],bundle:true,
  platform:'browser',format:'iife',globalName:'ShiyeUiFixture',write:false});
const injection=fixture.outputFiles[0].text+'\nShiyeUiFixture.installUiCloudBase(window);';
const browser=await browserHarness('shiye-whole-photo-fallback',
  process.env.SHIYE_TEST_URL||'http://127.0.0.1:5173/',
  async({command})=>command('Page.addScriptToEvaluateOnNewDocument',{source:injection}));
const {evaluate,click,wait,sleep,command}=browser;
try{
  await wait('.series-grid');
  await evaluate(`localStorage.setItem('shiye-ui-preferences-v1',JSON.stringify({
    recognitionDefaultsVersion:4,recognition:'fastsam-sam2-small',paperSize:'a4',
    orientation:'landscape',wholePaper:false,samPointsPerSide:24,samCropNLayers:1}))`);
  await command('Page.reload');await wait('.series-grid');
  await click('.swift-tabs button:nth-child(2)','.asset-grid');
  await click('[data-act="import"]','.import-nav');
  await evaluate(`(async()=>{
    const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=800;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#f9f8f1';ctx.fillRect(0,0,1200,800);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    const files=new DataTransfer();files.items.add(new File([blob],'no-paper.png',{type:'image/png'}));
    const input=document.querySelector('#file-input');input.files=files.files;
    input.dispatchEvent(new Event('change'));
  })()`);
  await wait('.paper-handle',30000);
  for(let attempt=0;attempt<300;attempt++){
    if(await evaluate(`document.querySelector('.import-inspect')?.getAttribute('aria-busy')==='false'`))break;
    await sleep(100);
  }
  assert.equal(await evaluate('window.__SHIYE_UI_CLOUD__.state.jobRequests.length'),0,
    'without a paper or fallback choice, no compute task should be submitted');
  const geometry=await evaluate(`(()=>{
    const overlay=document.querySelector('.paper-corner-overlay').getBoundingClientRect();
    const handle=document.querySelector('.paper-handle').getBoundingClientRect();
    return {left:overlay.left,top:overlay.top,x:handle.left+handle.width/2,y:handle.top+handle.height/2};
  })()`);
  await command('Input.dispatchMouseEvent',{type:'mousePressed',x:geometry.x,y:geometry.y,button:'left',clickCount:1});
  await command('Input.dispatchMouseEvent',{type:'mouseMoved',x:geometry.left-8,y:geometry.top-8,button:'left',buttons:1});
  await command('Input.dispatchMouseEvent',{type:'mouseReleased',x:geometry.left-8,y:geometry.top-8,button:'left',clickCount:1});
  assert.deepEqual(await evaluate(`(()=>{const handle=document.querySelector('.paper-handle');
    return [handle.style.left,handle.style.top];})()`),['0px','0px'],
    'a paper corner can reach the exact photo edge');
  await click('#whole-paper');
  for(let attempt=0;attempt<300;attempt++){
    if(await evaluate('window.__SHIYE_UI_CLOUD__.state.jobRequests.length'))break;
    await sleep(100);
  }
  assert.equal(await evaluate('window.__SHIYE_UI_CLOUD__.state.jobRequests.length'),1,
    'checking whole photo resumes and submits recognition');
  assert.deepEqual(browser.errors,[]);
}finally{await browser.close();}
