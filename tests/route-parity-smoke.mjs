import {Window} from 'happy-dom';
import {stubCanvas} from './dom-canvas-stub.mjs';
import {builtApp,waitFor} from './built-app.mjs';
import {indexedDB,IDBKeyRange} from 'fake-indexeddb';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const root=new URL('../dist/',import.meta.url);
const html=await readFile(new URL('index.html',root),'utf8');
const win=new Window({url:'https://shiye.test/',settings:{enableJavaScriptEvaluation:true,disableJavaScriptFileLoading:true}});
win.document.body.innerHTML=html.match(/<body>([\s\S]*)<\/body>/)[1];
stubCanvas(win);
Object.defineProperty(win.document,'fonts',{value:{load:async()=>[]},configurable:true});
win.indexedDB=indexedDB;win.IDBKeyRange=IDBKeyRange;
win.structuredClone=structuredClone;
installUiCloudBase(win);
win.URL.createObjectURL=()=>`blob:test-${Math.random()}`;win.URL.revokeObjectURL=()=>{};
win.eval(await builtApp(root,html,win));
await new Promise(resolve=>setTimeout(resolve,500));
const $=selector=>{const el=win.document.querySelector(selector);assert.ok(el,`missing ${selector}`);return el;};
const click=selector=>$(selector).click();
const waitForEditor=async()=>{for(let i=0;i<500;i++){
  if(win.document.body.classList.contains('editing'))return;
  await new Promise(resolve=>setTimeout(resolve,20));
}throw Error('Editor did not open: '+(win.document.querySelector('[role="alert"]')?.textContent||''));};
click('[data-route="works"]');
click('#work-create');
await waitFor(()=>!!win.document.querySelector('#blank-create-confirm'));
assert.match(win.document.querySelector('#blank-paper-size').closest('label').textContent,/创建后不可更改/);
assert.match(win.document.querySelector('#project-meta-title').closest('label').textContent,/手帐名称/);
click('#blank-create-confirm');
await waitForEditor();
click('.swift-editor-head [data-act="back-works"]');
await waitFor(()=>!!win.document.querySelector('.journal-fan'));
click('.journal-reader>footer');
await waitFor(()=>win.document.querySelector('#view').dataset.renderedRoute==='works');
assert.equal(win.document.querySelectorAll('.card[data-act="open-project"]').length,1,
  'a new empty notebook remains available as a destination for drafted pages');
click('#work-create');
await waitFor(()=>!!win.document.querySelector('#blank-create-confirm'));
click('#blank-create-confirm');
await waitForEditor();
click('.swift-editor-toolbar [data-act="tool"][data-val="shape"]');
await waitFor(()=>!!win.document.querySelector('[data-shape-kind]'));
click('[data-shape-kind]');
click('.mobile-editor-more');
await waitFor(()=>!!win.document.querySelector('.mobile-editor-more-menu button'));
assert.deepEqual([...win.document.querySelectorAll('.mobile-editor-more-menu button')].map(button=>button.textContent),
  ['将此页移至...','在此页前插入','在此页后插入',
    '导出本页','导出全部','存为我的模板','删除本页']);
click('.mobile-editor-more');
click('.swift-editor-head [data-act="back-works"]');
await waitFor(()=>!!win.document.querySelector('.journal-fan'));
click('.journal-reader>footer');
await waitFor(()=>win.document.querySelector('#view').dataset.renderedRoute==='works');
assert.ok($('.card[data-act="open-project"]'));


