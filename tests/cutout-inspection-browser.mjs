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
    const source=await new Promise(r=>crop.toBlob(r,'image/png'));
    cropContext.globalCompositeOperation='destination-in';cropContext.fillStyle='#000';cropContext.fillRect(100,80,850,610);
    const cut=await new Promise(r=>crop.toBlob(r,'image/png')),
      page=document.createElement('canvas');page.width=360;page.height=280;
    const pageContext=page.getContext('2d');pageContext.fillStyle='#c44d44';pageContext.fillRect(0,0,360,280);
    pageContext.drawImage(await createImageBitmap(frame),90,70,180,140);
    const photo=await new Promise(r=>page.toBlob(r,'image/png')),
      asset={id:'cutout-flow-asset',title:'检查抠图流程测试',blobId:'cutout-flow-cut',originalBlobId:'cutout-flow-source',originalCutoutBlobId:'cutout-flow-recognition',candidateFrameBlobId:'cutout-flow-frame',photoBlobId:'cutout-flow-photo',kind:'paper',role:'support',reviewStatus:'ready',createdAt:now,physicalWidthMM:40,physicalHeightMM:30,supply:{quantity:1},processingRecord:{candidateFramePlacement:{x:105,y:105,width:1050,height:770,frameWidth:1260,frameHeight:980},backgroundCrop:{x:.25,y:.25,width:.5,height:.5,cropWidth:1260,cropHeight:980,frameWidth:1260,frameHeight:980,rotation:0}}};
    await new Promise((r,j)=>{const tx=db.transaction(['assets','blobs'],'readwrite');tx.objectStore('assets').put(asset);for(const [id,data] of [['cutout-flow-cut',cut],['cutout-flow-source',source],['cutout-flow-recognition',cut],['cutout-flow-frame',frame],['cutout-flow-photo',photo]])tx.objectStore('blobs').put({id,data});tx.oncomplete=r;tx.onerror=()=>j(tx.error);});db.close();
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
  await click('.cutout-v2-canvasbar button:first-child');
  assert.equal(await evaluate('document.querySelector(".cutout-v2-canvasbar button:first-child").getAttribute("aria-pressed")'),'true');
  assert.equal(await evaluate('document.querySelector(".cutout-v2-canvasbar button:first-child").textContent'),'显示背景');
  await wait('#cutout-canvas[width="360"]');
  assert.deepEqual(await evaluate('(()=>{const p=document.querySelector("#cutout-canvas").getContext("2d").getImageData(0,0,1,1).data;return [...p]})()'),[196,77,68,255]);
  await click('[data-repair="restore"]');
  assert.equal(await evaluate('document.querySelector(".cutout-v2-preview").dataset.tool'),'restore');
  const backgroundPoint=await evaluate(`(()=>{const r=document.querySelector('#cutout-canvas').getBoundingClientRect();
    return {x:r.left+r.width*(90+50*180/1260)/360,y:r.top+r.height*(70+490*140/980)/280};})()`);
  await b.command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...backgroundPoint});
  await b.command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,...backgroundPoint});
  await click('.cutout-v2-canvasbar button:first-child');
  assert.equal(await evaluate('document.querySelector("#cutout-canvas").width'),1260);
  const outside=await evaluate(`(()=>{const r=document.querySelector('#cutout-canvas').getBoundingClientRect();
    return {x:r.left+r.width*50/1260,y:r.top+r.height*490/980};})()`);
  const outsideAlpha=()=>evaluate(`(()=>{const c=document.querySelector('#cutout-canvas');
    return c.getContext('2d').getImageData(50,490,1,1).data[3];})()`);
  assert.ok(await outsideAlpha()>0,'Painting on the full background photo must change the candidate mask');
  await click('[data-repair="erase"]');
  await b.command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...outside});
  await b.command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,...outside});
  assert.equal(await outsideAlpha(),0);
  await click('[data-repair="restore"]');
  await b.command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...outside});
  await b.command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,...outside});
  assert.ok(await outsideAlpha()>0,'Painting outside the original candidate crop must restore frame pixels');
  assert.ok(await evaluate('!!document.querySelector("#cutout-zoom-value")'));
  assert.equal(await evaluate('document.querySelector("#cutout-apply").disabled'),false);
  assert.deepEqual(b.errors,[]);
}finally{await b.close();}
