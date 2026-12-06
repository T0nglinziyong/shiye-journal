import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';

const url=process.env.SHIYE_TEST_URL||'http://127.0.0.1:5173';
const browser=await browserHarness('shiye-lasso-mobile-deselect',url+'/',async({command})=>{
  await command('Emulation.setDeviceMetricsOverride',
    {width:390,height:844,deviceScaleFactor:3,mobile:true});
  await command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await command('Emulation.setUserAgentOverride',{userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
    platform:'iPhone'});
});
const {click,command,evaluate,wait,sleep}=browser;
const touch=async(point,id=1)=>{
  await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,id,force:.5}]});
  await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await sleep(140);
};
try{
  await wait('.series-grid');
  await click('[data-route="works"]','.works-grid');
  await click('#work-create','#blank-create-confirm');
  await click('#blank-create-confirm','#canvas-page');
  await wait('.upper-canvas');
  await click('[data-val="shape"]','.swift-shape-picker');
  await click('[data-shape-kind="ellipse"]','.fabric-selected-actions');
  await click('[data-val="lasso"]');
  assert.equal(await evaluate('!!document.querySelector(".fabric-selected-actions")'),false,
    'Switching to lasso clears the prior object selection on a phone');
  const path=await evaluate(`(()=>{const r=document.querySelector('.upper-canvas').getBoundingClientRect();
    const at=(x,y)=>({x:r.left+r.width*x,y:r.top+r.height*y});
    return [at(.1,.1),at(.9,.1),at(.9,.9),at(.1,.9),at(.1,.1)];})()`);
  await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...path[0],id:3,force:.5}]});
  for(const point of path.slice(1))await command('Input.dispatchTouchEvent',{
    type:'touchMove',touchPoints:[{...point,id:3,force:.5}]});
  await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await sleep(180);
  assert.equal(await evaluate('!!document.querySelector("[aria-label=复制套选对象]")'),true,
    'A phone touch lasso selects the shape');
  await touch({x:path[0].x-8,y:path[0].y-8});
  assert.equal(await evaluate('!!document.querySelector("[aria-label=复制套选对象]")'),false,
    'A blank phone touch clears the lasso selection');
  assert.deepEqual(browser.errors,[]);
  console.log('Mobile lasso selection and blank-touch dismissal passed');
}finally{await browser.close();}
