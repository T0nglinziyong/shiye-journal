import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';
import {browserHarness} from './browser-harness.mjs';

const asset={id:'manual-paper',blobId:'manual-paper',title:'米黄色星星纸片',kind:'paper',
  staticPath:'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="50" height="50"%3E%3Crect width="50" height="50" fill="%23eacb92"/%3E%3C/svg%3E',
  reviewStatus:'ready',physicalWidthMM:50,physicalHeightMM:50,tags:[],supply:{quantity:1}};
const assets=Array.from({length:18},(_,index)=>({...asset,id:`manual-paper-${index}`,
  blobId:`manual-paper-${index}`,title:`米黄色星星纸片 ${index+1}`}));
const browser=await browserHarness('shiye-matching-manual-ui',process.env.SHIYE_TEST_URL||'http://127.0.0.1:5175',
  async({command})=>{await command('Page.addScriptToEvaluateOnNewDocument',{
    source:`(${installUiCloudBase.toString()})(window,{assets:${JSON.stringify(assets)}});`});});
const {command,evaluate,wait,click,sleep,errors}=browser;
try{
  await wait('.series-grid');
  await click('[data-route="matching"]','.matching-page');
  assert.ok(await evaluate('!document.querySelector(".match-direction").getClientRects().length'));
  assert.ok(await evaluate('!document.querySelector(".match-previews").getClientRects().length'));
  assert.ok(await evaluate('!document.querySelector("[data-act=match-generate]")'));
  assert.ok(await evaluate('!["match-export-gpt","match-import-gpt"].some(action=>document.querySelector(`[data-act=${action}]`))'));
  assert.ok(await evaluate('!document.querySelector("[data-act=create-from-basket]").disabled'));
  await click('.match-rec [data-act="basket"]','.match-stage-item');
  assert.equal(await evaluate('document.querySelector("[data-act=create-from-basket]").textContent.trim()'),'进入手帐本创作');
  assert.ok(await evaluate('!document.querySelector("[data-act=create-from-basket]").disabled'));
  assert.ok(await evaluate('!document.querySelector(".match-stage-count")'));
  await click('.match-stage-item','.match-stage-selection');
  assert.ok(await evaluate('Math.abs(document.querySelector(".match-stage-selection strong").getBoundingClientRect().top-document.querySelector(".match-stage-selection small").getBoundingClientRect().top)<8'));
  await click('.match-shelf-tabs [role="tab"]:nth-child(2)');
  for(const [width,height] of [[390,844],[1024,768],[1440,900]]){
    await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<700});
    await sleep(120);
    const geometry=await evaluate('(()=>{const left=document.querySelector(".match-stage-section").getBoundingClientRect(),right=document.querySelector(".match-recommendations").getBoundingClientRect(),board=document.querySelector(".match-stage-board").getBoundingClientRect(),page=document.querySelector(".match-stage-paper").getBoundingClientRect();return {left:{x:left.x,right:left.right,width:left.width},right:{x:right.x,width:right.width},board:{x:board.x,right:board.right,y:board.y,bottom:board.bottom},page:{x:page.x,right:page.right,y:page.y,bottom:page.bottom,height:page.height},overflow:document.documentElement.scrollWidth-innerWidth}})()');
    assert.ok(geometry.overflow<=1,JSON.stringify(geometry));
    assert.ok(geometry.page.x>=geometry.board.x-1&&geometry.page.right<=geometry.board.right+1,JSON.stringify(geometry));
    assert.ok(geometry.page.y>=geometry.board.y-1&&geometry.page.bottom<=geometry.board.bottom+1,JSON.stringify(geometry));
    assert.ok(await evaluate(`(()=>{const cover=document.querySelector(".match-rec>img,.match-rec>.tape-flat-preview");const rect=cover.getBoundingClientRect();return Math.abs(rect.width/rect.height-${width<700?1.15:1.22})<.04&&getComputedStyle(cover).objectFit==="contain"})()`));
    if(width===390)assert.ok(await evaluate('document.querySelector(".match-stage-selection small").getBoundingClientRect().top>document.querySelector(".match-stage-selection strong").getBoundingClientRect().top+8'));
    if(width===1440){
      assert.ok(geometry.left.width>geometry.right.width*1.6,JSON.stringify(geometry));
      assert.ok(geometry.page.height>440,JSON.stringify(geometry));
      const before=await evaluate('(()=>{const shelf=document.querySelector(".match-rec-grid");return {top:shelf.scrollTop,height:shelf.clientHeight,full:shelf.scrollHeight,page:scrollY,rect:shelf.getBoundingClientRect().toJSON()}})()');
      assert.ok(before.full>before.height,JSON.stringify(before));
      await command('Input.dispatchMouseEvent',{type:'mouseWheel',x:before.rect.x+before.rect.width/2,y:before.rect.y+Math.min(80,before.rect.height/2),deltaX:0,deltaY:250});
      await sleep(150);
      const after=await evaluate('({shelf:document.querySelector(".match-rec-grid").scrollTop,page:scrollY})');
      assert.ok(after.shelf>before.top&&after.page===before.page,JSON.stringify({before,after}));
      const png=await command('Page.captureScreenshot',{format:'png'});
      await writeFile('/tmp/shiye-matching-manual-ui.png',Buffer.from(png.data,'base64'));
    }
  }
  await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await evaluate('document.querySelector(".match-stage-item").scrollIntoView({block:"center"})');
  const originalSize=await evaluate('document.querySelector(".match-stage-selection small").textContent');
  const handle=await evaluate('(()=>{const rect=document.querySelector(".match-stage-transform").getBoundingClientRect();return {x:rect.x+rect.width/2,y:rect.y+rect.height/2}})()');
  await command('Input.dispatchMouseEvent',{type:'mousePressed',x:handle.x,y:handle.y,button:'left',clickCount:1});
  await command('Input.dispatchMouseEvent',{type:'mouseMoved',x:handle.x+24,y:handle.y+9,button:'left'});
  await command('Input.dispatchMouseEvent',{type:'mouseReleased',x:handle.x+24,y:handle.y+9,button:'left',clickCount:1});
  assert.notEqual(await evaluate('document.querySelector(".match-stage-selection small").textContent'),originalSize);
  assert.ok(await evaluate('!!document.querySelector(".match-stage-reset-size")'));
  assert.ok(await evaluate('document.documentElement.scrollWidth-innerWidth<=1'));
  assert.ok(await evaluate('Math.abs(parseFloat(document.querySelector(".match-stage-item").style.transform.match(/rotate\\(([-.\\d]+)deg/)[1]))>1'));
  await click('.match-stage-reset-size');
  assert.equal(await evaluate('document.querySelector(".match-stage-selection small").textContent'),originalSize);
  assert.ok(await evaluate('!document.querySelector(".match-stage-reset-size")'));
  await click('[data-act="create-from-basket"]','[aria-label="将此页添加至手帐本"]');
  assert.ok(await evaluate('!!document.querySelector(".matching-target-list")'));
  assert.deepEqual(errors,[]);
  console.log('Matching manual creation and compact layout passed');
}finally{await browser.close();}
