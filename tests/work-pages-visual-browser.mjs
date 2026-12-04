import assert from 'node:assert/strict';
import {writeFile,mkdir} from 'node:fs/promises';
import {browserHarness} from './browser-harness.mjs';
import {project} from '../src/domain.js';
import {addWorkPage} from '../src/work-pages.js';

const url=process.env.SHIYE_TEST_URL||'http://127.0.0.1:5193';
if(!['127.0.0.1','localhost'].includes(new URL(url).hostname))throw Error('只允许本机视觉验收');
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
const b=await browserHarness('shiye-work-pages-visual',url);
try{
  await b.wait('.series-grid');
  await b.evaluate(`(async()=>{const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open('shiye-pwa-full-v1',1);
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });await new Promise((resolve,reject)=>{const tx=db.transaction('projects','readwrite');
    for(const work of ${JSON.stringify([work,spread])})tx.objectStore('projects').put(work);
    tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
  });db.close();})()`);
  await b.command('Page.reload');
  await b.wait('.series-grid');
  await mkdir('/tmp/shiye-work-pages',{recursive:true});
  for(const [width,height] of [[320,640],[390,844],[768,1024],[1024,768],[1366,900]]){
    await b.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<700});
    for(let tries=0;tries<50&&await b.evaluate('innerWidth')!==width;tries++)await b.sleep(20);
    assert.equal(await b.evaluate('innerWidth'),width,'viewport must settle before inspecting responsive layout');
    await b.click('[data-route="works"]','.works-grid');
    assert.equal(await b.evaluate('[...document.querySelectorAll(".works-grid .work-entry")].some(card=>card.textContent.includes("导入手账"))'),false,
      'work import entry stays hidden');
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
    const addTile=await b.evaluate('(()=>{const preview=document.querySelector(".work-page-tile .work-page-preview").getBoundingClientRect(),add=document.querySelector(".work-page-add-preview").getBoundingClientRect(),label=document.querySelector(".work-page-add-tile .work-page-label"),pageLabel=document.querySelector(".work-page-tile .work-page-label");return {preview:preview.toJSON(),add:add.toJSON(),label:label.getBoundingClientRect().toJSON(),font:getComputedStyle(label).fontSize,pageFont:getComputedStyle(pageLabel).fontSize}})()');
    assert.ok(Math.abs(addTile.preview.height-addTile.add.height)<=1&&addTile.label.top>=addTile.add.bottom,
      `add page cover must match page cover height and put its label below: ${JSON.stringify(addTile)}`);
    assert.equal(addTile.font,addTile.pageFont,'add page label should match the other page labels');
    const result=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    await writeFile(`/tmp/shiye-work-pages/${width}.png`,Buffer.from(result.data,'base64'));
    if(width===390){
      const before=await b.evaluate('[...document.querySelectorAll(".work-page-tile")].map(tile=>tile.dataset.pageId)');
      const points=await b.evaluate('(()=>{const a=document.querySelector(".work-page-tile:first-child .work-page-select").getBoundingClientRect(),b=document.querySelector(".work-page-tile:nth-child(2)").getBoundingClientRect();return {from:{x:a.left+a.width/2,y:a.top+a.height/2},to:{x:b.left+b.width/2,y:b.top+b.height/2}}})()');
      await b.command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
      await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...points.from,id:1}]});
      await b.sleep(320);
      await b.command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...points.to,id:1}]});
      await b.sleep(80);
      await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await b.sleep(100);
      const after=await b.evaluate('[...document.querySelectorAll(".work-page-tile")].map(tile=>tile.dataset.pageId)');
      assert.deepEqual(after,[before[1],before[0]],'touch drag must reorder pages');
      await b.command('Emulation.setTouchEmulationEnabled',{enabled:false});
      await b.click('.work-pages-select-toggle','.work-pages-selection-bar');
      assert.deepEqual(await b.evaluate('[...document.querySelectorAll(".work-pages-selection-bar>button")].map(button=>button.textContent.trim())'),
        ['全选页面','清空选择','导出所选','更多操作','删除页面']);
      await b.click('.work-page-tile:first-child .work-page-select');
      await b.click('.work-pages-selection-bar>button:nth-child(4)','.work-pages-batch-menu');
      assert.equal(await b.evaluate('document.querySelector(".work-pages-batch-menu>button:first-child").disabled'),true);
      assert.equal(await b.evaluate('document.querySelector(".work-pages-batch-menu>button:nth-child(2)").disabled'),false);
      await b.click('.work-pages-select-toggle');
    }
    const geometry=await b.evaluate('(()=>{const p=document.querySelector(".work-pages-panel").getBoundingClientRect(),h=document.querySelector(".work-pages-panel>header").getBoundingClientRect(),e=document.querySelector(".swift-editor-head").getBoundingClientRect();return {panel:p.toJSON(),overviewHeader:h.toJSON(),head:e.toJSON(),viewport:innerWidth,scroll:document.documentElement.scrollWidth}})()');
    assert.ok(geometry.panel.width<=width&&geometry.scroll<=width+1,JSON.stringify(geometry));
    if(width<700)assert.ok(geometry.panel.top<=1&&geometry.overviewHeader.top<=1&&geometry.overviewHeader.bottom>=56,
      'mobile overview header must cover the editor toolbar: '+JSON.stringify(geometry));
    await b.click('.work-pages-close');
    if(width===390){
      const swipe=async(forward,expected)=>{
        const point=await b.evaluate(`(()=>{const r=document.querySelector("#canvas-page").getBoundingClientRect(),s=document.querySelector(".editor-stage").getBoundingClientRect();return {x:r.left+r.width*${forward?.72:.28},y:Math.max(s.top+20,r.top-45)}})()`);
        const dx=forward?-110:110;
        await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,id:2}]});
        await b.command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:point.x+dx,y:point.y,id:2}]});
        await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        await b.wait('.work-page-flip-overlay');
        const during=await b.evaluate('(()=>{const counter=document.querySelector(".work-page-flip-counter"),r=counter.getBoundingClientRect();return {text:counter.textContent.trim(),left:r.left,bottom:innerHeight-r.bottom,leaves:document.querySelectorAll(".work-page-flip-leaf").length}})()');
        assert.equal(during.text,expected);
        assert.ok(during.left<80&&during.bottom<90,`page number should appear at bottom left while turning: ${JSON.stringify(during)}`);
        assert.ok(during.leaves<=4,'only adjacent pages may be present during a turn');
        for(let tries=0;tries<100&&await b.evaluate('!!document.querySelector(".work-page-flip-overlay")');tries++)await b.sleep(20);
        assert.equal(await b.evaluate('!!document.querySelector(".work-page-flip-overlay")'),false,'page turn must finish');
        assert.equal(await b.evaluate('!!document.querySelector(".editor-page-counter")'),true,'page number must remain visible after the turn');
      };
      await b.command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
      await swipe(true,'1 / 2');
      await swipe(true,'2 / 3');
      await swipe(false,'3 / 3');
      await swipe(false,'2 / 3');
      const returned=await b.evaluate('(()=>({pages:document.querySelectorAll("#canvas-page").length,wraps:document.querySelectorAll(".page-wrap").length,stage:document.querySelector(".editor-stage").getBoundingClientRect().toJSON(),wrapsRect:[...document.querySelectorAll(".page-wrap")].map(x=>x.getBoundingClientRect().toJSON()),counter:document.querySelector(".editor-page-counter")?.textContent.trim()}))()');
      assert.equal(returned.pages,1,'returning to an earlier page must remove old Fabric canvases');
      assert.equal(returned.wraps,1,'returning to an earlier page must remove old page wrappers');
      assert.equal(returned.counter,'1 / 3');
      assert.ok(returned.wrapsRect[0].bottom<=returned.stage.bottom+1,
        'the only page must remain inside the editor viewport');
      const returnShot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
      await writeFile('/tmp/shiye-work-pages/return-390.png',Buffer.from(returnShot.data,'base64'));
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
        await b.wait('.work-page-flip-overlay');
        assert.equal(await b.evaluate('document.querySelectorAll(".work-page-flip-leaf").length'),4);
        for(let tries=0;tries<100&&await b.evaluate('!!document.querySelector(".work-page-flip-overlay")');tries++)await b.sleep(20);
        assert.equal(await b.evaluate('!!document.querySelector(".work-page-flip-overlay")'),false);
      }
      assert.deepEqual(await b.evaluate('(()=>({pages:document.querySelectorAll("#canvas-page").length,wraps:document.querySelectorAll(".page-wrap").length,canvases:document.querySelectorAll(".lower-canvas").length}))()'),
        {pages:1,wraps:1,canvases:1},'landscape return must restore a single page without a blank stacked canvas');
      assert.equal(await b.evaluate('!!document.querySelector(".editor-page-counter")'),true);
      await b.command('Emulation.setTouchEmulationEnabled',{enabled:false});
      const spreadShot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
      await writeFile('/tmp/shiye-work-pages/spread-390.png',Buffer.from(spreadShot.data,'base64'));
      await b.click('[data-act="back-works"]','.works-grid');
    }
  }
  assert.deepEqual(b.errors,[]);
  console.log('Multipage visual browser: mobile and desktop screenshots in /tmp/shiye-work-pages');
}finally{await b.close();}
