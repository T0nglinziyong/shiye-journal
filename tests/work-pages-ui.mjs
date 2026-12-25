import {Window} from 'happy-dom';
import {indexedDB,IDBKeyRange} from 'fake-indexeddb';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {stubCanvas} from './dom-canvas-stub.mjs';
import {builtApp,waitFor} from './built-app.mjs';
import {project} from '../src/domain.js';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const root=new URL('../dist/',import.meta.url),html=await readFile(new URL('index.html',root),'utf8');
const win=new Window({url:'https://shiye.test/',settings:{enableJavaScriptEvaluation:true,disableJavaScriptFileLoading:true}});
win.document.body.innerHTML=html.match(/<body>([\s\S]*)<\/body>/)[1];
stubCanvas(win);win.confirm=()=>true;
win.Element.prototype.getAnimations=()=>[];win.Document.prototype.getAnimations=()=>[];win.document.getAnimations=()=>[];
Object.defineProperty(win.document,'fonts',{value:{load:async()=>[]},configurable:true});
Object.assign(win,{indexedDB,IDBKeyRange,structuredClone});
win.URL.createObjectURL=()=>`blob:page-${Math.random()}`;win.URL.revokeObjectURL=()=>{};
const single=project('秋日手帐',{mode:'single',ratio:'a5'});
const spread=project('跨页测试',{mode:'spread',ratio:'a5'});
spread.drafts[0].layers=[{id:'bridge',type:'shape',x:spread.drafts[0].canvas.width/2,y:100,
  width:80,height:40,rotation:0}];
installUiCloudBase(win,{projects:[single,spread]});
win.eval(await builtApp(root,html,win));
const $=selector=>{const node=win.document.querySelector(selector);assert.ok(node,`missing ${selector}`);return node;};
const click=selector=>$(selector).click();
await waitFor(()=>!!win.document.querySelector('[data-route="works"]'));
click('[data-route="works"]');
await waitFor(()=>!!win.document.querySelector('.card[data-act="open-project"]'));
assert.equal(win.document.querySelector('.works-page :is(.swift-tabs,#work-search,.material-topbar-select)'),null);
  assert.ok(win.document.querySelector('.shelf-head #work-create:not([hidden])'));
const card=[...win.document.querySelectorAll('.card[data-act="open-project"]')]
  .find(node=>node.textContent.includes('秋日手帐'));
assert.ok(card);
assert.match(card.querySelector('.work-card-meta').textContent,/^单页 · A5 ·/);
const spreadCard=[...win.document.querySelectorAll('.card[data-act="open-project"]')]
  .find(node=>node.textContent.includes('跨页测试'));
assert.match(spreadCard.querySelector('.work-card-meta').textContent,/^双页 · A5 ·/);
card.click();
await waitFor(()=>!!win.document.querySelector('.journal-fan'));
assert.equal($('.journal-cta span').textContent.trim(),'1 / 1');
assert.equal($('.journal-fan').hasAttribute('tabindex'),false);
click('[data-page-action=more]');
await waitFor(()=>!!win.document.querySelector('.reader-actions[open]'));
assert.equal(win.document.querySelectorAll('.reader-actions .reader-options button').length,4);
click('.reader-actions');
await waitFor(()=>!win.document.querySelector('.reader-actions'));
assert.equal(win.document.querySelector('.editor-stage'),null);
click('.journal-modes button:last-child');
await waitFor(()=>win.document.querySelectorAll('.work-page-tile').length===1);
click('.work-page-add-tile');
await waitFor(()=>!!win.document.querySelector('.editor-page-overview-trigger'));
assert.match($('.editor-page-overview-trigger').getAttribute('aria-label'),/2 \/ 2/);
assert.equal(win.document.querySelector('.studio-pages [aria-label="上一页"]'),null);
click('.editor-page-overview-trigger');
await waitFor(()=>win.document.querySelectorAll('.work-page-tile').length===2);
click('.work-pages-select-toggle');
await waitFor(()=>!!win.document.querySelector('.work-pages-selection-bar'));
click('.work-page-tile:first-child .work-page-select');
await waitFor(()=>$('.work-page-tile:first-child .work-page-select').getAttribute('aria-pressed')==='true');
assert.deepEqual([...win.document.querySelectorAll('.work-pages-selection-bar>button')]
  .map(button=>button.textContent.trim()),
  ['全选页面','清空选择','查看所选','导出页面','更多操作','删除页面']);
