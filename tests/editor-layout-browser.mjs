// Isolated non-cloud visual acceptance for desktop, tablet and mobile editor.
// Run manually if GitHub Actions minutes are exhausted.
// SHIYE_TEST_URL=http://127.0.0.1:5173 node tests/editor-layout-browser.mjs
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {browserHarness} from './browser-harness.mjs';

const output=process.env.SHIYE_EDITOR_LAYOUT_SCREENSHOTS||'/tmp/shiye-editor-layout';
await mkdir(output,{recursive:true});
const b=await browserHarness('shiye-editor-layout',process.env.SHIYE_TEST_URL||'http://127.0.0.1:5173');
const {command,evaluate,click,wait,sleep}=b;
const sizes=[[320,640],[390,844],[430,932],[700,1024],[768,1024],
  [1024,768],[1440,900],[1920,1080],[2560,1440]];
const reports=[];
async function screenshot(name,width,height){
  const shot=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  await writeFile(output+'/'+width+'x'+height+'-'+name+'.png',Buffer.from(shot.data,'base64'));
}
async function closePopup(){
  await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});
  await wait('.swift-popover',1000).catch(()=>{});
}
try{
  await wait('.series-grid');
  await click('[data-route="works"]','.works-grid');
  await click('#work-create','#blank-create-confirm');
  await click('#blank-create-confirm','#canvas-page');
  for(const [width,height] of sizes){
    await command('Emulation.setDeviceMetricsOverride',{width,height,
      deviceScaleFactor:width===390||width===768?2:1,mobile:width<700});
    await sleep(80);
    const header=await evaluate('(()=>({actions:[...document.querySelectorAll(".swift-editor-head .actions > button:not([hidden])")].filter(b=>getComputedStyle(b).display!=="none").map(b=>b.getAttribute("aria-label")||b.textContent.trim()),saved:document.querySelectorAll(".swift-editor-head .swift-auto-saved").length,duplicateUtilities:document.querySelectorAll(".canvas-editor-utilities").length,toolbarParts:document.querySelector(".swift-editor-toolbar").children.length,canvas:!!document.querySelector("#canvas-page"),overflow:document.documentElement.scrollWidth-innerWidth}))()');
    assert.deepEqual(header.actions,['总览，第 1 / 1 页','撤销','更多编辑操作'],
      'Editor header keeps the same five controls at every width: '+JSON.stringify({width,header}));
    assert.equal(header.saved,1,'28509aa9 retained auto-save status node');
    assert.equal(header.duplicateUtilities,0,'Do not duplicate editor controls in a second toolbar');
    assert.equal(header.toolbarParts,3);
    const dock=await evaluate('document.querySelector(".studio-tools").getBoundingClientRect().toJSON()');
    assert.ok(width<700?dock.bottom===height&&dock.width===width:dock.left<=12&&dock.width<80);
    assert.ok(await evaluate('!!document.querySelector(".studio-pages .collage-eye")'));
    assert.equal(header.canvas,true);
    assert.ok(header.overflow<=1,JSON.stringify({width,header}));
    await click('[data-val="material"]','.swift-material-picker');
    const material=await evaluate('(()=>{const p=document.querySelector(".swift-material-picker"),g=p.querySelector(".canvas-picker-grid"),r=p.getBoundingClientRect(),a=document.querySelector("[data-val=material]").getBoundingClientRect(),cols=getComputedStyle(g).gridTemplateColumns.split(" ").filter(Boolean);return {cols:cols.length,x:r.left,y:r.top,right:r.right,bottom:r.bottom,anchorBottom:a.bottom,scrollable:getComputedStyle(g).overflowY,cssHeight:getComputedStyle(p).height,cssMinHeight:getComputedStyle(p).minHeight,cssMaxHeight:getComputedStyle(p).maxHeight}})()');
    assert.equal(material.cols,width>1100?3:2,JSON.stringify({width,material}));
    const fitsDock=(left,right,top,bottom)=>width<700?
      left===0&&right===width&&Math.abs(bottom-dock.top)<1&&top>height*.45:
      left>dock.right&&Math.abs(right-width+12)<1&&Math.abs(top-dock.top)<1&&bottom>=height-16&&bottom<=height;
    assert.ok(fitsDock(material.x,material.right,material.y,material.bottom),JSON.stringify({width,material,dock}));
    const stage=await evaluate('document.querySelector(".editor-stage").getBoundingClientRect().toJSON()');
    assert.ok(width<700?stage.bottom<=material.y+1:stage.left>=dock.right&&stage.right<=material.x);
    assert.ok(['auto','scroll'].includes(material.scrollable),JSON.stringify(material));
    await screenshot(width<900?'material-original-mobile':'material-wide-three-columns',width,height);
    await closePopup();
    await click('[data-val="shape"]','.swift-shape-picker');
    const shape=await evaluate('(()=>{const p=document.querySelector(".swift-shape-picker"),g=p.querySelector(".canvas-picker-grid"),r=p.getBoundingClientRect(),c=getComputedStyle(g).gridTemplateColumns.split(" ").filter(Boolean),buttons=[...g.querySelectorAll("button")];return {cols:c.length,x:r.left,right:r.right,top:r.top,bottom:r.bottom,first:buttons[0]?.getBoundingClientRect().width,tile:buttons[0]?getComputedStyle(buttons[0]).overflow:null};})()');
    // Approved 28509aa9 phone screen had two compact shape columns.
    // Tablet portrait follows the same rhythm; desktop uses three.
    assert.equal(shape.cols,width>=900?3:2,JSON.stringify({width,shape}));
    assert.ok(fitsDock(shape.x,shape.right,shape.top,shape.bottom),JSON.stringify({width,shape,dock}));
    assert.ok(shape.first>=74&&shape.first<=(shape.right-shape.x)/shape.cols,JSON.stringify({width,shape}));
    await screenshot(width<900?'shape-original-mobile':'shape-wide-three-columns',width,height);
    await closePopup();
    await click('[data-val="paper"]','.swift-popover');
    const paper=await evaluate('(()=>{const r=document.querySelector(".swift-popover").getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom};})()');
    assert.ok(fitsDock(paper.left,paper.right,paper.top,paper.bottom),JSON.stringify({width,paper}));
    await screenshot('paper-menu',width,height);
    await closePopup();
    reports.push({width,height,header,material,shape,paper});
  }
  assert.deepEqual(b.errors,[],'Runtime browser console errors');
  await writeFile(output+'/report.json',JSON.stringify(reports,null,2));
  console.log('Editor desktop, phone and tablet visual parity PASSED:',reports.length,'screens',output);
}finally{await b.close();}
