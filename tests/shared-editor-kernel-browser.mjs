// Actual Chromium and the real Fabric stage. Synthetic fixtures are not a
// substitute for physical Safari/Pencil testing.
import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';
const url=process.env.SHIYE_TEST_URL||'http://127.0.0.1:5193';
const b=await browserHarness('shiye-shared-editor',url+'/tests/fixtures/fabric-preview.html',
 async({command})=>command('Emulation.setDeviceMetricsOverride',{width:1280,height:1000,deviceScaleFactor:1,mobile:false}));
try{
 await b.wait('.upper-canvas');await b.sleep(500);
 // Restore the masked fixture before exercising the editable text input.
 await b.evaluate(`(async()=>{
   const f=window.__fabricFixture;
   const {restoreCutText}=await import('/src/scene-cut-ops.js');
   f.draft.layers=restoreCutText(f.draft,'paper-text').draft.layers;
   f.refresh();
 })()`);
 for(let i=0;i<80;i++){if(await b.evaluate('window.__fabricCanvas.getObjects().some(o=>o.sceneID==="paper-text"&&o.editable)'))break;await b.sleep(25);}
 // Settle the controlled selection before entering editing, as a user does
 // on the first click. Selection and editing must not race a React commit.
 await b.evaluate('window.__fabricFixture.select(["paper-text"])');
 for(let i=0;i<80;i++){if(await b.evaluate('window.__fabricCanvas.getActiveObject()?.sceneID==="paper-text"'))break;await b.sleep(20);}
 // Real browser input must retain the same IME textarea and editing object.
 await b.evaluate(`(()=>{const c=window.__fabricCanvas,o=c.getActiveObject();if(o?.sceneID!=='paper-text')throw Error('text selection did not settle');o.enterEditing();o.selectAll();window.__inputObject=o;window.__inputElement=o.hiddenTextarea;window.__textBefore=structuredClone(window.__fabricFixture.draft.layers.find(n=>n.id==='paper-text'));window.__editingEvents=[];c.on('text:editing:exited',()=>window.__editingEvents.push('exited'));c.on('object:removed',e=>{if(e.target===o)window.__editingEvents.push('removed');});})()`);
 for(const value of ['统一编辑',' and text','\n第二行']){
  await b.command('Input.insertText',{text:value});
  const state=await b.evaluate('({editing:!!window.__inputObject.isEditing,inputSame:window.__inputObject.hiddenTextarea===window.__inputElement,activeSame:window.__fabricCanvas.getActiveObject()===window.__inputObject,attached:window.__inputElement.isConnected,content:window.__inputObject.text,events:window.__editingEvents,issue:document.querySelector("#events").textContent})');
  assert.ok(state.editing&&state.inputSame&&state.activeSame&&state.attached,JSON.stringify({chunk:value,...state}));
 }
 const parity=await b.evaluate(`(async()=>{const {applySceneNodePatch}=await import('/src/scene-edit-kernel.js'),{USER_SCENE_POLICY}=await import('/src/scene-edit-policy.js');const actual=window.__fabricFixture.draft.layers.find(n=>n.id==='paper-text');const p={...window.__fabricFixture.draft,layers:[structuredClone(window.__textBefore)]};applySceneNodePatch(p,actual.id,{content:actual.content},{policy:USER_SCENE_POLICY});const expected=p.layers[0];window.__inputObject.exitEditing();return {actual:[actual.width,actual.height,actual.fontSize,actual.content],expected:[expected.width,expected.height,expected.fontSize,expected.content]};})()`);
 assert.deepEqual(parity.actual,parity.expected);
 await b.evaluate('window.scrollTo(0,0)');await b.sleep(60);
 // A gesture changes only the projection until release, then one commit.
 await b.evaluate('window.__fabricFixture.select(["paper-shape"])');
 for(let i=0;i<80;i++){if(await b.evaluate('!!window.__fabricCanvas.getActiveObject()?.sceneMultiIDs'))break;await b.sleep(20);}
 assert.equal(await b.evaluate('window.__fabricCanvas.getActiveObject()?.sceneMultiIDs?.[0]'),'paper-shape');
 const start=await b.evaluate(`(()=>{const r=document.querySelector('.upper-canvas').getBoundingClientRect();return {x:r.left+190*r.width/600,y:r.top+160*r.height/800};})()`);
 const viewport=await b.evaluate('({width:innerWidth,height:innerHeight,scrollY})');
 assert.ok(start.x>0&&start.y>0&&start.x+30<viewport.width&&start.y+15<viewport.height,JSON.stringify({start,viewport}));
 const before=await b.evaluate('JSON.stringify(window.__fabricFixture.draft.layers)'),count=await b.evaluate('window.__fabricFixture.commits.length');
 await b.command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...start});
 await b.command('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:start.x+30,y:start.y+15});
 assert.equal(await b.evaluate('JSON.stringify(window.__fabricFixture.draft.layers)'),before,'pointer preview must not mutate Scene');
 await b.command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,x:start.x+30,y:start.y+15});
 assert.notEqual(await b.evaluate('JSON.stringify(window.__fabricFixture.draft.layers)'),before);
 assert.equal(await b.evaluate('window.__fabricFixture.commits.length'),count+1);
 // A direct user resize changes this draft without touching the source.
 await b.evaluate(`(()=>{window.__confirmOriginal=window.confirm;window.__confirmCount=0;window.confirm=()=>{window.__confirmCount++;return false;};const c=window.__fabricCanvas,o=c.getObjects().find(n=>n.sceneID==='paper-material');window.__materialBefore=JSON.stringify(window.__fabricFixture.draft.layers.find(n=>n.id==='paper-material'));o.set({scaleX:o.scaleX*1.2});c.fire('object:modified',{target:o});})()`);
 const firstResize=await b.evaluate('window.__fabricFixture.draft.layers.find(n=>n.id==="paper-material")');
 assert.ok(firstResize.width>JSON.parse(await b.evaluate('window.__materialBefore')).width);
 assert.equal(firstResize.manualVisualResize,true);
 await b.sleep(200);
 await b.evaluate(`(()=>{window.confirm=()=>{window.__confirmCount++;return true;};const c=window.__fabricCanvas,o=c.getObjects().find(n=>n.sceneID==='paper-material');o.set({scaleX:o.scaleX*1.2});c.fire('object:modified',{target:o});window.confirm=window.__confirmOriginal;})()`);
 const resized=await b.evaluate('({node:window.__fabricFixture.draft.layers.find(n=>n.id==="paper-material"),count:window.__confirmCount})');
 assert.ok(resized.node.width>firstResize.width);
 assert.equal(resized.node.assetID,'fabric-sample');assert.equal(resized.count,0);
 for(const [width,height] of [[390,844],[768,1024],[1024,768],[1440,900]]){
  await b.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<700});
  assert.equal(await b.evaluate('document.querySelectorAll(".upper-canvas").length'),1);
 }
 assert.deepEqual(b.errors,[]);
 console.log('SHARED_EDITOR_KERNEL_BROWSER_PASS: live preview, one commit, input identity, canonical reflow, user material resize; four viewport simulations');
}finally{await b.close();}
