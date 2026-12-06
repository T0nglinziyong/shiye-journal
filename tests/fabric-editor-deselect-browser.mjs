import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';

const url=process.env.SHIYE_TEST_URL||'http://127.0.0.1:5173';
const browser=await browserHarness('shiye-editor-deselect',url+'/');
const {click,command,evaluate,wait,sleep}=browser;
const tap=async point=>{
  await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...point});
  await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,...point});
  await sleep(120);
};
const addShape=async(kind='rectangle')=>{
  await click('[data-val="shape"]','.swift-shape-picker');
  await click(`[data-shape-kind="${kind}"]`,'.fabric-selected-actions');
};
try{
  await wait('.series-grid');
  await click('[data-route="works"]','.works-grid');
  await click('#work-create','#blank-create-confirm');
  await click('#blank-create-confirm','#canvas-page');
  await wait('.upper-canvas');

  await addShape('ellipse');
  await click('[data-val="lasso"]');
  assert.equal(await evaluate('!!document.querySelector(".fabric-selected-actions")'),false,
    'Entering lasso clears the ordinary object selection');
  const lasso=await evaluate(`(()=>{const r=document.querySelector('.upper-canvas').getBoundingClientRect();
    const at=(x,y)=>({x:r.left+r.width*x,y:r.top+r.height*y});
    return [at(.1,.1),at(.9,.1),at(.9,.9),at(.1,.9),at(.1,.1)];})()`);
  const drawLasso=async()=>{
    await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...lasso[0]});
    for(const point of lasso.slice(1))await command('Input.dispatchMouseEvent',{
      type:'mouseMoved',button:'left',buttons:1,...point});
    await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,
      clickCount:1,...lasso.at(-1)});
    await sleep(150);
  };
  await drawLasso();
  assert.equal(await evaluate('!!document.querySelector("[aria-label=复制套选对象]")'),true,
    'Lasso still selects objects drawn inside its path');
  const frameBlank=await evaluate(`(()=>{const canvas=document.querySelector('.upper-canvas');
    const rect=canvas.getBoundingClientRect();
    const width=parseFloat(canvas.style.width),height=parseFloat(canvas.style.height);
    return {x:rect.left+rect.width*(width/2-44)/width,
      y:rect.top+rect.height*(height/2-44)/height};})()`);
  await tap(frameBlank);
  assert.equal(await evaluate('!!document.querySelector("[aria-label=复制套选对象]")'),false,
    'Tapping an empty corner inside the lasso frame clears the selection');
  await drawLasso();
  assert.equal(await evaluate('!!document.querySelector("[aria-label=复制套选对象]")'),true,
    'A new lasso can select the object again after dismissal');
  const lassoBlank=await evaluate(`(()=>{const r=document.querySelector('.upper-canvas').getBoundingClientRect();
    return {x:r.left+r.width*.04,y:r.top+r.height*.04};})()`);
  await tap(lassoBlank);
  assert.equal(await evaluate('!!document.querySelector(".fabric-selected-actions")'),false,
    'Tapping blank paper clears the lasso selection');
  await click('[data-val="select"]');
  await addShape();
  const workspace=await evaluate(`(()=>{
    const host=document.querySelector('.page-wrap').getBoundingClientRect();
    const page=document.querySelector('#canvas-page').getBoundingClientRect();
    const candidates=[{x:host.left+12,y:host.top+12},
      {x:host.right-12,y:host.top+12},{x:host.left+12,y:host.bottom-12}];
    return candidates.find(point=>point.x<page.left||point.x>page.right||
      point.y<page.top||point.y>page.bottom);
  })()`);
  assert.ok(workspace,'The viewport needs an exposed workspace area for this regression');
  await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...workspace});
  await command('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,
    x:workspace.x+30,y:workspace.y+30});
  await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,
    x:workspace.x+30,y:workspace.y+30});
  assert.equal(await evaluate('!!document.querySelector(".fabric-selected-actions")'),true,
    'Dragging the workspace does not clear selection');
  await tap(workspace);
  assert.equal(await evaluate('!!document.querySelector(".fabric-selected-actions")'),false,
    'Tapping outside the paper clears the selected object');

  await addShape();
  const paperBlank=await evaluate(`(()=>{
    const page=document.querySelector('#canvas-page').getBoundingClientRect();
    return {x:page.left+page.width*.08,y:page.top+page.height*.08};
  })()`);
  await tap(paperBlank);
  assert.equal(await evaluate('!!document.querySelector(".fabric-selected-actions")'),false,
    'Tapping blank paper clears the selected object');

  await addShape();
  const zoomPoint=await evaluate(`(()=>{const r=document.querySelector('#canvas-page').getBoundingClientRect();
    return {x:r.left+r.width*.1,y:r.top+r.height*.1};})()`);
  await command('Input.dispatchMouseEvent',{type:'mouseWheel',...zoomPoint,
    deltaX:0,deltaY:-480,modifiers:2});
  await sleep(120);
  const before=await evaluate(`(()=>{const p=document.querySelector('#canvas-page');
    const m=new DOMMatrix(getComputedStyle(p).transform);
    return {scale:m.a,x:m.e,y:m.f};})()`);
  assert.ok(before.scale>1.5,'Set up a zoomed page so panning has room to move');
  const panStart=await evaluate(`(()=>{
    const host=document.querySelector('.page-wrap').getBoundingClientRect();
    const page=document.querySelector('#canvas-page').getBoundingClientRect();
    const points=[{x:host.left+15,y:host.top+15},{x:host.right-15,y:host.top+15},
      {x:host.left+15,y:host.bottom-15}];
    return points.find(p=>p.x<page.left||p.x>page.right||p.y<page.top||p.y>page.bottom)
      ||{x:page.left+page.width*.08,y:page.top+page.height*.08};
  })()`);
  await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...panStart,id:31}]});
  await command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[
    {x:panStart.x+55,y:panStart.y+45,id:31}]});
  await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await sleep(100);
  const after=await evaluate(`(()=>{const m=new DOMMatrix(getComputedStyle(
    document.querySelector('#canvas-page')).transform);return {scale:m.a,x:m.e,y:m.f};})()`);
  assert.ok(Math.abs(after.x-before.x)+Math.abs(after.y-before.y)>8,
    'A selected object must not block panning the main canvas');
  assert.equal(await evaluate('!!document.querySelector(".fabric-selected-actions")'),true,
    'Panning the canvas keeps the object selected');
  const pinch=await evaluate(`(()=>{const r=document.querySelector('.page-wrap').getBoundingClientRect();
    return {x:r.left+r.width*.5,y:r.top+r.height*.3};})()`);
  const touch=(id,x,y)=>({id,x,y});
  await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touch(41,pinch.x-30,pinch.y)]});
  await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[
    touch(41,pinch.x-30,pinch.y),touch(42,pinch.x+30,pinch.y)]});
  await command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[
    touch(41,pinch.x-60,pinch.y),touch(42,pinch.x+60,pinch.y)]});
  await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await sleep(100);
  assert.ok(await evaluate(`new DOMMatrix(getComputedStyle(document.querySelector(
    '#canvas-page')).transform).a`)>after.scale+.05,
    'A selected object must not block two-finger canvas zoom');
  assert.deepEqual(browser.errors,[]);
  console.log('Editor canvas browser passed: ordinary/lasso deselection, selected-object pan and pinch.');
}finally{await browser.close();}
