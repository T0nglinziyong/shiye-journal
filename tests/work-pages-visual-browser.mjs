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
    const gallery=await b.evaluate('(()=>{const grid=document.querySelector(".work-book-gallery"),cover=document.querySelector(".work-book-shell"),create=document.querySelector(".shelf-head #work-create"),card=document.querySelector(".work-book-card[data-act=open-project]"),stage=card?.querySelector(".card-image");if(!grid||!cover||!create||!card||!stage)return null;const a=cover.getBoundingClientRect(),b=create.getBoundingClientRect();return {ratio:a.width/a.height,createWidth:b.width,coverWidth:a.width,stageWidth:stage.getBoundingClientRect().width,columns:getComputedStyle(grid).gridTemplateColumns.split(" ").length,columnGap:Math.abs(grid.children[1].getBoundingClientRect().left-card.getBoundingClientRect().left)-card.getBoundingClientRect().width,cardBackground:getComputedStyle(card).backgroundColor,overflow:document.documentElement.scrollWidth-innerWidth}})()');
    assert.ok(gallery&&gallery.ratio>0&&gallery.ratio<1&&gallery.createWidth>=44&&gallery.overflow<=1,
      `works gallery should show full portrait notebooks with a visible header action or horizontal overflow: ${JSON.stringify(gallery)}`);
    if(width<=600){
      assert.equal(gallery.columns,2,'phone catalog should show two notebooks per row');
      assert.ok(gallery.columnGap>=20&&gallery.stageWidth<=150,
        `phone notebooks need breathing room without oversizing the covers: ${JSON.stringify(gallery)}`);
    }
    // The shelf reserves a bottom gutter for the stack of paper. Measure
    // the cover against its available content box, excluding that gutter.
    for(const [id,ratio] of [['visual-slim',110/210],['visual-wide',148/171]]){
      const size=await b.evaluate(`(()=>{
        const cover=document.querySelector('[data-id="${id}"] .work-book-shell');
        const r=cover.getBoundingClientRect(),stage=cover.closest('.card-image');
        const box=stage.getBoundingClientRect(),padding=parseFloat(getComputedStyle(stage).paddingBottom);
        return {width:r.width,height:r.height,padding,stageWidth:box.width,stageHeight:box.height};
      })()`);
      const expectedWidth=size.stageWidth*Math.min(1,ratio/.75);
      const expectedHeight=(size.stageHeight-size.padding)*Math.min(1,.75/ratio);
      assert.ok(size.width>0&&size.height>0&&Math.abs(size.width-expectedWidth)<1&&
        Math.abs(size.height-expectedHeight)<1&&Math.abs(size.width/ratio-size.height)<=size.padding+1,
        `Notebook cover ${id} must fit the page proportions and shelf inset: ${JSON.stringify(size)}`);
    }
    const libraryShot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    await writeFile(`/tmp/shiye-work-pages/works-${width}.png`,Buffer.from(libraryShot.data,'base64'));
    await b.click('[data-id="visual-multipage"][data-act="open-project"]','.journal-fan');
    await b.click('.journal-cta button','#canvas-page');
    if(width===390){
      const layout=await b.evaluate('(()=>{const h=document.querySelector(".swift-editor-head").getBoundingClientRect(),t=document.querySelector(".swift-editor-toolbar").getBoundingClientRect();return {headerHeight:h.height,toolbarHeight:t.height,scroll:document.documentElement.scrollWidth,more:!!document.querySelector(".mobile-editor-more")}})()');
      assert.ok(layout.headerHeight<=54&&layout.toolbarHeight<=54&&layout.scroll<=width+1&&layout.more,
        `mobile editor should have two compact, unoccluded rows: ${JSON.stringify(layout)}`);
      const titleRow=await b.evaluate('(()=>{const t=document.querySelector("#project-title").getBoundingClientRect(),m=document.querySelector(".mobile-editor-more").getBoundingClientRect();return {title:(t.top+t.bottom)/2,more:(m.top+m.bottom)/2}})()');
      assert.ok(Math.abs(titleRow.title-titleRow.more)<=1,
        `journal title and more button must share the same vertical center: ${JSON.stringify(titleRow)}`);
      await b.click('.mobile-editor-more','.mobile-editor-more-menu');
      assert.deepEqual(await b.evaluate('[...document.querySelectorAll(".mobile-editor-more-menu>button")].map(button=>button.textContent.trim())'),
        ['将此页移至...','在此页前插入','在此页后插入',
          '导出本页','导出全部','删除本页']);
      await b.click('.mobile-editor-more-menu>button:nth-child(4)');
      assert.deepEqual(await b.evaluate('[...document.querySelectorAll(".mobile-editor-more-menu>button")].map(button=>button.textContent.trim())'),
        ['‹ 返回','PDF','图像（ZIP）','Goodnotes（ZIP）','PowerPoint（PPTX）']);
      await b.click('.mobile-editor-more');
      assert.equal(await b.evaluate('!!document.querySelector(".mobile-editor-more-menu")'),false);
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
      assert.equal(after[1],before[0],
        'touch drag must move the first whole page after the second page');
      assert.notEqual(after[0],after[1]);
      await b.command('Emulation.setTouchEmulationEnabled',{enabled:false});
      await b.click('.work-pages-select-toggle','.work-pages-selection-bar');
      assert.deepEqual(await b.evaluate('[...document.querySelectorAll(".work-pages-selection-bar>button")].map(button=>button.textContent.trim())'),
        ['全选页面','清空选择','查看所选','导出页面','更多操作','删除页面']);
      assert.equal(await b.evaluate('!!document.querySelector(".work-pages-selection-bar .danger .shiye-icon")'),true,
        'The overview delete-page action has a delete icon before its label');
      await b.click('.work-page-tile:first-child .work-page-select');
      assert.equal(await b.evaluate('getComputedStyle(document.querySelector(".work-pages-selection-bar .danger")).color'),
        'rgb(183, 72, 61)','Overview delete-page text remains red');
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
    const geometry=await b.evaluate(`(()=>{
      const reader=document.querySelector('.journal-reader[open]'),head=reader.querySelector('header');
      return {panel:reader.getBoundingClientRect().toJSON(),header:head.getBoundingClientRect().toJSON(),
        centers:['strong','.journal-home','.journal-modes'].map(s=>{const r=head.querySelector(s).getBoundingClientRect();return r.top+r.height/2;}),
        scroll:document.documentElement.scrollWidth};
    })()`);
    assert.ok(geometry.panel.width<=width&&geometry.scroll<=width+1,JSON.stringify(geometry));
    assert.ok(geometry.panel.top<=1&&geometry.header.top<=1&&geometry.header.bottom>=46,JSON.stringify(geometry));
    assert.ok(Math.max(...geometry.centers)-Math.min(...geometry.centers)<2,JSON.stringify(geometry));
    await b.click('.journal-home','#canvas-page');
    if(width===390){
      await b.click('.editor-page-overview-trigger','.work-pages-panel');
      await b.click('.work-page-tile:first-child .work-page-select','#canvas-page');
      // Page navigation now lives in the continuous reader. The editor
      // reserves paper gestures for the active creation tool.
      const openReader=async()=>b.click('[data-act="back-works"]','.journal-fan');
      const counter=()=>b.evaluate('document.querySelector(".journal-cta [aria-live]").textContent.trim()');
      const expectPage=async expected=>{
        for(let i=0;i<90&&await counter()!==expected;i++)await b.sleep(25);
        assert.equal(await counter(),expected);
        assert.ok(await b.evaluate(`(()=>{
          const canvas=document.querySelector('.journal-fan'),r=canvas.getBoundingClientRect();
          const label=document.querySelector('.journal-cta span').getBoundingClientRect();
          return canvas.width>0&&canvas.height>0&&label.top>=r.bottom-1&&label.bottom<=innerHeight+1&&
            document.querySelectorAll('.journal-fan').length===1&&!document.querySelector('#canvas-page');
        })()`));
      };
      const swipe=async forward=>{
        const r=await b.evaluate('document.querySelector(".journal-fan").getBoundingClientRect().toJSON()');
        const point={x:r.left+r.width*(forward?.75:.25),y:r.top+r.height/2,id:2};
        const dx=r.width*.46*(forward?-1:1);
        await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
        for(let i=1;i<=5;i++)await b.command('Input.dispatchTouchEvent',{type:'touchMove',
          touchPoints:[{...point,x:point.x+dx*i/5}]});
        // Hold at the destination to distinguish one page from a fling.
        await b.sleep(120);
        await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      };
      await openReader();
      await expectPage('1 / 2');
      await b.command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
      await swipe(true);await expectPage('2 / 2');
      await b.click('[data-page-action=add]','#canvas-page');
      await openReader();await expectPage('3 / 3');
      await swipe(false);await expectPage('2 / 3');
      await swipe(false);await expectPage('1 / 3');
      const shot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
      await writeFile('/tmp/shiye-work-pages/reader-390.png',Buffer.from(shot.data,'base64'));
      await b.click('.journal-cta button','.upper-canvas');
      const returned=await b.evaluate(`(()=>{
        const stage=document.querySelector('.editor-stage').getBoundingClientRect();
        const wrap=document.querySelector('.page-wrap').getBoundingClientRect();
        return {pages:document.querySelectorAll('#canvas-page').length,wraps:document.querySelectorAll('.page-wrap').length,
          label:document.querySelector('.editor-page-overview-trigger').getAttribute('aria-label'),
          fits:wrap.top>=stage.top-1&&wrap.bottom<=stage.bottom+1};
      })()`);
      assert.deepEqual(returned,{pages:1,wraps:1,label:'总览，第 1 / 3 页',fits:true});
      await openReader();
      await b.click('.journal-scrub [aria-label=下一页]');
      await b.click('.journal-scrub [aria-label=下一页]');
      await expectPage('3 / 3');
      await b.click('.journal-cta button','#canvas-page');
      await b.wait('.editor-page-overview-trigger[aria-label="总览，第 3 / 3 页"]');
      await b.command('Emulation.setTouchEmulationEnabled',{enabled:false});
    }
    await b.click('[data-act="back-works"]','.journal-fan');
    await b.click('.journal-home','.works-grid');
    if(width===390){
      await b.click('[data-id="visual-landscape"][data-act="open-project"]','.journal-fan');
      await b.click('.journal-cta button','#canvas-page');
      assert.equal(await b.evaluate('document.querySelectorAll(".editor-virtual-neighbor").length'),0,
        'fixed spread notebooks must not create a virtual neighbor');
      const spreadLayout=await b.evaluate('(()=>{const p=document.querySelector("#canvas-page").getBoundingClientRect(),s=document.querySelector(".editor-stage").getBoundingClientRect();return {page:p.toJSON(),stage:s.toJSON(),screen:innerWidth}})()');
      assert.ok(spreadLayout.page.width>=width*.88&&spreadLayout.page.width<=width,
        `spread page should use the phone width: ${JSON.stringify(spreadLayout)}`);
      assert.ok(Math.abs((spreadLayout.page.top+spreadLayout.page.bottom)/2-
        (spreadLayout.stage.top+spreadLayout.stage.bottom)/2)<12,
        `spread page should be vertically centered: ${JSON.stringify(spreadLayout)}`);
      await b.click('.editor-page-overview-trigger','.work-pages-panel');
      assert.equal(await b.evaluate('document.querySelectorAll(".work-page-tile").length'),2,
        'two spread scenes must be represented by two whole-page tiles');
      await b.click('.work-page-tile:nth-child(2) .work-page-select','#canvas-page');
      await b.click('.mobile-editor-more','.mobile-editor-more-menu');
      await b.evaluate(`[...document.querySelectorAll('.mobile-editor-more-menu>button')].find(button=>button.textContent.trim()==='在此页后插入').click()`);
      await b.click('.editor-page-overview-trigger','.work-pages-panel');
      assert.equal(await b.evaluate('document.querySelectorAll(".work-page-tile").length'),3,
        'adding after a spread inserts one complete spread page');
      const spreadShot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
      await writeFile('/tmp/shiye-work-pages/spread-390.png',Buffer.from(spreadShot.data,'base64'));
      await b.click('.journal-home','#canvas-page');
      await b.click('[data-act="back-works"]','.journal-fan');
      await b.click('.journal-home','.works-grid');
    }
  }
  await b.command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await b.click('[data-id="visual-long"][data-act="open-project"]','.journal-fan');
  await b.click('.journal-cta button','#canvas-page');
  await b.click('.editor-page-overview-trigger','.work-pages-panel');
  await b.wait('.work-page-tile:nth-child(16)');
  await b.click('.work-pages-select-toggle','.work-pages-selection-bar');
  await b.evaluate('document.querySelector(".work-pages-list").scrollTop=0');
  await b.sleep(100);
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
