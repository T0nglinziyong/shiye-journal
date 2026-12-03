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
  await b.evaluate(`(async()=>{const db=await new Promise((resolve,reject)=>{const request=indexedDB.open('shiye-pwa-full-v1',1);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)});await new Promise((resolve,reject)=>{const tx=db.transaction('projects','readwrite');tx.objectStore('projects').put(${JSON.stringify(work)});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});db.close()})()`);
  await b.command('Page.reload');await b.wait('.series-grid');
  await mkdir('/tmp/shiye-work-pages',{recursive:true});
  for(const [width,height] of [[320,640],[390,844],[1024,768]]){
    await b.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<700});
    await b.click('[data-route="works"]','.works-grid');
    const libraryShot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    await writeFile(`/tmp/shiye-work-pages/works-${width}.png`,Buffer.from(libraryShot.data,'base64'));
    await b.click('[data-id="visual-multipage"][data-act="open-project"]','#canvas-page');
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
        const point=await b.evaluate('(()=>{const r=document.querySelector("#canvas-page").getBoundingClientRect();return {x:r.left+r.width*.72,y:r.top+r.height*.55}})()');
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
      const position=await b.evaluate('(()=>{const r=document.querySelector(".editor-page-counter").getBoundingClientRect();return {left:r.left,bottom:innerHeight-r.bottom}})()');
      assert.ok(position.left<80&&position.bottom<90,`page number should appear at bottom left: ${JSON.stringify(position)}`);
      await b.sleep(1700);
      assert.equal(await b.evaluate('getComputedStyle(document.querySelector(".editor-page-counter")).opacity'),'0');
      await b.command('Emulation.setTouchEmulationEnabled',{enabled:false});
    }
    await b.click('[data-act="back-works"]','.works-grid');
  }
  assert.deepEqual(b.errors,[]);
  console.log('Multipage visual browser: mobile and desktop screenshots in /tmp/shiye-work-pages');
}finally{await b.close();}
