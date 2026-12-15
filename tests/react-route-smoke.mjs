import {Window} from 'happy-dom';
import {indexedDB,IDBKeyRange} from 'fake-indexeddb';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {stubCanvas} from './dom-canvas-stub.mjs';
import {builtApp,waitFor} from './built-app.mjs';
import {project} from '../src/domain.js';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const root=new URL('../dist/',import.meta.url);
const html=await readFile(new URL('index.html',root),'utf8');
const window=new Window({url:'https://shiye.test/',settings:{enableJavaScriptEvaluation:true,disableJavaScriptFileLoading:true}});
window.document.body.innerHTML=html.match(/<body>([\s\S]*)<\/body>/)[1];
stubCanvas(window);
window.console.warn=window.console.warn.bind(window.console);
Object.defineProperty(window.document,'fonts',{value:{load:async()=>[]},configurable:true});
Object.assign(window,{indexedDB,IDBKeyRange,structuredClone});
window.URL.createObjectURL=()=>`blob:shiye-${Math.random()}`;
window.URL.revokeObjectURL=()=>{};
const catalogObservers=[];
window.IntersectionObserver=class{
  constructor(callback){this.callback=callback;}
  observe(element){if(element.classList.contains('catalog-reveal-marker'))catalogObservers.push({element,callback:this.callback});}
  unobserve(){}
  disconnect(){}
};
const revealNext=()=>{
  const observer=catalogObservers.filter(entry=>entry.element.isConnected).at(-1);
  assert.ok(observer,'catalog continuation marker should be observed');
  observer.callback([{target:observer.element,isIntersecting:true}]);
};

const opened=indexedDB.open('shiye-pwa-full-v1',1);
opened.onupgradeneeded=()=>{
  for(const store of ['assets','blobs','series','projects','meta','trash'])opened.result.createObjectStore(store,{keyPath:'id'});
};
const database=await new Promise((resolve,reject)=>{opened.onsuccess=()=>resolve(opened.result);opened.onerror=()=>reject(opened.error);});
const tx=database.transaction(['assets','series','projects'],'readwrite');
const newerSeries={id:'series-1',title:'测试系列',createdAt:'2026-12-03T00:00:00.000Z',updatedAt:'2026-12-03T00:00:00.000Z'};
const olderSeries={id:'series-older',title:'旧系列',createdAt:'2026-01-01T00:00:00.000Z',updatedAt:'2026-12-04T00:00:00.000Z'};
tx.objectStore('series').put(newerSeries);
tx.objectStore('series').put(olderSeries);
const image='data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"/>';
const work=project('缓存作品');
work.isDraft=false;
work.createdAt='2026-12-03T00:00:00.000Z';
work.updatedAt='2026-12-03T00:00:00.000Z';
work.lastOpenedAt='2026-12-02T00:00:00.000Z';
work.coverStaticPath=image;
work.coverBaselineUpdatedAt=work.updatedAt;
tx.objectStore('projects').put(work);
const olderWork=project('旧手帐');
olderWork.isDraft=false;
delete olderWork.createdAt;
olderWork.drafts[0].createdAt='2026-01-01T00:00:00.000Z';
olderWork.updatedAt='2026-12-04T00:00:00.000Z';
olderWork.lastOpenedAt='2026-12-04T00:00:00.000Z';
olderWork.coverStaticPath=image;
olderWork.coverBaselineUpdatedAt=olderWork.updatedAt;
tx.objectStore('projects').put(olderWork);
for(let index=1;index<=45;index++)tx.objectStore('assets').put({
  id:`asset-${index}`,blobId:`image-${index}`,title:`素材 ${index}`,
  staticPath:image,seriesID:'series-1',kind:'sticker',reviewStatus:'ready',
  physicalWidthMM:20,physicalHeightMM:20,tags:[]
});
await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
database.close();
installUiCloudBase(window,{series:[newerSeries,olderSeries],projects:[work,olderWork],
  assets:Array.from({length:45},(_,i)=>({id:`asset-${i+1}`,blobId:`image-${i+1}`,
    title:`素材 ${i+1}`,staticPath:image,seriesID:'series-1',kind:'sticker',
    reviewStatus:'ready',physicalWidthMM:20,physicalHeightMM:20,tags:[]}))});

window.eval(await builtApp(root,html,window));
await waitFor(()=>!!window.document.querySelector('[data-act="series-detail"][data-id="series-1"]'));
assert.equal(window.document.querySelector('.series-grid [data-act="series-detail"]')?.dataset.id,'series-1',
  'series must sort by creation, even when the older series was modified more recently');
