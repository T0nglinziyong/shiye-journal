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
const longWork=project('长页总览',{mode:'single',ratio:'a5'});longWork.id='visual-long';longWork.isDraft=false;
for(let index=0;index<15;index++)addWorkPage(longWork);
const slimWork=project('细长手帐',{mode:'single',ratio:'a5-slim'});slimWork.id='visual-slim';slimWork.isDraft=false;
const wideWork=project('方形手帐',{mode:'single',ratio:'hb-wa5'});wideWork.id='visual-wide';wideWork.isDraft=false;
slimWork.createdAt='2026-12-05T12:00:02.000Z';wideWork.createdAt='2026-12-05T12:00:01.000Z';
const b=await browserHarness('shiye-work-pages-visual',url);
try{
  await b.wait('.series-grid');
  const cachedTurn=await b.evaluate(`(async()=>{
    const {pageFlipFrames,warmPageFlipPages}=await import('/src/react-work-page-flip.jsx');
    const pages=${JSON.stringify(work.drafts)},cache=new Map(),width=240;
    await warmPageFlipPages(pages,width,async()=>'',cache);
    const first=await pageFlipFrames(pages[0],pages[1],{width,loadAsset:async()=>'',cache});
    const again=await pageFlipFrames(pages[0],pages[1],{width,loadAsset:async()=>'',cache});
    const initialEntries=cache.size;
    pages[0].layers[0].fill='#a4c9bb';
    const edited=await pageFlipFrames(pages[0],pages[1],{width,loadAsset:async()=>'',cache});
    return {initialEntries,same:first.leaves[0]===again.leaves[0],
      changed:first.leaves[0]!==edited.leaves[0],entries:cache.size};
  })()`);
  assert.deepEqual(cachedTurn,{initialEntries:2,same:true,changed:true,entries:3},
    'neighbor previews should be reused and edited pages must invalidate their cached image');
  await b.evaluate(`(async()=>{const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open('shiye-pwa-full-v1',1);
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });await new Promise((resolve,reject)=>{const tx=db.transaction('projects','readwrite');
    for(const work of ${JSON.stringify([work,spread,longWork,slimWork,wideWork])})tx.objectStore('projects').put(work);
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
    const gallery=await b.evaluate('(()=>{const grid=document.querySelector(".work-book-gallery"),cover=document.querySelector(".work-book-shell"),create=document.querySelector(".work-book-create-cover"),card=document.querySelector(".work-book-card[data-act=open-project]"),stage=card?.querySelector(".card-image");if(!grid||!cover||!create||!card||!stage)return null;const a=cover.getBoundingClientRect(),b=create.getBoundingClientRect();return {ratio:a.width/a.height,createWidth:b.width,coverWidth:a.width,stageWidth:stage.getBoundingClientRect().width,columns:getComputedStyle(grid).gridTemplateColumns.split(" ").length,columnGap:parseFloat(getComputedStyle(grid).columnGap),cardBackground:getComputedStyle(card).backgroundColor,overflow:document.documentElement.scrollWidth-innerWidth}})()');
    assert.ok(gallery&&gallery.ratio>0&&gallery.ratio<1&&gallery.createWidth>=gallery.coverWidth*.85&&gallery.overflow<=1,
      `works gallery should show full portrait notebooks without a narrow create tile or horizontal overflow: ${JSON.stringify(gallery)}`);
    if(width<=600){
      assert.equal(gallery.columns,2,'phone catalog should show two notebooks per row');
      assert.ok(gallery.columnGap>=20&&gallery.stageWidth<=150,
        `phone notebooks need breathing room without oversizing the covers: ${JSON.stringify(gallery)}`);
    }
    const coverRatios=await b.evaluate('(()=>Object.fromEntries(["visual-slim","visual-wide"].map(id=>{const element=document.querySelector(`[data-id="${id}"] .work-book-shell`),rect=element?.getBoundingClientRect();return [id,rect?rect.width/rect.height:null]})))()');
    assert.ok(Math.abs(coverRatios['visual-slim']-110/210)<.02&&Math.abs(coverRatios['visual-wide']-148/171)<.02,
      `notebook covers should reflect their actual closed-page proportions: ${JSON.stringify(coverRatios)}`);
    const libraryShot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    await writeFile(`/tmp/shiye-work-pages/works-${width}.png`,Buffer.from(libraryShot.data,'base64'));
    await b.click('[data-id="visual-multipage"][data-act="open-project"]','#canvas-page');
    if(width===390){
      const layout=await b.evaluate('(()=>{const h=document.querySelector(".swift-editor-head").getBoundingClientRect(),t=document.querySelector(".swift-editor-toolbar").getBoundingClientRect();return {headerHeight:h.height,toolbarHeight:t.height,scroll:document.documentElement.scrollWidth,more:!!document.querySelector(".mobile-editor-more")}})()');
      assert.ok(layout.headerHeight<=54&&layout.toolbarHeight<=54&&layout.scroll<=width+1&&layout.more,
        `mobile editor should have two compact, unoccluded rows: ${JSON.stringify(layout)}`);
      const titleRow=await b.evaluate('(()=>{const t=document.querySelector("#project-title").getBoundingClientRect(),m=document.querySelector(".mobile-editor-more").getBoundingClientRect();return {title:(t.top+t.bottom)/2,more:(m.top+m.bottom)/2}})()');
      assert.ok(Math.abs(titleRow.title-titleRow.more)<=1,
        `journal title and more button must share the same vertical center: ${JSON.stringify(titleRow)}`);
      await b.click('.mobile-editor-more','.mobile-editor-more-menu');
      assert.deepEqual(await b.evaluate('[...document.querySelectorAll(".mobile-editor-more-menu>button")].map(button=>button.textContent.trim())'),
        ['单页浏览 ✓','双页浏览','将此页移至...','在此页前插入','在此页后插入',
          '导出本页','导出全部','删除本页']);
      await b.click('.mobile-editor-more-menu>button:nth-child(7)');
      assert.deepEqual(await b.evaluate('[...document.querySelectorAll(".mobile-editor-more-menu>button")].map(button=>button.textContent.trim())'),
        ['‹ 返回','PDF','图像（ZIP）','导入 Goodnotes（PDF）']);
      await b.click('.mobile-editor-more');
      assert.equal(await b.evaluate('!!document.querySelector(".mobile-editor-more-menu")'),false);
      await b.click('.mobile-editor-more','.mobile-editor-more-menu');
      await b.click('.mobile-editor-more-menu>button:nth-child(2)');
      await b.click('.mobile-editor-more','.mobile-editor-more-menu');
      assert.equal(await b.evaluate('document.querySelector(".mobile-editor-more-menu>button:nth-child(2)")?.textContent.trim()'),
        '双页浏览 ✓','switching display mode should open a native two-page scene');
      await b.click('.mobile-editor-more-menu>button:nth-child(1)');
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
    const cover=await b.evaluate('(()=>{const frame=document.querySelector(".work-page-preview"),paper=frame.querySelector("img"),f=frame.getBoundingClientRect(),p=paper?.getBoundingClientRect();return {frame:f.toJSON(),paper:p?.toJSON(),background:getComputedStyle(frame).backgroundColor}})()');
    assert.equal(cover.background,'rgba(0, 0, 0, 0)','the overview frame must not paint outside the real paper');
    const result=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    await writeFile(`/tmp/shiye-work-pages/${width}.png`,Buffer.from(result.data,'base64'));
    if(width===390){
      assert.equal(await b.evaluate('document.querySelectorAll(".work-display-switch").length'),0,
        'display mode now belongs to the editor menu');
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
      assert.equal(after.length,2);
      assert.equal(after[1],before[0].split('::leaf:')[0],
        'touch drag must move the right physical leaf before the original left leaf');
      assert.notEqual(after[0],after[1]);
      await b.command('Emulation.setTouchEmulationEnabled',{enabled:false});
      await b.click('.work-pages-select-toggle','.work-pages-selection-bar');
      assert.deepEqual(await b.evaluate('[...document.querySelectorAll(".work-pages-selection-bar>button")].map(button=>button.textContent.trim())'),
        ['全选页面','清空选择','查看所选','导出页面','更多操作','删除页面']);
      await b.click('.work-page-tile:first-child .work-page-select');
      await b.evaluate(`(()=>{const card=document.querySelector('.work-page-tile:nth-child(2) .work-page-select');
        card.dispatchEvent(new MouseEvent('click',{bubbles:true,shiftKey:true}));})()`);
      assert.equal(await b.evaluate('document.querySelectorAll(".work-page-tile.selected").length'),2,
        'Shift click should select the page range');
      await b.click('.work-pages-selection-bar>button:nth-of-type(2)');
      assert.equal(await b.evaluate('document.querySelectorAll(".work-page-tile.selected").length'),0);
      const brushPoints=await b.evaluate(`(()=>{const tiles=[...document.querySelectorAll(".work-page-tile")];
        return tiles.map(tile=>{const r=tile.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};});})()`);
      await b.command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
      await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...brushPoints[0],id:3}]});
      await b.command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...brushPoints[1],id:3}]});
      await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      assert.equal(await b.evaluate('document.querySelectorAll(".work-page-tile.selected").length'),2,
        'horizontal touch brush should select adjacent pages');
      await b.command('Emulation.setTouchEmulationEnabled',{enabled:false});
      await b.click('.work-pages-selection-bar>button:nth-of-type(2)');
      await b.sleep(140);
      await b.click('.work-page-tile:first-child .work-page-select');
      await b.click('.work-pages-selection-bar>button:nth-of-type(5)','.selection-more-menu');
      assert.equal(await b.evaluate('document.querySelector(".selection-more-menu .popover-content>button:first-child").disabled'),false);
      assert.equal(await b.evaluate('document.querySelector(".selection-more-menu .popover-content>button:nth-child(2)").disabled'),false);
      await b.click('.work-pages-select-toggle');
    }
    const geometry=await b.evaluate('(()=>{const p=document.querySelector(".work-pages-panel").getBoundingClientRect(),h=document.querySelector(".work-pages-panel>header").getBoundingClientRect(),e=document.querySelector(".swift-editor-head").getBoundingClientRect();return {panel:p.toJSON(),overviewHeader:h.toJSON(),head:e.toJSON(),viewport:innerWidth,scroll:document.documentElement.scrollWidth}})()');
    assert.ok(geometry.panel.width<=width&&geometry.scroll<=width+1,JSON.stringify(geometry));
    if(width<700)assert.ok(geometry.panel.top<=1&&geometry.overviewHeader.top<=1&&geometry.overviewHeader.bottom>=56,
      'mobile overview header must cover the editor toolbar: '+JSON.stringify(geometry));
    if(width===390){
      const headerCenters=await b.evaluate('(()=>{const header=document.querySelector(".work-pages-panel>header"),title=header.querySelector("strong"),back=header.querySelector(".work-pages-close"),select=header.querySelector(".work-pages-select-toggle");return [title,back,select].map(node=>{const r=node.getBoundingClientRect();return (r.top+r.bottom)/2;});})()');
      assert.ok(Math.max(...headerCenters)-Math.min(...headerCenters)<2,
        `overview title must align with both actions: ${JSON.stringify(headerCenters)}`);
    }
    await b.click('.work-pages-close');
    if(width===390){
      await b.click('.editor-page-overview-trigger','.work-pages-panel');
      await b.click('.work-page-tile:first-child .work-page-select','#canvas-page');
      await b.evaluate('document.querySelector(".work-pages-close")?.click()');
      const swipe=async(forward,expected)=>{
        const point=await b.evaluate(`(()=>{const r=document.querySelector("#canvas-page").getBoundingClientRect(),s=document.querySelector(".editor-stage").getBoundingClientRect();return {x:r.left+r.width*${forward?.58:.42},y:Math.max(s.top+20,r.top-45)}})()`);
        const dx=forward?-110:110;
        await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,id:2}]});
        await b.command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:point.x+dx,y:point.y,id:2}]});
        await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        await b.wait('.work-page-flip-overlay');
        const during=await b.evaluate('(()=>{const counter=document.querySelector(".work-page-flip-counter"),r=counter.getBoundingClientRect(),book=document.querySelector(".work-page-flip-book"),images=[...book.querySelectorAll("img")],paper=document.querySelector("#canvas-page").getBoundingClientRect(),underlay=document.querySelector(".work-page-flip-underlay").getBoundingClientRect();return {text:counter.textContent.trim(),left:r.left,bottom:innerHeight-r.bottom,leaves:document.querySelectorAll(".work-page-flip-leaf").length,imagesReady:images.every(image=>image.complete&&image.naturalWidth>0),filter:getComputedStyle(book).filter,paper:[paper.x,paper.y,paper.width,paper.height],underlay:[underlay.x,underlay.y,underlay.width,underlay.height]}})()');
        assert.equal(during.text,expected);
        assert.ok(during.left<80&&during.bottom<90,`page number should appear at bottom left while turning: ${JSON.stringify(during)}`);
        assert.ok(during.leaves<=4,'only adjacent pages may be present during a turn');
        assert.ok(during.imagesReady&&during.filter==='none',
          `decoded pages should paint without a flattening filter: ${JSON.stringify(during)}`);
        assert.ok(during.paper.every((value,index)=>Math.abs(value-during.underlay[index])<.5),
        `page preview must stay on the live paper pixels: ${JSON.stringify(during)}`);
        for(let tries=0;tries<100&&await b.evaluate('!!document.querySelector(".work-page-flip-overlay")');tries++)await b.sleep(20);
        assert.equal(await b.evaluate('!!document.querySelector(".work-page-flip-overlay")'),false,'page turn must finish');
        assert.equal(await b.evaluate('!!document.querySelector(".editor-page-counter")'),true,'page number must remain visible after the turn');
      };
      await b.command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
      await swipe(true,'1 / 2');
      await swipe(true,'2 / 3');
      await b.sleep(350);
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
      const rapidPoint=await b.evaluate('(()=>{const r=document.querySelector("#canvas-page").getBoundingClientRect(),s=document.querySelector(".editor-stage").getBoundingClientRect();return {x:r.left+r.width*.58,y:Math.max(s.top+20,r.top-45)}})()');
      const rapidSwipe=async id=>{
        await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...rapidPoint,id}]});
        await b.command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:rapidPoint.x-110,y:rapidPoint.y,id}]});
        await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      };
      await rapidSwipe(12);
      await b.wait('.work-page-flip-overlay');
      await b.sleep(110);
      await rapidSwipe(13);
      for(let tries=0;tries<150;tries++){
        const ready=await b.evaluate('document.querySelector(".editor-page-counter")?.textContent.trim()==="3 / 3"&&!document.querySelector(".work-page-flip-overlay")');
        if(ready)break;
        await b.sleep(20);
      }
      const rapidResult=await b.evaluate('({counter:document.querySelector(".editor-page-counter")?.textContent.trim(),turn:document.querySelector(".work-page-flip-counter")?.textContent.trim()})');
      assert.equal(rapidResult.counter,'3 / 3',
        `a second swipe during the first animation must reach the next page: ${JSON.stringify(rapidResult)}`);
      await b.command('Emulation.setTouchEmulationEnabled',{enabled:false});
    }
    await b.click('[data-act="back-works"]','.works-grid');
    if(width===390){
      await b.click('[data-id="visual-landscape"][data-act="open-project"]','#canvas-page');
      await b.click('.mobile-editor-more','.mobile-editor-more-menu');
      await b.click('.mobile-editor-more-menu>button:first-child');
      await b.click('.editor-page-overview-trigger','.work-pages-panel');
      assert.equal(await b.evaluate('document.querySelectorAll(".work-page-tile").length'),3,
        'old spread plus an independent page must expose three physical leaves');
      await b.click('.work-page-tile:nth-child(2) .work-page-select');
      const singleLeaf=await b.evaluate('(()=>{const wrap=document.querySelector(".page-wrap").getBoundingClientRect(),canvas=document.querySelector("#canvas-page").getBoundingClientRect();return {wrap:wrap.toJSON(),canvas:canvas.toJSON()}})()');
      assert.ok(Math.abs(singleLeaf.canvas.width-singleLeaf.wrap.width*2)<2&&
        Math.abs(singleLeaf.canvas.right-singleLeaf.wrap.right)<2,
      `single mode should show the right half of the shared spread scene: ${JSON.stringify(singleLeaf)}`);
      await b.click('.mobile-editor-more','.mobile-editor-more-menu');
      await b.click('.mobile-editor-more-menu>button:nth-child(2)');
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
      await b.click('.editor-page-overview-trigger','.work-pages-panel');
      await b.click('.work-page-tile:nth-child(3) .work-page-select','#canvas-page');
      const virtualLayout=await b.evaluate('(()=>{const stage=document.querySelector(".editor-stage").getBoundingClientRect(),wrap=document.querySelector(".page-wrap").getBoundingClientRect(),paper=document.querySelector("#canvas-page").getBoundingClientRect(),add=document.querySelector(".editor-virtual-neighbor").getBoundingClientRect();return {stage:stage.toJSON(),wrap:wrap.toJSON(),paper:paper.toJSON(),add:add.toJSON()};})()');
      assert.ok(Math.abs(virtualLayout.add.height-virtualLayout.paper.height)<2&&
        Math.abs(virtualLayout.add.width-virtualLayout.paper.width/2)<2&&
        Math.abs(virtualLayout.add.right-virtualLayout.paper.right)<2&&
        virtualLayout.wrap.top>=virtualLayout.stage.top&&virtualLayout.wrap.bottom<=virtualLayout.stage.bottom,
      `temporary right leaf must occupy only the missing paper half: ${JSON.stringify(virtualLayout)}`);
      const spreadShot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
      await writeFile('/tmp/shiye-work-pages/spread-390.png',Buffer.from(spreadShot.data,'base64'));
      const placeholder=virtualLayout.add;
      await b.click('.editor-virtual-neighbor');
      assert.equal(await b.evaluate('!!document.querySelector(".editor-virtual-neighbor")'),false,
        'filling the temporary right leaf must remove its insert overlay');
      const filled=await b.evaluate('(()=>{const paper=document.querySelector("#canvas-page").getBoundingClientRect();return {left:paper.left+paper.width/2,right:paper.right,top:paper.top,bottom:paper.bottom}})()');
      assert.ok(Math.abs(filled.left-placeholder.left)<2&&
        Math.abs(filled.right-placeholder.right)<2&&
        Math.abs(filled.top-placeholder.top)<2&&
        Math.abs(filled.bottom-placeholder.bottom)<2,
      `inserted page must replace the placeholder at the same position: ${JSON.stringify({placeholder,filled})}`);
      await b.click('.editor-page-overview-trigger','.work-pages-panel');
      await b.click('.work-page-tile:first-child .work-page-select','#canvas-page');
      await b.click('.mobile-editor-more','.mobile-editor-more-menu');
      await b.click('.mobile-editor-more-menu>button:nth-child(5)');
      const inserted=await b.evaluate('(()=>{const facing=document.querySelector(".editor-facing-pages").getBoundingClientRect(),wrap=document.querySelector(".page-wrap").getBoundingClientRect(),paper=document.querySelector("#canvas-page").getBoundingClientRect(),stage=document.querySelector(".editor-stage").getBoundingClientRect();return {facing:facing.toJSON(),wrap:wrap.toJSON(),paper:paper.toJSON(),stage:stage.toJSON(),counter:document.querySelector(".editor-page-counter")?.getAttribute("aria-label"),insert:document.querySelectorAll(".editor-virtual-neighbor").length}})()');
      assert.ok(inserted.counter?.includes('共 5 页')&&inserted.paper.width<=inserted.stage.width+1&&
        Math.abs(inserted.facing.width-inserted.paper.width)<2&&
        inserted.wrap.left>=inserted.facing.left-1&&inserted.wrap.right<=inserted.facing.right+1,
      `adding a page in spread mode must not paint a third paper column: ${JSON.stringify(inserted)}`);
      await b.click('[data-act="back-works"]','.works-grid');
    }
  }
  await b.command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await b.click('[data-id="visual-long"][data-act="open-project"]','#canvas-page');
  await b.click('.editor-page-overview-trigger','.work-pages-panel');
  await b.wait('.work-page-tile:nth-child(16)');
  await b.click('.work-pages-select-toggle','.work-pages-selection-bar');
  const longPoints=await b.evaluate(`(()=>{const tiles=[...document.querySelectorAll('.work-page-tile')],
    r=tiles[0].getBoundingClientRect(),s=tiles[1].getBoundingClientRect(),list=document.querySelector('.work-pages-list').getBoundingClientRect();
    return {first:{x:r.left+r.width/2,y:r.top+r.height/2},second:{x:s.left+s.width/2,y:s.top+s.height/2},
      edge:{x:s.left+s.width/2,y:list.bottom-8}};})()`);
  await b.command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...longPoints.first,id:6}]});
  await b.command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:longPoints.first.x,y:longPoints.first.y-95,id:6}]});
  await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.equal(await b.evaluate('document.querySelectorAll(".work-page-tile.selected").length'),0,
    'direct vertical touch must stay a scroll gesture');
  await b.evaluate('document.querySelector(".work-pages-list").scrollTop=0');
  await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...longPoints.first,id:7}]});
  await b.command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...longPoints.second,id:7}]});
  await b.command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...longPoints.edge,id:7}]});
  await b.sleep(450);
  const edgeState=await b.evaluate(`(()=>({top:document.querySelector('.work-pages-list').scrollTop,
    selected:document.querySelectorAll('.work-page-tile.selected').length}))()`);
  assert.ok(edgeState.top>0&&edgeState.selected>2,
    `horizontal selection should keep selecting while auto-scrolling at the edge: ${JSON.stringify(edgeState)}`);
  await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await b.command('Emulation.setTouchEmulationEnabled',{enabled:false});
  assert.deepEqual(b.errors,[]);
  console.log('Multipage visual browser: mobile and desktop screenshots in /tmp/shiye-work-pages');
}finally{await b.close();}
