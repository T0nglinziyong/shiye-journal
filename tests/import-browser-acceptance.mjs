// Optional private fixture is read only from an explicitly supplied local path.
// It is never copied to public/ or uploaded. Screenshots stay under /tmp.
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';
const directory=process.env.SHIYE_IMPORT_SCREENSHOTS||'/tmp/shiye-import-acceptance';await mkdir(directory,{recursive:true});
const b=await browserHarness('shiye-import-test',process.env.SHIYE_TEST_URL||'http://127.0.0.1:5173',
  async({command})=>command('Page.addScriptToEvaluateOnNewDocument',
    {source:`(${installUiCloudBase.toString()})(window);`}));
const {evaluate,command,click,wait,sleep}=b,report=[];
async function screenshot(name,w,h){await sleep(100);const r=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(directory+'/'+w+'x'+h+'-'+name+'.png',Buffer.from(r.data,'base64'));const layout=await evaluate('({overflow:document.documentElement.scrollWidth-innerWidth,modalOpen:document.querySelector("#modal").open})');assert.ok(layout.overflow<=1,JSON.stringify(layout));report.push({name,width:w,height:h,...layout});}
try {
  if(process.env.SHIYE_TEST_RECOGNITION){await wait('.series-grid');await evaluate('localStorage.setItem("shiye-ui-preferences-v1",JSON.stringify({recognition:'+JSON.stringify(process.env.SHIYE_TEST_RECOGNITION)+'}));');await command('Page.reload');}
  await wait('.series-grid');await click('.swift-tabs button:nth-child(2)','.asset-grid');await click('[data-act="import"]','.import-nav');
  let photo;if(process.env.SHIYE_IMPORT_PHOTO){const file=await readFile(process.env.SHIYE_IMPORT_PHOTO);photo=file.toString('base64');}
  await evaluate('(async()=>{'+(photo?'const blob=new Blob([Uint8Array.from(atob('+JSON.stringify(photo)+'),c=>c.charCodeAt(0))],{type:"image/jpeg"});':'const c=document.createElement("canvas");c.width=900;c.height=1200;const x=c.getContext("2d");x.fillStyle="#343b41";x.fillRect(0,0,900,1200);x.fillStyle="#dedddf";x.fillRect(80,70,740,1050);for(const [px,py,color] of [[170,220,"#567bbc"],[450,530,"#84a782"],[170,810,"#a95542"]]){x.fillStyle=color;x.fillRect(px,py,180,190);}const blob=await new Promise(r=>c.toBlob(r,"image/png"));')+'const input=document.querySelector("#file-input"),dt=new DataTransfer();dt.items.add(new File([blob],"导入验收照片",{type:blob.type}));input.files=dt.files;input.dispatchEvent(new Event("change"));})()');
  // The busy state can finish before the browser harness starts polling. Wait
  // for the stable photo and candidate result instead of a transient phase.
  await wait('.import-inspect #crop-preview img[src]',90000);
  await wait('.import-inspect[aria-busy="false"] .import-candidate-tile',90000);await sleep(100);
  const analysis=await evaluate('({candidates:document.querySelectorAll(".import-candidate-tile").length,corners:[...document.querySelectorAll(".paper-handle")].map(b=>({x:b.style.left,y:b.style.top}))})');console.log('Import photo analysis:',JSON.stringify(analysis));
  if(photo){const thumbnails=await evaluate('Promise.all([...document.querySelectorAll(".candidate-thumb img")].map(async im=>{await im.decode();const c=document.createElement("canvas");c.width=im.naturalWidth;c.height=im.naturalHeight;c.getContext("2d").drawImage(im,0,0);return c.toDataURL("image/png").split(",")[1];}))');for(let i=0;i<thumbnails.length;i++)await writeFile(directory+'/candidate-'+i+'.png',Buffer.from(thumbnails[i],'base64'));}
  for(const [w,h] of [[320,640],[390,844],[700,1024],[768,1024],[1024,768],[1440,900],[2560,1440]]) {
    await command('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:w<700});await screenshot('inspect',w,h);
    if(w>=900){
      const bounds=await evaluate('(()=>{const page=document.querySelector(".import-inspect").getBoundingClientRect();return {left:page.left,right:page.right};})()');
      const edge=(w-Math.min(w-48,1392))/2;
      assert.ok(Math.abs(bounds.left-edge)<=1&&Math.abs(w-bounds.right-edge)<=1,
        JSON.stringify({w,bounds,edge}));
    }
    assert.equal(await evaluate('document.querySelectorAll(".paper-correction").length'),0);
    assert.ok(await evaluate('!!document.querySelector(".sam-region-overlay")||document.querySelectorAll(".paper-handle").length===4'));
    if(w>=820){const rect=await evaluate('(()=>{const p=document.querySelector(".import-preparation").getBoundingClientRect(),i=document.querySelector(".import-inspector").getBoundingClientRect(),buttons=[document.querySelector(".import-photo-tools .btn"),document.querySelector(".confirm-photo")].map(e=>e.getBoundingClientRect().height);return {bottom:p.bottom-i.bottom,buttons};})()');assert.ok(Math.abs(rect.bottom)<1);assert.ok(Math.abs(rect.buttons[0]-rect.buttons[1])<1);}
    const before=await evaluate('document.querySelectorAll(".import-candidate-tile").length');await click('[data-act="preview-crop"]','.paper-handle');assert.equal(await evaluate('document.querySelectorAll(".paper-handle").length'),4);await screenshot('correction-corners',w,h);await click('[data-act="preview-crop"]','[data-act="readjust-paper"]');await screenshot('correction-preview',w,h);assert.equal(await evaluate('document.querySelectorAll(".import-candidate-tile").length'),before);assert.equal(await evaluate('document.querySelectorAll(".paper-handle").length'),0);await click('[data-act="readjust-paper"]','.paper-handle');await click('[data-act="cancel-paper-adjust"]','[data-act="preview-crop"]');
  }
  await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await click('[data-act="preview-crop"]','.paper-handle');await click('[data-act="preview-crop"]','[data-act="apply-paper-preview"]');
  await click('[data-act="apply-paper-preview"]','[data-act="manual-import-box"]');
  await click('[data-act="manual-import-box"]','.multi-box-editor');
  await wait('.multi-box-editor + .import-photo-tools, .photo-preparation-content > .import-photo-tools');
  const manualButtons=await evaluate(`(()=>{const tools=document.querySelector('.multi-box-editor + .import-photo-tools')||
    document.querySelector('.photo-preparation-content > .import-photo-tools');
    return {count:tools?.querySelectorAll('button').length,display:tools&&getComputedStyle(tools).display,
      widths:[...(tools?.querySelectorAll('button')||[])].map(button=>Math.round(button.getBoundingClientRect().width))};})()`);
  assert.equal(manualButtons.count,4);
  assert.equal(manualButtons.display,'grid');
  assert.ok(Math.max(...manualButtons.widths)-Math.min(...manualButtons.widths)<=2);
  for(const [w,h] of [[390,844],[1024,768],[390,844]]){
    await command('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:w<700});await sleep(100);
    const position=await evaluate('(()=>{const base=document.querySelector("#crop-preview"),image=base.querySelector("img"),overlay=base.querySelector(".multi-box-editor"),a=base.getBoundingClientRect(),b=overlay.getBoundingClientRect(),scale=Math.min(base.clientWidth/image.naturalWidth,base.clientHeight/image.naturalHeight);return {x:b.left-a.left,y:b.top-a.top,w:b.width,h:b.height,expectedX:(base.clientWidth-image.naturalWidth*scale)/2,expectedY:(base.clientHeight-image.naturalHeight*scale)/2,expectedW:image.naturalWidth*scale,expectedH:image.naturalHeight*scale,regions:overlay.querySelectorAll(".import-region").length};})()');
    assert.ok(position.regions>0);assert.ok(Math.abs(position.x-position.expectedX)<2&&Math.abs(position.y-position.expectedY)<2,JSON.stringify(position));assert.ok(Math.abs(position.w-position.expectedW)<2&&Math.abs(position.h-position.expectedH)<2,JSON.stringify(position));await screenshot('manual-box-coordinate',w,h);
  }
  await evaluate('[...document.querySelectorAll("#crop-preview + .import-photo-tools button")].find(b=>b.textContent==="退出").click()');
  await evaluate('globalThis.__candidateNode=document.querySelector(".import-candidate-grid");const panel=document.querySelector(".inspector-scroll");panel.scrollTop=panel.scrollHeight;globalThis.__candidateScroll=panel.scrollTop;');await click('[data-act="import-toggle-candidate"]');assert.ok(await evaluate('document.querySelector(".import-candidate-grid")===globalThis.__candidateNode&&document.querySelector(".inspector-scroll").scrollTop===globalThis.__candidateScroll'));await click('[data-act="import-toggle-candidate"]');
  await click('[data-import-check="0"]','#cutout-canvas');
  await wait('#cutout-apply:not([disabled])',90000);
  assert.ok(await evaluate('document.querySelector("#modal").matches(":modal")'));
  assert.equal(await evaluate('document.querySelectorAll(".cutout-v2-size-fields,.cutout-measure-guide,.cutout-v2-advanced").length'),0);
  for(const selector of ['[data-repair="erase"]','[data-repair="restore"]']){await click(selector);assert.ok(await evaluate('document.querySelector("#modal").open'));}
  await screenshot('check-rough',2560,1440);
  await click('.cutout-v2-canvasbar button:first-child');
  assert.equal(await evaluate('document.querySelector(".cutout-v2-canvasbar button:first-child").getAttribute("aria-pressed")'),'true');
  await screenshot('check-edge',2560,1440);
  for(const [w,h] of [[390,844],[768,1024],[1024,768],[1440,900]]){await command('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:w<700});await screenshot('cutout',w,h);const scrolling=await evaluate('(()=>{const m=document.querySelector("#modal");m.scrollTop=m.scrollHeight;return {top:m.scrollTop,height:m.clientHeight,total:m.scrollHeight};})()');assert.ok(scrolling.total<=scrolling.height+1||scrolling.top>0,'Material editor must be scrollable');}
  await click('#cutout-cancel');
  const beforeCalibration=await evaluate(`({jobs:window.__SHIYE_UI_CLOUD__.state.jobRequests.length,
    candidates:document.querySelectorAll('.import-candidate-tile').length,
    firstImage:document.querySelector('.import-candidate-tile img')?.src})`);
  await evaluate(`(()=>{const select=document.querySelector('#paper-size');select.value='custom';
    select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await wait('.import-inspect[aria-busy="false"] .import-candidate-tile',90000);
  const afterCalibration=await evaluate(`({jobs:window.__SHIYE_UI_CLOUD__.state.jobRequests.length,
    candidates:document.querySelectorAll('.import-candidate-tile').length,
    firstImage:document.querySelector('.import-candidate-tile img')?.src})`);
  assert.deepEqual(afterCalibration,beforeCalibration,
    'Changing background dimensions must preserve cutouts without submitting another segmentation job');
  assert.deepEqual(await evaluate(`[document.querySelector('#import-paper-width')?.value,
    document.querySelector('#import-paper-height')?.value]`),['0','0']);
  assert.ok(await evaluate(`[...document.querySelectorAll('.candidate-choice small')]
    .some(label=>label.textContent.includes('尺寸待检查'))`));
  await evaluate(`(()=>{const input=document.getElementById('import-paper-width');input.focus();input.value='200';input.blur();})()`);
  await evaluate(`(()=>{const input=document.getElementById('import-paper-height');input.focus();input.value='300';input.blur();})()`);
  assert.equal(await evaluate('window.__SHIYE_UI_CLOUD__.state.jobRequests.length'),beforeCalibration.jobs);
  assert.ok(await evaluate(`[...document.querySelectorAll('.candidate-choice small')]
    .some(label=>/mm/.test(label.textContent)&&!label.textContent.includes('尺寸待检查'))`));
  await click('[data-act="import-confirm-photo"]','.review-candidates');
  const reviewControls=await evaluate(`(()=>({candidates:document.querySelectorAll('.review-candidate').length,
    inputs:[...document.querySelectorAll('.review-candidate input')].map(input=>({type:input.type,inputMode:input.inputMode,value:input.value})),
    labels:document.querySelectorAll('.review-candidate .import-quantity-stepper>span').length,
    selects:document.querySelectorAll('.review-candidate select').length}))()`);
  assert.equal(reviewControls.selects,0);
  assert.equal(reviewControls.inputs.length,reviewControls.candidates);
  assert.equal(reviewControls.labels,0);
  assert.ok(reviewControls.inputs.every(input=>input.type==='text'&&input.inputMode==='numeric'&&input.value==='1'));
  const reviewIntakeLayout=await evaluate(`(()=>{const card=document.querySelector('.review-photo-intake');
    const head=card?.querySelector('.review-photo-intake-head');
    const series=head?.querySelector('.record-series-label');
    const record=head?.querySelector('label:not(.record-series-label)');
    return {seriesFirst:head?.firstElementChild===series,recordInside:!!record,
      recordLabel:record?.firstChild?.textContent?.trim(),
      background:card&&getComputedStyle(card).backgroundColor,
      seriesWidth:series?.getBoundingClientRect().width,recordWidth:record?.getBoundingClientRect().width,
      sameRow:Math.abs(series?.getBoundingClientRect().top-record?.getBoundingClientRect().top)<1};})()`);
  assert.ok(reviewIntakeLayout.seriesFirst&&reviewIntakeLayout.recordInside&&
    reviewIntakeLayout.recordLabel==='入库方式'&&
    Math.abs(reviewIntakeLayout.seriesWidth-reviewIntakeLayout.recordWidth)<1&&reviewIntakeLayout.sameRow&&
    reviewIntakeLayout.background==='rgb(247, 249, 244)',JSON.stringify(reviewIntakeLayout));
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('.review-batch-settings>.review-default strong')]
    .map(element=>element.textContent.trim())`),['本批记录方式','本批默认归类']);
  await evaluate(`(()=>{const select=document.querySelector('.review-batch-mode select');
    select.value='batch';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await wait('.review-batch-record');
  assert.equal(await evaluate(`document.querySelector('.review-batch-record select').value`),'new');
  assert.equal(await evaluate(`!!document.querySelector('.review-photo-intake-head>label:not(.record-series-label)')`),false);
  await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await screenshot('review-batch-record',390,844);
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  await screenshot('review-batch-record',1440,900);
  await evaluate(`(()=>{const select=document.querySelector('.review-batch-record select');
    select.value='existing';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await wait('.review-batch-record label:nth-of-type(2) select');
  await evaluate(`(()=>{const select=document.querySelector('.review-batch-mode select');
    select.value='per-photo';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  assert.equal(await evaluate(`!!document.querySelector('.review-batch-record')`),false);
  assert.equal(await evaluate(`document.querySelector('.review-photo-intake-head>label:not(.record-series-label)')?.firstChild?.textContent.trim()`),'入库方式');
  await click('.review-record-collapse');
  assert.equal(await evaluate('document.querySelectorAll(".review-record .review-candidate").length'),0);
  assert.equal(await evaluate('document.querySelectorAll(".review-record .record-series-label").length'),0);
  assert.equal(await evaluate('document.querySelector(".review-record-collapse").getAttribute("aria-expanded")'),'false');
  await click('.review-record-select-all');
  assert.equal(await evaluate('document.querySelector(".review-record-collapse").getAttribute("aria-expanded")'),'false');
  assert.ok(await evaluate('document.querySelector(".review-record-head small").textContent.includes("0 种")'));
  await click('.review-record-select-all');
  await click('.review-record-collapse');
  assert.equal(await evaluate('document.querySelectorAll(".review-record .review-candidate").length'),reviewControls.candidates);
  await click('.review-record-select-all');
  assert.equal(await evaluate('document.querySelectorAll(".review-record .review-candidate.selected").length'),0);
  await click('.review-record-select-all');
  assert.equal(await evaluate('document.querySelectorAll(".review-record .review-candidate.selected").length'),reviewControls.candidates);
  for(const [w,h] of [[390,844],[768,1024],[1024,768],[1440,900]]){
    await command('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:w<700});await screenshot('review',w,h);
    if(w>=900){
      const bounds=await evaluate('(()=>{const page=document.querySelector(".import-review").getBoundingClientRect();const settings=document.querySelector(".review-record-settings").getBoundingClientRect();const candidates=document.querySelector(".review-candidates").getBoundingClientRect();return {left:page.left,right:page.right,settingsLeft:settings.left,settingsBottom:settings.bottom,candidatesLeft:candidates.left,candidatesTop:candidates.top,candidatesRight:candidates.right,tracks:getComputedStyle(document.querySelector(".review-candidates")).gridTemplateColumns.split(" ").length,sourcePreview:!!document.querySelector(".review-source-preview")};})()');
      const edge=(w-Math.min(w-48,1392))/2;
      assert.ok(Math.abs(bounds.left-edge)<=1&&Math.abs(w-bounds.right-edge)<=1&&
        Math.abs(bounds.candidatesLeft-bounds.settingsLeft)<=1&&
        bounds.candidatesTop>=bounds.settingsBottom&&bounds.candidatesRight<=bounds.right&&
        !bounds.sourcePreview&&bounds.tracks>=4,
        JSON.stringify({w,bounds,edge}));
    }
  }
  const wheelPoint=await evaluate(`(()=>{const page=document.querySelector('.import-review');
    const spacer=document.createElement('div');spacer.style.height='900px';page.append(spacer);
    const grid=document.querySelector('.review-candidates');grid.scrollIntoView({block:'start'});
    document.scrollingElement.scrollTop=0;
    const rect=grid.getBoundingClientRect();return {x:rect.left+Math.min(40,rect.width/2),y:rect.top+Math.min(40,rect.height/2)};})()`);
  await command('Input.dispatchMouseEvent',{type:'mouseWheel',x:wheelPoint.x,y:wheelPoint.y,deltaX:0,deltaY:300});
  await sleep(100);
  const pageScroll=await evaluate(`({page:document.scrollingElement.scrollTop,
    candidates:document.querySelector('.review-candidates').scrollTop})`);
  assert.ok(pageScroll.page>0&&pageScroll.candidates===0,JSON.stringify(pageScroll));
  const scroll=await evaluate(`(()=>{const grid=document.querySelector('.review-candidates');
    const card=grid.querySelector('.review-candidate');const before=grid.getBoundingClientRect().height;
    const beforeOverflow=grid.scrollHeight>grid.clientHeight+2;
    for(let index=0;index<28;index++)grid.append(card.cloneNode(true));
    const layout=grid.parentElement;
    return {before,beforeOverflow,after:grid.getBoundingClientRect().height,content:grid.scrollHeight,
      layoutHeight:layout.getBoundingClientRect().height,maxHeight:getComputedStyle(layout).maxHeight,
      minHeight:getComputedStyle(layout).minHeight};})()`);
  assert.ok(!scroll.beforeOverflow&&scroll.after>=scroll.before&&scroll.content>scroll.after,
    JSON.stringify(scroll));
  const innerPoint=await evaluate(`(()=>{const grid=document.querySelector('.review-candidates');
    grid.scrollIntoView({block:'center'});grid.scrollTop=0;const rect=grid.getBoundingClientRect();
    return {x:rect.left+Math.min(40,rect.width/2),y:rect.top+Math.min(40,rect.height/2)};})()`);
  await command('Input.dispatchMouseEvent',{type:'mouseWheel',x:innerPoint.x,y:innerPoint.y,deltaX:0,deltaY:300});
  await sleep(100);
  const innerScroll=await evaluate(`({top:document.querySelector('.review-candidates').scrollTop,
    rect:document.querySelector('.review-candidates').getBoundingClientRect().toJSON(),
    page:document.scrollingElement.scrollTop})`);
  assert.ok(innerScroll.top>0,JSON.stringify({innerPoint,innerScroll,scroll}));
  assert.deepEqual(b.errors,[]);await writeFile(directory+'/report.json',JSON.stringify({privateFixture:!!photo,analysis,report,errors:b.errors},null,2));console.log('Import browser verification passed:',report.length,'screens',directory);
}catch(e){console.error('Import diagnostic',await evaluate('({url:location.href,phase:document.querySelector(".import-processing")?.textContent,toast:document.querySelector("#toast")?.textContent,inspection:!!document.querySelector(".import-inspect"),preview:document.querySelector("#crop-preview")?.innerHTML?.slice(0,500),body:document.body.textContent?.slice(0,700)})'),b.errors);throw e;}finally{await b.close();}
