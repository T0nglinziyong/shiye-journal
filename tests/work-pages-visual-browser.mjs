import assert from 'node:assert/strict';
import {writeFile,mkdir} from 'node:fs/promises';
import {browserHarness} from './browser-harness.mjs';
import {project} from '../src/domain.js';
import {addWorkPage} from '../src/work-pages.js';

const url=process.env.SHIYE_TEST_URL||'http://127.0.0.1:5193';
if(!['127.0.0.1','localhost'].includes(new URL(url).hostname))throw Error('只允许本机视觉验收');
const b=await browserHarness('shiye-work-pages-visual',url);
try{
  await b.wait('.series-grid');
  const work=project('夏日片段',{mode:'single',ratio:'a5'});work.id='visual-multipage';work.isDraft=false;
  work.drafts[0].layers=[{id:'visual-first',type:'shape',kind:'rectangle',x:350,y:330,
    width:360,height:400,fill:'#d8e5d5',stroke:'#56705c',lineWidth:2,zIndex:1}];
  addWorkPage(work);work.drafts[1].layers=[{id:'visual-second',type:'shape',kind:'circle',x:350,y:500,
    width:300,height:300,fill:'#d8dce8',stroke:'#576780',lineWidth:2,zIndex:1}];
  const spread=project('横向双页',{mode:'spread',ratio:'a5'});spread.id='visual-landscape';spread.isDraft=false;
  spread.drafts[0].layers=[{id:'spread-first',type:'shape',kind:'rectangle',x:320,y:310,
    width:280,height:220,fill:'#d8e5d5',stroke:'#56705c',lineWidth:2,zIndex:1}];
  addWorkPage(spread);
  spread.activeDraftID=spread.drafts[0].id;
  await b.evaluate(`(async()=>{const db=await new Promise((resolve,reject)=>{const request=indexedDB.open('shiye-pwa-full-v1',1);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)});await new Promise((resolve,reject)=>{const tx=db.transaction('projects','readwrite');tx.objectStore('projects').put(${JSON.stringify(work)});tx.objectStore('projects').put(${JSON.stringify(spread)});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});db.close()})()`);
  await b.command('Page.reload');await b.wait('.series-grid');
  await mkdir('/tmp/shiye-work-pages',{recursive:true});
  for(const [width,height] of [[320,640],[390,844],[1024,768]]){
    await b.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<700});
    await b.click('[data-route="works"]','.works-grid');
    const libraryShot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    await writeFile(`/tmp/shiye-work-pages/works-${width}.png`,Buffer.from(libraryShot.data,'base64'));
    await b.click('[data-id="visual-multipage"][data-act="open-project"]','#canvas-page');
    if(width===390){
      const layout=await b.evaluate('(()=>{const h=document.querySelector(".swift-editor-head").getBoundingClientRect(),t=document.querySelector(".swift-editor-toolbar").getBoundingClientRect();return {headerHeight:h.height,toolbarHeight:t.height,scroll:document.documentElement.scrollWidth,more:!!document.querySelector(".mobile-editor-more")}})()');
      assert.ok(layout.headerHeight<=54&&layout.toolbarHeight<=54&&layout.scroll<=width+1&&layout.more,
        `mobile editor should have two compact, unoccluded rows: ${JSON.stringify(layout)}`);
      await b.click('.mobile-editor-more','.mobile-editor-more-menu');
      assert.deepEqual(await b.evaluate('[...document.querySelectorAll(".mobile-editor-more-menu>button")].map(button=>button.textContent.trim())'),['保存','导出']);
      await b.click('.mobile-editor-more-menu>button:nth-child(2)');
      assert.deepEqual(await b.evaluate('[...document.querySelectorAll(".mobile-editor-more-menu>button")].map(button=>button.textContent.trim())'),
        ['‹ 返回','导出 PNG','导出 PDF','导出可编辑 JSON','导出 Scene JSON']);
      await b.click('.mobile-editor-more');
      assert.equal(await b.evaluate('!!document.querySelector(".mobile-editor-more-menu")'),false);
      await b.sleep(100);
      const tools=await b.evaluate('(()=>{const bar=document.querySelector(".swift-editor-toolbar"),first=bar.querySelector(".editor-tools .btn");return {bar:bar.getBoundingClientRect().toJSON(),first:first.getBoundingClientRect().toJSON(),scrollLeft:bar.scrollLeft,buttons:bar.querySelectorAll(".editor-tools .btn").length}})()');
      assert.ok(tools.buttons>5&&tools.first.width>30&&tools.first.top>=tools.bar.top&&tools.first.bottom<=tools.bar.bottom,
        `drawing tools must remain visible after closing the menu: ${JSON.stringify(tools)}`);
      const editorShot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
      await writeFile('/tmp/shiye-work-pages/editor-390.png',Buffer.from(editorShot.data,'base64'));
    }
    await b.click('.editor-page-overview-trigger','.work-pages-panel');
    await b.wait('.work-page-tile:nth-child(2)');
    const result=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    await writeFile(`/tmp/shiye-work-pages/${width}.png`,Buffer.from(result.data,'base64'));
    if(width===390){
      const before=await b.evaluate('[...document.querySelectorAll(".work-page-tile")].map(tile=>tile.dataset.pageId)');
      const points=await b.evaluate('(()=>{const a=document.querySelector(".work-page-tile:first-child .work-page-drag").getBoundingClientRect(),b=document.querySelector(".work-page-tile:nth-child(2)").getBoundingClientRect();return {from:{x:a.left+a.width/2,y:a.top+a.height/2},to:{x:b.left+b.width/2,y:b.top+b.height/2}}})()');
      await b.command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
      await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...points.from,id:1}]});
      await b.command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...points.to,id:1}]});
      await b.sleep(80);
      await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await b.sleep(100);
      const after=await b.evaluate('[...document.querySelectorAll(".work-page-tile")].map(tile=>tile.dataset.pageId)');
      assert.deepEqual(after,[before[1],before[0]],'touch drag must reorder pages');
      await b.command('Emulation.setTouchEmulationEnabled',{enabled:false});
    }
    const geometry=await b.evaluate('(()=>{const p=document.querySelector(".work-pages-panel").getBoundingClientRect(),e=document.querySelector(".swift-editor-head").getBoundingClientRect();return {panel:p.toJSON(),head:e.toJSON(),viewport:innerWidth,scroll:document.documentElement.scrollWidth}})()');
    assert.ok(geometry.panel.width<=width&&geometry.scroll<=width+1,JSON.stringify(geometry));
    await b.click('.work-pages-close');
    if(width===390){
      const swipe=async()=>{
        const point=await b.evaluate('(()=>{const r=document.querySelector("#canvas-page").getBoundingClientRect(),s=document.querySelector(".editor-stage").getBoundingClientRect();return {x:r.left+r.width*.72,y:document.querySelector(".editor-page-counter")?r.top+r.height*.55:Math.max(s.top+20,r.top-45)}})()');
        await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,id:2}]});
        await b.command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:point.x-110,y:point.y,id:2}]});
        await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        await b.sleep(120);
      };
      await b.command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
      await swipe();
      assert.equal(await b.evaluate('document.querySelector(".editor-page-counter")?.textContent.trim()'),'2 / 2');
      await swipe();
      assert.equal(await b.evaluate('document.querySelector(".editor-page-counter")?.textContent.trim()'),'3 / 3');
      const backPoint=await b.evaluate('(()=>{const r=document.querySelector("#canvas-page").getBoundingClientRect();return {x:r.left+r.width*.28,y:r.top+r.height*.5}})()');
      const swipeBack=async()=>{
        await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...backPoint,id:3}]});
        await b.command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:backPoint.x+110,y:backPoint.y,id:3}]});
        await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        await b.sleep(120);
      };
      await swipeBack();await swipeBack();
      const returned=await b.evaluate('(()=>({pages:document.querySelectorAll("#canvas-page").length,wraps:document.querySelectorAll(".page-wrap").length,stage:document.querySelector(".editor-stage").getBoundingClientRect().toJSON(),wrapsRect:[...document.querySelectorAll(".page-wrap")].map(x=>x.getBoundingClientRect().toJSON()),counter:document.querySelector(".editor-page-counter")?.textContent.trim()}))()');
      assert.equal(returned.pages,1,'returning to an earlier page must remove old Fabric canvases');
      assert.equal(returned.wraps,1,'returning to an earlier page must remove old page wrappers');
      assert.equal(returned.counter,'1 / 3');
      assert.ok(returned.wrapsRect[0].bottom<=returned.stage.bottom+1,
        'the only page must remain inside the editor viewport');
      const returnShot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
      await writeFile('/tmp/shiye-work-pages/return-390.png',Buffer.from(returnShot.data,'base64'));
      const position=await b.evaluate('(()=>{const r=document.querySelector(".editor-page-counter").getBoundingClientRect();return {left:r.left,bottom:innerHeight-r.bottom}})()');
      assert.ok(position.left<80&&position.bottom<90,`page number should appear at bottom left: ${JSON.stringify(position)}`);
      await b.sleep(1700);
      assert.equal(await b.evaluate('getComputedStyle(document.querySelector(".editor-page-counter")).opacity'),'0');
      await b.command('Emulation.setTouchEmulationEnabled',{enabled:false});
    }
    await b.click('[data-act="back-works"]','.works-grid');
    if(width===390){
      await b.click('[data-id="visual-landscape"][data-act="open-project"]','#canvas-page');
      const spreadLayout=await b.evaluate('(()=>{const p=document.querySelector("#canvas-page").getBoundingClientRect(),s=document.querySelector(".editor-stage").getBoundingClientRect();return {page:p.toJSON(),stage:s.toJSON(),screen:innerWidth}})()');
      assert.ok(spreadLayout.page.width>=width*.88&&spreadLayout.page.width<=width,
        `landscape spread should use the phone width: ${JSON.stringify(spreadLayout)}`);
      assert.ok(Math.abs((spreadLayout.page.top+spreadLayout.page.bottom)/2-
        (spreadLayout.stage.top+spreadLayout.stage.bottom)/2)<12,
      `landscape spread should be vertically centered: ${JSON.stringify(spreadLayout)}`);
      const spreadPoint=await b.evaluate('(()=>{const r=document.querySelector("#canvas-page").getBoundingClientRect();return {x:r.left+r.width*.7,y:r.top+r.height*.5}})()');
      await b.command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
      for(const dx of [-110,110]){
        const x=dx<0?spreadPoint.x:spreadPoint.x-110;
        await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y:spreadPoint.y,id:4}]});
        await b.command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx,y:spreadPoint.y,id:4}]});
        await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        await b.sleep(120);
      }
      assert.deepEqual(await b.evaluate('(()=>({pages:document.querySelectorAll("#canvas-page").length,wraps:document.querySelectorAll(".page-wrap").length,canvases:document.querySelectorAll(".lower-canvas").length,counter:document.querySelector(".editor-page-counter")?.textContent.trim()}))()'),
        {pages:1,wraps:1,canvases:1,counter:'1 / 2'},'landscape return must restore a single page without a blank stacked canvas');
      await b.command('Emulation.setTouchEmulationEnabled',{enabled:false});
      const spreadShot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
      await writeFile('/tmp/shiye-work-pages/spread-390.png',Buffer.from(spreadShot.data,'base64'));
      await b.click('[data-act="back-works"]','.works-grid');
    }
  }
  assert.deepEqual(b.errors,[]);
  console.log('Multipage visual browser: mobile and desktop screenshots in /tmp/shiye-work-pages');
}finally{await b.close();}