assert.match(window.document.querySelector('.catalog-sort-pill')?.textContent||'',/最近创建/);
const nodes=()=>window.document.querySelectorAll('.tree6 .node6');
const viewTrigger=window.document.querySelector('.library-view-trigger');
assert.ok(viewTrigger.previousElementSibling.matches('.more-btn'));
viewTrigger.click();
await waitFor(()=>!!window.document.querySelector('.library-view-menu:not([hidden])'));
window.document.querySelector('[data-view="tree"]').click();
await waitFor(()=>nodes().length===2);
assert.equal(window.document.querySelector('.library-view-trigger').getAttribute('aria-expanded'),'false');
assert.doesNotMatch(window.document.querySelector('#view').textContent,/全部展开|全部折叠/);
nodes()[0].querySelector('.twist').click();
await waitFor(()=>nodes().length>2);
nodes()[0].querySelector('.tree-label').click();
await waitFor(()=>nodes().length===1);
assert.equal(nodes()[0].querySelector('.twist').getAttribute('aria-expanded'),'false');
window.document.querySelector('.sy-parent').click();
await waitFor(()=>nodes().length>2);
assert.equal(nodes()[0].querySelector('.twist').getAttribute('aria-expanded'),'true');
window.document.querySelector('[data-view="group"]').click();
await waitFor(()=>!!window.document.querySelector('.series-grid'));
window.document.querySelector('[data-act="series-detail"][data-id="series-1"]').click();
await waitFor(()=>!!window.document.querySelector('[data-react-page="seriesContents"]'));
assert.equal(window.document.querySelector('.series-detail-cover'),null);
assert.match(window.document.querySelector('.stable .path7').textContent,/测试系列/);
assert.doesNotMatch(window.document.querySelector('.stable .path7').textContent,/COLLECTION|件素材/);
window.document.querySelector('.main-nav [data-route="matching"]').click();
await waitFor(()=>!!window.document.querySelector('.matching-page'));
window.document.querySelector('.main-nav [data-route="library"]').click();
await waitFor(()=>!!window.document.querySelector('.series-grid'));
assert.equal(window.document.querySelector('.matching-page'),null);
window.document.querySelector('[data-act="series-detail"][data-id="series-1"]').click();
await waitFor(()=>!!window.document.querySelector('[data-react-page="seriesContents"]'));
await waitFor(()=>window.document.querySelectorAll('.series-contents [data-act="detail"]').length===40);
assert.equal(window.document.querySelector('.series-contents .catalog-page-controls'),null);
revealNext();
await waitFor(()=>window.document.querySelectorAll('.series-contents [data-act="detail"]').length===45);
window.document.querySelector('.series-contents [data-act="detail"]').click();
await waitFor(()=>!!window.document.querySelector('.detail-page h1'));
assert.equal(window.document.querySelectorAll('.detail-topline [data-act="detail-back"] svg').length,1);
window.document.querySelector('[data-act="detail-back"]').click();
await waitFor(()=>!!window.document.querySelector('[data-react-page="seriesContents"]'));
window.document.querySelector('#series-return').click();
await waitFor(()=>!!window.document.querySelector('[data-act="series-detail"]'));
window.document.querySelector('[data-view="flat"]').click();
await waitFor(()=>window.document.querySelectorAll('.asset-grid [data-act="detail"]').length===40);
assert.equal(window.document.querySelector('[data-act="quick-match-materials"]'),null);
window.document.querySelector('[data-act="match-materials"]').click();
await waitFor(()=>!!window.document.querySelector('.import-empty-inspect'));
assert.match(window.document.querySelector('.import-progress').textContent,/检查照片.*确认处理.*完成/);
assert.match(window.document.querySelector('.import-cancel').textContent,/退出使用/);
window.document.querySelector('[data-act="import-back"]').click();
await waitFor(()=>!!window.document.querySelector('.asset-grid'));
assert.equal(window.document.querySelector('.material-catalog-toolbar .catalog-page-controls'),null);
assert.equal(window.document.querySelector('.catalog-search-count')?.textContent,'45 项');
revealNext();
await waitFor(()=>window.document.querySelectorAll('.asset-grid [data-act="detail"]').length===45);
window.document.querySelector('.asset-grid [data-act="detail"]').click();
await waitFor(()=>!!window.document.querySelector('.detail-page h1'));
assert.ok(window.document.querySelector('.detail-page h1').textContent.trim());
assert.equal(window.document.querySelectorAll('.detail-topline [data-act="detail-back"] svg').length,1);
window.document.querySelector('[data-act="detail-back"]').click();
await waitFor(()=>!!window.document.querySelector('.asset-grid'));
window.document.querySelector('.asset-grid [data-act="detail"][data-id="asset-1"]').click();
await waitFor(()=>!!window.document.querySelector('.detail-page h1'));
assert.ok(window.document.querySelector('.detail-heart'));
assert.ok(window.document.querySelector('.detail-title-row h1'));
assert.equal(window.document.querySelector('.detail-copy > .eyebrow'),null);
assert.equal(window.document.querySelector('.detail-title-row .detail-heart'),window.document.querySelector('.detail-heart'));
const heart=window.document.querySelector('.detail-heart');
heart.click();
await waitFor(()=>heart.getAttribute('aria-pressed')==='true');
heart.click();
await waitFor(()=>heart.getAttribute('aria-pressed')==='false');
window.document.querySelector('.main-nav [data-route="matching"]').click();
await waitFor(()=>!!window.document.querySelector('.matching-page'));
assert.equal(window.document.querySelector('.matching-page').dataset.reactPage,'matching');
assert.match(window.document.querySelector('.match-stage-section .match-panel-head small').textContent,/^\d+件$/);
assert.ok(window.document.querySelector('.match-direction').compareDocumentPosition(
  window.document.querySelector('.match-recommendations'))&window.Node.DOCUMENT_POSITION_FOLLOWING);
