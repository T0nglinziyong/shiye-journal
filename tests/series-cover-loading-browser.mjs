import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';

const b=await browserHarness('shiye-series-cover-loading',
  (process.env.SHIYE_TEST_URL||'http://127.0.0.1:5180')+'/tests/fixtures/series-cover-loading.html');
try{
  await b.wait('.series-cover-snapshot');
  const warm=await b.evaluate('({images:document.querySelectorAll(".series-cover-artwork img").length,ready:document.querySelector(".series-cover-snapshot")?.naturalWidth>1,ms:Math.round(window.__coverTiming.snapshot||0)})');
  assert.equal(warm.images,0,'a saved series composite must not load its hidden member images');
  assert.ok(warm.ready,'the cached composite must paint');
  await b.click('#cold');
  await b.wait('.series-cover-artwork img');
  const cold=await b.evaluate('({images:document.querySelectorAll(".series-cover-artwork img").length})');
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
  assert.deepEqual(b.errors,[]);
}finally{await b.close();}
