import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';

const directory=process.env.SHIYE_QUICK_USE_REAL_DIR;
if(!directory)throw Error('SHIYE_QUICK_USE_REAL_DIR is required');
const photo=fs.readFileSync(path.join(directory,'9-照片-9.jpg')).toString('base64');
const browser=await browserHarness('quick-use-local-browser',process.env.SHIYE_TEST_URL||'http://127.0.0.1:5173');
try{
  await browser.wait('body');
  const result=await browser.evaluate(`(async()=>{
    const blob=new Blob([Uint8Array.from(atob(${JSON.stringify(photo)}),c=>c.charCodeAt(0))],{type:'image/jpeg'});
    const {decodeRecognitionImage}=await import('/src/recognition-raster.js');
    const {matchQuickUseLocally}=await import('/src/quick-use-local.js');
    const page=await decodeRecognitionImage(blob);
    const cutout=document.createElement('canvas');cutout.width=170;cutout.height=170;
    const ctx=cutout.getContext('2d');ctx.drawImage(page,245,290,170,170,0,0,170,170);
    ctx.globalCompositeOperation='destination-in';ctx.beginPath();ctx.arc(85,85,78,0,Math.PI*2);ctx.fill();
    const assetBlob=await new Promise(resolve=>cutout.toBlob(resolve,'image/png'));
    const network=[];const previousFetch=window.fetch;
    window.fetch=(...args)=>{const url=String(args[0]?.url||args[0]);
      if(/^https?:/i.test(url)){network.push(url);throw Error('quick-use requested network');}
      return previousFetch(...args);};
    try{
      const result=await matchQuickUseLocally(page,[{id:'circle',blobId:'local'}],{
        loadMaterialBlob:async()=>assetBlob});
      const match=result.matches[0];
      return {available:result.localAvailable,missing:result.localMissing,
        score:match?.score,source:match?.matchSource,polygon:match?.polygon,network};
    }finally{window.fetch=previousFetch;page.close?.();cutout.width=0;cutout.height=0;}
  })()`);
  console.log(result);
  assert.equal(result.available,1);
  assert.equal(result.missing,0);
  assert.deepEqual(result.network,[]);
  assert.ok(result.score>.96);
  assert.ok(Math.abs(result.polygon[0][0]-245)<8);
  assert.ok(Math.abs(result.polygon[0][1]-290)<8);
}finally{await browser.close();}
