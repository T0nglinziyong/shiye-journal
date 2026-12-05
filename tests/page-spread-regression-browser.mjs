import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';
import {project} from '../src/domain.js';
import {addWorkPage,workLeafID} from '../src/work-pages.js';

const work=project('跨页回归',{mode:'spread',ratio:'a5'});work.isDraft=false;
const first=work.drafts[0],seam=first.canvas.width/2;
first.layers=[{id:'cross-shape',type:'shape',kind:'rectangle',x:seam,y:first.canvas.height/2,
  width:170,height:140,rotation:0,fill:'#cc2020',stroke:'#cc2020',lineWidth:0,zIndex:1}];
const second=addWorkPage(work,{afterID:first.id});
work.activeDraftID=first.id;work.activeLeafSide='left';work.pageDisplayMode='single';
const b=await browserHarness('shiye-page-spread-regression',process.env.SHIYE_TEST_URL||'http://127.0.0.1:15994');
try{
  await b.wait('.series-grid');
  await b.evaluate(`(async()=>{const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open('shiye-pwa-full-v1',1);
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });await new Promise((resolve,reject)=>{const tx=db.transaction('projects','readwrite');
    tx.objectStore('projects').put(${JSON.stringify(work)});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
  });db.close();})()`);
  await b.command('Page.reload');await b.wait('.series-grid');
  await b.command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await b.click('[data-route="works"]','.works-grid');
  const card=await b.evaluate(`[...document.querySelectorAll('.card[data-act="open-project"]')].find(x=>x.textContent.includes('跨页回归'))?.outerHTML`);
  assert.ok(card,'work card should load');
  await b.evaluate(`[...document.querySelectorAll('.card[data-act="open-project"]')].find(x=>x.textContent.includes('跨页回归')).click()`);
  await b.wait('#canvas-page');
  const firstState=await b.evaluate(`({counter:document.querySelector('.editor-page-counter')?.textContent.trim(),active:document.querySelector('#canvas-page')?.getBoundingClientRect().toJSON()})`);
  assert.equal(firstState.counter,'1 / 3');
  await b.command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  const point=await b.evaluate(`(()=>{const r=document.querySelector('.page-wrap').getBoundingClientRect();return {x:r.left+r.width*.75,y:r.top+r.height*.5}})()`);
  await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:point.x,y:point.y,id:1}]});
  await b.command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:point.x-100,y:point.y,id:1}]});
  await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  for(let i=0;i<120;i++){
    if(await b.evaluate(`document.querySelector('.editor-page-counter')?.textContent.trim().startsWith('2 /')&&!document.querySelector('.work-page-flip-overlay')`))break;
    await b.sleep(25);
  }
  const right=await b.evaluate(`(()=>{const canvas=document.querySelector('.lower-canvas');const r=canvas?.getBoundingClientRect(),ctx=canvas?.getContext('2d');const sample=(x,y)=>ctx?[...ctx.getImageData(Math.round(x),Math.round(y),1,1).data]:null;return {counter:document.querySelector('.editor-page-counter')?.textContent.trim(),overlay:!!document.querySelector('.work-page-flip-overlay'),canvas:r?.toJSON(),wrap:document.querySelector('.page-wrap')?.getBoundingClientRect().toJSON(),pixels:canvas?[sample(canvas.width*.48,canvas.height*.5),sample(canvas.width*.52,canvas.height*.5)]:[]}})()`);
  assert.equal(right.overlay,false);assert.match(right.counter,/^2 \/ 3$/);
  assert.ok(right.pixels.some(([red,green,blue])=>red>120&&red>green*1.7&&red>blue*1.7),
    'the cross-page shape must remain visible on the right leaf');
  assert.ok(Math.abs(right.canvas.width/right.wrap.width-2)<.02,
    'single browsing fits one physical half of the canonical spread canvas');
  const quickSwipe=async(direction,id)=>{
    const x=center.x+(direction<0?65:-65),y=center.y;
    await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id}]});
    await b.command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+110*direction,y,id}]});
    await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  };
  const center={x:right.wrap.x+right.wrap.width/2,y:right.wrap.y+right.wrap.height/2};
  await quickSwipe(-1,4);
  await quickSwipe(1,5);
  for(let i=0;i<120;i++){
    if(await b.evaluate(`document.querySelector('.editor-page-counter')?.textContent.trim()==='2 / 3'&&!document.querySelector('.work-page-flip-overlay')`))break;
    await b.sleep(25);
  }
  assert.equal(await b.evaluate(`document.querySelector('.editor-page-counter')?.textContent.trim()`),'2 / 3',
    'rapid consecutive page turns should settle back on the intended leaf');
  await b.command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  const fingers=distance=>[{x:center.x-distance,y:center.y,id:7},{x:center.x+distance,y:center.y,id:8}];
  await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:fingers(35)});
  await b.command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:fingers(75)});
  await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  const zoomed=await b.evaluate(`document.querySelector('.lower-canvas').getBoundingClientRect().width`);
  assert.ok(zoomed>right.canvas.width*1.2,'pinch zoom should magnify the visible single leaf');
  await b.command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await b.sleep(500);
  await b.evaluate(`document.querySelector('.mobile-editor-more').click()`);
  await b.evaluate(`document.querySelectorAll('.mobile-editor-more-menu>button')[1].click()`);
  await b.sleep(80);
  await b.evaluate(`document.querySelector('.editor-page-overview-trigger').click()`);
  await b.wait('.work-pages-panel');
  await b.evaluate(`document.querySelectorAll('.work-page-tile .work-page-select')[2].click()`);
  await b.wait('.editor-neighbor-leaf[aria-label="在此插入空白页"]');
  const rect=await b.evaluate(`document.querySelector('.editor-neighbor-leaf[aria-label="在此插入空白页"]').getBoundingClientRect().toJSON()`);
  await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:rect.x+rect.width/2,y:rect.y+rect.height/2,id:3}]});
  await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  for(let i=0;i<80;i++){
    if(await b.evaluate(`document.querySelector('.editor-page-counter')?.textContent.includes('/ 4')`))break;
    await b.sleep(25);
  }
  const inserted=await b.evaluate(`({counter:document.querySelector('.editor-page-counter')?.textContent.trim(),button:!!document.querySelector('.editor-neighbor-leaf[aria-label="在此插入空白页"]')})`);
  assert.match(inserted.counter,/\/ 4$/);assert.equal(inserted.button,false);
  await b.evaluate(`document.querySelector('.editor-page-overview-trigger').click()`);
  await b.wait('.work-pages-panel');
  const beforeOrder=await b.evaluate(`[...document.querySelectorAll('.work-pages-list .work-page-tile')].map(x=>x.dataset.pageId)`);
  const points=await b.evaluate(`(()=>{const tiles=[...document.querySelectorAll('.work-pages-list .work-page-tile')],a=tiles[1].getBoundingClientRect(),z=tiles[3].getBoundingClientRect();return {from:{x:a.left+a.width/2,y:a.top+a.height/2},to:{x:z.left+z.width/2,y:z.top+z.height/2}}})()`);
  await b.command('Input.dispatchMouseEvent',{type:'mousePressed',...points.from,button:'left',clickCount:1});
  for(let step=1;step<=12;step++)await b.command('Input.dispatchMouseEvent',{type:'mouseMoved',x:points.from.x+(points.to.x-points.from.x)*step/12,y:points.from.y+(points.to.y-points.from.y)*step/12,button:'left',buttons:1});
  await b.command('Input.dispatchMouseEvent',{type:'mouseReleased',...points.to,button:'left',clickCount:1});
  await b.sleep(300);
  const afterOrder=await b.evaluate(`[...document.querySelectorAll('.work-pages-list .work-page-tile')].map(x=>x.dataset.pageId)`);
  assert.deepEqual(afterOrder,[beforeOrder[2],beforeOrder[3],beforeOrder[0],beforeOrder[1]],
    'dragging either linked leaf moves the pair together and preserves internal order');
  for(const [width,height] of [[768,1024],[1024,768],[1366,900]]){
    await b.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    await b.sleep(50);
    const layout=await b.evaluate(`({tiles:document.querySelectorAll('.work-pages-list .work-page-tile').length,
      overflow:document.documentElement.scrollWidth-innerWidth,panel:document.querySelector('.work-pages-panel')?.getBoundingClientRect().toJSON()})`);
    assert.equal(layout.tiles,4);
    assert.ok(layout.overflow<=1&&layout.panel?.width>0&&layout.panel.right<=width+1,
      `overview must remain usable at ${width}×${height}: ${JSON.stringify(layout)}`);
  }
  assert.deepEqual(b.errors,[]);
  console.log('Page spread regression browser passed');
}finally{await b.close();}
