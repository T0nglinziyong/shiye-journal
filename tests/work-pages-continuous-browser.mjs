import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';
import {project} from '../src/domain.js';
import {addWorkPage} from '../src/work-pages.js';

const browser=await browserHarness('shiye-work-pages-continuous',process.env.SHIYE_TEST_URL||'http://127.0.0.1:5175');
const {command,evaluate,wait,click,sleep,errors}=browser;
try{
  await wait('.series-grid');
  const work=project('连续翻页验收',{mode:'spread',ratio:'a5'});
  work.id='continuous-pages';work.isDraft=false;
  addWorkPage(work);work.activeDraftID=work.drafts[0].id;
  await evaluate(`(async()=>{const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('shiye-pwa-full-v1',1);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});await new Promise((resolve,reject)=>{const tx=db.transaction('projects','readwrite');tx.objectStore('projects').put(${JSON.stringify(work)});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});db.close()})()`);
  await command('Page.reload');await wait('.series-grid');
  await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await click('[data-route="works"]','.works-grid');
  await click('[data-id="continuous-pages"][data-act="open-project"]','#canvas-page');
  await command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  const swipe=async direction=>{
    const point=await evaluate(`(()=>{const r=document.querySelector('#canvas-page').getBoundingClientRect();return {x:r.left+r.width*.${direction<0?'75':'25'},y:r.top+r.height*.5}})()`);
    await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,id:5}]});
    await command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:point.x+110*direction,y:point.y,id:5}]});
    await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await sleep(40);
    const layout=await evaluate('(()=>({pages:document.querySelectorAll("#canvas-page").length,wraps:document.querySelectorAll(".page-wrap").length,stages:document.querySelectorAll(".editor-stage").length,scrollHeight:document.documentElement.scrollHeight,viewport:innerHeight,footer:getComputedStyle(document.querySelector("#filing-footer")).display}))()');
    assert.deepEqual([layout.pages,layout.wraps,layout.stages],[1,1,1],JSON.stringify(layout));
    assert.ok(layout.scrollHeight<=layout.viewport+20,JSON.stringify(layout));
    assert.equal(layout.footer,'none');
  };
  for(let step=0;step<5;step++)await swipe(-1);
  for(let step=0;step<5;step++)await swipe(1);
  assert.deepEqual(errors,[]);
  console.log('Continuous page turns preserve one viewport and no document scrolling');
}finally{await browser.close();}
