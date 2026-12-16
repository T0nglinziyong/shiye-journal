// Synthetic visual contracts only; never mutates the user's cloud library.
// Run against an isolated Vite dev server: npm run test:responsive-browser.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {browserHarness} from './browser-harness.mjs';

const directory=process.env.SHIYE_RESPONSIVE_SCREENSHOTS||'/tmp/shiye-responsive-review';
await mkdir(directory,{recursive:true});
const sizes=[[320,640],[390,844],[430,932],[700,1024],[768,1024],[1024,768],[1440,900],[2560,1440]];
const report=[];
// Each viewport needs its own history. Rapidly navigating all eight in a
// single document can throttle History API writes and restore a stale route.
async function verifyViewport(width,height){
  const browser=await browserHarness(
    'shiye-responsive-review',process.env.SHIYE_TEST_URL||'http://127.0.0.1:5173'
  );
  const {command,evaluate,click,wait,sleep}=browser;
  const choose=(scope,label)=>evaluate(
    '(async()=>{const element=[...document.querySelectorAll('+JSON.stringify(scope+' button')+')]'+
    '.find(b=>b.textContent.trim()==='+JSON.stringify(label)+');'+
    'if(!element)throw Error("Missing action: '+label+'");element.click();})()'
  );
  const frames=()=>evaluate('document.documentElement.scrollWidth-innerWidth');
  async function screenshot(name,width,height){
    await sleep(90);
    assert.ok((await frames())<=1,'Viewport has horizontal overflow: '+name);
    const shot=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    await writeFile(directory+'/'+width+'x'+height+'-'+name+'.png',Buffer.from(shot.data,'base64'));
  }
  async function verifyTray(expected){
    const rects=await evaluate('(()=>{const tray=document.querySelector(".library-management-tray:not([hidden])");'+
      'if(!tray)return null;return [...tray.querySelectorAll(":scope > button")].map(b=>{'+
      'const r=b.getBoundingClientRect(),icon=b.querySelector(":scope > svg.shiye-icon"),'+
      'label=b.querySelector(":scope > .selection-action-label"),i=icon?.getBoundingClientRect(),'+
      't=label?.getBoundingClientRect();return {label:b.textContent.trim(),width:r.width,height:r.height,'+
      'icon:!!i,iconWidth:i?.width,iconInside:!i||(i.left>=r.left-1&&i.right<=r.right+1&&i.top>=r.top-1&&i.bottom<=r.bottom+1),'+
      'textInside:!!t&&t.left>=r.left-1&&t.right<=r.right+1,'+
      'noCollision:!i||!t||i.right<=t.left+1,overflow:b.scrollWidth-b.clientWidth}})})()');
    assert.ok(rects,'selection tray not visible');
    assert.equal(rects.length,expected,'selection count');
    for(const rect of rects){
      assert.ok(Math.abs(rect.width-rects[0].width)<=1.1,JSON.stringify(rects));
      assert.ok(Math.abs(rect.height-36)<=1.1,JSON.stringify(rects));
      assert.ok(rect.icon,'All batch controls must have a visible icon: '+JSON.stringify(rects));
      assert.ok(rect.iconWidth<=18,'Batch icon too large: '+JSON.stringify(rects));
      assert.ok(rect.iconInside&&rect.textInside&&rect.noCollision,
        'Batch icon or text is outside its button or overlapping: '+JSON.stringify(rects));
      assert.ok(rect.overflow<=1,'Batch button content overflows: '+JSON.stringify(rects));
    }
    assert.ok(rects.some(row=>row.label==='更多操作'));
    assert.ok(rects.some(row=>row.label.startsWith('删除')));
    assert.ok(rects.every(row=>row.height<=37),'The selection buttons must remain compact');
    return rects;
  }
  async function verifyDeletedTray(width,referenceWidth){
    const result=await evaluate('(()=>{const tray=document.querySelector(".deleted-selection-tray:not([hidden])");'+
      'const nav=document.querySelector(".main-nav"),r=tray?.getBoundingClientRect();'+
      'if(!r)return null;return {top:r.top,bottom:r.bottom,buttons:[...tray.querySelectorAll(":scope > button")].map(b=>{'+
      'const x=b.getBoundingClientRect(),icon=b.querySelector("svg.shiye-icon")?.getBoundingClientRect(),'+
      'label=b.querySelector(".selection-action-label")?.getBoundingClientRect();'+
      'return {height:x.height,width:x.width,iconInside:!!icon&&icon.left>=x.left-1&&icon.right<=x.right+1,'+
      'labelInside:!!label&&label.left>=x.left-1&&label.right<=x.right+1}}),'+
      'navTop:getComputedStyle(nav).position==="fixed"?nav.getBoundingClientRect().top:innerHeight,viewBottom:innerHeight};})()');
    assert.ok(result,'Recently deleted selection tray missing');
    assert.equal(result.buttons.length,4);
    assert.ok(result.buttons.every(x=>Math.abs(x.height-36)<=1.1&&x.iconInside&&x.labelInside),JSON.stringify(result));
    for(const button of result.buttons.slice(0,3))
      assert.ok(Math.abs(button.width-referenceWidth)<=1.1,
        'Only permanently delete may be wider than regular selection buttons: '+JSON.stringify({width,referenceWidth,result}));
    assert.ok(result.buttons[3].width>referenceWidth+10,
      'The irreversible delete button should be the only longer action: '+JSON.stringify({width,referenceWidth,result}));
    assert.ok(result.bottom<=result.navTop+1&&result.top>=0,
      'Deleted tray must not overlap mobile navigation or run off screen: '+JSON.stringify({width,result}));
  }
  async function verifyImportGeometry(width){
    const metrics=await evaluate('(()=>{'+
      'const host=document.createElement("div");host.style.cssText="position:fixed;left:0;top:-5000px;visibility:hidden;pointer-events:none;width:'+Math.min(width-24,880)+'px";'+
      'host.innerHTML=' + JSON.stringify(
        '<section class="import-review"><div class="review-candidates">'+
        '<div class="review-candidate review-background-card">'+
        '<div class="review-thumbnail import-work-paper-preview plain"></div>'+
        '<div class="review-paper-controls"><select><option>纯色</option></select><button>单栏</button><input type="color" value="#fcfaf0"></div></div>'+
        '<div class="review-candidate selected" data-index="0" data-candidate="0">'+
        '<button><div class="review-thumbnail"><img alt="素材" src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs="></div>'+
        '<strong>素材 1</strong><small>20 × 30 mm</small></button></div>'+
        '</div></section>'
      )+
      ';document.querySelector("#view").append(host);const background=host.querySelector(".review-background-card .review-thumbnail").getBoundingClientRect(),'+
      'material=host.querySelector("[data-candidate] .review-thumbnail").getBoundingClientRect(),'+
      'imageStyle=getComputedStyle(host.querySelector("[data-candidate] .review-thumbnail img")),'+
      'controls=host.querySelector(".review-paper-controls").getBoundingClientRect();'+
      'const imageFit=imageStyle.objectFit,imagePosition=imageStyle.objectPosition;host.remove();return {backgroundH:background.height,materialH:material.height,imageFit,imagePosition,controlsBelow:controls.top>=background.bottom-1&&controls.left>=background.left-1&&controls.right<=background.right+1};})()');
    assert.ok(Math.abs(metrics.backgroundH-metrics.materialH)<=1.1,JSON.stringify(metrics));
    assert.ok(metrics.backgroundH<=132,JSON.stringify(metrics));
    assert.equal(metrics.imageFit,'contain',JSON.stringify(metrics));
    assert.equal(metrics.imagePosition,'50% 50%',JSON.stringify(metrics));
    assert.equal(metrics.controlsBelow,true,JSON.stringify(metrics));
  }
  async function verifyMobileNavigation(){
    const box=await evaluate('(()=>{const nav=document.querySelector(".main-nav").getBoundingClientRect(),'+
      'view=document.querySelector("#view"),space=parseFloat(getComputedStyle(view).paddingBottom);'+
      'return {navHeight:nav.height,navBottom:nav.bottom,viewport:innerHeight,space};})()');
    assert.ok(Math.abs(box.navBottom-box.viewport)<=1.1,JSON.stringify(box));
    assert.ok(box.space>=box.navHeight+25,'Catalog bottom content needs nav clearance: '+JSON.stringify(box));
  }
  async function verifySeriesToolbar(width){
    const layout=await evaluate('(()=>{const bar=document.querySelector(".material-topbar"),'+
      'tabs=bar?.querySelector(".library-view-menu"),toggle=bar?.querySelector(".material-topbar-select button"),'+
      'sort=document.querySelector(".catalog-sort-pill"),count=document.querySelector(".catalog-search-count");'+
      'return {barTop:bar?.getBoundingClientRect().top,toggleTop:toggle?.getBoundingClientRect().top,'+
      'toggleLabel:toggle?.textContent.trim(),toggleBackground:toggle?getComputedStyle(toggle).backgroundColor:null,'+
      'sortVisible:!!sort&&getComputedStyle(sort).display!=="none",countVisible:!!count&&getComputedStyle(count).display!=="none",'+
      'items:[...tabs?.querySelectorAll(":scope>button")||[]].map(button=>button.textContent.trim())};})()');
    assert.deepEqual(layout.items,['分组','目录','平铺']);
    assert.ok(['选择','完成'].includes(layout.toggleLabel));
    assert.ok(layout.sortVisible&&layout.countVisible===(width>=375),'Catalog count is hidden only on narrow phones: '+JSON.stringify(layout));
    assert.ok(Math.abs(layout.barTop-layout.toggleTop)<=12,'Selection must share the catalog navigation row: '+JSON.stringify(layout));
    assert.equal(layout.toggleBackground,'rgba(0, 0, 0, 0)',
      'Selection control background must be consistent: '+JSON.stringify(layout));
  }

  try{
    await wait('.series-grid');
    await command('Emulation.setDeviceMetricsOverride',{
      width,height,deviceScaleFactor:width===390||width===768?2:1,mobile:width<700
    });
    await click('[data-route="library"]');
    if(!(await evaluate('!!document.querySelector(".series-grid")')))await click('[data-view=group]','.series-grid');
    await choose('.material-topbar-select','选择');
    await verifySeriesToolbar(width);
    const regularTray=await verifyTray(6);
    const regularWidth=regularTray[0].width;
    await screenshot('series-selection',width,height);
    await choose('.material-topbar-select','完成');
    await verifySeriesToolbar(width);
    await click('.library-view-trigger','.library-view-menu:not([hidden])');
    await click('[data-view=flat]','.asset-grid');
    await choose('.material-topbar-select','选择');
    await verifyTray(6);
    await screenshot('material-selection',width,height);
    await choose('.material-topbar-select','完成');
    await click('.more-btn','.atlas-pop:not([hidden])');
    await click('.atlas-pop:not([hidden]) button:first-child','.asset-grid');
    assert.ok(await evaluate('document.querySelector(".path7").textContent.includes("待整理")'));
    await click('.path7 .base8','.library-view-trigger');await wait('.asset-grid');
    await click('[data-route="works"]','#view[data-rendered-route="works"]');
    await wait('.journal-shelf .shelf-head #work-create');
    assert.equal(await evaluate('!!document.querySelector(".journal-shelf :is(.swift-tabs,.material-topbar-select,#work-search)")'),false);
    const shelf=await evaluate('document.querySelector(".journal-shelf #work-create").getBoundingClientRect().toJSON()');
    assert.ok(shelf.width>=44&&shelf.height>=32&&shelf.right<=width+1,JSON.stringify(shelf));
    await screenshot('works-shelf',width,height);
    await click('[data-route="library"]');
    if(!(await evaluate('!!document.querySelector(".series-grid")')))await click('[data-view=group]','.series-grid');
    await click('.more-btn');await click('.atlas-pop:not([hidden]) button:nth-child(2)','.recently-deleted-grid');
    await choose('.material-topbar-select','选择');
    await verifyDeletedTray(width,regularWidth);
    await screenshot('asset-trash-selection',width,height);
    await click('[data-route="works"]','#view[data-rendered-route="works"]');
    await wait('.journal-shelf #work-create');
    assert.equal(await evaluate('!!document.querySelector(".journal-shelf :is(.recently-deleted-grid,.deleted-selection-tray)")'),false);
    await click('#work-create','#blank-create-confirm');
    const dialog=await evaluate('document.querySelector("#project-dialog-close").closest("[role=dialog]").getBoundingClientRect().toJSON()');
    assert.ok(dialog.width>0&&dialog.left>=-1&&dialog.right<=width+1,JSON.stringify(dialog));
    await screenshot('works-create',width,height);
    await click('#project-dialog-close');
    await click('[data-route="matching"]','.matching-page');
    if(width<700)await verifyMobileNavigation();
    await screenshot('matching',width,height);
    await verifyImportGeometry(width);
    // Material stage order must remain stable after restoring the matching route.
    assert.equal(await evaluate('!!(document.querySelector(".match-stage-section").compareDocumentPosition(document.querySelector(".match-recommendations")) & Node.DOCUMENT_POSITION_FOLLOWING)'),true);
    await sleep(200);
    await evaluate('document.documentElement.dataset.beforeReload="true"');
    await command('Page.reload');
    await wait('html:not([data-before-reload]) .matching-page .match-stage-section');
    assert.equal(await evaluate('!!(document.querySelector(".match-stage-section").compareDocumentPosition(document.querySelector(".match-recommendations")) & Node.DOCUMENT_POSITION_FOLLOWING)'),true);
    report.push({width,height,selection:true,import:true,navigation:true});
  }catch(error){
    console.error('Responsive visual regression failed:',error);
    console.error('Page state:',await evaluate('({route:document.querySelector("#view")?.dataset.renderedRoute,head:document.querySelector(".view-head")?.textContent?.slice(0,200),body:document.body.textContent.slice(0,300),errors:document.querySelector("#toast")?.textContent})').catch(()=>null));
    throw error;
  }finally{
    await browser.close();
  }
}
for(const [width,height] of sizes)await verifyViewport(width,height);
await writeFile(directory+'/report.json',JSON.stringify(report,null,2));
console.log('Responsive visual regression: '+report.length+' viewports passed');