click('.work-pages-select-toggle');
await waitFor(()=>!win.document.querySelector('.work-pages-selection-bar'));
click('.work-page-tile:first-child .work-page-select');
await waitFor(()=>!!win.document.querySelector('.editor-page-overview-trigger'));
assert.match($('.editor-page-overview-trigger').getAttribute('aria-label'),/1 \/ 2/);
click('.mobile-editor-more');
await waitFor(()=>!!win.document.querySelector('.mobile-editor-more-menu'));
assert.deepEqual([...win.document.querySelectorAll('.mobile-editor-more-menu>button')]
  .map(button=>button.textContent.trim()),
  ['将此页移至...','在此页前插入','在此页后插入','导出本页','导出全部','存为我的模板','删除本页']);
click('.mobile-editor-more');
click('.editor-page-overview-trigger');
await waitFor(()=>win.document.querySelectorAll('.work-page-tile').length===2);
assert.equal($('.journal-home').getAttribute('aria-label'),'返回创作');
click('.journal-modes button:first-child');
await waitFor(()=>!!win.document.querySelector('.journal-fan'));
assert.equal($('.journal-cta span').textContent.trim(),'1 / 2');
click('[data-page-action=delete]');
await waitFor(()=>!!win.document.querySelector('.reader-actions[open]'));
assert.equal(win.document.querySelectorAll('.reader-actions button').length,1);
click('.reader-actions');
await waitFor(()=>!win.document.querySelector('.reader-actions'));
click('.journal-home');
await waitFor(()=>!!win.document.querySelector('.editor-page-overview-trigger'));
assert.equal(win.document.querySelectorAll('.editor-tools [aria-label="推荐"]').length,1);
assert.equal(win.document.querySelector('.editor-tools [data-val=material]'),null);
for(const tab of ['used','standby','all','match']){
  click(`[data-material-tab="${tab}"]`);
  await waitFor(()=>win.document.querySelector(`[data-material-tab="${tab}"][aria-pressed=true]`));
  assert.ok($('.tray-section[data-family=gallery] .picker-search-toggle'));
  assert.equal(win.document.querySelectorAll('.picker-controls select').length,2);
  assert.equal(win.document.querySelector('.tray-section .desk-title'),null);
  click('.picker-search-toggle');
  await waitFor(()=>win.document.querySelector('.picker-controls[data-searching=true]'));
  click('.picker-search-toggle');
  await waitFor(()=>win.document.querySelector('.picker-controls[data-searching=false]'));
}
click('[data-act="back-works"]');
await waitFor(()=>!!win.document.querySelector('.journal-fan'));
assert.equal($('.journal-home').getAttribute('aria-label'),'返回作品');
click('.journal-home');
await waitFor(()=>!!win.document.querySelector('.works-grid'));
const spreadCardAfterReturn=[...win.document.querySelectorAll('.card[data-act="open-project"]')]
  .find(node=>node.textContent.includes('跨页测试'));
assert.ok(spreadCardAfterReturn);spreadCardAfterReturn.click();
await waitFor(()=>!!win.document.querySelector('.journal-fan'));
click('.journal-modes button:last-child');
await waitFor(()=>win.document.querySelectorAll('.work-page-tile').length===1);
assert.equal($('.work-page-preview').style.aspectRatio.replaceAll(' ',''),
  `${spread.drafts[0].canvas.width}/${spread.drafts[0].canvas.height}`);
assert.equal(win.document.querySelectorAll('.work-page-preview-leaf').length,0);
assert.equal(win.document.querySelectorAll('.work-page-linked-badge').length,0);
assert.equal(win.document.querySelectorAll('.work-page-tile.linked').length,0);
console.log('Fixed-format notebook UI: one spread scene per tile, no draft tab or display switch');
await win.happyDOM.abort();process.exit(0);
