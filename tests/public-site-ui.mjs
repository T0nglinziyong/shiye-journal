import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Window} from 'happy-dom';
import {indexedDB,IDBKeyRange} from 'fake-indexeddb';
import {stubCanvas} from './dom-canvas-stub.mjs';
import {builtApp,waitFor} from './built-app.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

// Run after VITE_SHIYE_SITE_MODE=public npm run build.
const root=new URL('../dist/',import.meta.url);
const html=await readFile(new URL('index.html',root),'utf8');
const win=new Window({url:'https://shiyejournal.vip/',settings:{enableJavaScriptEvaluation:true,disableJavaScriptFileLoading:true}});
win.document.body.innerHTML=html.match(/<body>([\s\S]*)<\/body>/)[1];
stubCanvas(win);
win.console.warn=win.console.warn.bind(win.console);
Object.defineProperty(win.document,'fonts',{value:{load:async()=>[]},configurable:true});
win.indexedDB=indexedDB;win.IDBKeyRange=IDBKeyRange;win.structuredClone=structuredClone;
installUiCloudBase(win,{assets:[{id:'public-asset',blobId:'public-blob',
  staticPath:'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="20" height="30"/%3E',
  title:'测试纸张',kind:'paper',role:'background',physicalWidthMM:50,physicalHeightMM:70,
  stockCount:3,reviewStatus:'ready',usageStatus:'unused',materialTags:['和纸'],
  createdAt:'2026-11-30T00:00:00.000Z'}]});
win.URL.createObjectURL=()=>`blob:test-${Math.random()}`;win.URL.revokeObjectURL=()=>{};
win.eval(await builtApp(root,html,win));
await waitFor(()=>!!win.document.querySelector('.series-grid'));
const $=selector=>win.document.querySelector(selector);
assert.equal($('.catalog-toolbar .unified-page-heading'),null);
assert.ok($('.main-nav'));
for(const route of ['works','matching','data']){
  $(`[data-route="${route}"]`).click();
  assert.equal($('#toast').textContent,'功能开发中，敬请期待');
  assert.ok($('.series-grid'));
}
assert.ok($('.main-nav-add'));
assert.ok($('#top-settings'));
assert.ok($('#sync-indicator'));
assert.equal($('#top-basket'),null);
assert.equal($('#save-state'),null);
await waitFor(()=>!!$('.cloud-account-trigger'));
assert.ok($('.cloud-account-trigger'));
$('.cloud-account-trigger').click();
await waitFor(()=>!!win.document.querySelector('[role="dialog"][aria-label="我的账号"]'));
assert.ok(win.document.querySelector('[role="dialog"][aria-label="我的账号"]'));
assert.doesNotMatch(win.document.querySelector('[aria-label="我的账号"]').textContent,/CloudBase|平台状态/);
const accountPanel=win.document.querySelector('.cloud-account-panel');
win.document.querySelector('.cloud-account-options button:nth-child(2)').click();
await waitFor(()=>!!win.document.querySelector('[role="dialog"][aria-label="资料概览"]'));
assert.equal(win.document.querySelectorAll('.cloud-admin-backdrop').length,1);
assert.equal(win.document.querySelector('.cloud-account-panel'),accountPanel);
await waitFor(()=>/3\.0 KB/.test(win.document.querySelector('.cloud-account-panel').textContent));
assert.match(win.document.querySelector('.cloud-account-panel').textContent,/图片文件.*云端文件合计/s);
win.document.querySelector('[aria-label="资料概览"] .cloud-account-footer button').click();
await waitFor(()=>!!win.document.querySelector('[role="dialog"][aria-label="我的账号"]'));
win.document.querySelector('[aria-label="我的账号"] .cloud-account-footer button').click();
$('.swift-tabs button:nth-child(2)').click();
await waitFor(()=>!!$('.asset-grid'));
assert.equal($('.catalog-toolbar .unified-page-heading'),null);
assert.equal($('[data-act="match-materials"]'),null);
assert.match($('[data-id="public-asset"] .asset-card-meta').textContent,/50 × 70 mm.*余量 3/);
$('.catalog-sort-pill').click();
await waitFor(()=>!!win.document.querySelector('.catalog-sort-options'));
assert.ok([...win.document.querySelectorAll('.catalog-sort-options button')]
  .some(button=>button.textContent.trim()==='相关度'));
