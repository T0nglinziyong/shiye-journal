import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';

const base=process.env.SHIYE_TEST_URL||'http://127.0.0.1:5173';
const browser=await browserHarness('shiye-shelf-touch',base+'/');
const {command,evaluate,click,wait,sleep}=browser;
const card='.work-book-card',ids=()=>evaluate('[...document.querySelectorAll(".work-book-card")].map(el=>el.dataset.id)');
try{
 await wait('.series-grid');
 await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,mobile:true,deviceScaleFactor:2});
 await command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
 await click('[data-route=works]','#work-create');
 for(let i=0;i<2;i++){
   await click('#work-create','#blank-create-confirm');await click('#blank-create-confirm','.upper-canvas');
   await click('[data-act="back-works"]','.journal-fan');await click('.journal-reader>footer','.works-grid');await sleep(450);
 }
 const before=await ids();assert.equal(before.length,2);
 const points=()=>evaluate('[...document.querySelectorAll(".work-book-card .card-image")].map(el=>{const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})');
 const touch=async(type,p)=>command('Input.dispatchTouchEvent',{type,touchPoints:p?[{...p,id:1}]:[]});
 const [a,b]=await points();
 await touch('touchStart',a);await sleep(600);
 assert.equal(await evaluate('!!document.querySelector("#project-meta-title")'),false);
 await touch('touchEnd');await sleep(550);
 await wait('#project-meta-delete',2500);
 await click('#project-dialog-close');await sleep(400);
 await touch('touchStart',a);await sleep(600);
 for(let i=1;i<=12;i++){await touch('touchMove',{x:a.x+(b.x-a.x)*i/12,y:a.y+(b.y-a.y)*i/12});await sleep(35)}
 await sleep(240);await touch('touchEnd');await sleep(450);
 assert.deepEqual(await ids(),before.reverse());
 await evaluate('document.body.dataset.before="yes"');await command('Page.reload');await wait("body:not([data-before]) .work-book-card",10000);
 await sleep(450);assert.deepEqual(await ids(),before);
 await click('.work-card-more','#project-meta-delete');
 await evaluate('window.confirm=()=>true');await click('#project-meta-delete');await sleep(700);
 assert.deepEqual(await ids(),before.slice(1));
 const [c]=await points();await touch('touchStart',c);await sleep(70);await touch('touchEnd');await wait('.journal-fan',3000);
 assert.deepEqual(browser.errors,[]);
}finally{await browser.close()}
