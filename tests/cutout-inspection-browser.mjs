import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';

const b=await browserHarness('shiye-cutout-inspection',process.env.SHIYE_TEST_URL||'http://127.0.0.1:5194');
const {evaluate,wait,click}=b;
try{
  await wait('.series-grid');
  await evaluate(`(async()=>{
    const db=await new Promise(r=>{const q=indexedDB.open('shiye-pwa-full-v1');q.onsuccess=()=>r(q.result)}),
      now=new Date().toISOString(),make=async(kind,scale=1)=>{
        const c=document.createElement('canvas');c.width=180*scale;c.height=140*scale;const x=c.getContext('2d');
        x.scale(scale,scale);x.fillStyle='#f5f0e7';x.fillRect(0,0,180,140);
        x.fillStyle='#7da56d';x.fillRect(30,25,120,90);
        x.fillStyle='#fff';x.fillRect(65,48,50,44);
        if(kind==='cutout'){x.globalCompositeOperation='destination-in';x.fillStyle='#000';x.beginPath();x.roundRect(28,23,124,94,8);x.fill();}
        return await new Promise(r=>c.toBlob(r,'image/png'));
      },
      frame=await make('frame',7),
      crop=document.createElement('canvas');crop.width=1050;crop.height=770;
    const cropContext=crop.getContext('2d');cropContext.drawImage(await createImageBitmap(frame),105,105,1050,770,0,0,1050,770);
    cropContext.globalCompositeOperation='destination-in';cropContext.fillStyle='#000';cropContext.fillRect(100,80,850,610);
    const source=await new Promise(r=>crop.toBlob(r,'image/png'));
    cropContext.fillRect(200,160,650,450);
    const cut=await new Promise(r=>crop.toBlob(r,'image/png')),
      framed=document.createElement('canvas');framed.width=1260;framed.height=980;
    const framedContext=framed.getContext('2d');framedContext.drawImage(await createImageBitmap(frame),0,0);
    framedContext.globalCompositeOperation='destination-in';framedContext.fillStyle='#000';framedContext.fillRect(205,185,850,610);
    const candidateFrame=await new Promise(r=>framed.toBlob(r,'image/png')),
      page=document.createElement('canvas');page.width=360;page.height=280;
    const pageContext=page.getContext('2d');pageContext.fillStyle='#c44d44';pageContext.fillRect(0,0,360,280);
    pageContext.drawImage(await createImageBitmap(frame),90,70,180,140);
    const photo=await new Promise(r=>page.toBlob(r,'image/png')),
      asset={id:'cutout-flow-asset',title:'检查抠图流程测试',blobId:'cutout-flow-cut',originalBlobId:'cutout-flow-source',originalCutoutBlobId:'cutout-flow-recognition',candidateFrameBlobId:'cutout-flow-frame',photoBlobId:'cutout-flow-photo',kind:'paper',role:'support',reviewStatus:'ready',createdAt:now,physicalWidthMM:40,physicalHeightMM:30,supply:{quantity:1},processingRecord:{candidateFramePlacement:{x:105,y:105,width:1050,height:770,frameWidth:1260,frameHeight:980},backgroundCrop:{x:.25,y:.25,width:.5,height:.5,cropWidth:1260,cropHeight:980,frameWidth:1260,frameHeight:980,rotation:0}}};
    await new Promise((r,j)=>{const tx=db.transaction(['assets','blobs'],'readwrite');tx.objectStore('assets').put(asset);for(const [id,data] of [['cutout-flow-cut',cut],['cutout-flow-source',source],['cutout-flow-recognition',cut],['cutout-flow-frame',candidateFrame],['cutout-flow-photo',photo]])tx.objectStore('blobs').put({id,data});tx.oncomplete=r;tx.onerror=()=>j(tx.error);});db.close();
  })()`);
  await b.command('Page.reload');await wait('.series-grid');
  await click('.swift-tabs button:nth-child(2)','.asset-grid');
  await click('[data-id="cutout-flow-asset"]','.detail-page');
  await click('[data-act="detail-check"]','.cutout-modal');
  await wait('#cutout-apply:not([disabled])',30000);
  await wait('#cutout-canvas[width="1260"]');

  assert.equal(await evaluate('document.querySelector("#modal").matches(":modal")'),true);
  assert.equal(await evaluate('document.querySelectorAll(".cutout-v2-size-fields,.cutout-measure-guide,.cutout-v2-advanced").length'),0);
  assert.ok(await evaluate('!!document.querySelector("#cutout-strength")'));
  assert.ok(await evaluate('!!document.querySelector("#cutout-rerecognize")'));
  assert.equal(await evaluate('document.querySelector("#cutout-apply").disabled'),false);

  await click('[data-repair="erase"]');
  assert.equal(await evaluate('document.querySelector("[data-repair=erase]").getAttribute("aria-pressed")'),'true');
  await click('[data-repair="erase"]');
  assert.equal(await evaluate('document.querySelector("[data-repair=erase]").getAttribute("aria-pressed")'),'true');
  await click('[data-repair="move"]');
  assert.equal(await evaluate('document.querySelector("[data-repair=move]").getAttribute("aria-pressed")'),'true');
  const initialCanvas=await evaluate(`(()=>{const c=document.querySelector('#cutout-canvas'),r=c.getBoundingClientRect();
    return {width:r.width,centerX:r.left+r.width/2,centerY:r.top+r.height/2};})()`);
  await click('.cutout-v2-canvasbar button:first-child');
  assert.equal(await evaluate('document.querySelector(".cutout-v2-canvasbar button:first-child").getAttribute("aria-pressed")'),'true');
  assert.equal(await evaluate('document.querySelector(".cutout-v2-canvasbar button:first-child").textContent'),'显示背景');
  assert.equal(await evaluate('document.querySelector("#cutout-canvas").width'),1440);
  const backgroundCanvas=await evaluate(`(()=>{const c=document.querySelector('#cutout-canvas'),r=c.getBoundingClientRect();
    return {width:r.width,centerX:r.left+r.width/2,centerY:r.top+r.height/2};})()`);
  assert.ok(Math.abs(backgroundCanvas.width/1440-initialCanvas.width/900)<.01,
    'showing the background must preserve the cutout scale');
  assert.ok(Math.abs(backgroundCanvas.centerX-initialCanvas.centerX)<1&&
    Math.abs(backgroundCanvas.centerY-initialCanvas.centerY)<1,
    'showing the background must preserve the cutout position');
  await wait('#cutout-canvas[data-background-ready="true"]');
  const contextPixel=await evaluate(`(()=>{const c=document.querySelector('#cutout-canvas');
    return [...c.getContext('2d').getImageData(80,560,1,1).data];})()`);
  assert.ok(contextPixel[0]>contextPixel[1]+15,JSON.stringify(contextPixel));
  const outside=await evaluate(`(()=>{const r=document.querySelector('#cutout-canvas').getBoundingClientRect();
    return {x:r.left+r.width*377/1440,y:r.top+r.height*560/1120};})()`);
  const outsidePixel=()=>evaluate(`(()=>{const c=document.querySelector('#cutout-canvas');
    return [...c.getContext('2d').getImageData(377,560,1,1).data];})()`);
  const background=await outsidePixel();
  assert.equal(background[3],255,'The corrected photo remains visible through the transparent mask');
  assert.ok(background[0]<200&&background[1]<200&&background[2]<200,JSON.stringify(background));
  await click('[data-repair="restore"]');
  assert.equal(await evaluate('document.querySelector(".cutout-v2-preview").dataset.tool'),'restore');
  await b.command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...outside});
  await b.command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,...outside});
  await click('.cutout-v2-canvasbar button:first-child');
  assert.equal(await evaluate('document.querySelector("#cutout-canvas").width'),1260);
  const visibleAlpha=()=>evaluate(`(()=>{const c=document.querySelector('#cutout-canvas');
    return c.getContext('2d').getImageData(150,490,1,1).data[3];})()`);
  assert.ok(await visibleAlpha()>0,'The restored area remains in the actual mask');
  await click('[data-repair="erase"]');
  const normal=await evaluate(`(()=>{const r=document.querySelector('#cutout-canvas').getBoundingClientRect();
    return {x:r.left+r.width*150/1260,y:r.top+r.height*490/980};})()`);
  await b.command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...normal});
  await b.command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,...normal});
  assert.equal(await visibleAlpha(),0);
  assert.ok(await evaluate('!!document.querySelector("#cutout-zoom-value")'));
  assert.equal(await evaluate('document.querySelector("#cutout-apply").disabled'),false);
  await click('#cutout-apply');
  await wait('#modal:not([open])');
  const savedFrameAlpha=await evaluate(`(async()=>{
    const db=await new Promise(r=>{const q=indexedDB.open('shiye-pwa-full-v1');q.onsuccess=()=>r(q.result)});
    const row=await new Promise(r=>{const q=db.transaction('blobs').objectStore('blobs').get('cutout-flow-frame');q.onsuccess=()=>r(q.result)});
    const image=await createImageBitmap(row.data),canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
    const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
    const alpha=ctx.getImageData(Math.round(image.width*150/1260),Math.round(image.height*490/980),1,1).data[3],result={alpha,width:image.width,height:image.height};image.close();db.close();return result;
  })()`);
  assert.ok(savedFrameAlpha.alpha>0,'Applying the cutout must persist the repaired full-resolution source: '+JSON.stringify(savedFrameAlpha));
  assert.deepEqual(b.errors,[]);
}finally{await b.close();}