assert.ok(window.document.querySelector('#match-content-policy'));
assert.ok(window.document.querySelector('.match-stage-section').compareDocumentPosition(
  window.document.querySelector('.match-recommendations'))&window.Node.DOCUMENT_POSITION_FOLLOWING);
window.document.querySelector('.main-nav [data-route="works"]').click();
await waitFor(()=>!!window.document.querySelector('.works-page'));
assert.equal(window.document.querySelector('.works-grid [data-act="open-project"]')?.dataset.id,work.id,
  'works must sort by creation, even when the older work was opened and modified more recently');
assert.equal(window.document.querySelectorAll('.works-grid [data-act="open-project"] .work-independent-cover').length,2,
  'legacy notebooks use independent covers instead of their first-page snapshots');
assert.equal(window.document.querySelector('.works-page .catalog-sort-pill'),null);
assert.equal(window.document.querySelector('.shelf-head span')?.textContent,'2 本');
window.document.querySelector('.main-nav [data-route="matching"]').click();
await waitFor(()=>!!window.document.querySelector('.matching-page'));
assert.equal(window.document.querySelector('.match-preset-toggle'),null);
assert.equal(window.document.querySelector('#match-text-presentation'),null);
assert.equal(window.document.querySelector('#match-processing'),null);
assert.equal(window.document.querySelectorAll('.match-creative-controls select').length,4);
assert.equal(window.document.querySelector('#match-creation-mode'),null);
assert.ok(window.document.querySelector('#match-ratio option[value="b5-half"]'));
assert.equal(window.document.querySelector('.match-rec .match-material-size')?.textContent,'20 × 20 mm');
window.document.querySelector('.match-rec [data-act="basket"]').click();
await waitFor(()=>!!window.document.querySelector('.match-canvas-scene'));
window.document.querySelector('.match-shelf-tabs [role="tab"]:nth-child(3)').click();
await waitFor(()=>!!window.document.querySelector('.match-rec-select'));
window.document.querySelector('.match-rec-select').click();
await waitFor(()=>!!window.document.querySelector('.match-basket-actions [data-act="match-core"]'));
assert.equal(window.document.querySelector('.match-stage-selection small')?.textContent,'20 × 20 mm');
const matchingStar=window.document.querySelector('.match-basket-actions [data-act="match-core"]');
assert.equal(matchingStar.disabled,false);
assert.equal(matchingStar.getAttribute('aria-pressed'),'false');
window.document.querySelector('.match-shelf-tabs [role="tab"]:nth-child(2)').click();
await waitFor(()=>window.document.querySelector('.match-shelf-tabs [aria-selected="true"]')?.textContent==='全部素材');
assert.equal(window.document.querySelector('.match-shelf-tabs [aria-selected="true"]')?.textContent,'全部素材');
window.document.querySelector('.match-shelf-tabs [role="tab"]:nth-child(3)').click();
await waitFor(()=>window.document.querySelector('.match-shelf-tabs [aria-selected="true"]')?.textContent==='已使用素材');
assert.equal(window.document.querySelector('.match-shelf-tabs [aria-selected="true"]')?.textContent,'已使用素材');
window.document.querySelector('.match-direction-choice').value='美式拼贴';
window.document.querySelector('.match-direction-choice').dispatchEvent(new window.Event('change',{bubbles:true}));
window.document.querySelector('.main-nav [data-route="works"]').click();
await waitFor(()=>!!window.document.querySelector('.works-page'));
const retainedWorkCard=window.document.querySelector(`.works-grid [data-id="${work.id}"]`);
assert.ok(retainedWorkCard);
window.document.querySelector('.main-nav [data-route="library"]').click();
await waitFor(()=>!!window.document.querySelector('.asset-grid'));
window.document.querySelector('.main-nav [data-route="works"]').click();
await waitFor(()=>!!window.document.querySelector('.works-page'));
assert.equal(window.document.querySelector(`.works-grid [data-id="${work.id}"]`),retainedWorkCard,
  'returning to Works must retain existing card and decoded cover nodes');
