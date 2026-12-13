import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';

const base=process.env.SHIYE_TEST_URL||'http://127.0.0.1:5173';
const browser=await browserHarness('shiye-touch-tools',base+'/');
const {click,command,evaluate,wait,sleep}=browser;
try{
  await wait('.series-grid');
  await command("Emulation.setDeviceMetricsOverride",{width:390,height:844,mobile:true,deviceScaleFactor:2});await command("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:5});
  await evaluate(`(async()=>{
    const image=await (await fetch('/samples/demo-repeat-tape.png')).blob();
    const db=await new Promise(resolve=>{const request=indexedDB.open('shiye-pwa-full-v1');
      request.onsuccess=()=>resolve(request.result)});
    const canvas=document.createElement('canvas');canvas.width=120;canvas.height=100;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#e2c79e';ctx.fillRect(0,0,120,100);
    ctx.fillStyle='#303020';ctx.fillRect(28,32,66,8);ctx.fillRect(56,10,8,80);
    const stamp=await new Promise(resolve=>canvas.toBlob(resolve));
    await new Promise((resolve,reject)=>{const tx=db.transaction(['assets','blobs'],'readwrite');
      tx.objectStore('assets').put({id:'demo-repeat-tape',blobId:'demo-repeat-tape',
        title:'连续花纹胶带示例',kind:'tape',role:'support',physicalWidthMM:120,physicalHeightMM:16,
        tapeAxis:'x',tapeRepeatMode:'repeatablePattern',tapeRepeatPeriodMM:20,
        createdAt:new Date().toISOString()});
      tx.objectStore('blobs').put({id:'demo-repeat-tape',data:image});
      tx.objectStore('assets').put({id:'raw-stamp',blobId:'raw-stamp',kind:'seal',title:'未处理印章',
        role:'support',physicalWidthMM:30,physicalHeightMM:25,createdAt:new Date().toISOString()});
      tx.objectStore('blobs').put({id:'raw-stamp',data:stamp});
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
    });db.close();
  })()`);
  await command('Page.reload');await wait('.series-grid');
  await click('[data-route="works"]','.works-grid');
  await click('#work-create','#blank-create-confirm');
  await click('#blank-create-confirm','#canvas-page');
  await wait('.upper-canvas');
  const rect=sel=>evaluate('document.querySelector('+JSON.stringify(sel)+').getBoundingClientRect().toJSON()');
  const tap=async sel=>{
    await wait(sel,3500);
    const r=await rect(sel);
    await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:r.x+r.width/2,y:r.y+r.height/2}]});
    await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await sleep(400);
  };
  await sleep(700);
  for(let i=0;i<2;i++){
    await tap('[data-val="material"]');
    await tap('[data-imprint-id="raw-stamp"]');
    await sleep(500);
  }
  await tap('[data-val="tape"]');
  await tap('[data-tape-id="demo-repeat-tape"]');
  const r=await rect('.upper-canvas');
  for(let i=0;i<=9;i++)await command('Input.dispatchTouchEvent',{
    type:i===0?'touchStart':i<9?'touchMove':'touchEnd',
    touchPoints:i<9?[{x:r.x+r.width*(.25+.06*i),y:r.y+r.height*.44}]:[]});
  await sleep(800);
  await click('[data-act="back-works"]','.works-grid');
  const result=await evaluate(`(async()=>{
    const db=await new Promise(r=>{const q=indexedDB.open('shiye-pwa-full-v1');q.onsuccess=()=>r(q.result)});
    const read=q=>new Promise(r=>q.onsuccess=()=>r(q.result));
    const stamp=await read(db.transaction('assets').objectStore('assets').get('raw-stamp'));
    const works=await read(db.transaction('projects').objectStore('projects').getAll());
    const layers=works.flatMap(p=>p.drafts[0].layers);
    db.close();
    return {raw:stamp.blobId,imprint:stamp.imprintProcessing?.blobId,
      stamps:layers.filter(n=>n.imprintPlacement).map(n=>n.sourceBlobId),
      tapes:layers.filter(n=>n.tapeStrip).map(n=>n.tapeStrip.pathLengthMM)};
  })()`);
  assert.equal(result.raw,'raw-stamp');
  assert.ok(result.imprint&&result.imprint!==result.raw,JSON.stringify(result));
  assert.deepEqual(result.stamps,[result.imprint,result.imprint]);
  assert.ok(result.tapes.length===1&&result.tapes[0]>90);
  await wait('.work-book-card[data-id]');
  await sleep(350);
  const book=await rect('.work-book-card[data-id]');
  await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:book.x+44,y:book.y+44}]});
  await sleep(700);
  assert.equal(await evaluate(`!!document.querySelector('[aria-label="手帐信息"]')`),false);
  await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await wait('[aria-label="手帐信息"]',3000);
  assert.deepEqual(await evaluate(`(()=>{
    const panel=document.querySelector('[aria-label="手帐信息"]');
    return [getComputedStyle(panel.querySelector('h2')).userSelect,
      getComputedStyle(panel.querySelector('input')).userSelect,window.getSelection().toString()];
  })()`),['none','text','']);
  assert.deepEqual(browser.errors,[]);
  console.log('Touch stamp and tape placement passed');
}finally{await browser.close()}
