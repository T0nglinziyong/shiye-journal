import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {browserHarness} from './browser-harness.mjs';

const output='/tmp/shiye-tape-gallery';await mkdir(output,{recursive:true});
const b=await browserHarness('shiye-tape-gallery',process.env.SHIYE_TEST_URL||'http://127.0.0.1:5175');
try{
  await b.wait('.series-grid');
  await b.evaluate(`(async()=>{const request=indexedDB.open('shiye-pwa-full-v1');
    const db=await new Promise(resolve=>request.onsuccess=()=>resolve(request.result));
    const now=new Date().toISOString();await new Promise(resolve=>{
      const tx=db.transaction('assets','readwrite');
      tx.objectStore('assets').put({id:'gallery-tape',title:'图案胶带',kind:'tape',role:'decoration',
        staticPath:'/samples/demo-repeat-tape.png',physicalWidthMM:120,physicalHeightMM:16,
        tapeAxis:'x',tapeRepeatMode:'repeatablePattern',tapeRepeatStartMM:0,tapeRepeatEndMM:20,
        reviewStatus:'ready',usageStatus:'unused',createdAt:now,updatedAt:now});
      tx.objectStore('assets').put({id:'gallery-paper',title:'普通纸张',kind:'paper',role:'background',
        staticPath:'/samples/demo-repeat-tape.png',physicalWidthMM:120,physicalHeightMM:16,
        reviewStatus:'ready',usageStatus:'unused',createdAt:now,updatedAt:now});
      tx.oncomplete=resolve;});db.close();})()`);
  await b.command('Page.reload');await b.wait('.series-grid');
  await b.evaluate(`[...document.querySelectorAll('.swift-tabs button')].find(button=>button.textContent.trim()==='胶带').click()`);
  await b.wait('.tape-library-grid');
  const result=await b.evaluate(`({heading:document.querySelector('.tape-gallery-heading h2')?.textContent,
    tape:!!document.querySelector('[data-id="gallery-tape"]'),paper:!!document.querySelector('[data-id="gallery-paper"]')})`);
  assert.deepEqual(result,{heading:'胶带素材',tape:true,paper:false});
  for(const [width,height] of [[1440,900],[390,844]]){
    await b.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<700});
    const shot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    await writeFile(`${output}/${width}x${height}.png`,Buffer.from(shot.data,'base64'));
  }
  console.log('Tape gallery browser verification passed:',output);
}finally{await b.close();}
