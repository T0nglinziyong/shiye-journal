import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Window} from 'happy-dom';
import {indexedDB,IDBKeyRange} from 'fake-indexeddb';
import {project} from '../src/domain.js';
import {stubCanvas} from './dom-canvas-stub.mjs';
import {builtApp,waitFor} from './built-app.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

// Run after VITE_SHIYE_SITE_MODE=public VITE_SHIYE_ENABLE_CREATION_PREVIEW=1 npm run build:ui.
const root=new URL('../dist/',import.meta.url),html=await readFile(new URL('index.html',root),'utf8');
const win=new Window({url:'https://shiye-journal-dev.example/',settings:{enableJavaScriptEvaluation:true,disableJavaScriptFileLoading:true}});
win.document.body.innerHTML=html.match(/<body>([\s\S]*)<\/body>/)[1];
stubCanvas(win);win.confirm=()=>true;
Object.defineProperty(win.document,'fonts',{value:{load:async()=>[]},configurable:true});
Object.assign(win,{indexedDB,IDBKeyRange,structuredClone});
const work=project('预览手帐');work.isDraft=false;
const cloud=installUiCloudBase(win,{projects:[work],assets:[{id:'dev-asset',blobId:'dev-blob',
  staticPath:'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="40" height="40"/%3E',
  title:'预览贴纸',kind:'sticker',role:'accent',physicalWidthMM:30,physicalHeightMM:30,
  stockCount:1,reviewStatus:'ready',usageStatus:'unused',createdAt:'2026-12-03T00:00:00.000Z'}]});
win.URL.createObjectURL=()=>`blob:dev-${Math.random()}`;win.URL.revokeObjectURL=()=>{};
win.eval(await builtApp(root,html,win));
await waitFor(()=>!!win.document.querySelector('.series-grid'));
const $=selector=>{const node=win.document.querySelector(selector);assert.ok(node,`missing ${selector}`);return node;};
const waitUpTo=async(predicate,label)=>{
  for(let i=0;i<250;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,40));}
  throw Error(`${label}: sync=${win.document.querySelector('#sync-indicator')?.getAttribute('data-status')||'missing'}; toast=${win.document.querySelector('#toast')?.textContent||'none'}; asset=${win.document.querySelector('.match-rec[data-match-asset="dev-asset"]')?.textContent?.slice(0,100)||'no asset row'}`);
};
// The initial cloud refresh restores the matching session after the first
// catalog render. Interacting before that restore can discard a basket click.
await waitUpTo(()=>win.document.querySelector('#sync-indicator')?.getAttribute('data-status')==='synced',
  'Initial account and matching state did not finish loading');
$('[data-route="works"]').click();
await waitFor(()=>!!win.document.querySelector('.works-page'));
assert.deepEqual([...win.document.querySelectorAll('.works-page .swift-tabs button')].map(node=>node.textContent),
  ['手帐','最近删除']);
assert.ok(win.document.querySelector('[data-act="open-project"]'));
$('[data-route="matching"]').click();
await waitFor(()=>!!win.document.querySelector('.matching-page'));
assert.equal(win.document.querySelector('[data-act="match-generate"]'),null);
for(const action of ['match-export-gpt','match-import-gpt'])
  assert.equal(win.document.querySelector(`[data-act="${action}"]`),null);
assert.equal(win.document.querySelector('.manual-layout-dialog'),null);
win.document.querySelector('.match-shelf-tabs [role="tab"]:nth-child(2)').click();
await waitUpTo(()=>win.document.querySelector('.match-shelf-tabs [role="tab"]:nth-child(2)')?.getAttribute('aria-selected')==='true',
  'All-materials shelf did not open');
await waitUpTo(()=>!!win.document.querySelector('.match-rec[data-match-asset="dev-asset"] [data-act="basket"]'),
  'Fixture material did not appear on shelf');
win.document.querySelector('.match-rec[data-match-asset="dev-asset"] [data-act="basket"]').click();
await waitUpTo(()=>!$('[data-act="create-from-basket"]').disabled,'Manual creation did not become available');
$('[data-act="match-canvas-enter"]').click();
await waitUpTo(()=>!!win.document.querySelector('#canvas-page'),'Matching canvas did not open');
assert.equal(win.document.querySelector('.swift-auto-saved').textContent,'本机暂存 · 添加到手帐本后同步');
assert.equal(win.document.querySelector('.editor-page-overview-trigger'),null);
assert.equal(win.document.querySelector('.editor-page-counter'),null);
$('.mobile-editor-more').click();
await waitUpTo(()=>!!win.document.querySelector('.mobile-editor-more-menu'),'Matching canvas menu did not open');
assert.deepEqual([...win.document.querySelectorAll('.mobile-editor-more-menu>button')].map(button=>button.textContent.trim()),
  ['将此页添加至…','导出本页']);
$('[data-act="back-works"]').click();
await waitUpTo(()=>!!win.document.querySelector('.matching-page'),'Matching canvas did not return to matching');
assert.ok(win.document.querySelector('.match-canvas-scene-hit'),'Temporary material was not retained');
win.document.querySelector('.match-canvas-scene-hit').click();
await waitUpTo(()=>!!win.document.querySelector('.match-canvas-scene-hit.active .match-stage-transform'),
  'Scene preview lost its scale/rotate handle after returning from the canvas');
win.document.querySelector('.match-shelf-tabs [role="tab"]:nth-child(3)').click();
await waitUpTo(()=>!!win.document.querySelector('.match-rec[data-match-asset="dev-asset"]'),
  'Used-material shelf did not derive its contents from the Scene');
assert.ok(win.document.querySelector('.match-rec[data-match-asset="dev-asset"].active'),
  'Canvas selection did not select the same material in the shelf');
win.document.querySelector('.match-canvas-scene-hit').click();
win.document.querySelector('.match-rec-select').click();
await waitUpTo(()=>!!win.document.querySelector('.match-canvas-scene-hit.active'),
  'Used-material shelf did not select its Scene node');
assert.deepEqual([...cloud.records.keys()].filter(key=>key.startsWith('projects:')),[`projects:${work.id}`],
  'temporary matching canvas must not create a cloud project');
$('[data-act="create-from-basket"]').click();
await waitUpTo(()=>!!win.document.querySelector('.matching-target-list'),'Manual creation did not open the target picker');
win.document.querySelector('.matching-target-list button').click();
await waitUpTo(()=>!!win.document.querySelector('#canvas-page'),'Manual creation did not copy into the notebook');
assert.equal(win.document.querySelector('.manual-layout-dialog'),null);
console.log('Dev creation preview: works and matching available, AI entries disabled, manual creation opens without templates');
await win.happyDOM.abort();process.exit(0);
