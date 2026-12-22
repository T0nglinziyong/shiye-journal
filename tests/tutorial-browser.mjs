import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';

const base=process.env.SHIYE_TEST_URL||'http://127.0.0.1:5173';
const browser=await browserHarness('shiye-onboarding',base+'/tutorial.html?mode=required');
const {wait,evaluate,click,command,sleep}=browser;
try{
  await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await wait('#coach.tour-welcome');
  assert.equal(await evaluate("document.querySelector('#tour-skip').hidden"),true);
  assert.match(await evaluate("document.querySelector('#coach').textContent"),/2 分钟/);
  await click('[data-do=manual]');
  const tip='#coach.tour-tip:not([hidden])';
  for(let step=0;step<55;step++){
    await wait('#coach:not([hidden]):is(.tour-tip,.tour-photo,.tour-done,.tour-recovery)',8000);
    const title=await evaluate("document.querySelector('#coach strong,#coach h2')?.textContent");
    console.log(step,title);
    if(title==='第一次练习完成了')break;
    if(title==='回到练习')throw Error('Unreachable step');
    if(title==='确认手账照片'||title==='确认素材照片'){
      await click('[data-do=confirm]');
      await wait('.tour-align');
      const match=title==='确认手账照片';
      const width=match?1278:1188;
      await wait(tip,7500);
      assert.equal(await evaluate("document.querySelector('#crop-preview img').naturalWidth"),width);
      if(match)assert.equal(await evaluate("document.querySelectorAll('.journal-inspection-overlay polygon').length"),5);
      continue;
    }
    if(title==='素材放在哪里？')assert.match(await evaluate("document.querySelector('[data-lit]').textContent"),/湖畔来信/);
    if(title==='核对位置')assert.equal(await evaluate("document.querySelectorAll('.match-detail-photos polygon').length"),2);
    if(title==='胶带余量')assert.match(await evaluate("document.querySelector('#coach').textContent"),/剩余 3 件/);
    if(title==='库存总览')assert.match(await evaluate("document.querySelector('#coach').textContent"),/剩余 9 件/);
    await evaluate("(document.querySelector('#coach [data-do=next]')||document.querySelector('[data-lit]')).click()");
    await sleep(95);
  }
  await wait('#coach.tour-done',1000);
  assert.deepEqual(browser.errors,[]);
} catch(error){console.error(browser.errors.slice(0,2),await evaluate('document.body.innerText.slice(-240)'));throw error;}
finally{await browser.close();}
