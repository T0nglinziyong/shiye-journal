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
const scan=()=>evaluate(`(()=>{
  const canvas=document.querySelector('.match-canvas-scene .lower-canvas');
  if(!canvas)return null;
  const rect=canvas.getBoundingClientRect(),context=canvas.getContext('2d');
  const {data,width,height}=context.getImageData(0,0,canvas.width,canvas.height);
  let count=0,sumX=0,sumY=0,minX=width,minY=height,maxX=0,maxY=0;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=(y*width+x)*4;
    if(data[i]>120&&data[i]<155&&data[i+1]>150&&data[i+1]<185&&data[i+2]>130&&data[i+2]<175){count++;sumX+=x;sumY+=y;minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
  }
  return {count,x:rect.left+sumX/Math.max(count,1)*rect.width/width,
    y:rect.top+sumY/Math.max(count,1)*rect.height/height,
    right:rect.left+maxX*rect.width/width,bottom:rect.top+maxY*rect.height/height,
    width:rect.width,height:rect.height};
})()`);
try{
  await wait('.series-grid');
  await wait('#sync-indicator[data-status="synced"]');
  await click('[data-route="matching"]','.matching-page');
  await command('Emulation.setDeviceMetricsOverride',
    {width:390,height:844,deviceScaleFactor:3,mobile:true});
  await click('.match-rec [data-act="basket"]','.match-canvas-scene .upper-canvas');
  let before=null;
  for(let i=0;i<80;i++){before=await scan();if(before?.count>100)break;await sleep(50);}
  assert.ok(before?.count>100,`material must render in the shared Fabric canvas: ${JSON.stringify(before)}; errors=${browser.errors}`);
  const to={x:before.x+Math.min(80,before.width*.3),y:before.y};
  await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,x:before.x,y:before.y});
  await command('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:to.x,y:to.y});
  await sleep(80);
  const during=await scan();
  assert.ok(during.x>before.x+25,`visible material must move with the frame during drag: ${JSON.stringify({before,during})}`);
  await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,x:to.x,y:to.y});
  await sleep(100);
  const after=await scan();
  assert.ok(after.x>before.x+25,`Scene position must persist after drag: ${JSON.stringify({before,after})}`);
  assert.ok(await evaluate('!!document.querySelector(".match-stage-selection")'),
    'the Fabric selection must update matching-page object details');
  const originalSize=await evaluate('document.querySelector(".match-stage-size-line small").textContent');
  const corner={x:after.right,y:after.bottom};
  await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...corner});
  await command('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,
    x:corner.x+25,y:corner.y+20});
  await sleep(100);
  const liveSize=await evaluate('document.querySelector(".match-stage-size-line small")?.textContent');
  assert.notEqual(liveSize,originalSize,
    `matching page must show dimensions during Fabric scaling: ${JSON.stringify({originalSize,liveSize,after,corner})}`);
  await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,
    x:corner.x+25,y:corner.y+20});
  await sleep(120);
  assert.ok(await evaluate('!!document.querySelector(".match-stage-reset-size")'),
    'a resized material must offer restoring its measured size');
  await click('.match-stage-reset-size');
  await sleep(120);
  assert.equal(await evaluate('document.querySelector(".match-stage-size-line small")?.textContent'),originalSize);
  assert.ok(await evaluate('!document.querySelector(".match-stage-reset-size")'));
  assert.equal(await evaluate('document.querySelectorAll(".match-canvas-scene .upper-canvas").length'),1,
    'the matching page must use one interactive Fabric surface');
  const standbyTarget=await evaluate(`(()=>{
    const paper=document.querySelector('.match-stage-paper').getBoundingClientRect();
    return {x:paper.left+paper.width*.75,y:paper.top+paper.height*.5};
  })()`);
  await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,x:after.x,y:after.y});
  await command('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,...standbyTarget});
  await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,...standbyTarget});
  await sleep(100);
  const standby=await scan();
  assert.ok(standby.x>standbyTarget.x-12,
    `material must remain visible in the dimmed standby half: ${JSON.stringify({standby,standbyTarget})}`);
  await click('[data-act="match-canvas-enter"]','#canvas-page');
  await click('[data-val="material"]','.swift-material-picker');
  await click('.swift-material-picker .swift-segments button:nth-child(2)',
    '[data-material-id="standby-test"]');
  await click('[data-act="back-works"]','.matching-page');
  await wait('.match-canvas-scene .upper-canvas');
  let returned=null;
  for(let i=0;i<80;i++){returned=await scan();if(returned?.count>100)break;await sleep(50);}
  assert.ok(Math.abs(returned.x-standby.x)<5,
    `canvas entry/exit preserves Scene position: ${JSON.stringify({standby,returned})}`);
  const normalized=await evaluate(`(()=>{const paper=document.querySelector('.match-stage-paper').getBoundingClientRect();
    const canvas=document.querySelector('.match-canvas-scene .lower-canvas').getBoundingClientRect();
    return {paperLeft:paper.left,paperWidth:paper.width,canvasWidth:canvas.width};})()`);
  const fraction=(returned.x-normalized.paperLeft)/normalized.paperWidth;
  for(const [width,height] of [[1024,768],[1440,900]]){
    await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    await sleep(150);
    const resized=await scan();
    const paper=await evaluate(`(()=>{const rect=document.querySelector('.match-stage-paper').getBoundingClientRect();
      return {left:rect.left,width:rect.width};})()`);
    assert.ok(resized.count>100&&Math.abs((resized.x-paper.left)/paper.width-fraction)<.025,
      `Scene pixels and Fabric hit surface must keep the same placement at ${width}px: ${JSON.stringify({resized,paper,fraction})}`);
  }
  assert.deepEqual(browser.errors,[]);
  console.log('Matching Scene uses Fabric and keeps visible material with selection through drag and canvas entry');
}finally{await browser.close();}
