import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const assets=Array.from({length:9},(_,i)=>({
 id:'arrange-'+i,blobId:'layout-thumb-'+i,title:'素材 '+i,kind:i?'sticker':'photo',
 physicalWidthMM:i?22:65,physicalHeightMM:i?23:86,reviewStatus:'ready',stockCount:1,tags:[],
 staticPath:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="50" height="60"><rect width="50" height="60" fill="#789376"/></svg>')
}));
const b=await browserHarness('shiye-pairing',process.env.SHIYE_TEST_URL||'http://127.0.0.1:5789',async({command})=>{
 await command('Page.addScriptToEvaluateOnNewDocument',{source:`(${installUiCloudBase.toString()})(window,{assets:${JSON.stringify(assets)}});`});
});
try{
 await b.wait('.series-grid');
 await b.click('[data-route="matching"]','.pair-trigger:not(:disabled)');
 await b.click('.match-rec [data-act="basket"]');
 await b.click('.pair-trigger','.pair-grid img');
 await b.click('.pair-pins button','.pair-pins button[aria-pressed=true]');
 await b.click('.pair-tabs button:nth-child(2)','.pair-library');
 assert.equal(await b.evaluate('document.querySelectorAll(".pair-library button").length'),22);
 assert.match(await b.evaluate('document.querySelector(".pair-sheet footer").textContent'),/点点胶大王.*打爆妮脑壳/);
 for(const width of [320,390,768,1280]){
  await b.command('Emulation.setDeviceMetricsOverride',{mobile:width<768,width,height:840,deviceScaleFactor:1});
  await b.sleep(100);
  assert.ok(await b.evaluate('Array.from(document.querySelectorAll(".pair-grid,.pair-scroll,.pair-sheet")).every(el=>el.scrollWidth<=el.clientWidth+1)'));
 }
 await b.click('.pair-library button:nth-child(2)','.pair-large img');
 await b.click('.pair-sheet header .primary','.pair-undo button');
 await b.click('.pair-undo button');
 await b.click('.pair-trigger','.pair-sheet');
 await b.click('.pair-sheet header button:last-child','.pair-small input');
 await b.evaluate(`(()=>{const e=document.querySelector('.pair-small input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'排版测试');e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
 await b.click('.pair-small button.primary:not(:disabled)','.pair-library button');
 assert.match(await b.evaluate('document.querySelector(".pair-library").textContent'),/排版测试/);
 assert.deepEqual(b.errors,[]);
 console.log('Template selection, pin, preview, apply, undo and local save passed.');
}finally{await b.close();}
