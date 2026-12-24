import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const b=await browserHarness('shiye-browser-scanner',process.env.SHIYE_TEST_URL||'http://127.0.0.1:4173',
  async({command})=>command('Page.addScriptToEvaluateOnNewDocument',
    {source:`(${installUiCloudBase.toString()})(window);`}));
try{
  await b.wait('.series-grid');
  await b.evaluate(`(()=>{window.__scannerWorkerStarts=[];
    window.Worker=new Proxy(window.Worker,{construct(target,args){
      window.__scannerWorkerStarts.push(String(args[0]));return Reflect.construct(target,args);
    }});
  })()`);
  await b.click('.main-nav-add','.shell-add-sheet');
  assert.ok((await b.evaluate('window.__scannerWorkerStarts')).some(url=>url.includes('opencv-worker-browser')),
    'Opening Add should start the vision worker before the camera page');
  await b.click('.shell-add-option','.import-nav');
  await b.command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await b.evaluate(`(()=>{const canvas=document.createElement('canvas');canvas.width=480;canvas.height=640;
    const context=canvas.getContext('2d');let frame=0;
    const paint=()=>{context.fillStyle='#454c47';context.fillRect(0,0,480,640);
      if(!window.__showPage)return;
      context.fillStyle='#f9f7e9';context.fillRect(72+(frame%2),80,340,480);
      context.strokeStyle='#252c24';context.lineWidth=5;context.strokeRect(72+(frame%2),80,340,480);frame++;};
    paint();window.__scannerFakeTimer=setInterval(paint,80);
    Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>{
      const stream=canvas.captureStream(12);window.__scannerFakeStream=stream;return stream;
    }}});
  })()`);
  await b.click('[data-val="camera"]','.browser-scanner');
  await b.wait('.browser-scanner video');
  await b.wait('.browser-scanner video:not([data-pending])');
  const started=Date.now();
  while(!(await b.evaluate('document.querySelector(".browser-scanner video").videoWidth'))){
    if(Date.now()-started>10000)throw Error('Fake camera did not produce a frame');
    await b.sleep(50);
  }
  assert.equal(await b.evaluate('document.querySelector(".browser-scanner").matches(":modal")'),true);
  assert.equal(await b.evaluate('getComputedStyle(document.body).position'),'fixed');
  await b.wait('.browser-scanner-full');
  await b.click('.browser-scanner-header-actions button:first-child');
  await b.sleep(1800);
  assert.ok(await b.evaluate(`(()=>{
    const mask=document.querySelector('.browser-scanner-full'),stage=mask?.parentElement;
    return mask&&mask.clientWidth===stage.clientWidth&&mask.clientHeight===stage.clientHeight&&
      getComputedStyle(mask).pointerEvents==='none'&&!document.querySelector('.browser-scanner-queue-peek');
  })()`));
  await b.click('.browser-scanner-header-actions button:first-child');
  await b.evaluate('window.__showPage=true');
  await b.wait('.browser-scanner-outline');
  assert.equal(await b.evaluate('document.querySelector(".browser-scanner-full")'),null);
  assert.equal(await b.evaluate('!!document.querySelector(".browser-scanner-outline")'),true);
  const shot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  await writeFile('/tmp/shiye-browser-scanner-mobile.png',Buffer.from(shot.data,'base64'));
  await b.command('Emulation.setDeviceMetricsOverride',{width:1024,height:768,deviceScaleFactor:1,mobile:false});
  const wide=await b.evaluate(`(()=>{const dialog=document.querySelector('.browser-scanner').getBoundingClientRect(),
    controls=[...document.querySelectorAll('.browser-scanner-controls button')].map(el=>el.getBoundingClientRect());
    return {dialog:{left:dialog.left,right:dialog.right,bottom:dialog.bottom},
      controls:controls.map(rect=>({left:rect.left,right:rect.right,bottom:rect.bottom}))};})()`);
  assert.ok(wide.controls.every(rect=>rect.left>=wide.dialog.left&&rect.right<=wide.dialog.right&&
    rect.bottom<=wide.dialog.bottom),JSON.stringify(wide));
  const wideShot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  await writeFile('/tmp/shiye-browser-scanner-desktop.png',Buffer.from(wideShot.data,'base64'));
  await b.command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await b.click('.browser-scanner-header-actions button:first-child');
  await b.wait('.browser-scanner-queue-peek img');
  await b.sleep(1500);
  assert.equal(await b.evaluate('document.querySelector(".browser-scanner-queue-peek span").textContent'),'1',
    'A stationary sheet must trigger one automatic shot, not repeated duplicates');
  await b.click('.browser-scanner-close');
  assert.equal(await b.evaluate('document.querySelector(".browser-scanner")'),null);
  await b.click('[data-val="camera"]','.browser-scanner');
  assert.equal(await b.evaluate('document.querySelectorAll(".browser-scanner-review>div").length'),0,
    'Reopening the scanner must start with a fresh session');
  assert.equal(await b.evaluate('document.querySelector(".browser-scanner-queue-peek")'),null);
  assert.equal(await b.evaluate('document.querySelector(".browser-scanner-header-actions").textContent.includes("相册")'),false);
  assert.equal(await b.evaluate('window.__SHIYE_UI_CLOUD__.state.jobRequests.length'),0);
  await b.evaluate(`(()=>{window.ImageCapture=class{
    async takePhoto(){await new Promise(resolve=>setTimeout(resolve,120));
      const canvas=document.createElement('canvas');canvas.width=480;canvas.height=640;
      const context=canvas.getContext('2d');context.fillStyle='#d33434';context.fillRect(0,0,480,640);
      return await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.9));}
  };})()`);
  await b.wait('.browser-scanner-shutter:not([disabled])');
  await b.click('.browser-scanner-shutter');
  const secondShotStarted=Date.now();
  while(await b.evaluate('document.querySelector(".browser-scanner-queue-peek span")?.textContent')!=='1'){
    if(Date.now()-secondShotStarted>10000)throw Error('Second camera shot was not saved');
    await b.sleep(50);
  }
  const shotPixel=await b.evaluate(`(async()=>{const image=document.querySelector('.browser-scanner-queue-peek img');
    await image.decode().catch(()=>{});if(!image.naturalWidth)return {error:'photo preview did not decode',src:image.src};
    const canvas=document.createElement('canvas');
    canvas.width=image.width;canvas.height=image.height;const context=canvas.getContext('2d');
    context.drawImage(image,0,0);const value=[...context.getImageData(image.width/2|0,image.height/2|0,1,1).data];
    return value;})()`);
  assert.ok(Array.isArray(shotPixel)&&shotPixel[1]>shotPixel[0]*.7,
    'A later mismatched still photo must not replace the shutter-time frame: '+JSON.stringify(shotPixel));
  await b.click('.browser-scanner-queue-peek','.browser-scanner-review');
  assert.equal(await b.evaluate('document.querySelectorAll(".browser-scanner-review-photo").length'),1);
  assert.equal(await b.evaluate('document.querySelectorAll(".browser-scanner-review-photo button").length'),1);
  assert.equal(await b.evaluate('document.querySelector(".browser-scanner-review-photo button").getAttribute("aria-label")'),'删除照片 1');
  const deletePlacement=await b.evaluate(`(()=>{const card=document.querySelector('.browser-scanner-review-photo').getBoundingClientRect(),
    button=document.querySelector('.browser-scanner-review-delete').getBoundingClientRect();
    return {top:button.top-card.top,right:card.right-button.right};})()`);
  assert.ok(deletePlacement.top<15&&deletePlacement.right<15,JSON.stringify(deletePlacement));
  await b.click('.browser-scanner-review-delete');
  assert.equal(await b.evaluate('document.querySelectorAll(".browser-scanner-review-photo").length'),0);
  await b.click('.browser-scanner-review>header button');
  await b.click('.browser-scanner-shutter');
  await b.wait('.browser-scanner-queue-peek img');
  await b.click('.browser-scanner-finish','.import-inspector');
  assert.equal(await b.evaluate('document.querySelectorAll(".queue-card").length'),1);
  assert.equal(await b.evaluate('document.querySelector(".browser-scanner")'),null);
  assert.equal(await b.evaluate('window.__scannerFakeStream.getVideoTracks()[0].readyState'),'ended');
  assert.deepEqual(b.errors,[]);
}finally{await b.close();}
