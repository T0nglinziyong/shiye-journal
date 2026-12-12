import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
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
    const offset=document.createElement('canvas');offset.width=120;offset.height=100;
    offset.getContext('2d').fillStyle='#bd6158';
    offset.getContext('2d').fillRect(82,28,28,42);
    const offsetBlob=await new Promise(resolve=>offset.toBlob(resolve,'image/png'));
    const tape=await (await fetch('/samples/demo-repeat-tape.png')).blob();
    const tapeImage=await createImageBitmap(tape);
    const vertical=document.createElement('canvas');vertical.width=tapeImage.height;vertical.height=tapeImage.width;
    const verticalContext=vertical.getContext('2d');verticalContext.translate(vertical.width,0);
    verticalContext.rotate(Math.PI/2);verticalContext.drawImage(tapeImage,0,0);
    const verticalTape=await new Promise(resolve=>vertical.toBlob(resolve,'image/png'));
    await new Promise((resolve,reject)=>{const tx=db.transaction(['assets','blobs'],'readwrite');
      tx.objectStore('assets').put({id:'postprocess-seal',blobId:'postprocess-seal',
        title:'印章处理测试',...initialMaterialClassification({kind:'seal'}),
        physicalWidthMM:30,physicalHeightMM:25,createdAt:new Date().toISOString()});
      tx.objectStore('assets').put({id:'postprocess-tape',blobId:'postprocess-tape',
        title:'胶带处理测试',...initialMaterialClassification({kind:'tape'}),
        physicalWidthMM:120,physicalHeightMM:16,tapeAxis:'x',
        createdAt:new Date().toISOString()});
      tx.objectStore('assets').put({id:'postprocess-offset',blobId:'postprocess-offset',
        title:'偏心抠图测试',...initialMaterialClassification({kind:'sticker'}),
        physicalWidthMM:20,physicalHeightMM:30,createdAt:new Date().toISOString()});
      tx.objectStore('assets').put({id:'postprocess-vertical-tape',blobId:'postprocess-vertical-tape',
        title:'竖向胶带测试',...initialMaterialClassification({kind:'tape'}),
        physicalWidthMM:16,physicalHeightMM:120,tapeAxis:'y',createdAt:new Date().toISOString()});
      tx.objectStore('blobs').put({id:'postprocess-seal',data:blob});
      tx.objectStore('blobs').put({id:'postprocess-tape',data:tape});
      tx.objectStore('blobs').put({id:'postprocess-offset',data:offsetBlob});
      tx.objectStore('blobs').put({id:'postprocess-vertical-tape',data:verticalTape});
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
    });db.close();
  })()`);
  await command('Page.reload');await wait('.series-grid');
  await click('[data-route="library"]','.swift-tabs');
  await click('.swift-tabs button:nth-child(2)','.asset-grid');
  assert.ok(await evaluate(`(async()=>{for(let i=0;i<30;i++){
    const canvas=document.querySelector('[data-id="postprocess-offset"] .centered-material-preview');
    if(canvas?.width>1&&getComputedStyle(canvas).visibility!=='hidden')
      return canvas.width<50&&canvas.height<65;
    await new Promise(resolve=>setTimeout(resolve,50));}return false;})()`),
  'The library cover should center the same visible pixels as the detail page');
  await click('[data-id="postprocess-seal"][data-act="detail"]','.detail-page');
  assert.ok(await evaluate('document.querySelector(".detail-cover-picker")?.textContent.includes("原章")'));
  await click('.detail-cover-pager button[aria-label="印迹"]');
  assert.ok(await evaluate(`(async()=>{for(let i=0;i<30;i++){
    const canvas=document.querySelector('.detail-picture .centered-material-preview');
    if(canvas?.width>1&&getComputedStyle(canvas).visibility!=='hidden')return true;
    await new Promise(resolve=>setTimeout(resolve,50));}return false;})()`),
  'An unedited stamp should offer an automatically extracted imprint');
  await click('.detail-cover-pager button[aria-label="原章"]');
  await click('[data-act="detail-process"]','.material-postprocess-v4');
  assert.equal(await evaluate('document.querySelector(".mp-head button")?.textContent'),'取消');
  assert.ok(await evaluate(`(()=>{const button=document.querySelector('.mp-head .material-dialog-cancel'),style=getComputedStyle(button);
    return button.textContent==='取消'&&style.backgroundColor==='rgba(0, 0, 0, 0)'&&style.borderTopWidth==='0px';})()`));
  assert.ok(await evaluate(`(()=>{const button=document.querySelector('.mp-head .material-dialog-cancel');
    button.focus();return !button.querySelector('svg')&&getComputedStyle(button).outlineStyle==='none'&&
      document.querySelector('.mp-head .material-dialog-apply')?.textContent==='应用'&&
      document.querySelector('.mp-foot .mp-prev')?.textContent==='重置'&&
      document.querySelector('.mp-foot .mp-primary')?.textContent.includes('下一步');})()`),
  'Processing shares the editor header actions while step navigation stays below');
  assert.equal(await evaluate('document.querySelector(".mp-steps [aria-pressed=true]").textContent'),'1提取图案');
  assert.ok(await evaluate(`(()=>{const button=document.querySelector('[data-act=detail-process]');
    return !!button.closest('.detail-small')||parseFloat(getComputedStyle(button).marginTop)>=12;})()`));
  let mobileProcessingSize,processingActions;
  for(const [width,height] of [[320,568],[390,844],[1024,600]]){
    await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<760});
    await evaluate('new Promise(resolve=>setTimeout(resolve,80))');
    const layout=await evaluate(`(()=>{const panel=document.querySelector('.mp-panel'),r=panel.getBoundingClientRect(),
      body=panel.querySelector('.mp-body'),foot=panel.querySelector('.mp-foot').getBoundingClientRect();
      return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,bodyWidth:body.clientWidth,
        bodyScroll:body.scrollWidth,bodyHeight:body.clientHeight,contentHeight:body.scrollHeight,
        footerBottom:foot.bottom,viewportWidth:innerWidth,viewportHeight:innerHeight,
        documentWidth:document.documentElement.scrollWidth};})()`);
    if(width===390){
      mobileProcessingSize={width:layout.right-layout.left,height:layout.bottom-layout.top};
      processingActions=await evaluate(`(()=>{const head=document.querySelector('.mp-head');
        const cancel=head.querySelector('.material-dialog-cancel'),apply=head.querySelector('.material-dialog-apply');
        const action=button=>{const style=getComputedStyle(button);return {
          color:style.color,background:style.backgroundColor,border:style.borderTopWidth,
          radius:style.borderTopLeftRadius,height:button.getBoundingClientRect().height};};
        return {cancel:action(cancel),apply:action(apply)};})()`);
    }
    assert.ok(layout.left>=-1&&layout.right<=layout.viewportWidth+1&&layout.top>=-1&&
      layout.bottom<=layout.viewportHeight+1&&layout.footerBottom<=layout.viewportHeight+1&&
      layout.bodyScroll<=layout.bodyWidth+1&&layout.documentWidth<=layout.viewportWidth+1,
    JSON.stringify(layout));
    if(layout.contentHeight>layout.bodyHeight+1){
      assert.ok(await evaluate(`(()=>{const body=document.querySelector('.mp-body');body.scrollTop=body.scrollHeight;
        return body.scrollTop>0;})()`),'Material processing content must scroll within the dialog');
    }
  }
  await command('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
  await wait('.mp-mini canvas');
  await evaluate(`new Promise(resolve=>setTimeout(resolve,400))`);
  const stampGesture=await evaluate(`(()=>{const stage=document.querySelector('.mp-stage').getBoundingClientRect();
    const source=document.querySelector('.mp-source').getBoundingClientRect();
    return {x:stage.left+stage.width/2,y:stage.top+stage.height/2,
      sourceX:source.left+source.width/2,sourceY:source.top+source.height/2};})()`);
  await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[
    {x:stampGesture.x-30,y:stampGesture.y,id:11},{x:stampGesture.x+30,y:stampGesture.y,id:12}]});
  await command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[
    {x:stampGesture.x-60,y:stampGesture.y,id:11},{x:stampGesture.x+60,y:stampGesture.y,id:12}]});
  await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  const stampAfter=await evaluate(`(()=>{const source=document.querySelector('.mp-source').getBoundingClientRect();
    return {x:source.left+source.width/2,y:source.top+source.height/2};})()`);
  assert.ok(Math.abs(stampAfter.x-stampGesture.sourceX)<2&&Math.abs(stampAfter.y-stampGesture.sourceY)<2,
    'Stamp pinch should keep the image centered under the stationary gesture');
  assert.ok(await evaluate('Number.parseInt(document.querySelector(".mp-zoom button")?.textContent)>100'));
  await click('.mp-zoom button');
  assert.ok(await evaluate('document.querySelector(".mp-mini canvas").width>0'));
  assert.ok(await evaluate(`(()=>{const image=document.querySelector('.mp-mini canvas');
    return image.width<120&&image.height<100;})()`),
    'Preview should crop excess transparent space around an off-center imprint');
  await click('.mp-primary');
  await wait('.mp-steps button:nth-child(2)[aria-pressed=true]');
  assert.equal(await evaluate('document.querySelector(".mp-colors [aria-pressed=true]")?.getAttribute("aria-label")'),'印泥 #ad493a');
  assert.equal(await evaluate('!!document.querySelector(".mp-seg")'),false);
  await click('.material-dialog-apply');
  await evaluate(`new Promise((resolve,reject)=>{const start=performance.now(),poll=()=>{
    if(!document.querySelector('.material-postprocess-v4'))resolve();
    else if(performance.now()-start>5000)reject(Error(document.querySelector('.mp-error')?.textContent||'保存未结束'));
    else setTimeout(poll,30);};poll();})`);
  assert.equal(await evaluate('document.querySelector(".mp-error")?.textContent||""'),'');
  assert.equal(await evaluate('!!document.querySelector(".material-postprocess-v4")'),false);
  const seal=await evaluate(`(async()=>{const db=await new Promise(resolve=>{const request=indexedDB.open('shiye-pwa-full-v1');request.onsuccess=()=>resolve(request.result)});
    const asset=await new Promise(resolve=>{const tx=db.transaction('assets');const r=tx.objectStore('assets').get('postprocess-seal');r.onsuccess=()=>resolve(r.result)});
    const blob=await new Promise(resolve=>{const tx=db.transaction('blobs');const r=tx.objectStore('blobs').get(asset.imprintProcessing?.blobId);r.onsuccess=()=>resolve(r.result)});
    db.close();return {confirmed:asset.imprintProcessing?.confirmed,blob:blob?.data?.size||0,
      bounds:asset.imprintProcessing?.contentBounds,
      blobId:asset.imprintProcessing?.blobId,source:asset.blobId};})()`);
  assert.ok(seal.confirmed&&seal.blob>100,JSON.stringify(seal));
  assert.ok(seal.bounds?.left>.3&&seal.bounds?.top>.2,JSON.stringify(seal));
  assert.equal(seal.source,'postprocess-seal');
  assert.ok(await evaluate('document.querySelector(".detail-cover-picker")?.textContent.includes("原章")'));
  assert.equal(await evaluate('getComputedStyle(document.body).overflow'),'visible');
  await click('.detail-cover-picker','.detail-cover-menu');
  await click('.detail-cover-option:nth-of-type(2)');
  await click('.detail-cover-pin');
  assert.equal(await evaluate(`(async()=>{const request=indexedDB.open('shiye-pwa-full-v1');
    const db=await new Promise(resolve=>request.onsuccess=()=>resolve(request.result));
    const row=await new Promise(resolve=>{const r=db.transaction('assets').objectStore('assets').get('postprocess-seal');r.onsuccess=()=>resolve(r.result)});
    db.close();return row.coverView;})()`),'imprint');
  await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  const coverShot=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  await writeFile('/tmp/shiye-detail-cover-v4.png',Buffer.from(coverShot.data,'base64'));
  await click('[data-act="detail-edit"]','.material-editor-dialog');
  const editorActions=await evaluate(`(()=>{const head=document.querySelector('.asset-edit-head');
    const action=button=>{const style=getComputedStyle(button);return {
      color:style.color,background:style.backgroundColor,border:style.borderTopWidth,
      radius:style.borderTopLeftRadius,height:button.getBoundingClientRect().height};};
    return {cancel:action(head.querySelector('.material-dialog-cancel')),
      apply:action(head.querySelector('.material-dialog-apply'))};})()`);
  assert.deepEqual(processingActions,editorActions,'Processing and editor actions should match visually');
  assert.ok(await evaluate(`(()=>{const button=document.querySelector('#asset-dialog-close'),style=getComputedStyle(button);
    return button.textContent==='取消'&&!button.querySelector('svg')&&style.backgroundColor==='rgba(0, 0, 0, 0)'&&style.borderTopWidth==='0px';})()`));
  assert.ok(await evaluate(`Math.abs(document.querySelector('.material-editor-dialog').getBoundingClientRect().width-370)<1`));
  const editorSize=await evaluate(`(()=>{const r=document.querySelector('.material-editor-dialog').getBoundingClientRect();
    return {width:r.width,height:r.height};})()`);
  assert.ok(Math.abs(editorSize.width-mobileProcessingSize.width)<1&&
    Math.abs(editorSize.height-mobileProcessingSize.height)<1,
  'Material editor and processing dialog share one size');
  await click('#asset-dialog-close');
  await click('[data-act="detail-similar"]','.similar-assets-dialog');
  assert.ok(await evaluate(`(()=>{const button=document.querySelector('.similar-assets-dialog .material-dialog-cancel'),style=getComputedStyle(button);
    return button.textContent==='取消'&&!button.querySelector('svg')&&style.backgroundColor==='rgba(0, 0, 0, 0)'&&style.borderTopWidth==='0px';})()`));
  const similarSize=await evaluate(`(()=>{const r=document.querySelector('.similar-assets-dialog').getBoundingClientRect();
    return {width:r.width,height:r.height};})()`);
  assert.ok(Math.abs(similarSize.width-editorSize.width)<1&&Math.abs(similarSize.height-editorSize.height)<1,
  'Similar materials dialog shares the same size');
  await click('.similar-assets-dialog .material-dialog-cancel');
  await command('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
  await click('[data-act="detail-back"]');
  await click('[data-id="postprocess-tape"][data-act="detail"]','.detail-page');
  assert.ok(await evaluate(`(async()=>{for(let i=0;i<30;i++){
    const rows=[...document.querySelectorAll('.detail-picture .tape-stack-preview canvas')];
    if(rows.length===3&&rows.every(row=>row.width>1&&row.toDataURL()===rows[0].toDataURL()))return true;
    await new Promise(resolve=>setTimeout(resolve,50));}return false;})()`),
  'All three rows should use the same repeated tape section without manual processing');
  assert.equal(await evaluate('!!document.querySelector(".detail-cover-right [aria-label=放大查看]")'),false);
  await click('[data-act="detail-process"]','.material-postprocess-v4');
  assert.equal(await evaluate('document.querySelector(".mp-steps [aria-pressed=true]").textContent'),'1校正范围');
  await wait('.mp-zoom button');
  assert.equal(await evaluate('document.querySelector(".mp-zoom button")?.textContent'),'100%');
  const pinchCenter=await evaluate(`(()=>{const r=document.querySelector('.mp-stage').getBoundingClientRect();
    return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
  await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[
    {x:pinchCenter.x-30,y:pinchCenter.y,id:1},{x:pinchCenter.x+30,y:pinchCenter.y,id:2}]});
  await command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[
    {x:pinchCenter.x-70,y:pinchCenter.y,id:1},{x:pinchCenter.x+70,y:pinchCenter.y,id:2}]});
  await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.ok(await evaluate('Number.parseInt(document.querySelector(".mp-zoom button")?.textContent)>100'),
    'Two-finger gesture should zoom the tape calibration image');
  await click('.mp-zoom button');
  assert.equal(await evaluate('document.querySelector(".mp-zoom button")?.textContent'),'100%');
  assert.ok(await evaluate(`(async()=>{for(let i=0;i<80;i++){
    if(!document.querySelector('.mp-primary')?.disabled)return true;
    await new Promise(resolve=>setTimeout(resolve,50));}return false;})()`));
  await click('.mp-primary');
  await wait('.mp-steps button:nth-child(2)[aria-pressed=true]');
  await click('.material-dialog-apply');
  await evaluate(`new Promise((resolve,reject)=>{const start=performance.now(),poll=()=>{
    if(!document.querySelector('.material-postprocess-v4'))resolve();
    else if(performance.now()-start>5000)reject(Error(document.querySelector('.mp-error')?.textContent||'保存未结束'));
    else setTimeout(poll,30);};poll();})`);
  assert.equal(await evaluate('document.querySelector(".mp-error")?.textContent||""'),'');
  assert.equal(await evaluate('!!document.querySelector(".material-postprocess-v4")'),false);
  const tape=await evaluate(`(async()=>{const db=await new Promise(resolve=>{const request=indexedDB.open('shiye-pwa-full-v1');request.onsuccess=()=>resolve(request.result)});
    const asset=await new Promise(resolve=>{const tx=db.transaction('assets');const r=tx.objectStore('assets').get('postprocess-tape');r.onsuccess=()=>resolve(r.result)});
    db.close();return {mode:asset.tapeRepeatMode,confirmed:asset.tapeProcessing?.confirmed,source:asset.blobId};})()`);
  assert.ok(tape.confirmed,JSON.stringify(tape));
  assert.equal(tape.mode,'repeatablePattern');
  assert.equal(tape.source,'postprocess-tape');
  await click('[data-act="detail-back"]');
  await click('[data-id="postprocess-vertical-tape"][data-act="detail"]','.detail-page');
  assert.ok(await evaluate(`(async()=>{for(let i=0;i<30;i++){
    const rows=[...document.querySelectorAll('.detail-picture .tape-stack-preview canvas')];
    if(rows.length===3&&rows.every(row=>row.width>row.height&&row.width>1))return true;
    await new Promise(resolve=>setTimeout(resolve,50));}return false;})()`),
  'Vertical tape rotates to a horizontal repeated gallery automatically');
  await click('[data-act="detail-back"]');
  await click('[data-id="postprocess-offset"][data-act="detail"]','.detail-page');
  assert.ok(await evaluate(`(async()=>{for(let i=0;i<30;i++){
    const canvas=document.querySelector('.detail-picture .centered-material-preview');
    if(canvas?.width>1&&getComputedStyle(canvas).visibility!=='hidden')
      return canvas.width<50&&canvas.height<65;
    await new Promise(resolve=>setTimeout(resolve,50));}return false;})()`),
  'An off-center edited mask should be framed by its visible pixels');
  await click('[data-act="detail-series"]');
  assert.ok(await evaluate('!!document.querySelector(".detail-page")&&document.querySelector("#toast")?.textContent.includes("素材不在系列中")'),
  'An ungrouped material stays on its detail page with a clear message');
  await click('[data-act="detail-back"]');
  await click('[data-id="postprocess-tape"][data-act="detail"]','.detail-page');
  await click('.detail-cover-picker','.detail-cover-menu');
  await click('.detail-cover-option:first-of-type');
  await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await evaluate('new Promise(resolve=>setTimeout(resolve,250))');
  const tapeCover=await evaluate(`(()=>{const picture=document.querySelector('.detail-picture'),
    canvas=picture?.querySelector('.tape-flat-preview');return {width:canvas?.width||0,
      height:canvas?.height||0,visible:canvas&&getComputedStyle(canvas).visibility!=='hidden'};})()`);
  assert.ok(tapeCover.visible&&tapeCover.width>tapeCover.height,
    JSON.stringify(tapeCover));
  const tapeShot=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  await writeFile('/tmp/shiye-detail-tape-cover-v4.png',Buffer.from(tapeShot.data,'base64'));
  await click('.detail-cover-pager button[aria-label="循环预览"]','.detail-cover-magnify');
  const loopWidth=await evaluate('document.querySelector(".detail-picture .tape-flat-preview").width');
  await click('.detail-cover-magnify button:first-of-type');
  await evaluate('new Promise(resolve=>setTimeout(resolve,160))');
  assert.ok(await evaluate('document.querySelector(".detail-picture .tape-flat-preview").width')>loopWidth);
  const beforeDrag=await evaluate('document.querySelector(".detail-picture .tape-flat-preview").toDataURL()');
  const center=await evaluate(`(()=>{const r=document.querySelector('.detail-picture .tape-flat-preview').getBoundingClientRect();
    return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
  await command('Input.dispatchMouseEvent',{type:'mousePressed',x:center.x,y:center.y,button:'left',clickCount:1});
  await command('Input.dispatchMouseEvent',{type:'mouseMoved',x:center.x+58,y:center.y,button:'left',buttons:1});
  await command('Input.dispatchMouseEvent',{type:'mouseReleased',x:center.x+58,y:center.y,button:'left',clickCount:1});
  assert.notEqual(await evaluate('document.querySelector(".detail-picture .tape-flat-preview").toDataURL()'),beforeDrag);
  await command('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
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