for(const [width,height] of [[320,640],[390,844],[700,1024],[768,1024],[1024,768],[1440,900],[2560,1440]]){
  win.innerWidth=width;win.innerHeight=height;win.dispatchEvent(new win.Event('resize'));
  assert.ok($('.main-nav [data-route="library"]'));
  assert.ok($('.main-nav [data-route="matching"]'));
  assert.ok($('.main-nav [data-route="works"]'));
  assert.ok($('#top-settings'));
  click('[data-route="library"]');
  // Materials remembers its last tab when returning from Works/Matching.
  if(!win.document.querySelector('.series-grid'))click('[data-view="group"]');
  assert.ok($('.series-grid'));
  click('[data-view="flat"]');assert.ok($('.asset-grid .action-card'));
  click('[data-route="matching"]');click('[data-route="works"]');click('[data-route="library"]');
  assert.ok($('.asset-grid .action-card'),'Returning to Materials preserves All Materials');

  assert.equal(win.document.querySelectorAll('[data-act="detail"]').length,0);
  click('[data-route="matching"]');assert.ok($('.matching-page'));
  assert.ok(!$('.matching-page').textContent.includes('全库搭配实验'));
  assert.equal(win.document.querySelector('[data-act="match-export-gpt"]'),null,'AI export is hidden');
  assert.equal(win.document.querySelector('[data-act="match-import-gpt"]'),null,'AI result import is hidden');
  assert.equal(win.document.querySelector('[data-act="match-generate"]'),null,'AI creation is hidden');
  assert.equal($('[data-act="create-from-basket"]').disabled,false,'manual creation can start with a blank page');
  click('[data-route="works"]');assert.ok($('.works-grid'));
  assert.equal(win.document.querySelector('.works-page :is(.swift-tabs,#work-search,.material-topbar-select)'),null);
  assert.ok(win.document.querySelector('.shelf-head #work-create:not([hidden])'));
  assert.ok($('.card[data-act="open-project"]'));
  await waitFor(()=>!!win.document.querySelector('.work-card-more'));
  $('.card[data-act="open-project"]').dispatchEvent(new win.MouseEvent('contextmenu',{bubbles:true}));
  await waitFor(()=>!!win.document.querySelector('#project-meta-save'));
  assert.equal(win.document.querySelector('[role="dialog"]').getAttribute('aria-label'),'手帐信息');
  assert.equal(win.document.querySelector('.project-paper-size').textContent.includes('创建后不可更改'),false);
  assert.match(win.document.querySelector('.project-paper-size').textContent,/手帐规格：(单页|双页) ·/);
  assert.match(win.document.querySelector('#project-meta-save').textContent,/保存手帐信息/);
  assert.equal(win.document.querySelector('#project-meta-template'),null);
  assert.equal(win.document.querySelector('#project-meta-used'),null);
  assert.ok($('#project-meta-introduction'));
  click('#project-meta-save');
  assert.equal(win.document.querySelector('#works-template-library'),null);
  click('#work-import');assert.ok($('.import-nav'));
  assert.ok($('.import-empty-inspect [data-act="select-file"]'));
  assert.equal(win.document.querySelector('.import-empty-inspect .import-photo-tools'),null);
  click('[data-act="import-exit"]');
  click('[data-act="open-project"]');await waitFor(()=>!!win.document.querySelector('.journal-fan'));
  assert.equal(win.document.querySelector('.swift-editor-workspace'),null);
  click('.journal-modes button:last-child');
  await waitFor(()=>!!win.document.querySelector('.work-page-select'));
  click('.work-page-select');
  await waitFor(()=>!!win.document.querySelector('.swift-editor-workspace'));
  await waitFor(()=>!!win.document.querySelector('.journal-tray .tray-section'));
  const tray=$('.journal-tray');
  assert.equal(tray.dataset.docked,String(width>=700));
  const rail=width<700?'.mobile-journal-tools':'.desktop-journal-tools';
  assert.equal(win.document.querySelectorAll('.swift-editor-toolbar').length,1);
  click(rail+' [data-val=pen]');
  await waitFor(()=>!!win.document.querySelector('.journal-tray .desk-slider'));
  assert.equal($('.journal-tray'),tray);
  assert.equal(win.document.querySelector('.studio-options'),null);
  assert.equal(win.document.querySelector('.swift-editor-toolbar .canvas-context-tools'),null);
  assert.equal(tray.querySelectorAll('.desk-samples svg').length,3);
  for(const [tool,label,modes] of [
    ['eraser','橡皮擦模式',['精细','局部','整笔']],
    ['highlighter','荧光笔模式',['自由绘制','直线绘制']]
  ]){
    click(rail+' [data-val='+tool+']');
    const group='.desk-options[aria-label="'+label+'"]';
    await waitFor(()=>!!tray.querySelector(group));
    const buttons=[...tray.querySelectorAll(group+' button')];
    assert.deepEqual(buttons.map(button=>button.textContent),modes);
    assert.equal(tray.querySelector('.desk-samples,svg,img'),null);
    if(tool==='eraser')assert.ok(tray.querySelector('[aria-label="擦除范围"]'));
    for(const index of [modes.length-1,0]){
      buttons[index].click();
      await waitFor(()=>buttons[index].getAttribute('aria-pressed')==='true');
    }
  }
  click(rail+' [data-val=layers]');
  await waitFor(()=>!!tray.querySelector('.scene-layer-tree'));
  assert.equal(tray.querySelector('.desk-title'),null);
  assert.ok(tray.querySelector('.scene-layer-tree-toolbar'));
  click(rail+' [data-val=lasso]');
  await waitFor(()=>win.document.querySelectorAll('.desk-filters button').length===4);
  click(rail+' [data-val=text]');
  await waitFor(()=>!!win.document.querySelector('.desk-format [aria-label="粗体"]'));
  if(width===390||width===1024){
    const page=$('#canvas-page');
    const bounds=()=>[page.style.width,page.style.height,tray.style.height];
    const before=bounds();
    const keyboard=win.document.createElement('textarea');
    keyboard.dataset.fabric='textarea';
    win.document.body.append(keyboard);
    keyboard.focus();
    for(const h of [height-260,height-340,height]){
      win.innerHeight=h;win.dispatchEvent(new win.Event('resize'));
      await new Promise(resolve=>setTimeout(resolve,40));
      assert.deepEqual(bounds(),before,'Keyboard resize must preserve page and tray dimensions');
    }
    keyboard.blur();keyboard.remove();
  }
  click(rail+' [data-val=select]');
  await waitFor(()=>!!win.document.querySelector('.journal-tray [data-tool=match]'));
  const canvas=$('#canvas-page');
  assert.ok(Number.isFinite(parseFloat(canvas.style.width))&&parseFloat(canvas.style.width)>0);
  assert.ok(Number.isFinite(parseFloat(canvas.style.height))&&parseFloat(canvas.style.height)>0);
  assert.ok($('.swift-editor-toolbar'));
  click('.swift-editor-head [data-act="back-works"]');
await waitFor(()=>!!win.document.querySelector('.journal-fan'));
click('.journal-reader>footer');
  await waitFor(()=>win.document.querySelector('#view').dataset.renderedRoute==='works');
  click('#top-settings');assert.ok($('.settings-list'));
  for(const label of ['AI 与创作','导入与识别','界面与素材库','数据与诊断']){
    [...win.document.querySelectorAll('[data-act="settings-open"]')].find(el=>el.dataset.val===label).click();
    await waitFor(()=>!!win.document.querySelector('.settings-detail'));
    click('[data-act="settings-back"]');
    await waitFor(()=>!!win.document.querySelector('.settings-list'));
  }
  click('[data-act="settings-back"]');
  if(width===2560){
    click('[data-route="library"]');
    click('[data-view="flat"]');
    click('[data-act="match-materials"]');
    assert.equal(win.document.querySelector('#view').dataset.renderedRoute,'import');
    assert.ok(win.document.querySelector('.import-nav'),'material matching uses a page');
    assert.equal(win.document.querySelector('#modal').open,false);
    click('.import-back');
    await waitFor(()=>win.document.querySelector('#view').dataset.renderedRoute==='library');
  }
}
await win.happyDOM.abort();
console.log('Route parity smoke: 7 viewports, empty collection, matching, works, import, editor and 4 settings sections');
