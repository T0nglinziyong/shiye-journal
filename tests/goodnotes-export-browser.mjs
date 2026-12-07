import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';
import {project,itemFromAsset,textBlock} from '../src/domain.js';
import {unzipSync} from 'fflate';

const asset={id:'native-export-asset',title:'蓝色素材',kind:'sticker',physicalWidthMM:42,
  physicalHeightMM:42,reviewStatus:'ready',tags:[],supply:{quantity:1},
  staticPath:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#1abbd2"/></svg>')};
const work=project('Goodnotes 导出测试',{mode:'single',ratio:'a4'});
work.id='native-export-work';
work.drafts[0].layers=[itemFromAsset(asset,work.drafts[0],320,400),textBlock('测试',work.drafts[0])];
const browser=await browserHarness('shiye-goodnotes-export',
  process.env.SHIYE_TEST_URL||'http://127.0.0.1:5193',async({command})=>{
    await command('Page.addScriptToEvaluateOnNewDocument',{
      source:`(${installUiCloudBase.toString()})(window,{assets:${JSON.stringify([asset])},projects:${JSON.stringify([work])}});`
    });
  });
const {command,evaluate,wait,click,sleep}=browser;
try{
  await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await wait('.series-grid');
  await evaluate(`(async()=>{
    const db=await new Promise((resolve,reject)=>{const request=indexedDB.open('shiye-pwa-full-v1');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
    await new Promise((resolve,reject)=>{const tx=db.transaction(['assets','projects'],'readwrite');
      tx.objectStore('assets').put(${JSON.stringify(asset)});tx.objectStore('projects').put(${JSON.stringify(work)});
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});db.close();
  })()`);
  await command('Page.reload');await wait('.series-grid');
  await click('[data-route="works"]','.works-grid');
  await click('[data-id="native-export-work"][data-act="open-project"]','#canvas-page');
  await evaluate(`(()=>{
    window.__goodnotesDownloads=[];
    window.__pptxDownloads=[];
    window.__downloadNames=[];
    const original=URL.createObjectURL;
    URL.createObjectURL=function(blob){
      if(blob?.type==='application/zip')window.__goodnotesDownloads.push(blob);
      if(blob?.type==='application/vnd.openxmlformats-officedocument.presentationml.presentation')window.__pptxDownloads.push(blob);
      return original.call(URL,blob);
    };
    const click=HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click=function(){window.__downloadNames.push(this.download);return click.call(this);};
  })()`);
  await click('.mobile-editor-more','.mobile-editor-more-menu');
  await click('.mobile-editor-more-menu>button:nth-child(5)');
  await evaluate(`[...document.querySelectorAll('.mobile-editor-more-menu button')].find(button=>button.textContent.includes('Goodnotes'))?.click()`);
  for(let attempt=0;attempt<100&&!await evaluate('window.__goodnotesDownloads.length');attempt++)await sleep(100);
  const file=await evaluate(`(async()=>{
    const blob=window.__goodnotesDownloads[0];
    if(!blob)return null;
    return {size:blob.size,type:blob.type,header:[...new Uint8Array(await blob.slice(0,4).arrayBuffer())]};
  })()`);
  assert.ok(file?.size>1000,JSON.stringify({file,errors:browser.errors}));
  assert.deepEqual(file.header,[80,75,3,4]);
  assert.deepEqual(await evaluate('window.__downloadNames'),['Goodnotes 导出测试.zip']);
  assert.deepEqual(browser.errors,[]);
  const encoded=await evaluate(`new Promise((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);
    reader.onerror=()=>reject(reader.error);reader.readAsDataURL(window.__goodnotesDownloads[0]);
  })`);
  const backup=Buffer.from(encoded,'base64'),members=unzipSync(backup);
  assert.deepEqual(Object.keys(members),['Goodnotes 导出测试.goodnotes']);
  const native=unzipSync(members['Goodnotes 导出测试.goodnotes']);
  assert.deepEqual([...native['schema.pb']],[8,24]);
  await click('.mobile-editor-more','.mobile-editor-more-menu');
  await click('.mobile-editor-more-menu>button:nth-child(5)');
  await evaluate(`[...document.querySelectorAll('.mobile-editor-more-menu button')].find(button=>button.textContent.includes('PowerPoint'))?.click()`);
  for(let attempt=0;attempt<100&&!await evaluate('window.__pptxDownloads.length');attempt++)await sleep(100);
  assert.deepEqual(await evaluate('window.__downloadNames'),['Goodnotes 导出测试.zip','Goodnotes 导出测试.pptx']);
  const pptxEncoded=await evaluate(`new Promise((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);
    reader.onerror=()=>reject(reader.error);reader.readAsDataURL(window.__pptxDownloads[0]);
  })`);
  const pptx=unzipSync(Buffer.from(pptxEncoded,'base64'));
  assert.ok(new TextDecoder().decode(pptx['ppt/slides/slide1.xml']).includes('测试'));
  assert.ok(pptx['ppt/media/image1.jpeg']||Object.keys(pptx).some(key=>key.startsWith('ppt/media/')));
  if(process.env.SHIYE_GOODNOTES_TEST_FILE){
    const path=process.env.SHIYE_GOODNOTES_TEST_FILE;
    await writeFile(path,members['Goodnotes 导出测试.goodnotes']);
    await writeFile(path.replace(/\.goodnotes$/i,'.zip'),backup);
    await writeFile(path.replace(/\.goodnotes$/i,'.pptx'),Buffer.from(pptxEncoded,'base64'));
  }
  console.log('Goodnotes downloads a ZIP; PowerPoint downloads an editable PPTX.');
}finally{await browser.close();}
