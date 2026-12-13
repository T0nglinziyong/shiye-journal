import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';

const base=process.env.SHIYE_TEST_URL||'http://127.0.0.1:5173';
const browser=await browserHarness('shiye-touch-tools',base+'/');
const {click,command,evaluate,wait,sleep}=browser;
try{
  await wait('.series-grid');
  await command("Emulation.setDeviceMetricsOverride",{width:390,height:844,mobile:true,deviceScaleFactor:2});await command("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:5});
  await evaluate(`(async()=>{
    const source=await createImageBitmap(await (await fetch('/samples/demo-repeat-tape.png')).blob());
    const strip=document.createElement('canvas');strip.width=source.height;strip.height=source.width;
    const paint=strip.getContext('2d');paint.translate(strip.width,0);paint.rotate(Math.PI/2);paint.drawImage(source,0,0);
    const image=await new Promise(resolve=>strip.toBlob(resolve));
    const db=await new Promise(resolve=>{const request=indexedDB.open('shiye-pwa-full-v1');
      request.onsuccess=()=>resolve(request.result)});
    const canvas=document.createElement('canvas');canvas.width=120;canvas.height=100;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#e2c79e';ctx.fillRect(0,0,120,100);
    ctx.fillStyle='#303020';ctx.fillRect(28,32,66,8);ctx.fillRect(56,10,8,80);
    const stamp=await new Promise(resolve=>canvas.toBlob(resolve));
    await new Promise((resolve,reject)=>{const tx=db.transaction(['assets','blobs'],'readwrite');
      tx.objectStore('assets').put({id:'demo-repeat-tape',blobId:'demo-repeat-tape',
        title:'连续花纹胶带示例',kind:'tape',role:'support',physicalWidthMM:35.4,physicalHeightMM:185.3,reviewStatus:'ready',tags:[],supply:{quantity:1},
        tapeAxis:'y',tapeStraightenRad:-Math.PI/2,tapeEffectiveLengthMM:181.7,
        tapeRepeatMode:'repeatablePattern',tapeRepeatStartMM:12.3,tapeRepeatEndMM:52.6,tapeRepeatPeriodMM:40.3,
        createdAt:new Date().toISOString()});
      tx.objectStore('blobs').put({id:'demo-repeat-tape',data:image});
      tx.objectStore('assets').put({id:'raw-stamp',blobId:'raw-stamp',kind:'seal',title:'未处理印章',
        role:'support',physicalWidthMM:30,physicalHeightMM:25,createdAt:new Date().toISOString()});
      tx.objectStore('blobs').put({id:'raw-stamp',data:stamp});
      tx.objectStore('assets').put({id:'shelf-stamp',blobId:'raw-stamp',kind:'seal',title:'搭配印章',
        reviewStatus:'ready',tags:[],supply:{quantity:1},coverView:'original',
        role:'support',physicalWidthMM:30,physicalHeightMM:25,createdAt:new Date().toISOString()});
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
    });db.close();
  })()`);
  await command('Page.reload');await wait('.series-grid .entry-cover');
  await click('[data-route="works"]','.works-grid');
  await click('#work-create','#blank-create-confirm');
  await click('#blank-create-confirm','#canvas-page');
  await wait('.upper-canvas');
  const rect=sel=>evaluate('document.querySelector('+JSON.stringify(sel)+').getBoundingClientRect().toJSON()');
  const tap=async sel=>{
    await wait(sel,3500);
    await evaluate('document.querySelector('+JSON.stringify(sel)+').scrollIntoView({inline:"center",block:"nearest"})');
    await sleep(100);
    const r=await rect(sel);
    await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:r.x+r.width/2,y:r.y+r.height/2}]});
    await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await sleep(400);
  };
  await sleep(700);
  await tap('[data-val="material"]');
  await tap('[data-imprint-id="raw-stamp"]');
  await sleep(500);
  await tap('[data-val="material"]');
  await tap('[data-imprint-id="raw-stamp"][data-picker-item]');
  await tap('[data-val="material"]');
  await tap('.swift-material-picker .swift-segments button:last-child');
  await tap('[data-material-id="demo-repeat-tape"]');
  assert.equal(await evaluate('document.querySelector("[data-val=select]").getAttribute("aria-pressed")'),'true');
  await tap('[data-val="tape"]');
  assert.ok(await evaluate('document.querySelector(".canvas-context-tools").textContent.includes("连续花纹胶带示例")'));
  await tap('[data-tape-id="demo-repeat-tape"]');
  const r=await rect('.upper-canvas');
  for(let i=0;i<=9;i++)await command('Input.dispatchTouchEvent',{
    type:i===0?'touchStart':i<9?'touchMove':'touchEnd',
    touchPoints:i<9?[{x:r.x+r.width*(.25+.06*i),y:r.y+r.height*.44}]:[]});
  await sleep(400);
  // WebViews may deliver only native touch events, without a PointerEvent stream.
  await evaluate(`(()=>{
    const el=document.querySelector('.upper-canvas'),r=el.getBoundingClientRect();
    for(const [type,x] of [['touchstart',.2],['touchmove',.31],['touchend',.45]]){
      const t=new Touch({identifier:8,target:el,clientX:r.x+x*r.width,clientY:r.y+.72*r.height});
      el.dispatchEvent(new TouchEvent(type,{bubbles:true,cancelable:true,
        touches:type==='touchend'?[]:[t],changedTouches:[t]}));
    }
  })()`);
  // A native contact can outlive the matching pointer stream on mobile.
  await evaluate(`(()=>{
    const el=document.querySelector('.upper-canvas'),r=el.getBoundingClientRect();
    const pen=(type,x)=>el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,
      pointerId:97,pointerType:'touch',isPrimary:true,clientX:r.x+r.width*x,clientY:r.y+.31*r.height}));
    const finger=(type,x)=>{
      const t=new Touch({identifier:12,target:el,clientX:r.x+x*r.width,clientY:r.y+.31*r.height});
      el.dispatchEvent(new TouchEvent(type,{bubbles:true,cancelable:true,
        touches:type==='touchend'?[]:[t],changedTouches:[t]}));
    };
    pen('pointerdown',.22);finger('touchstart',.22);pen('pointercancel',.23);
    finger('touchmove',.45);finger('touchend',.62);
    // A cancelled native contact or a second finger must not commit a strip.
    pen('pointerdown',.22);finger('touchstart',.22);finger('touchmove',.5);
    pen('pointercancel',.5);finger('touchcancel',.5);
    pen('pointerdown',.22);finger('touchstart',.22);finger('touchmove',.5);
    el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'touch',
      pointerId:98,isPrimary:false,clientX:r.x+r.width*.7,clientY:r.y+r.height*.4}));
    el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerType:'touch',pointerId:98}));
    pen('pointerup',.5);finger('touchend',.5);
  })()`);
  await sleep(800);
  await tap('[data-val="select"]');
  await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:r.x+r.width*.45,y:r.y+r.height*.31}]});
  await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await wait('.tape-length-field',4000);
  const layout=await evaluate(`(()=>{
    const field=document.querySelector('.tape-length-field'),bar=field.parentNode.getBoundingClientRect();
    const boxes=[...field.children].map(el=>el.getBoundingClientRect());
    return {left:bar.left,right:bar.right,fields:boxes.map(b=>[b.left,b.right,b.top+b.height/2])};
  })()`);
  assert.ok(layout.fields.every(([l,r,y],i)=>l>=layout.left-1&&r<=layout.right+1&&
    (!i||l>=layout.fields[i-1][1])&&Math.abs(y-layout.fields[0][2])<2),JSON.stringify(layout));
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
  assert.deepEqual(result.stamps,[result.imprint]);
  assert.equal(result.tapes.length,4,JSON.stringify(result));
  assert.ok(result.tapes[0]>110&&result.tapes[1]>90&&result.tapes[2]>40);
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
  await click('#project-dialog-close');
  await click('[data-route="matching"]','.matching-page');
  await click('.match-shelf-tabs button:nth-child(2)');
  const shelf='[data-match-asset="shelf-stamp"]';
  await wait(shelf);
  await evaluate(`document.querySelector('${shelf}').scrollIntoView()`);
  const assertInk=async selector=>{
    for(let i=0;i<50;i++){
      if(await evaluate(`(()=>{
        const el=document.querySelector('${selector}');
        if(!el||!el.width||!el.height)return false;
        const pixels=el.getContext('2d').getImageData(0,0,el.width,el.height).data;
        for(let j=0;j<pixels.length;j+=16)
          if(pixels[j]>150&&pixels[j]<190&&pixels[j+1]<95&&pixels[j+2]<80&&pixels[j+3]>200)return true;
        return false;
      })()`))return;
      await sleep(100);
    }
    assert.fail('Missing stamp ink on '+selector);
  };
  await assertInk(shelf+' .centered-material-preview');
  await click(shelf+' [data-act=basket]');
  await assertInk('.match-canvas-scene canvas.lower-canvas');
  const tapeButton='[data-match-asset="demo-repeat-tape"] [data-act=basket]';
  await click(tapeButton);
  await wait(tapeButton+'[aria-busy="false"]');
  assert.equal(await evaluate(`document.querySelector('${tapeButton}').textContent`),'移出本页');
  assert.ok(await evaluate(`(async()=>{
    const db=await new Promise(resolve=>{const q=indexedDB.open('shiye-device-session-v1');q.onsuccess=()=>resolve(q.result)});
    try{
      for(let i=0;i<50;i++){
        const record=await new Promise(resolve=>{
          const q=db.transaction('records').objectStore('records').get(JSON.stringify(['browser','matching-session-v1']));
          q.onsuccess=()=>resolve(q.result?.record);
        });
        const layers=record?.context?.matchCanvasProject?.drafts[0].layers||[];
        if(layers.some(n=>n.tapeStrip?.physicalWidthMM===35.4)&&layers.some(n=>n.imprintPlacement))return true;
        await new Promise(resolve=>setTimeout(resolve,50));
      }
      return false;
    }finally{db.close();}
  })()`),'Matching preserves the imprint and the wide tape strip');
  assert.deepEqual(browser.errors,[]);
  console.log('Touch stamp and tape placement passed');
}finally{await browser.close()}
