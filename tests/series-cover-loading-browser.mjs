import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';

const b=await browserHarness('shiye-series-cover-loading',
  (process.env.SHIYE_TEST_URL||'http://127.0.0.1:5180')+'/tests/fixtures/series-cover-loading.html');
try{
  await b.wait('.series-cover-snapshot');
  const warm=await b.evaluate('({images:document.querySelectorAll(".series-cover-artwork img").length,ready:document.querySelector(".series-cover-snapshot")?.naturalWidth>1,ms:Math.round(window.__coverTiming.snapshot||0)})');
  assert.equal(warm.images,0,'a saved series composite must not load its hidden member images');
  assert.ok(warm.ready,'the cached composite must paint');
  // On fast devices composition can finish between two browser polls.
  const cold=await b.evaluate(`new Promise(resolve=>{
    const observer=new MutationObserver(()=>{
      const images=document.querySelectorAll(".series-cover-artwork img").length;
      if(images){observer.disconnect();resolve({images});}
    });
    observer.observe(document.getElementById("root"),{childList:true,subtree:true});
    document.getElementById("cold").click();
  })`);
  assert.equal(cold.images,9,'a cache miss must still assemble the cover from its visible member slots');
  await b.wait('.series-cover-snapshot');
  await b.click('#broken');
  let recovered=false;
  for(let i=0;i<100&&!recovered;i++){
    recovered=await b.evaluate('(()=>{const i=document.querySelector(".series-cover-snapshot");return !!i&&i.complete&&i.naturalWidth>1})()');
    if(!recovered)await b.sleep(20);
  }
  assert.ok(recovered,'a corrupt saved cover must regenerate from its member images');
  console.log('PASS: cached series cover paints in '+warm.ms+' ms without 9 hidden image loads; cold cover composes its visible members');
  for(const layout of ['grid','pile']){
    let ready=false;
    for(let i=0;i<50&&!ready;i++){
      ready=await b.evaluate('window.checkWarm('+JSON.stringify(layout)+')');
      if(!ready)await b.sleep(80);
    }
    assert.ok(ready,'idle cover generated for '+layout);
  }
  await b.evaluate('window.checkOrder()');
  for(let i=0;i<60&&await b.evaluate('window.order.length')<4;i++)await b.sleep(40);
  assert.deepEqual(await b.evaluate('window.order'),['A','B','C','D']);
  assert.deepEqual(b.errors,[]);
}finally{await b.close();}
