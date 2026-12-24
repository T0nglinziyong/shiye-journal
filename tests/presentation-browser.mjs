import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {browserHarness} from './browser-harness.mjs';
const directory=process.env.SHIYE_CRAFT_SCREENSHOTS||'/tmp/shiye-craft-browser';await mkdir(directory,{recursive:true});
const report={synthetic:true,viewports:[],providerCalls:0,physicalDevice:false};
const b=await browserHarness('shiye-presentation',process.env.SHIYE_TEST_URL||'http://127.0.0.1:5192',async({command})=>{
 await command('Page.addScriptToEvaluateOnNewDocument',{source:`window.__cacheBlobReads=0;const get=IDBObjectStore.prototype.get;IDBObjectStore.prototype.get=function(key){if(this.name==='blobs'&&String(key).startsWith('cache-test-image'))window.__cacheBlobReads++;return get.apply(this,arguments);};`});
});
const named=async(selector,label)=>{
 await b.wait(selector);const found=await b.evaluate(`(()=>{const b=[...document.querySelectorAll(${JSON.stringify(selector)})].find(b=>b.textContent.trim()===${JSON.stringify(label)});if(!b)return false;b.click();return true;})()`);assert.equal(found,true,'missing '+label);
};
const series='[data-act="series-detail"][data-id="cache-test-series"]';
const work='[data-act="open-project"][data-id="cache-test-project"]';
const matchingAsset='[data-match-asset="cache-test-asset"]';
async function decoded(selector){await b.wait(selector);await b.evaluate(`(async()=>{for(let i=0;i<400;i++){const images=[...document.querySelectorAll(${JSON.stringify(selector+' img')})];if(images.length&&images.every(im=>im.complete&&im.naturalWidth>0&&!im.src.includes('#shiye-image=')))return;await new Promise(r=>setTimeout(r,25));}const images=[...document.querySelectorAll(${JSON.stringify(selector+' img')})];throw Error('Cache fixture images did not decode: '+JSON.stringify({selector:${JSON.stringify(selector)},html:document.querySelector(${JSON.stringify(selector)})?.innerHTML.slice(0,500),images:images.map(im=>({complete:im.complete,width:im.naturalWidth,src:im.src.slice(0,100)}))}));})()`);}
async function independentCover(selector){await b.wait(`${selector} .work-independent-cover`);assert.equal(await b.evaluate(`(()=>{const cover=document.querySelector(${JSON.stringify(`${selector} .work-independent-cover`)}),rect=cover?.getBoundingClientRect();return !!cover&&rect.width>0&&rect.height>0&&cover.textContent.includes('缓存测试作品')&&!cover.parentElement.querySelector('.work-reference');})()`),true,'notebook card must display an independent cover instead of a page preview');}
async function libraryPosition(){
 const result=await b.evaluate(`(()=>{
  const bar=document.querySelector('.material-catalog-toolbar .material-topbar');
  const {x,y,height}=bar.getBoundingClientRect(),home=bar.querySelector('.base8').getBoundingClientRect();
  return {x,y,height,homeX:home.x,homeY:home.y};
 })()`);
 assert.equal(result.height,48);
 return result;
}
async function trip(){
 await b.click('[data-route="library"]','.series-grid');await b.evaluate(`document.querySelector(${JSON.stringify(series)}).scrollIntoView({block:'center'})`);await decoded(series);
 await b.click('[data-route="works"]','.works-grid');await b.evaluate(`document.querySelector(${JSON.stringify(work)}).scrollIntoView({block:'center'})`);await independentCover(work);
 await b.click('[data-route="matching"]','.matching-page');await b.click('.match-shelf-tabs [role="tab"]:nth-child(2)');
 await b.evaluate(`document.querySelector(${JSON.stringify(matchingAsset)}).scrollIntoView({block:'center'})`);await decoded(matchingAsset);
 assert.equal(await b.evaluate(`[...document.querySelectorAll('${matchingAsset}>img,${matchingAsset}>.centered-material-preview')].filter(n=>n.offsetWidth>0).length`),1);
}
try{
 await b.wait('.series-grid');
 await b.evaluate(`(async()=>{
  const {project}=await import('/src/domain.js'),{applyToolCalls}=await import('/src/creative.js');
  const now=new Date().toISOString(),a={id:'cache-test-asset',title:'缓存测试素材',kind:'paper',role:'support',tags:['缓存测试'],seriesID:'cache-test-series',reviewStatus:'ready',physicalWidthMM:50,physicalHeightMM:40,supply:{quantity:1},blobId:'cache-test-image',createdAt:now,updatedAt:now};
  const c=document.createElement('canvas');c.width=200;c.height=160;const x=c.getContext('2d');x.fillStyle='#8db09a';x.fillRect(0,0,200,160);x.fillStyle='#1d3f30';x.font='24px sans-serif';x.fillText('CACHE',35,85);const data=await new Promise(r=>c.toBlob(r,'image/png'));
  const p=project('缓存测试作品',{ratio:'a5'});p.id='cache-test-project';p.isDraft=false;
  const result=applyToolCalls({tools:[{name:'compose_page',arguments:{materials:[{asset:'m1',piece:'main',x:.5,y:.5}],texts:[{key:'caption',content:'缓存测试',width:.7,x:.5,y:.8,font_size:30}]}},{name:'finish_design',arguments:{summary:'synthetic'}}]},p.drafts[0],[a],{m1:a.id},{processing:'保留完整'});
  if(result.results.some(r=>!r.ok))throw Error(JSON.stringify(result.results));
  // This regression checks warm image reuse, not asynchronous cover rendering.
  // Seed an already saved cover so CI speed does not decide whether the card
  // still displays its "preparing preview" state when the assertion runs.
  result.draft.coverBlobId=a.blobId;
  p.drafts=[result.draft];p.activeDraftID=result.draft.id;
  const session={id:'matching-session-v1',context:{basket:[a.id],coreIDs:[],excludedAssetIDs:[]},variants:[{id:'cache-test-variant',title:'缓存测试方案',status:'completed',progress:'已暂存',project:structuredClone(p),linkedProjectID:p.id}]};
  const db=await new Promise((r,j)=>{const q=indexedDB.open('shiye-pwa-full-v1');q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error);});
  await new Promise((r,j)=>{const tx=db.transaction(['assets','blobs','series','projects','meta'],'readwrite');
    tx.objectStore('meta').put({id:'library-folder:check',kind:'libraryFolder',title:'缓存测试文件夹',createdAt:'2020-01-01'});
    tx.objectStore('assets').put({...a,id:'loose',seriesID:null,createdAt:'2030-01-01'});
    tx.objectStore('assets').put(a);tx.objectStore('blobs').put({id:a.blobId,data});tx.objectStore('series').put({id:a.seriesID,title:'缓存测试系列',introduction:'synthetic',createdAt:now,updatedAt:now});tx.objectStore('projects').put(p);tx.oncomplete=r;tx.onerror=()=>j(tx.error);});db.close();const local=await new Promise((resolve,reject)=>{const q=indexedDB.open('shiye-device-session-v1',1);q.onupgradeneeded=()=>{if(!q.result.objectStoreNames.contains('records'))q.result.createObjectStore('records',{keyPath:'key'});};q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});await new Promise((resolve,reject)=>{const tx=local.transaction('records','readwrite');tx.objectStore('records').put({key:JSON.stringify(['browser','matching-session-v1']),record:session});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});local.close();
 })()`);
 await b.command('Page.reload');await b.wait('.series-grid .entry-cover');
 assert.equal(await b.evaluate("document.querySelector('.entry-cover').dataset.act"),'folder-detail');
 assert.equal(await b.evaluate("!!document.querySelector('.sy-folder .folder-cover')&&!document.querySelector('.sy-folder .series-cover')"),true);
 assert.ok(await b.evaluate(`(async()=>{
   const {lockPageForDialog,lockPageForPanel}=await import('/src/modal-page-scroll.js');
   const native=document.createElement('dialog'),panel=document.createElement('div');
   document.body.append(native);native.showModal();lockPageForDialog(native);
   panel.className='cloud-admin-backdrop';document.body.append(panel);
   const unlock=lockPageForPanel(panel);
   native.remove();await Promise.resolve();
   const locked=document.body.style.position==='fixed';
   panel.remove();await Promise.resolve();unlock();
   return locked&&document.body.style.position!=='fixed'&&document.documentElement.style.overflow!=='hidden'&&document.body.style.overflow!=='hidden';
 })()`));
 await b.click('[data-view="tree"]','.tree6');
 assert.deepEqual(await b.evaluate(`[...document.querySelectorAll('.tree6 .tiny-print')].map(x=>x.dataset.assetRank)`),['0','1']);
 const order=()=>b.evaluate(`[...document.querySelectorAll('.node6')].map(x=>x.classList.contains('folder')?'folder':x.classList.contains('series')?'series':'asset')`);
 assert.deepEqual(await order(),['folder','series','series']);
 await b.click('[aria-label="展开未归入系列素材"]','[aria-label="折叠未归入系列素材"]');
 assert.deepEqual(await order(),['folder','series','asset','series']);
 await b.click('[aria-label="折叠未归入系列素材"]','[aria-label="展开未归入系列素材"]');
 await b.click('.catalog-sort-pill','.catalog-sort-direction');
 await named('.catalog-sort-direction button','↑ 升序');
 await b.click('.catalog-sort-pill');
 assert.deepEqual(await order(),['folder','series','series']);
 await b.click('[data-view="group"]','.series-grid');
 for(const [width,height] of [[390,844],[768,1024],[1024,768],[1440,900]]){
  await b.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<700});
  await trip();await trip();
  const before=await b.evaluate('window.__cacheBlobReads');
  await trip();
  const after=await b.evaluate('window.__cacheBlobReads');assert.equal(after,before,'warm route revisit read image again');
  await b.click('[data-route="library"]','.series-grid');
  const gaps=await b.evaluate(`(async()=>{
    const view=document.querySelector('#view'),prior=view.style.minHeight,offset=scrollY;
    const gaps=[];
    try{
      view.style.minHeight='250vh';
      for(const y of [0,320,0]){
        window.scrollTo({top:y,behavior:'instant'});
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        gaps.push([scrollY,document.querySelector('.material-catalog-toolbar').getBoundingClientRect().top-
          document.querySelector('#app>.topbar').getBoundingClientRect().bottom]);
      }
    }finally{view.style.minHeight=prior;window.scrollTo(0,offset);}
    return gaps;
  })()`);
  assert.deepEqual(gaps,[[0,0],[320,0],[0,0]],'catalog header gap at '+width);
  const position=await libraryPosition();
  assert.ok(await b.evaluate(`document.querySelector('.series-cover').getBoundingClientRect().top-
    document.querySelector('.material-catalog-toolbar').getBoundingClientRect().bottom>=10`));
  await named('.stable .library-select-toggle','选择');
  await b.wait('.entry-cover .batch-check svg');
  const checkBadge=async checked=>assert.ok(await b.evaluate(`(()=>{
    const button=document.querySelector('${series}'),mark=button.querySelector('.batch-check');
    const rect=mark.getBoundingClientRect(),cover=button.getBoundingClientRect();
    return mark.querySelector('svg')?.dataset.shiyeIcon===${JSON.stringify(checked?'checkSquare':'square')}&&
      rect.width>=24&&rect.height>=24&&Math.abs(cover.right-rect.right)<15&&Math.abs(rect.top-cover.top)<15&&
      getComputedStyle(button.querySelector('.series-cover')).isolation==='isolate';
  })()`));
  await checkBadge(false);
  await b.click(series);
  await checkBadge(true);
  await named('.stable .library-select-toggle','完成');
  await b.click(series,'.series-contents');
  await b.click('.stable .more-btn','.context11');
  await named('.context11 button','编辑系列信息');
  await b.wait('#series-name');
  assert.equal(await b.evaluate("!!document.querySelector('#series-purchase-merchant,#series-purchase-method')"),false);
  assert.ok(await b.evaluate("document.querySelector('#series-save').getBoundingClientRect().bottom<=innerHeight"));
  assert.ok(await b.evaluate(`[...document.querySelectorAll('.series-editor-cover .series-cover-slot')].every(slot=>{
    const visible=[...slot.children].filter(n=>n.offsetWidth>0);
    return visible.length===1&&Math.abs(visible[0].getBoundingClientRect().x-slot.getBoundingClientRect().x)<1;
  })`));
  await b.click('#series-cancel');
  assert.deepEqual(await libraryPosition(),position);
  await b.click('[data-act="detail"][data-id="cache-test-asset"]','.detail-page');
  assert.deepEqual(await libraryPosition(),position);
  await b.click('[data-act="detail-back"]','.series-contents');
  await b.wait('.material-topbar-select .library-select-toggle svg');
  await named('.stable .library-select-toggle','选择');
  await b.click('[data-act="detail"][data-id="cache-test-asset"]');
  await b.click('[data-selection-more]','.selection-more-menu');
  const rows=await b.evaluate(`[...document.querySelectorAll('.selection-more-menu .popover-content>button')].map(b=>{const r=b.querySelector('.selection-action-label').getBoundingClientRect();return {x:r.x,height:b.getBoundingClientRect().height,width:b.getBoundingClientRect().width};})`);
  assert.ok(await b.evaluate(`[...document.querySelectorAll('.selection-more-menu button')].some(b=>b.textContent.includes('移动对象')&&b.querySelector('svg'))`));
  assert.ok(rows.length>=3);for(const row of rows){assert.ok(Math.abs(row.x-rows[0].x)<1);assert.ok(row.height>=43.9);assert.ok(Math.abs(row.width-rows[0].width)<1);}
  const shot=await b.command('Page.captureScreenshot',{format:'png'});await writeFile(`${directory}/${width}x${height}-selection.png`,Buffer.from(shot.data,'base64'));
  await named('.selection-more-menu button','设置状态 ›');await b.wait('.selection-submenu');
  await b.click('[data-selection-more]');assert.equal(await b.evaluate('!!document.querySelector(".selection-more-menu,.selection-submenu")'),false);
  assert.equal(await b.evaluate('document.querySelector("[data-selection-more]").getAttribute("aria-expanded")'),'false');
  assert.equal(await b.evaluate('document.querySelector("[data-act=detail][data-id=cache-test-asset]").getAttribute("aria-pressed")'),'true');
  await b.click('[data-selection-more]','.selection-more-menu');await b.evaluate('document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))');
  assert.equal(await b.evaluate('!!document.querySelector(".selection-more-menu")'),false);
  await named('.stable .library-select-toggle','完成');
  report.viewports.push({width,height,menuAligned:true,toggleClosedChildren:true,selectionPreserved:true,escapeClosed:true,warmImageReads:after-before});
  await b.click('#series-return','.series-grid');
 }
 assert.deepEqual(b.errors,[]);report.passed=true;report.consoleErrors=[];
 await writeFile(directory+'/presentation-report.json',JSON.stringify(report,null,2));console.log('PRESENTATION_BROWSER_PASS',JSON.stringify(report));
}catch(error){report.passed=false;report.error=error.message;await writeFile(directory+'/presentation-report.json',JSON.stringify(report,null,2));throw error;}finally{await b.close();}
