import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const browser=await browserHarness('shiye-direct-import-test',
  process.env.SHIYE_TEST_URL||'http://127.0.0.1:4173',
  async({command})=>command('Page.addScriptToEvaluateOnNewDocument',
    {source:`(${installUiCloudBase.toString()})(window);`}));
const {click,evaluate,wait,command}=browser;
try{
  await wait('.main-nav-add');
  await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await evaluate(`(()=>{const spacer=document.createElement('div');spacer.id='nav-test-spacer';spacer.style.height='1200px';document.querySelector('#view').append(spacer);window.scrollTo(0,600);})()`);
  await click('.main-nav-add','.shell-add-sheet');
  assert.ok(await evaluate(`(()=>{const bar=document.querySelector('#app>.topbar'),rect=bar.getBoundingClientRect();return getComputedStyle(bar).position==='sticky'&&Math.abs(rect.top)<1;})()`));
  await evaluate(`document.querySelector('#nav-test-spacer')?.remove()`);
  await evaluate(`[...document.querySelectorAll('.shell-add-option')]
    .find(button=>button.textContent.includes('直接导入')).click()`);
  await wait('.import-direct-intro');
  await evaluate(`(async()=>{
    const files=[];
    for(const color of ['#527caa','#9aa868']){
      const canvas=document.createElement('canvas');canvas.width=80;canvas.height=60;
      const context=canvas.getContext('2d');context.fillStyle=color;context.fillRect(0,0,80,60);
      files.push(new File([await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))],
        '直接导入素材.png',{type:'image/png'}));
    }
    const transfer=new DataTransfer();for(const file of files)transfer.items.add(file);
    const input=document.querySelector('#file-input');input.files=transfer.files;
    input.dispatchEvent(new Event('change'));
  })()`);
  await wait('.review-direct-batch');
  assert.equal(await evaluate(`document.querySelectorAll('.review-direct-item').length`),2);
  assert.equal(await evaluate(`document.querySelectorAll('.review-batch-record').length`),1);
  assert.equal(await evaluate(`document.querySelectorAll('.review-record-settings').length`),0);
  assert.equal(await evaluate(`document.querySelectorAll('.review-direct-remove').length`),0);
  assert.equal(await evaluate(`document.querySelector('.review-direct-batch').textContent.includes('默认非消耗品')`),true);
  const shot=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  await writeFile('/tmp/shiye-direct-import-review.png',Buffer.from(shot.data,'base64'));
  await click('[data-act="confirm-import"]');
  await wait('.import-done',90000);
  assert.match(await evaluate(`document.querySelector('.import-done-count').textContent`),/2/);
  assert.deepEqual(browser.errors,[]);
  console.log('Direct import browser flow passed');
}finally{await browser.close();}
