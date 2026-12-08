import assert from 'node:assert/strict';
import {mkdir,writeFile,readdir,readFile} from 'node:fs/promises';
import {browserHarness} from './browser-harness.mjs';
const directory=process.env.SHIYE_SELECTION_SCREENSHOTS||'/tmp/shiye-library-selection';await mkdir(directory+'/downloads',{recursive:true});
const b=await browserHarness('shiye-library-selection',process.env.SHIYE_TEST_URL||'http://127.0.0.1:5173'),{command,evaluate,click,wait,sleep}=b,report=[];
const named=(scope,text)=>evaluate('(()=>{const effective='+JSON.stringify(scope)+'===".view-head .actions"&&document.querySelector("#view .material-catalog-toolbar .material-topbar-select button")?".material-topbar-select":'+JSON.stringify(scope)+';const labels=[...document.querySelectorAll(effective+" button")];const target=labels.find(b=>b.textContent==='+JSON.stringify(text)+');if(!target)throw Error("Missing action "+'+JSON.stringify(text)+'+" in "+'+JSON.stringify(scope)+'+": "+labels.map(b=>b.textContent).join(" | "));target.click();})()');
const labels=scope=>evaluate('(()=>{const effective='+JSON.stringify(scope)+'===".view-head .actions"&&document.querySelector("#view .material-catalog-toolbar .material-topbar-select button")?".material-topbar-select":'+JSON.stringify(scope)+';return [...document.querySelectorAll(effective+" button")].map(b=>b.textContent)})()');
async function capture(name,w,h){await sleep(80);const data=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(directory+'/'+w+'x'+h+'-'+name+'.png',Buffer.from(data.data,'base64'));assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'));report.push({name,w,h});}
const records=store=>evaluate('(async()=>{const db=await new Promise(r=>{const q=indexedDB.open("shiye-pwa-full-v1");q.onsuccess=()=>r(q.result);});const data=await new Promise(r=>{const q=db.transaction('+JSON.stringify(store)+').objectStore('+JSON.stringify(store)+').getAll();q.onsuccess=()=>r(q.result);});db.close();return data;})()');
async function openSeries(){
  await click('[data-route="library"]');
  if(await evaluate('!!document.querySelector(".asset-grid:not(.selection-results) .card")&&!!document.querySelector(".swift-tabs")'))
    await click('.swift-tabs button:nth-child(1)');
  await wait('.series-grid');
}
try{
  await wait('.series-grid');
  await evaluate('(async()=>{const db=await new Promise(r=>{const q=indexedDB.open("shiye-pwa-full-v1");q.onsuccess=()=>r(q.result);}),canvas=document.createElement("canvas");canvas.width=24;canvas.height=64;canvas.getContext("2d").fillRect(2,2,20,60);const data=await new Promise(r=>canvas.toBlob(r,"image/png"));await new Promise(r=>{const tx=db.transaction(["assets","blobs","series"],"readwrite");for(const [id,title] of [["selection-s1","选择验收系列一"],["selection-s2","选择验收系列二"]])tx.objectStore("series").put({id,title,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()});for(const [id,title,seriesID] of [["selection-a","选择验收A","selection-s1"],["selection-b","选择验收B","selection-s2"],["selection-c","选择验收C",null]]){tx.objectStore("blobs").put({id:id+"-blob",data});tx.objectStore("assets").put({id,title,seriesID,blobId:id+"-blob",originalBlobId:id+"-blob",classificationVersion:2,kind:"paper",kindDetail:null,role:"support",secondaryRoles:[],contentCategories:[],layoutFits:[],contentTags:[],themeTags:[],styleTags:[],colorTags:[],materialTags:[],moodTags:[],reviewStatus:"ready",tags:[],createdAt:new Date().toISOString(),physicalWidthMM:24,physicalHeightMM:64,supply:{quantity:2}});}tx.oncomplete=r;});db.close();})()');
  // Seed an editable work independently of any built-in example.
  await evaluate('(async()=>{const db=await new Promise(r=>{const q=indexedDB.open("shiye-pwa-full-v1");q.onsuccess=()=>r(q.result);});const now=new Date().toISOString();await new Promise(r=>{const tx=db.transaction(["projects"],"readwrite");tx.objectStore("projects").put({id:"selection-work",title:"选择验收作品",createdAt:now,updatedAt:now,isDraft:false,isSnapshot:false,isUsed:false,activeDraftID:"selection-draft",drafts:[{id:"selection-draft",sceneVersion:2,canvas:{width:700,height:1000},paperColor:"#ffffff",layers:[]}]});tx.oncomplete=r;});db.close();})()');
  await command('Page.reload');await wait('.series-grid');await command('Page.setDownloadBehavior',{behavior:'allow',downloadPath:directory+'/downloads'});
  for(const [w,h] of [[390,844],[768,1024],[1024,768],[1440,900]]){
    await command('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:w<700});await openSeries();
    assert.ok(await evaluate('!!document.querySelector(".material-catalog-toolbar .catalog-search input")'),
      'Series list should use the same search component as the material catalog');
    assert.ok(!(await labels('.view-head .actions')).includes('批量'));await named('.view-head .actions','选择');
    if(w===390){
      await click('[data-act="series-detail"][data-id="selection-s1"]');
      await evaluate(`document.querySelector('[data-act="series-detail"][data-id="selection-s2"]')
        .dispatchEvent(new MouseEvent('click',{bubbles:true,shiftKey:true}))`);
      assert.equal(await evaluate('document.querySelectorAll(".series-grid .card.batch-selected").length'),2);
      assert.equal(await evaluate('getComputedStyle(document.querySelector(".series-grid .card.batch-selected"),"::after").zIndex'),'30',
        'selected outline must paint above the series cover');
      await named('.library-management-tray:not([hidden])','清空选择');
    }
    assert.deepEqual(await labels('.library-management-tray:not([hidden])'),['全选页面','清空选择','查看所选','更多操作','删除系列']);await click('[data-act="series-detail"][data-id="selection-s1"]');await named('.library-management-tray:not([hidden])','查看所选');assert.equal(await evaluate('[...document.querySelectorAll("[data-act=series-detail]")].filter(b=>!b.hidden).length'),1);await capture('series-selected',w,h);
    await named('.library-management-tray:not([hidden])','更多操作');
    await named('.selection-more-menu','导出系列 ›');await wait('.selection-side-panel');
    assert.ok(await evaluate('(()=>{const a=document.querySelector(".selection-side-panel").getBoundingClientRect(),b=document.querySelector(".selection-more-menu").getBoundingClientRect();return a.right<=b.left-5||b.right<=a.left-5;})()'), 'Series export panel must not cover More');
    await capture('series-export-side-panel',w,h);
    await named('.library-management-tray:not([hidden])','更多操作');
    await named('.library-management-tray:not([hidden])','返回筛选');
    await click('.swift-tabs button:nth-child(2)','.asset-grid');assert.equal(await evaluate('!!document.querySelector(".library-management-tray:not([hidden])")'),false);await named('.view-head .actions','选择');
    if(w===390){
      await wait('.asset-grid.batch-brush-enabled [data-id="selection-a"]');
      const cardCenter=id=>evaluate(`(()=>{const r=document.querySelector('[data-act="detail"][data-id="${id}"]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
      // CDP touch synthesis can omit pointer events in CI; exercise the pointer handler directly.
      const pointer=(type,point,target='window')=>evaluate(`(()=>${target}.dispatchEvent(new PointerEvent(${JSON.stringify(type)},{bubbles:true,cancelable:true,pointerId:17,pointerType:'touch',button:0,buttons:${type==='pointerup'?0:1},clientX:${point.x},clientY:${point.y}})))()`);
      await evaluate('document.querySelector("[data-act=detail][data-id=selection-a]").scrollIntoView({block:"center"})');
      assert.equal(await evaluate('getComputedStyle(document.querySelector("[data-act=detail][data-id=selection-a]")).touchAction'),'pan-y');
      const start=await cardCenter('selection-a');
      await pointer('pointerdown',start,'document.querySelector("[data-act=detail][data-id=selection-a]")');
      // Start horizontally before crossing rows. Card wrapping differs with
      // font metrics, and a diagonal first move rightly belongs to scrolling.
      await pointer('pointermove',{x:start.x+(start.x>200?-24:24),y:start.y});
      await sleep(80);
      for(const fraction of [0.3,0.6,1]){
        const end=await cardCenter('selection-b');
        await pointer('pointermove',{x:start.x+(end.x-start.x)*fraction,y:start.y+(end.y-start.y)*fraction});
        await sleep(80);
      }
      // Keep targeting the live card until React commits selection, then release.
      for(let retry=0;retry<4&&!await evaluate('!!document.querySelector(".asset-grid [data-id=selection-b].batch-selected")');retry++){
        await pointer('pointermove',await cardCenter('selection-b'));
        await sleep(80);
      }
      await wait('.asset-grid [data-id="selection-b"].batch-selected');
      await pointer('pointerup',await cardCenter('selection-b'));
      assert.equal(await evaluate('!!document.querySelector(".asset-grid [data-id=selection-a].batch-selected")'),true);
      assert.equal(await evaluate('!!document.querySelector(".asset-grid [data-id=selection-b].batch-selected")'),true);
      await named('.library-management-tray:not([hidden])','清空选择');
    }
    await click('[data-act="detail"][data-id="selection-a"]');
    assert.equal(await evaluate('[...document.querySelectorAll(".asset-grid .chip")].some(chip=>chip.textContent==="预设")'),false);
    const assetActions=['全选页面','清空选择','查看所选','加入搭配','更多操作','删除素材'];assert.deepEqual(await labels('.library-management-tray:not([hidden])'),assetActions);await click('.swift-tabs button:nth-child(1)','.series-grid');assert.deepEqual(await labels('.library-management-tray:not([hidden])'),assetActions);assert.ok(await evaluate('document.querySelector(".library-management-tray:not([hidden]) strong").textContent.includes("1")'));
    await named('.view-head .actions','完成');assert.equal(await evaluate('!!document.querySelector(".library-management-tray:not([hidden])")'),false,'系列页完成选择必须同时卸载素材底栏');await click('.swift-tabs button:nth-child(2)','.asset-grid');await named('.view-head .actions','选择');await click('[data-act="detail"][data-id="selection-a"]');await click('.swift-tabs button:nth-child(1)','.series-grid');assert.deepEqual(await labels('.library-management-tray:not([hidden])'),assetActions);
    await click('[data-act="series-detail"][data-id="selection-s2"]','.series-contents');
    assert.ok(await evaluate('!!document.querySelector(".series-contents .catalog-search input")'));
    assert.equal(await evaluate('document.querySelectorAll(".series-contents .catalog-control-row .catalog-pill").length'),2);
    await click('[data-act="detail"][data-id="selection-b"]');await wait('.library-management-tray:not([hidden]) strong');assert.ok(await evaluate('document.querySelector(".library-management-tray:not([hidden]) strong").textContent.includes("2")'));await capture('series-member-selection',w,h);await click('#series-return','.series-grid');await click('[data-act="series-detail"][data-id="selection-s1"]','.series-contents');assert.equal(await evaluate('document.querySelector("[data-id=selection-a][data-act=detail]").getAttribute("aria-pressed")'),'true');
    await click('#series-return','.series-grid');await click('.swift-tabs button:nth-child(2)','.asset-grid');await named('.library-management-tray:not([hidden])','查看所选');await wait('.asset-grid.selection-results [data-id="selection-a"]');await wait('.asset-grid.selection-results [data-id="selection-b"]');assert.equal(await evaluate('document.querySelectorAll(".selection-results .card").length'),2);await capture('selected-assets',w,h);await named('.library-management-tray:not([hidden])','返回筛选');
    await named('.library-management-tray:not([hidden])','更多操作');await wait('.selection-more-menu');assert.deepEqual(await labels('.selection-more-menu'),['录入变动','导出素材 ›','重新整理','加入系列 ›','设置状态 ›']);const moreBefore=await evaluate('(()=>{const r=document.querySelector(".selection-more-menu").getBoundingClientRect();return {left:r.left,top:r.top,width:r.width,height:r.height};})()');await named('.selection-more-menu','加入系列 ›');await wait('.selection-submenu');assert.deepEqual(await evaluate('(()=>{const r=document.querySelector(".selection-more-menu").getBoundingClientRect();return {left:r.left,top:r.top,width:r.width,height:r.height};})()'),moreBefore,'Opening a child must not change the main More popup on any viewport');assert.equal(await evaluate('document.querySelector(".selection-submenu button").textContent.trim()'),'新建系列…');assert.ok(await evaluate('(()=>{const p=document.querySelector(".selection-side-panel"),main=document.querySelector(".selection-more-menu");const a=p.getBoundingClientRect(),b=main.getBoundingClientRect();return !main.contains(p)&&getComputedStyle(p).position==="fixed"&&(a.right<=b.left-5||b.right<=a.left-5)&&a.left>=0&&a.right<=innerWidth&&a.top>=0&&a.bottom<=innerHeight;})()'), 'Series side drawer must stay beside More with zero overlap');await capture('series-submenu',w,h);const rect=await evaluate('(()=>{const r=document.querySelector(".selection-more-menu").getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom};})()');assert.ok(rect.left>=0&&rect.right<=w&&rect.bottom<=h);await named('.selection-more-menu','加入系列 ›');assert.equal(await evaluate('!!document.querySelector(".selection-submenu")'),false);assert.deepEqual(await evaluate('(()=>{const r=document.querySelector(".selection-more-menu").getBoundingClientRect();return {left:r.left,top:r.top,width:r.width,height:r.height};})()'),moreBefore,'Closing a child must not shift More');await named('.selection-more-menu','导出素材 ›');await wait('.selection-submenu');assert.deepEqual(await evaluate('(()=>{const r=document.querySelector(".selection-more-menu").getBoundingClientRect();return {left:r.left,top:r.top,width:r.width,height:r.height};})()'),moreBefore,'Switching categories keeps the parent fixed');assert.deepEqual(await labels('.selection-submenu'),['透明 PNG','白底 JPEG','原始图像','实际尺寸打印 PDF']);assert.ok(await evaluate('(()=>{const side=document.querySelector(".selection-side-panel"),main=document.querySelector(".selection-more-menu");const a=side.getBoundingClientRect(),b=main.getBoundingClientRect();return !main.contains(side)&&(a.right<=b.left-5||b.right<=a.left-5);})()'), 'Export choices must use a separate non-overlapping side drawer');await capture('export-submenu',w,h);const seriesBefore=(await records('assets')).find(a=>a.id==='selection-a').seriesID;
    await evaluate('window.__originalBitmapDecoder=createImageBitmap;window.__bitmapDecodeFailures=0;window.createImageBitmap=async()=>{window.__bitmapDecodeFailures++;throw Error("WebKit Blob decode failure");}');
    await named('.selection-submenu','透明 PNG');await sleep(200);assert.equal((await records('assets')).find(a=>a.id==='selection-a').seriesID,seriesBefore,'Export must not change series assignment');
    for(let attempt=0;attempt<400&&await evaluate('!!document.querySelector(".selection-more-menu")');attempt++)await sleep(25);
    assert.equal(await evaluate('!!document.querySelector(".selection-more-menu")'),false,'PNG 导出应完成并关闭菜单');
    assert.ok(await evaluate('window.__bitmapDecodeFailures>0'),'PNG export should recover when WebKit rejects a persisted Blob');
    await evaluate('window.createImageBitmap=window.__originalBitmapDecoder;delete window.__originalBitmapDecoder');
    assert.ok(await evaluate('document.querySelector(".library-management-tray:not([hidden]) strong").textContent.includes("2")'));
    await wait('.library-management-tray [data-selection-more]:not(:disabled)');await named('.library-management-tray:not([hidden])','更多操作');await wait('.selection-more-menu');
    await named('.selection-more-menu','导出素材 ›');await wait('.selection-submenu button');
    await named('.selection-submenu','白底 JPEG');
    for(let attempt=0;attempt<400&&await evaluate('!!document.querySelector(".selection-more-menu")');attempt++)await sleep(25);
    await wait('.library-management-tray [data-selection-more]:not(:disabled)');
    await named('.library-management-tray:not([hidden])','更多操作');await wait('.selection-more-menu button');
    await named('.selection-more-menu','设置状态 ›');await wait('.selection-side-panel');
    assert.deepEqual(await labels('.selection-side-panel'),['是耗材','非耗材']);
    await named('.selection-side-panel','非耗材');await sleep(120);
    assert.equal((await records('assets')).find(a=>a.id==='selection-a').nonConsumable,true);
    await wait('.library-management-tray [data-selection-more]:not(:disabled)');
    await named('.library-management-tray:not([hidden])','更多操作');await wait('.selection-more-menu button');
    await named('.selection-more-menu','设置状态 ›');await wait('.selection-side-panel');
    await named('.selection-side-panel','是耗材');await sleep(120);
    assert.equal((await records('assets')).find(a=>a.id==='selection-a').nonConsumable,false);
    await click('[data-route="works"]','#view[data-rendered-route="works"] .works-grid');assert.equal(await evaluate('!!document.querySelector("#view[data-rendered-route=works] .library-management-tray[data-selection-mode=asset]:not([hidden])")'),false);
    if(w===390){
      await openSeries();
      assert.ok((await labels('.view-head .actions')).includes('选择'),'Returning from Works must clear Series selection');
      await click('[data-route="works"]','#view[data-rendered-route="works"] .works-grid');
      assert.equal(await evaluate('[...document.querySelectorAll(".swift-tabs button")].some(button=>button.textContent.includes("草稿"))'),false,
        'Works no longer exposes a draft tab');
      assert.equal(await evaluate('!!document.querySelector(".library-management-tray:not([hidden])")'),false);
    }
    if((await labels('.view-head .actions')).includes('完成'))await named('.view-head .actions','完成');
    await named('.view-head .actions','选择');await click('[data-act="open-project"][data-id="selection-work"]');
    if(w===390){
      await openSeries();
      assert.ok((await labels('.view-head .actions')).includes('选择'),'Entering Series must clear Works selection');
      await click('[data-route="works"]','#view[data-rendered-route="works"] .works-grid');
      await named('.view-head .actions','选择');await click('[data-act="open-project"][data-id="selection-work"]');
    }
    await named('.library-management-tray:not([hidden])','更多操作');
    await named('.selection-more-menu','设置状态 ›');await wait('.selection-side-panel');
    assert.deepEqual(await labels('.selection-side-panel'),['已使用','未使用']);
    assert.ok(await evaluate('(()=>{const a=document.querySelector(".selection-side-panel").getBoundingClientRect(),b=document.querySelector(".selection-more-menu").getBoundingClientRect();return a.right<=b.left-5||b.right<=a.left-5;})()'),'Works status panel must not obscure More');
    await named('.selection-side-panel','已使用');await sleep(150);
    assert.equal((await records('projects')).find(row=>row.id==='selection-work').isUsed,true);
    await named('.library-management-tray:not([hidden])','更多操作');
    await named('.selection-more-menu','设置状态 ›');await wait('.selection-side-panel');
    await named('.selection-side-panel','未使用');await sleep(150);
    assert.equal((await records('projects')).find(row=>row.id==='selection-work').isUsed,false);
    await openSeries();await click('.swift-tabs button:nth-child(2)','.asset-grid');if((await labels('.view-head .actions')).includes('完成'))await named('.view-head .actions','完成');await named('.view-head .actions','选择');await click('[data-act="detail"][data-id="selection-a"]');await named('.library-management-tray:not([hidden])','加入搭配');assert.equal(await evaluate('!!document.querySelector(".swift-tray:not([hidden])")'),false);assert.ok(await evaluate('!!document.querySelector("[data-act=detail][data-id=selection-a] h3 .basket-card-check")'));await capture('basket-title-check',w,h);
    await click('[data-route="matching"]','.matching-page');await openSeries();await click('.swift-tabs button:nth-child(2)','.asset-grid');assert.ok(await evaluate('!!document.querySelector("[data-act=detail][data-id=selection-a] .basket-card-check")'));assert.equal(await evaluate('!!document.querySelector(".swift-tray:not([hidden])")'),false);
    await click('.catalog-pill:not(.catalog-sort-pill)','.catalog-control-popover');
    assert.deepEqual(await labels('.catalog-filter-group:nth-of-type(2)'),
      ['全部状态','已收藏','已整理','未整理','是耗材','非耗材','有余量','无余量','系列中','系列外']);
    await named('.catalog-filter-group:nth-of-type(2)','有余量');
    assert.equal(await evaluate('document.querySelector("[data-id=selection-a][data-act=detail]")?.hidden'),false);
    await named('.catalog-filter-group:nth-of-type(2)','无余量');
    assert.equal(await evaluate('!!document.querySelector("[data-id=selection-a][data-act=detail]")'),false);
    assert.ok(await evaluate('!!document.querySelector(".catalog-control-popover .catalog-filter-options[aria-label=状态]")'));
    assert.equal(await evaluate('document.querySelectorAll(".catalog-control-popover .catalog-filter-label").length'),0);
    await named('.catalog-filter-group:nth-of-type(2)','全部状态');
    assert.ok((await labels('.catalog-filter-group:nth-of-type(2)')).includes('系列外'));
    await named('.catalog-filter-group:nth-of-type(2)','系列外');
    assert.equal(await evaluate('!document.querySelector("[data-id=selection-a][data-act=detail]")||document.querySelector("[data-id=selection-a][data-act=detail]").hidden'),true);
    assert.equal(await evaluate('document.querySelector("[data-id=selection-c][data-act=detail]")?.hidden'),false);
    await capture('status-menu-result',w,h);
    await named('.catalog-filter-group:nth-of-type(2)','全部状态');
  }
  const downloads=await readdir(directory+'/downloads'),png=downloads.find(n=>n.startsWith('选择验收A')&&n.endsWith('.png')),jpg=downloads.find(n=>n.startsWith('选择验收A')&&n.endsWith('.jpg'));assert.ok(png&&jpg,JSON.stringify(downloads));assert.deepEqual([...(await readFile(directory+'/downloads/'+png)).subarray(0,4)],[137,80,78,71]);assert.deepEqual([...(await readFile(directory+'/downloads/'+jpg)).subarray(0,2)],[255,216]);
  await named('.view-head .actions','选择');await click('[data-act="detail"][data-id="selection-b"]');await named('.library-management-tray:not([hidden])','更多操作');await named('.selection-more-menu','加入系列 ›');await named('.selection-submenu','选择验收系列一');await sleep(200);assert.equal((await records('assets')).find(a=>a.id==='selection-b').seriesID,'selection-s1');
  await named('.view-head .actions','选择');await click('[data-act="detail"][data-id="selection-b"]');await named('.library-management-tray:not([hidden])','更多操作');await named('.selection-more-menu','加入系列 ›');await named('.selection-submenu','新建系列…');await wait('#selection-new-series-name');await evaluate('document.querySelector("#selection-new-series-name").value="取消子菜单建系列"');await named('#selection-new-series-actions','取消');assert.ok(!(await records('series')).some(s=>s.title==='取消子菜单建系列'));assert.ok(await evaluate('!!document.querySelector(".library-management-tray:not([hidden])")'));
  await named('.library-management-tray:not([hidden])','更多操作');await named('.selection-more-menu','加入系列 ›');await named('.selection-submenu','新建系列…');await wait('#selection-new-series-name');await evaluate('document.querySelector("#selection-new-series-name").value="子菜单新增系列验收"');await capture('new-series-from-submenu',1440,900);await named('#selection-new-series-actions','新建并加入');await sleep(250);const created=(await records('series')).find(s=>s.title==='子菜单新增系列验收');assert.ok(created);assert.equal((await records('assets')).find(a=>a.id==='selection-b').seriesID,created.id);assert.equal((await records('assets')).find(a=>a.id==='selection-b').supply.quantity,2);
  await named('.view-head .actions','选择');await click('[data-act="detail"][data-id="selection-c"]');
  await evaluate('window.__cardBeforeOrganize=document.querySelector("[data-act=detail][data-id=selection-c]");window.__imageBeforeOrganize=window.__cardBeforeOrganize.querySelector("img");true');
  await named('.library-management-tray:not([hidden])','更多操作');await named('.selection-more-menu','重新整理');for(let i=0;i<100&&!await evaluate('document.querySelector("#toast").textContent.includes("未完成")');i++)await sleep(20);const recognitionToast=await evaluate('document.querySelector("#toast").textContent.trim()');assert.match(recognitionToast,/已整理 0 件，1 件未完成/);assert.ok(await evaluate('!!document.querySelector(".library-management-tray:not([hidden])")'));
  assert.ok(await evaluate('window.__cardBeforeOrganize===document.querySelector("[data-act=detail][data-id=selection-c]")&&window.__imageBeforeOrganize===window.__cardBeforeOrganize.querySelector("img")'),
    'Reorganizing a selected material must retain the existing card and decoded image');
  await capture('cloud-classification-failure-keeps-selection',1440,900);await named('.view-head .actions','完成');
  const count=(await records('assets')).length;await openSeries();await named('.view-head .actions','选择');await click('[data-act="series-detail"][data-id="selection-s1"]');await evaluate('window.confirm=()=>true');await named('.library-management-tray:not([hidden])','删除系列');await sleep(150);assert.equal((await records('assets')).length,count);assert.equal((await records('assets')).find(a=>a.id==='selection-a').seriesID,null);assert.ok(!(await records('series')).some(s=>s.id==='selection-s1'));
  await click('.swift-tabs button:nth-child(2)','.asset-grid');await named('.view-head .actions','选择');await click('[data-act="detail"][data-id="selection-c"]');await named('.library-management-tray:not([hidden])','删除素材');await sleep(150);assert.equal((await records('assets')).find(a=>a.id==='selection-c')?.isProjectInternal,true);assert.ok((await records('trash')).some(t=>t.item.id==='selection-c'));assert.deepEqual(b.errors,[]);await writeFile(directory+'/report.json',JSON.stringify({report,errors:b.errors},null,2));console.log('Library selection browser verification passed:',report.length,'screens; actual PNG/JPEG exports and safe deletion verified',directory);
}finally{await b.close();}