$('.catalog-sort-pill').click();
$('.catalog-control-row .catalog-pill:not(.catalog-sort-pill)').click();
await waitFor(()=>!!$('.catalog-filter-options'));
assert.doesNotMatch($('.catalog-control-popover').textContent,/预设/);
$('.catalog-control-row .catalog-pill:not(.catalog-sort-pill)').click();
assert.equal($('[data-card-revision*="shiye-creative-preset"]'),null);
$('[data-id="public-asset"]').click();
await waitFor(()=>!!$('.detail-facts'));
const facts=[...win.document.querySelectorAll('.detail-facts small')].map(node=>node.textContent);
assert.deepEqual(facts,['真实尺寸','素材类型','主要作用','材质与质感','剩余库存','使用次数']);
assert.match($('.detail-facts').textContent,/3 件.*0 次/);
assert.equal($('[data-act="detail-check"]'),null);
assert.equal($('[data-act="detail-match"]'),null);
assert.equal($('[data-act="asset-print-pdf"]')?.textContent,'去导出');
$('[data-act="detail-edit"]').click();
await waitFor(()=>!!$('#asset-title'));
assert.ok($('#asset-seriesID').closest('.material-info-panel')===
  $('#asset-title').closest('.material-info-panel'));
for(const id of ['asset-template-use-notes','asset-layoutFits','asset-reviewStatus','asset-usageStatus'])
  assert.equal($('#'+id),null);
$('.asset-editor-tabs button:nth-child(2)').click();
assert.equal($('#asset-usage-count').value,'0');
assert.equal($('#asset-stock-count').value,'3');
$('#asset-dialog-close').click();
$('[data-act="detail-back"]').click();
await waitFor(()=>!!$('.asset-grid'));
$('.swift-tabs button:first-child').click();
await waitFor(()=>!!$('.series-grid'));
$('.series-entry').click();
await waitFor(()=>!!$('#series-name'));
assert.ok($('#series-about'));
assert.ok($('#series-cover-layout'));
assert.equal($('#series-style-tags'),null);
assert.equal($('#series-semantic-tags'),null);
assert.equal($('#series-auto-cover'),null);
$('#series-cancel').click();
$('.swift-tabs button:nth-child(2)').click();
await waitFor(()=>!!$('.asset-grid'));
$('.main-nav-add').click();
await waitFor(()=>!!$('.shell-add-sheet'));
[...win.document.querySelectorAll('.shell-add-option')].find(button=>button.textContent.includes('使用素材')).click();
await waitFor(()=>!!$('.import-nav'));
assert.equal($('.import-inspect h1'),null);
assert.equal($('.import-empty-inspect .import-photo-tools'),null);
assert.ok($('.import-empty-inspect [data-act="select-file"]').classList.contains('primary'));
assert.ok($('.import-empty-inspect .import-demo-preview img').getAttribute('src').includes('journal-demo'));
assert.match($('.import-progress').textContent,/检查照片.*确认处理.*完成/);
assert.doesNotMatch($('.import-progress').textContent,/作品/);
$('[data-act="import-back"]').click();
await waitFor(()=>!!$('.asset-grid'));
$('.main-nav-add').click();
await waitFor(()=>!!$('.shell-add-sheet'));
[...win.document.querySelectorAll('.shell-add-option')].find(button=>button.textContent.includes('导入素材')).click();
await waitFor(()=>!!$('.import-nav'));
assert.ok($('.import-empty-inspect .import-demo-preview img').getAttribute('src').includes('paper-demo'));
$('[data-act="import-back"]').click();
await waitFor(()=>!!$('.asset-grid'));
$('#top-settings').click();
await waitFor(()=>!!$('.settings-list'));
assert.doesNotMatch($('.settings-list').textContent,/AI 与创作/);
const recognition=[...win.document.querySelectorAll('[data-act="settings-open"]')]
  .find(button=>button.textContent.includes('导入与识别'));
recognition.click();
await waitFor(()=>!!$('#setting-paper-size'));
assert.equal($('#setting-recognition'),null);
assert.doesNotMatch($('#view').textContent,/素材识别方法|自动整理作品|重复孔洞恢复|SAM|Lab 色差边缘/);
$('.settings-toolbar [data-act="settings-back"]').click();
await waitFor(()=>!!$('.settings-list'));
[...win.document.querySelectorAll('[data-act="settings-open"]')]
  .find(button=>button.textContent.includes('数据与诊断')).click();
await waitFor(()=>!!$('#view [data-react-page="settingsData"]'));
assert.match($('#view').textContent,/完整备份/);
assert.doesNotMatch($('#view').textContent,/最近删除/);
assert.doesNotMatch($('#view').textContent,/pgvector|生成诊断|账号安全清空/);
await win.happyDOM.abort();
console.log('Public materials site UI passed');
