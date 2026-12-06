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
const addShape=async()=>{
  await click('[data-val="shape"]','.swift-shape-picker');
  await click('[data-shape-kind="rectangle"]','.fabric-selected-actions');
};
try{
  await wait('.series-grid');
  await click('[data-route="works"]','.works-grid');
  await click('#work-create','#blank-create-confirm');
  await click('#blank-create-confirm','#canvas-page');
  await wait('.upper-canvas');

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
  assert.deepEqual(browser.errors,[]);
  console.log('Editor deselection browser passed: workspace and blank paper taps.');
}finally{await browser.close();}
