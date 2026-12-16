// Run against Vite --mode browser-test with a fresh, local notebook.
import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';

for(const mobile of [true,false]){
  const browser=await browserHarness('shiye-text-tool',process.env.SHIYE_TEST_URL||'http://127.0.0.1:5173',
    async({command})=>{
      await command('Emulation.setDeviceMetricsOverride',mobile?
        {mobile,width:390,height:844,deviceScaleFactor:2}:{mobile,width:1280,height:850,deviceScaleFactor:1});
      await command('Emulation.setTouchEmulationEnabled',{enabled:mobile});
    });
  const {command,click,evaluate,wait,sleep}=browser;
  const tap=async point=>{
    if(mobile){
      await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
      await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }else for(const type of ['mousePressed','mouseReleased'])
      await command('Input.dispatchMouseEvent',{type,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1,...point});
  };
  const layers=()=>evaluate(`(async()=>{
    const db=await new Promise(resolve=>{const open=indexedDB.open('shiye-pwa-full-v1');open.onsuccess=()=>resolve(open.result)});
    const rows=await new Promise(resolve=>{const q=db.transaction('projects').objectStore('projects').getAll();q.onsuccess=()=>resolve(q.result)});
    db.close();return rows.find(p=>!p.isDraftNotebook).drafts[0].layers;
  })()`);
  const expectTyping=async()=>{
    await wait('textarea[data-fabric]');
    assert.ok(await evaluate(`document.activeElement?.tagName==='TEXTAREA'&&
      !!document.querySelector('.tray-section[data-tool="text"]')`),'tap should type without leaving the text tool');
  };
  try{
    await wait('.series-grid');
    await click('[data-route="works"]','.works-grid');
    await click('#work-create','#blank-create-confirm');
    await click('#blank-create-confirm','.upper-canvas');
    await click('[data-val="shape"]','[data-shape-kind="rectangle"]');
    await click('[data-shape-kind="rectangle"]','.tray-section[data-tool="object"]');
    await sleep(650);
    const shape=(await layers()).find(item=>item.type==='shape');
    assert.ok(shape);
    await click('[data-val="text"]','.tray-section[data-tool="text"]');
    const point=()=>evaluate(`(()=>{const r=document.querySelector('.upper-canvas').getBoundingClientRect();
      return {x:r.left+r.width*.5,y:r.top+r.height*.5};})()`);
    await tap(await point());
    await expectTyping();
    assert.ok(await evaluate('parseFloat(getComputedStyle(document.activeElement).fontSize)>=16'));
    if(mobile){
      const geometry=()=>evaluate(`['#canvas-page','.upper-canvas','.journal-tray'].map(selector=>{
        const r=document.querySelector(selector).getBoundingClientRect();return [r.width,r.height];})`);
      const before=await geometry();
      for(const height of [630,490,620,844]){
        await command('Emulation.setDeviceMetricsOverride',{mobile,width:390,height,deviceScaleFactor:2});
        await sleep(180);
        assert.deepEqual(await geometry(),before,'keyboard must not refit the page or shrink the tray');
        await expectTyping();
      }
    }
    await command('Input.insertText',{text:'拾页'});
    await sleep(700);
    const first=await layers(),text=first.find(n=>n.type==='text');
    assert.equal(text.content,'拾页');
    assert.ok(text.zIndex>shape.zIndex);
    await click('[data-val="select"]');
    await click('[data-val="text"]','.tray-section[data-tool="text"]');
    await sleep(170);
    const p=await point();
    await tap({x:p.x+5,y:p.y+5});
    await expectTyping();
    await command('Input.insertText',{text:'新'});
    await sleep(700);
    const result=await layers();
    assert.equal(result.length,first.length);
    assert.ok(result.find(n=>n.id===text.id).content.includes('新'));
    assert.deepEqual(result.find(n=>n.id===shape.id),shape);
    assert.deepEqual(browser.errors,[]);
    console.log(mobile?'Touch':'Mouse','text over artwork and one-tap re-edit passed');
  }finally{await browser.close();}
}
