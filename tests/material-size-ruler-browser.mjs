import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {browserHarness} from './browser-harness.mjs';

const output='/tmp/shiye-size-ruler';await mkdir(output,{recursive:true});
const b=await browserHarness('shiye-size-ruler',process.env.SHIYE_TEST_URL||'http://127.0.0.1:5175');
try{
  await b.wait('.series-grid');
  await b.evaluate(`(async()=>{const request=indexedDB.open('shiye-pwa-full-v1');
    const db=await new Promise(resolve=>request.onsuccess=()=>resolve(request.result));
    const canvas=document.createElement('canvas');canvas.width=240;canvas.height=120;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#b4c29f';ctx.fillRect(0,0,240,120);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    const at=new Date().toISOString();await new Promise(resolve=>{const tx=db.transaction(['assets','blobs'],'readwrite');
      tx.objectStore('blobs').put({id:'size-ruler-blob',data:blob});
      tx.objectStore('assets').put({id:'size-ruler-asset',title:'尺寸验收素材',blobId:'size-ruler-blob',
        kind:'paper',role:'background',reviewStatus:'ready',usageStatus:'unused',tags:[],
        physicalWidthMM:null,physicalHeightMM:null,createdAt:at,updatedAt:at});tx.oncomplete=resolve;});db.close();})()`);
  await b.command('Page.reload');await b.wait('.series-grid');
  await b.click('.swift-tabs button:nth-child(2)','.asset-grid');
  await b.click('[data-act="detail"][data-id="size-ruler-asset"]','.detail-columns');
  await b.click('[data-act="detail-edit"]','#asset-title');
  await b.click('.asset-editor-tabs button:nth-child(2)');
  await b.wait('.material-size-ruler');
  await b.evaluate(`(()=>{const slider=document.querySelector('.material-size-ruler input[type=range]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(slider,'120');
    slider.dispatchEvent(new Event('input',{bubbles:true}));
    slider.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  const fields=await b.evaluate(`({width:document.querySelector('#asset-width').value,
    height:document.querySelector('#asset-height').value,
    overflow:document.documentElement.scrollWidth-innerWidth})`);
  assert.equal(fields.width,'120');assert.equal(fields.height,'60');assert.ok(fields.overflow<=1);
  for(const [width,height] of [[1440,900],[390,844]]){
    await b.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<700});
    const shot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    await writeFile(`${output}/${width}x${height}.png`,Buffer.from(shot.data,'base64'));
  }
  console.log('Material size ruler browser verification passed:',output);
}finally{await b.close();}
