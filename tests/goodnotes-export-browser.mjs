import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';
import {project,itemFromAsset,textBlock} from '../src/domain.js';
import {zipSync} from 'fflate';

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
  await click('[data-route="works"]','.works-grid');
  await click('[data-id="native-export-work"][data-act="open-project"]','#canvas-page');
  await evaluate(`(()=>{
    window.__goodnotesDownloads=[];
    const original=URL.createObjectURL;
    URL.createObjectURL=function(blob){
      if(blob?.type==='application/octet-stream')window.__goodnotesDownloads.push(blob);
      return original.call(URL,blob);
    };
  })()`);
  await click('.mobile-editor-more','.mobile-editor-more-menu');
  await click('.mobile-editor-more-menu>button:nth-child(5)');
  await click('.mobile-editor-more-menu>button:last-child');
  for(let attempt=0;attempt<100&&!await evaluate('window.__goodnotesDownloads.length');attempt++)await sleep(100);
  const file=await evaluate(`(async()=>{
    const blob=window.__goodnotesDownloads[0];
    if(!blob)return null;
    return {size:blob.size,type:blob.type,header:[...new Uint8Array(await blob.slice(0,4).arrayBuffer())]};
  })()`);
  assert.ok(file?.size>1000,JSON.stringify({file,errors:browser.errors}));
  assert.deepEqual(file.header,[80,75,3,4]);
  assert.deepEqual(browser.errors,[]);
  if(process.env.SHIYE_GOODNOTES_TEST_FILE){
    const encoded=await evaluate(`new Promise((resolve,reject)=>{
      const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);
      reader.onerror=()=>reject(reader.error);reader.readAsDataURL(window.__goodnotesDownloads[0]);
    })`);
    const data=Buffer.from(encoded,'base64'),path=process.env.SHIYE_GOODNOTES_TEST_FILE;
    await writeFile(path,data);
    await writeFile(path.replace(/\.goodnotes$/i,'.zip'),zipSync({'app-export-goodnotes-test.goodnotes':data}));
  }
  console.log('Goodnotes export produces a native ZIP container from a material and text page.');
}finally{await browser.close();}
