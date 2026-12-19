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
async function panelInfo(){
  return evaluate(`(()=>{
    const tray=document.querySelector('.journal-tray'),g=tray.querySelector('.canvas-picker-grid');
    const rect=tray.getBoundingClientRect(),style=g&&getComputedStyle(g);
    return {...rect.toJSON(),cols:g?style.gridTemplateColumns.split(' ').length:0,
      expected:g?Math.floor((g.clientWidth+6)/(parseFloat(style.getPropertyValue('--cell'))+6)):0,
      first:g?.querySelector('button')?.getBoundingClientRect().width,
      scrollable:style?.overflowY};
  })()`);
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
    assert.deepEqual(header.actions,['总览，第 1 / 1 页','撤销','重做','更多编辑操作'],
      'Editor header keeps redo beside undo at every width: '+JSON.stringify({width,header}));
    const controls=await evaluate(`[...document.querySelectorAll('.swift-editor-head .actions>button')].map(b=>{
      const r=b.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
      return {x,y,visible:!!b.querySelector('svg')?.getBoundingClientRect().width&&
        document.elementFromPoint(x,y)?.closest('button')===b};
    })`);
    assert.ok(controls.every((c,i)=>c.visible&&Math.abs(c.y-controls[0].y)<2&&(!i||c.x>controls[i-1].x)),
      JSON.stringify({width,controls}));
    assert.equal(header.saved,1,'28509aa9 retained auto-save status node');
    assert.equal(await evaluate('getComputedStyle(document.querySelector(".swift-editor-toolbar")).userSelect'),"none");
    assert.equal(header.duplicateUtilities,0,'Do not duplicate editor controls in a second toolbar');
    assert.equal(header.toolbarParts,1);
    const dock=await evaluate('document.querySelector(".swift-editor-toolbar").getBoundingClientRect().toJSON()');
    assert.ok(width<700?dock.top>=0&&dock.bottom<=120&&dock.width<=width+1:dock.left<=12&&dock.width===76,JSON.stringify({width,dock}));
    assert.ok(await evaluate('!!document.querySelector(".editor-page-overview-trigger")'));
    assert.equal(header.canvas,true);
    assert.ok(header.overflow<=1,JSON.stringify({width,header}));
    await click('[data-val="select"]','.tray-section[data-tool=match]');
    await click('[data-material-tab=all]','[data-material-tab=all][aria-pressed=true]');
    const material=await panelInfo();
    const fitsDock=p=>width<700?
      p.left===0&&p.right===width&&Math.abs(p.bottom-height)<1&&p.top>height*.45:
      p.left>dock.right&&Math.abs(p.right-width)<1&&Math.abs(p.top-dock.top)<1&&Math.abs(p.bottom-height)<1;
    assert.ok(fitsDock(material),JSON.stringify({width,material,dock}));
    const stage=await evaluate('document.querySelector(".editor-stage").getBoundingClientRect().toJSON()');
    assert.ok(width<700?stage.bottom<=material.top+1:stage.left>=dock.right&&stage.right<=material.left,JSON.stringify({width,stage,material}));
    assert.ok(['auto','scroll'].includes(material.scrollable),JSON.stringify(material));
    await screenshot('material',width,height);
    await click('[data-val="shape"]','.tray-section[data-tool=shape] [data-shape-kind]');
    const shape=await panelInfo();
    assert.equal(shape.cols,shape.expected,JSON.stringify({width,shape}));
    assert.ok(fitsDock(shape)&&shape.cols>=3,JSON.stringify({width,shape,dock}));
    assert.ok(shape.first>=60&&shape.first<=shape.width/shape.cols,JSON.stringify({width,shape}));
    await screenshot('shape',width,height);
    await click('[data-val="paper"]','.tray-section[data-tool=paper] [data-paper=grid]');
    const paper=await panelInfo();
    assert.ok(fitsDock(paper),JSON.stringify({width,paper}));
    await screenshot('paper-menu',width,height);
    reports.push({width,height,header,material,shape,paper});
  }
  assert.deepEqual(b.errors,[],'Runtime browser console errors');
  await writeFile(output+'/report.json',JSON.stringify(reports,null,2));
  console.log('Editor desktop, phone and tablet visual parity PASSED:',reports.length,'screens',output);
}finally{await b.close();}