window.document.querySelector('.main-nav [data-route="library"]').click();
await waitFor(()=>!!window.document.querySelector('.asset-grid'));
assert.equal(window.document.querySelector('#view > .catalog-toolbar')?.parentElement?.id,'view');
window.document.querySelector('#top-settings').click();
await waitFor(()=>!!window.document.querySelector('.settings-list'));
const openSettings=section=>[...window.document.querySelectorAll('[data-act="settings-open"]')]
  .find(button=>button.dataset.val===section).click();
openSettings('导入与识别');
await waitFor(()=>!!window.document.querySelector('[data-react-page="settingsRecognition"]'));
const recognition=window.document.querySelector('#setting-recognition');
recognition.value='physical';
recognition.dispatchEvent(new window.Event('change',{bubbles:true}));
await waitFor(()=>window.document.querySelector('[data-recognition-method-note]').textContent.includes('完整载体'));
window.document.querySelector('[data-act="settings-back"]').click();
await waitFor(()=>!!window.document.querySelector('.settings-list'));
openSettings('界面与素材库');
await waitFor(()=>!!window.document.querySelector('[data-react-page="settingsDisplay"]'));
assert.equal(window.document.querySelector('#setting-page-items'),null);
window.document.querySelector('[data-act="settings-save"]').click();
await waitFor(()=>window.document.querySelectorAll('.asset-grid [data-act="detail"]').length===45);
window.document.querySelector('.stable .library-select-toggle').click();
await waitFor(()=>!!window.document.querySelector('.library-management-tray:not([hidden])'));
const trayButton=label=>[...window.document.querySelectorAll('.library-management-tray:not([hidden]) button')]
  .find(button=>button.textContent.trim()===label);
trayButton('全选页面').click();
await waitFor(()=>window.document.querySelector('.library-management-tray strong')?.textContent.includes('45'));
trayButton('查看所选').click();
await waitFor(()=>window.document.querySelectorAll('.selection-results [data-act="detail"]').length===40);
revealNext();
await waitFor(()=>window.document.querySelectorAll('.selection-results [data-act="detail"]').length===45);
window.document.querySelector('.stable .library-select-toggle').click();
await waitFor(()=>window.document.querySelectorAll('.asset-grid [data-act="detail"]').length===45);
window.document.querySelector('#top-settings').click();
await waitFor(()=>!!window.document.querySelector('.settings-list'));
openSettings('AI 与创作');
await waitFor(()=>!!window.document.querySelector('[data-react-page="settingsAI"]'));
assert.equal(window.document.querySelector('#setting-ai-turns'),null);
const model=window.document.querySelector('#setting-ai-model');
model.value='__custom__';
model.dispatchEvent(new window.Event('change',{bubbles:true}));
await waitFor(()=>window.document.querySelector('#setting-ai-model')?.value==='__custom__');
const provider=window.document.querySelector('#setting-ai-provider');
provider.value='glm';
provider.dispatchEvent(new window.Event('change',{bubbles:true}));
await waitFor(()=>window.document.querySelector('#setting-ai-model')?.value==='glm-5v-turbo');
assert.equal(window.document.querySelector('#setting-ai-custom-model').value,'glm-5v-turbo');
assert.equal(window.document.querySelector('#setting-ai-endpoint').value,'https://open.bigmodel.cn/api/paas/v4/chat/completions');
assert.match(window.document.querySelector('#ai-model-group').textContent,/自动发送素材封面/);
const modelID=window.document.querySelector('#setting-ai-custom-model');
Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(modelID,'my-private-model');
modelID.dispatchEvent(new window.Event('input',{bubbles:true}));
await waitFor(()=>window.document.querySelector('#setting-ai-model')?.value==='__custom__');
const endpoint=window.document.querySelector('#setting-ai-endpoint');
Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(endpoint,'https://example.test/chat/completions');
endpoint.dispatchEvent(new window.Event('input',{bubbles:true}));
await waitFor(()=>window.document.querySelector('#setting-ai-provider')?.value==='custom');
window.document.querySelector('.main-nav [data-route="library"]').click();
await waitFor(()=>!!window.document.querySelector('.asset-grid'));
window.document.querySelector('[data-view="group"]').click();
await waitFor(()=>!!window.document.querySelector('.series-grid'));
window.document.querySelector('[data-act="series-detail"][data-id="series-1"]').click();
await waitFor(()=>!!window.document.querySelector('[data-react-page="seriesContents"]'));
window.document.querySelector('.more-btn').click();
  await waitFor(()=>!!window.document.querySelector('#series-add-assets'));
  window.document.querySelector('#series-add-assets').click();
