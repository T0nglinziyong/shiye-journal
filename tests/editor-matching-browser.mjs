// Run against the repository's isolated browser-test Vite build.
import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';
const b=await browserHarness('shiye-editor-matching',process.env.SHIYE_TEST_URL||'http://127.0.0.1:5192');
const {evaluate,command,wait,click,sleep}=b;
const picker='.swift-material-picker',match='[data-material-tab=match]',open='[data-val=material]';
const first='[data-material-id=first]',next='[data-material-id=next]',quick='[data-popover-anchor=editor-match]';
const choose=async(label,value)=>{
  await evaluate(`(()=>{const el=document.querySelector('select[aria-label="${label}"]');el.value="${value}";el.dispatchEvent(new Event("change",{bubbles:true}));})()`);
};
try{
  await wait('.series-grid');
  await evaluate(`(async()=>{
    const db=await new Promise(resolve=>{const q=indexedDB.open('shiye-pwa-full-v1');q.onsuccess=()=>resolve(q.result)});
    const tx=db.transaction(['assets','blobs'],'readwrite');
    for(const [id,title,color] of [['first','草莓','red'],['next','咖啡','brown'],['other','相机','blue']]){
      tx.objectStore('assets').put({id,blobId:id,title,kind:'sticker',reviewStatus:'ready',
        physicalWidthMM:30,physicalHeightMM:30,tags:['午后'],supply:{quantity:1},createdAt:new Date().toISOString()});
      tx.objectStore('blobs').put({id,data:new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><circle cx="30" cy="30" r="25" fill="'+color+'"/></svg>'],{type:'image/svg+xml'})});
    }
    await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});db.close();
  })()`);
  // CDP acknowledges reload before the previous document is detached.
  await evaluate('document.documentElement.dataset.beforePickerReload="1"');
  await command('Page.reload');
  await wait('html:not([data-before-picker-reload]) .series-grid');
  await click('[data-route=works]','#work-create');
  await click('#work-create','#blank-create-confirm');await click('#blank-create-confirm','.upper-canvas');
  await click(open,picker);await click(match,first);await click(first,quick);
  await evaluate('window.originalCanvas=document.querySelector(".upper-canvas")');
  for(const [width,height] of [[320,640],[390,844],[820,1060],[1366,875]]){
    await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<700});
    await sleep(150);await click(quick,picker);await wait(next);await sleep(100);
    assert.equal(await evaluate(`document.querySelector('[aria-label="搭配依据"]').value`),'focus');
    assert.equal(await evaluate(`!!document.querySelector('${picker} ${first}')`),false);
    assert.ok(await evaluate(`[...document.querySelectorAll('.swift-material-picker [data-material-tab],${quick}')].every(n=>{
      const r=n.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&n.scrollWidth<=n.clientWidth+1})`),'controls fit at '+width);
    await choose('搭配方向','主题呼应');await click(quick);
  }
  await click(quick,next);await choose('搭配依据','replace');
  await evaluate('window.confirm=()=>false');await click(next);
  assert.ok(await evaluate(`!!document.querySelector('${picker}')`));
  await evaluate('window.confirm=()=>true');await click(next);await click(open,picker);await wait(next);
  assert.equal(await evaluate(`!!document.querySelector('${picker} ${first}')`),false);
  await click(open);await click('[data-act=undo]');await click(open,picker);await wait(first);await click(open);
  await click('[data-val=pen]');await click(open,picker);await click(match,next);
  await click(next,'[data-val=pen][aria-pressed=true]');
  await click(open,picker);await wait(next);await wait(first);
  await click(match,'[data-material-id=other]');
  assert.equal(await evaluate(`!!document.querySelector('${picker} ${next}')`),false);
  assert.ok(await evaluate('window.originalCanvas===document.querySelector(".upper-canvas")'));
  // Drop from recommendations on a zoomed canvas, then read without moving
  // the editor or creating another draft at the end of the book.
  await click(open);await click('[data-val=select]');await click(open,picker);
  await click('[aria-label="固定面板"]');await click(match,'[data-material-id=other]');
  await sleep(200);
  const point=(selector,fx=.5,fy=.5)=>evaluate('(()=>{const r=document.querySelector('+JSON.stringify(selector)+').getBoundingClientRect();return {x:r.left+r.width*'+fx+',y:r.top+r.height*'+fy+'}})()');
  const mouse=(type,p,attrs={})=>command('Input.dispatchMouseEvent',{type,...p,...attrs});
  const width=()=>evaluate('document.querySelector(".upper-canvas").getBoundingClientRect().width');
  const original=await width();
  await mouse('mouseWheel',await point('.upper-canvas'),{deltaY:-120,deltaX:0,modifiers:2});
  await sleep(150);assert.ok(await width()>original);
  const from=await point('.collage-picker [data-material-id=other]'),to=await point('.upper-canvas',.32,.44);
  async function drag(p){
    await mouse("mouseMoved",from);
    await mouse('mousePressed',from,{button:'left',buttons:1,clickCount:1});
    await mouse('mouseMoved',{x:from.x+18,y:from.y},{buttons:1,button:'left'});await sleep(65);
    await mouse('mouseMoved',p,{buttons:1,button:'left'});await wait('.collage-ghost[data-ready] canvas',2000);
    const size=await evaluate('(()=>{const r=document.querySelector(".collage-ghost").getBoundingClientRect(),paper=document.querySelector(".upper-canvas").getBoundingClientRect();return [r.width,r.height,paper.height]})()');
    for(const n of size.slice(0,2))assert.ok(Math.abs(n-size[2]*30/297)<.25,JSON.stringify(size));
    await mouse('mouseReleased',p,{button:'left',clickCount:1});await sleep(220);
    assert.equal(await evaluate('!!document.querySelector(".collage-ghost")'),false);
  }
  await drag({x:4,y:4});assert.ok(await evaluate('!!document.querySelector("[data-material-id=other]")'));
  await drag(to);await wait('.fabric-selected-actions',3000);
  assert.ok(Math.abs((await point('.fabric-selected-actions')).x-to.x)<3);
  await click('[data-material-tab=used]','[data-material-id=other]');
  await click('[aria-label="编辑对象"]','.studio-props');
  const field=name=>evaluate('Number(document.querySelector(".studio-props input[aria-label='+name+']").value)');
  assert.equal(await field('宽'),30);
  await click('.studio-props .studio-pair:nth-of-type(2) button:nth-child(2)');
  await sleep(250);assert.equal(await field('宽'),33);assert.equal(await field('高'),33);
  await click('.studio-tabs button:nth-child(2)');await click('.studio-align button:nth-child(5)');
  await sleep(200);assert.equal(await field('X'),105);assert.equal(await field('Y'),148.5);
  await click('.fabric-inspector-head button:first-child');await wait('.fabric-selected-actions');
  await click('.collage-eye','.reader-paper canvas');
  assert.equal(await evaluate('document.querySelector(".collage-reader nav button:last-child").disabled'),true);
  await click('.reader-exit','.fabric-selected-actions');
  assert.ok(await evaluate('window.originalCanvas===document.querySelector(".upper-canvas")'));
  await click('[data-act=undo]');await sleep(200);
  assert.equal(await evaluate('!!document.querySelector("[data-material-id=other]")'),false);
  assert.ok(await evaluate('!!document.querySelector(".collage-picker[data-pinned=true]")'));
  assert.deepEqual(b.errors,[]);
  console.log('Editor matching: same Fabric canvas, scopes, replacement, pen, zoomed drop, preview and undo passed');
}finally{await b.close();}
