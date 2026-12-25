import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';
const b=await browserHarness('shiye-editor-return-regression',process.env.SHIYE_TEST_URL||'http://127.0.0.1:5173');
try{
await b.wait('.series-grid');
await b.click('[data-route="matching"]','.match-enter-canvas');
const entry=await b.evaluate(`(()=>{const heading=document.querySelector('.match-stage-section>.match-panel-head'),button=document.querySelector('.match-enter-canvas'),title=heading.querySelector('h2'),h=heading.getBoundingClientRect(),b=button.getBoundingClientRect(),t=title.getBoundingClientRect();return {aligned:Math.abs((b.top+b.bottom)/2-(t.top+t.bottom)/2)<8,right:b.right<=h.right,inside:b.left>t.right,background:getComputedStyle(button).backgroundColor,border:getComputedStyle(button).borderBottomStyle}})()`);
assert.equal(entry.aligned,true);assert.equal(entry.right,true);assert.equal(entry.inside,true);
assert.equal(entry.background,'rgba(0, 0, 0, 0)');assert.equal(entry.border,'solid');
await b.click('[data-act="match-canvas-enter"]','#canvas-page');await b.wait('.upper-canvas');
const fitted=await b.evaluate(`document.querySelector('#canvas-page').getBoundingClientRect().width`);
await b.click('[data-act="zoom-in"]');await b.sleep(80);
const enlarged=await b.evaluate(`document.querySelector('#canvas-page').getBoundingClientRect().width`);
assert.ok(enlarged>fitted*1.1,'canvas zoom-in should enlarge the page');
await b.click('[data-act="zoom-out"]');await b.sleep(80);
const restored=await b.evaluate(`document.querySelector('#canvas-page').getBoundingClientRect().width`);
assert.ok(Math.abs(restored-fitted)<2,'canvas zoom-out should restore the fitted page');
await b.click('.mobile-editor-more','.mobile-editor-more-menu');
assert.deepEqual(await b.evaluate(`[...document.querySelectorAll('.mobile-editor-more-menu>button')].map(button=>button.textContent.trim())`),
  ['将此页添加至…','导出本页','存为我的模板']);
assert.equal(await b.evaluate("!!document.querySelector('.mobile-editor-overview, .mobile-editor-page-number')"),false);
await b.click('[data-act="back-works"]','.match-enter-canvas');
await b.click('[data-act="match-canvas-enter"]','#canvas-page');
await b.click('[data-act="back-works"]','.match-enter-canvas');
assert.deepEqual(b.errors,[]);console.log('PASS: temporary matching canvas opens without notebook navigation and returns to matching');
await b.evaluate(`(async()=>{
 const {default:React}=await import('/node_modules/.vite/deps/react.js');const {default:ReactDOM}=await import('/node_modules/.vite/deps/react-dom_client.js');const {createRoot}=ReactDOM;const {MatchingSessionPanel}=await import('/src/react-routes.jsx');
 const state={projects:[],assets:[]},variant={id:'live',status:'running',title:'正在创作',progress:'第4轮',project:{id:'live-work',drafts:[]}},listeners=new Set();
 const session={subscribe:fn=>{listeners.add(fn);return ()=>listeners.delete(fn)},variants:()=>[variant],progress:v=>v.progress,coverURL:async()=>null,previewURL:()=> 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="100" height="100"%3E%3Crect width="100" height="100" fill="blue"/%3E%3C/svg%3E',closePreview:()=>{state.creativePreviewVariantID=null;for(const fn of listeners)fn()}};
 const root=document.createElement('div');document.body.replaceChildren(root);createRoot(root).render(React.createElement(MatchingSessionPanel,{state,session,source:()=>'',onAction:()=>{state.creativePreviewVariantID='live';for(const fn of listeners)fn()}}));
})()`);
await b.click('.match-result','.creative-live-view');assert.equal(await b.evaluate("document.querySelectorAll('.creative-live-view footer').length"),0);assert.equal(await b.evaluate("document.querySelectorAll('.creative-live-view .creative-live-zoom button').length"),3);await b.click('[aria-label="放大画面"]');assert.equal(await b.evaluate("document.querySelector('.creative-live-zoom span')?.textContent"),'125%');await b.click('.creative-live-view header button');assert.equal(await b.evaluate("!!document.querySelector('.creative-live-view')"),false);console.log('PASS: running variant uses read-only pan/zoom canvas and no inactive toolbar');
}finally{await b.close()}
