import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';

const base=process.env.SHIYE_TEST_URL||'http://127.0.0.1:5173';
const browser=await browserHarness('shiye-postprocess',base+'/');
const {click,evaluate,wait,command}=browser;
try{
  await wait('.series-grid');
  await evaluate(`(async()=>{
    const {initialMaterialClassification}=await import('/src/material-classification.js');
    const db=await new Promise(resolve=>{const request=indexedDB.open('shiye-pwa-full-v1');
      request.onsuccess=()=>resolve(request.result)});
    const seal=document.createElement('canvas');seal.width=120;seal.height=100;
    const context=seal.getContext('2d');context.fillStyle='#e2c79e';context.fillRect(0,0,120,100);
    context.fillStyle='#303020';context.font='bold 48px sans-serif';context.fillText('印',65,85);
    const blob=await new Promise(resolve=>seal.toBlob(resolve,'image/png'));
    const tape=await (await fetch('/samples/demo-repeat-tape.png')).blob();
    await new Promise((resolve,reject)=>{const tx=db.transaction(['assets','blobs'],'readwrite');
      tx.objectStore('assets').put({id:'postprocess-seal',blobId:'postprocess-seal',
        title:'印章处理测试',...initialMaterialClassification({kind:'seal'}),
        physicalWidthMM:30,physicalHeightMM:25,createdAt:new Date().toISOString()});
      tx.objectStore('assets').put({id:'postprocess-tape',blobId:'postprocess-tape',
        title:'胶带处理测试',...initialMaterialClassification({kind:'tape'}),
        physicalWidthMM:120,physicalHeightMM:16,tapeAxis:'x',
        createdAt:new Date().toISOString()});
      tx.objectStore('blobs').put({id:'postprocess-seal',data:blob});
      tx.objectStore('blobs').put({id:'postprocess-tape',data:tape});
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
    });db.close();
  })()`);
  await command('Page.reload');await wait('.series-grid');
  await click('[data-route="library"]','.swift-tabs');
  await click('.swift-tabs button:nth-child(2)','.asset-grid');
  await click('[data-id="postprocess-seal"][data-act="detail"]','.detail-page');
  await click('[data-act="detail-process"]','.material-postprocess');
  assert.equal(await evaluate('document.querySelector(".postprocess-tabs [aria-selected=true]").textContent'),'印章图案');
  assert.ok(await evaluate(`(()=>{const button=document.querySelector('[data-act=detail-process]');
    return !!button.closest('.detail-small')||parseFloat(getComputedStyle(button).marginTop)>=12;})()`));
  await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  assert.ok(await evaluate(`(()=>{const panel=document.querySelector('.material-postprocess').getBoundingClientRect();
    return panel.left>=0&&panel.right<=innerWidth+1&&Math.abs(panel.width-370)<1&&
      document.documentElement.scrollWidth<=innerWidth+1;})()`));
  await command('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
  await wait('.postprocess-image img');
  await evaluate(`new Promise(resolve=>setTimeout(resolve,400))`);
  assert.ok(await evaluate('document.querySelector(".postprocess-image img").naturalWidth>0'));
  assert.ok(await evaluate(`(()=>{const image=document.querySelector('.postprocess-image img');
    return image.naturalWidth<120&&image.naturalHeight<100;})()`),
    'Preview should crop excess transparent space around an off-center imprint');
  await click('.postprocess-actions .primary');
  await wait('.detail-page');
  assert.equal(await evaluate('document.querySelector(".postprocess-error")?.textContent||""'),'');
  const seal=await evaluate(`(async()=>{const db=await new Promise(resolve=>{const request=indexedDB.open('shiye-pwa-full-v1');request.onsuccess=()=>resolve(request.result)});
    const asset=await new Promise(resolve=>{const tx=db.transaction('assets');const r=tx.objectStore('assets').get('postprocess-seal');r.onsuccess=()=>resolve(r.result)});
    const blob=await new Promise(resolve=>{const tx=db.transaction('blobs');const r=tx.objectStore('blobs').get(asset.imprintProcessing?.blobId);r.onsuccess=()=>resolve(r.result)});
    db.close();return {confirmed:asset.imprintProcessing?.confirmed,blob:blob?.data?.size||0,
      bounds:asset.imprintProcessing?.contentBounds,
      blobId:asset.imprintProcessing?.blobId,source:asset.blobId};})()`);
  assert.ok(seal.confirmed&&seal.blob>100,JSON.stringify(seal));
  assert.ok(seal.bounds?.left>.3&&seal.bounds?.top>.2,JSON.stringify(seal));
  assert.equal(seal.source,'postprocess-seal');
  await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await click('[data-act="detail-edit"]','.material-editor-dialog');
  assert.ok(await evaluate(`Math.abs(document.querySelector('.material-editor-dialog').getBoundingClientRect().width-370)<1`));
  await click('#asset-dialog-close');
  await command('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
  await click('[data-act="detail-back"]');
  await click('[data-id="postprocess-tape"][data-act="detail"]','.detail-page');
  await click('[data-act="detail-process"]','.material-postprocess');
  assert.equal(await evaluate('document.querySelector(".postprocess-tabs [aria-selected=true]").textContent'),'平铺胶带');
  await click('.postprocess-actions .primary');
  await wait('.detail-page');
  assert.equal(await evaluate('document.querySelector(".postprocess-error")?.textContent||""'),'');
  const tape=await evaluate(`(async()=>{const db=await new Promise(resolve=>{const request=indexedDB.open('shiye-pwa-full-v1');request.onsuccess=()=>resolve(request.result)});
    const asset=await new Promise(resolve=>{const tx=db.transaction('assets');const r=tx.objectStore('assets').get('postprocess-tape');r.onsuccess=()=>resolve(r.result)});
    db.close();return {mode:asset.tapeRepeatMode,confirmed:asset.tapeProcessing?.confirmed,source:asset.blobId};})()`);
  assert.ok(tape.confirmed,JSON.stringify(tape));
  assert.equal(tape.mode,'singleStrip');
  assert.equal(tape.source,'postprocess-tape');
  await click('[data-route="works"]','.works-grid');
  await click('#work-create','#blank-create-confirm');
  await click('#blank-create-confirm','#canvas-page');
  await click('[data-val="material"]','.swift-material-picker');
  await click('[data-imprint-id="postprocess-seal"]');
  await click('[data-act="back-works"]','.works-grid');
  const placement=await evaluate(`(async()=>{const db=await new Promise(resolve=>{const request=indexedDB.open('shiye-pwa-full-v1');request.onsuccess=()=>resolve(request.result)});
    const works=await new Promise(resolve=>{const tx=db.transaction('projects');const r=tx.objectStore('projects').getAll();r.onsuccess=()=>resolve(r.result)});
    db.close();const nodes=works.flatMap(work=>work.drafts||[]).flatMap(draft=>draft.layers||[]);
    return nodes.filter(node=>node.imprintPlacement).map(node=>({assetID:node.assetID,
      sourceBlobId:node.sourceBlobId,kind:node.type}));})()`);
  assert.equal(placement.length,1,JSON.stringify(placement));
  assert.equal(placement[0].assetID,'postprocess-seal');
  assert.equal(placement[0].sourceBlobId,seal.blobId);
  assert.ok(await evaluate(`(async()=>{const {validateScenePhysical}=await import('/src/creative.js');
    const {attachSceneV2}=await import('/src/scene-model.js');
    const db=await new Promise(resolve=>{const request=indexedDB.open('shiye-pwa-full-v1');request.onsuccess=()=>resolve(request.result)});
    const read=store=>new Promise(resolve=>{const tx=db.transaction(store);const r=tx.objectStore(store).getAll();r.onsuccess=()=>resolve(r.result)});
    const [works,assets]=await Promise.all([read('projects'),read('assets')]);db.close();
    const draft=works.flatMap(work=>work.drafts||[]).find(row=>(row.layers||[]).some(item=>item.imprintPlacement));
    if(!draft)return false;
    attachSceneV2(draft);
    const first=draft.items.find(item=>item.imprintPlacement);
    const duplicate={...structuredClone(first),id:'second-imprint-test',materialUnitIndex:first.materialUnitIndex+1};
    const trial=attachSceneV2(structuredClone(draft));trial.items.push(duplicate);
    return validateScenePhysical(trial,assets);})()`));
  assert.equal(browser.errors.length,0,browser.errors.join('\n'));
  console.log('Material postprocess browser: seal derivative and tape settings saved');
}finally{await browser.close();}