await waitFor(()=>!!window.document.querySelector('[data-selection-mode="series-add"]'));
assert.ok(window.document.querySelector('.library-management-tray[data-selection-mode="series-add"]'));
assert.deepEqual([...window.document.querySelectorAll('[data-selection-mode="series-add"]>button')].map(button=>button.textContent),
  ['全选页面','清空选择','查看所选','加入系列']);
assert.equal(window.document.querySelector('[data-view="flat"]').getAttribute('aria-pressed'),'true');
window.document.querySelector('[data-view="group"]').click();
await waitFor(()=>!!window.document.querySelector('.series-grid'));
assert.ok(window.document.querySelector('[data-selection-mode="series-add"]'));
window.document.querySelector('[data-act="series-detail"][data-id="series-1"]').click();
await waitFor(()=>!!window.document.querySelector('[data-react-page="seriesContents"]'));
window.document.querySelector('.series-contents [data-act="detail"]').click();
await waitFor(()=>window.document.querySelector('[data-selection-mode="series-add"]')?.textContent.includes('本次选中 1 件'));
window.document.querySelector('#series-return').click();
await waitFor(()=>!!window.document.querySelector('.series-grid'));
assert.equal(window.document.querySelector('.stable .library-select-toggle')?.textContent,'取消');
window.document.querySelector('[data-view="flat"]').click();
await waitFor(()=>!!window.document.querySelector('.asset-grid'));
assert.equal(window.document.querySelector('.stable .library-select-toggle')?.textContent,'取消');
assert.match(window.document.querySelector('[data-selection-mode="series-add"]').textContent,/本次选中 1 件/);
window.document.querySelector('.stable .series-add-cancel').click();
await waitFor(()=>!!window.document.querySelector('[data-react-page="seriesContents"]'));
await waitFor(()=>window.document.querySelector('.stable .library-select-toggle')?.textContent==='选择');
assert.equal(window.document.querySelector('[data-selection-mode="series-add"]'),null);
assert.equal(window.document.querySelector('.series-contents .asset-grid [aria-pressed="true"]'),null);
// The same cancel control must also clear the picker from the series list and
// from the originating series detail, not merely hide one page's button.
for(const location of ['series','detail']){
  window.document.querySelector('.more-btn').click();
  await waitFor(()=>!!window.document.querySelector('#series-add-assets'));
  window.document.querySelector('#series-add-assets').click();
  await waitFor(()=>!!window.document.querySelector('[data-selection-mode="series-add"]'));
  assert.match(window.document.querySelector('[data-selection-mode="series-add"]').textContent,/本次选中 0 件/);
  window.document.querySelector('[data-view="group"]').click();
  await waitFor(()=>!!window.document.querySelector('.series-grid'));
  if(location==='detail'){
    window.document.querySelector('[data-act="series-detail"][data-id="series-1"]').click();
    await waitFor(()=>!!window.document.querySelector('[data-react-page="seriesContents"]'));
  }
  const cancel=window.document.querySelector('.stable .series-add-cancel');
  assert.equal(cancel?.textContent,'取消');
  cancel.click();
  await waitFor(()=>!!window.document.querySelector('[data-react-page="seriesContents"]')&&
    !window.document.querySelector('[data-selection-mode="series-add"]'));
  assert.equal(window.document.querySelector('.stable .library-select-toggle')?.textContent,'选择');
  assert.equal(window.document.querySelector('.series-contents .asset-grid [aria-pressed="true"]'),null);
}
console.log('React route smoke: catalog paging, detail, favorite, settings interactions and route ownership');
process.exit(0);
