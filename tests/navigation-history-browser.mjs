import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';

const target=process.env.SHIYE_TEST_URL||'http://127.0.0.1:5192';
if(!['127.0.0.1','localhost'].includes(new URL(target).hostname))
  throw Error('导航测试只允许本机隔离站');
const browser=await browserHarness('shiye-navigation-history',target);
try{
  await browser.wait('.series-grid');
  await browser.click('[data-route="works"]','.works-grid');
  await browser.evaluate(`(()=>{
    const input=document.querySelector('#work-search');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'春天');
    input.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  await browser.sleep(250);
  await browser.click('#top-settings');
  await browser.wait('[data-act="settings-back"]');
  await browser.command('Page.reload');
  await browser.wait('[data-act="settings-back"]');
  await browser.evaluate('history.back()');
  await browser.wait('#work-search');
  assert.equal(await browser.evaluate('document.querySelector("#work-search").value'),'春天');
  await browser.evaluate('history.back()');
  await browser.wait('.series-grid');
  await browser.evaluate('history.forward()');
  await browser.wait('#work-search');
  assert.equal(await browser.evaluate('document.querySelector("#work-search").value'),'春天');
  await browser.evaluate(`(async()=>{
    const {project}=await import('/src/domain.js');
    const db=await new Promise(resolve=>{const open=indexedDB.open('shiye-pwa-full-v1');open.onsuccess=()=>resolve(open.result)});
    const now=new Date().toISOString(),image='data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="8" height="8"%3E%3Crect width="8" height="8" fill="green"/%3E%3C/svg%3E';
    await new Promise(resolve=>{const tx=db.transaction(['assets','series','projects'],'readwrite');
      for(let i=0;i<40;i++)tx.objectStore('assets').put({id:'navigation-asset-'+i,title:'返回位置素材 '+i,
        blobId:'navigation-blob-'+i,staticPath:image,kind:'sticker',seriesID:'navigation-series-0',createdAt:now});
      for(let i=0;i<25;i++)tx.objectStore('series').put({id:'navigation-series-'+i,
        title:'返回位置系列 '+i,createdAt:now,updatedAt:now});
      for(let i=0;i<25;i++){
        const work=project('返回位置作品 '+i,{ratio:'a4',mode:'single'});
        work.id='navigation-work-'+i;work.createdAt=now;work.updatedAt=now;
        tx.objectStore('projects').put(work);
      }
      tx.oncomplete=resolve;});db.close();})()`);
  await browser.command('Page.reload');await browser.wait('.works-grid');
  await browser.click('[data-route="library"]','.series-grid');
  await browser.click('[data-view=flat]','.asset-grid');
  const immediate=await browser.evaluate('scrollTo(0,650);scrollY');await browser.sleep(80);
  const assetPosition=await browser.evaluate('scrollY');assert.ok(assetPosition>400,
    JSON.stringify(await browser.evaluate(`({height:document.documentElement.scrollHeight,
      viewport:innerHeight,cards:document.querySelectorAll('.asset-grid .card').length,
      route:history.state?.shiyeNavigation?.snapshot?.route})`))+` immediate ${immediate} later ${assetPosition}`);
  await browser.click('[data-id="navigation-asset-0"][data-act="detail"]','.detail-columns');
  assert.ok(await browser.evaluate('scrollY')<12,
    'Opening a material detail starts at its own top');
  await browser.evaluate('scrollTo(0,360)');await browser.sleep(80);
  const detailPosition=await browser.evaluate('scrollY');
  assert.ok(detailPosition>50,'A material detail has its own scroll position');
  await browser.click('[data-act="detail-similar"]','.mini-assets');
  await browser.wait('.mini-asset');
  assert.ok(await browser.evaluate(`(()=>{const cards=[...document.querySelectorAll('.similar-assets-dialog .mini-asset')];
    return cards.length>0&&cards.every(card=>card.getBoundingClientRect().height<230&&
      card.querySelector('.similar-asset-cover')&&card.querySelector('.similar-asset-title'));})()`),
  'Similar material cards keep a compact image and title layout');
  for(const width of [320,390]){
    await browser.command('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true});
    await browser.sleep(50);
    assert.ok(await browser.evaluate(`(()=>{const cards=[...document.querySelectorAll('.similar-assets-dialog .mini-asset')];
      const y=cards.slice(0,4).map(card=>card.getBoundingClientRect().top);
      return cards.length>=4&&Math.abs(y[0]-y[1])<1&&Math.abs(y[1]-y[2])<1&&y[3]>y[2];})()`),
    `Similar materials keep three columns at ${width}px`);
  }
  await browser.command('Emulation.clearDeviceMetricsOverride');
  await browser.click('.mini-asset','.detail-columns');await browser.sleep(80);
  assert.ok(await browser.evaluate('scrollY')<12,
    'A similar material opens at the top');
  await browser.click('[data-act="detail-back"]','.detail-columns');await browser.sleep(250);
  await browser.wait('.similar-assets-dialog');
  await browser.click('.mini-asset','.detail-columns');await browser.sleep(80);
  assert.equal(await browser.evaluate('!!document.querySelector(".similar-assets-dialog")'),false,
    'Choosing another similar material does not reopen the previous dialog');
  await browser.click('[data-act="detail-back"]','.similar-assets-dialog');await browser.sleep(100);
  await browser.click('.cloud-admin-panel .dialog-head button','.detail-columns');
  await browser.sleep(100);
  assert.ok(Math.abs(await browser.evaluate('scrollY')-detailPosition)<12,
    'Closing similar results restores the original detail position');
  await browser.command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  assert.ok(await browser.evaluate('document.querySelector(".detail-back span").getBoundingClientRect().height<30'),
    'Material detail back label stays on one line');
  await browser.command('Emulation.clearDeviceMetricsOverride');
  await browser.click('[data-act="detail-back"]','.asset-grid');
  await browser.sleep(250);
  assert.ok(Math.abs(await browser.evaluate('scrollY')-assetPosition)<12,
    'Returning from material detail restores the previous catalogue position');
  await browser.click('[data-view=group]','.series-grid');
  assert.ok(await browser.evaluate('scrollY')<12,
    'Switching to the series page does not inherit the material catalogue position');
  await browser.click('[data-view=flat]','.asset-grid');await browser.sleep(100);
  assert.ok(await browser.evaluate("scrollY")<12, "Changing view starts at the top of the current scope");
  await browser.click('[data-view=group]','.series-grid');
  await browser.evaluate('scrollTo(0,450)');await browser.sleep(80);
  const seriesPosition=await browser.evaluate('scrollY');assert.ok(seriesPosition>250);
  await browser.click('[data-id="navigation-series-0"][data-act="series-detail"]','.series-contents');
  assert.ok(await browser.evaluate('scrollY')<12,
    'Opening a series detail starts at its own top');
  await browser.click('#series-return','.series-grid');await browser.sleep(250);
  assert.ok(Math.abs(await browser.evaluate('scrollY')-seriesPosition)<12,
    'Returning from series detail restores the previous series list position');
  await browser.click('[data-id="navigation-series-0"][data-act="series-detail"]','.series-contents');
  await browser.click('[data-route="matching"]','.matching-page');
  await browser.click('[data-route="library"]','.series-grid');
  assert.equal(await browser.evaluate('!!document.querySelector(".series-grid")'),true,
    'Switching a top-level tab clears the old series detail');
  assert.equal(await browser.evaluate('document.querySelector(".matching-page")'),null,
    'The library tab shows its own root page');
  await browser.click('[data-route="data"]','.inventory-data-page');
  await browser.click('.inventory-insight-asset','.detail-columns');
  await browser.click('[data-act="detail-back"]','.inventory-data-page');
  await browser.click('[data-route="library"]','.series-grid');
  assert.equal(await browser.evaluate('!!document.querySelector(".detail-columns")'),false,
    'A former Data detail must not reappear after switching to Library');
  await browser.click('[data-route="data"]','.inventory-data-page');
  await browser.click('.inventory-insight-asset','.detail-columns');
  await browser.command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await browser.sleep(80);
  await browser.evaluate('scrollTo(0,300)');
  await browser.sleep(80);
  const addScrollBefore=await browser.evaluate('scrollY');
  await browser.click('.main-nav-add','.shell-add-sheet');
  const addScrollAfter=await browser.evaluate('scrollY');
  assert.ok(Math.abs(addScrollAfter-addScrollBefore)<2,
    `Opening Add keeps the underlying page at the same scroll position: ${addScrollBefore} → ${addScrollAfter}`);
  await browser.command('Input.dispatchMouseEvent',{type:'mouseWheel',x:190,y:190,deltaX:0,deltaY:240});
  await browser.sleep(80);
  assert.ok(Math.abs(await browser.evaluate('scrollY')-addScrollBefore)<2,
    'Scrolling the open Add backdrop does not move the page');
  assert.ok(await browser.evaluate(`(()=>{const header=document.querySelector('#app>.topbar'),
    nav=document.querySelector('body>.main-nav');return header.getBoundingClientRect().height>0&&
    header.getBoundingClientRect().top>=-1&&getComputedStyle(header).position==='sticky'&&
    nav.getBoundingClientRect().height>0&&Number(getComputedStyle(nav).zIndex)>Number(getComputedStyle(document.querySelector('.shell-add-backdrop')).zIndex);})()`),
  'Opening Add keeps the header and mobile navigation visible');
  await browser.click('.shell-add-heading button','.detail-columns');
  assert.ok(Math.abs(await browser.evaluate('scrollY')-addScrollBefore)<2,
    'Closing Add restores the same page position');
  await browser.command('Emulation.clearDeviceMetricsOverride');
  await browser.click('[data-act="detail-back"]','.series-contents');
  assert.equal(await browser.evaluate('document.querySelector(".here7").textContent'),'返回位置系列 0');
  assert.equal(await browser.evaluate('!!document.querySelector(".inventory-data-page")'),false,
    'Opening Add clears the previous detail return chain');
  await browser.click('[data-route="works"]','.works-grid');
  await browser.evaluate('window.__retainedWorkCard=document.querySelector("[data-id=navigation-work-0][data-act=open-project]")');
  await browser.click('[data-route="library"]','.series-grid');
  assert.equal(await browser.evaluate('document.querySelector(".works-page")'),null,
    'parked Works controls must not remain in the active page');
  await browser.click('[data-route="works"]','.works-grid');
  assert.equal(await browser.evaluate('document.querySelector("[data-id=navigation-work-0][data-act=open-project]")===window.__retainedWorkCard'),true,
    'returning to Works must reuse the same card node');
  await browser.evaluate(`(()=>{const input=document.querySelector('#work-search');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'');
    input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await browser.sleep(100);
  await browser.evaluate('scrollTo(0,500)');await browser.sleep(80);
  const workPosition=await browser.evaluate('scrollY');assert.ok(workPosition>250);
  await browser.click('[data-id="navigation-work-0"][data-act="open-project"]','#canvas-page');
  await browser.click('[data-act="back-works"]','.works-grid');
  await browser.sleep(250);
  assert.ok(Math.abs(await browser.evaluate('scrollY')-workPosition)<12,
    'Returning from the editor restores the works position');
  assert.deepEqual(browser.errors,[]);
  console.log('PASS: browser back/forward, refresh, material, series and editor restore route and scroll state');
}finally{await browser.close();}
