import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const output='/tmp/shiye-unified-cutout-review';await mkdir(output,{recursive:true});
const b=await browserHarness('shiye-unified-cutout-review',process.env.SHIYE_TEST_URL||'http://127.0.0.1:4173',
  async({command})=>command('Page.addScriptToEvaluateOnNewDocument',
    {source:`(${installUiCloudBase.toString()})(window);`}));
try{
  await b.wait('.series-grid');await b.click('.swift-tabs button:nth-child(2)','.asset-grid');
  await b.click('[data-act="import"]','.import-nav');
  await b.evaluate(`(async()=>{const canvas=document.createElement('canvas');canvas.width=800;canvas.height=1000;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#dfdfd8';ctx.fillRect(0,0,800,1000);
    for(const [x,y,color] of [[90,100,'#b66b51'],[410,170,'#6683aa'],[180,560,'#83a889']]){
      ctx.fillStyle=color;ctx.fillRect(x,y,180,180);}
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    const transfer=new DataTransfer();transfer.items.add(new File([blob],'预览验收.png',{type:'image/png'}));
    const input=document.querySelector('#file-input');input.files=transfer.files;input.dispatchEvent(new Event('change'));
  })()`);
  await b.wait('.import-review-candidate',90000);
  assert.deepEqual(await b.evaluate('[...document.querySelector("#paper-size").options].slice(0,2).map(option=>option.value)'),['none','custom']);
  for(const [width,height] of [[1440,900],[390,844]]){
    await b.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<700});
    await b.click('.import-review-candidate','#cutout-canvas');
    await b.wait('#cutout-apply:not([disabled])',30000);
    assert.equal(await b.evaluate('document.querySelectorAll(".import-enlarge-dialog").length'),0);
    assert.deepEqual(await b.evaluate('[...document.querySelectorAll(".cutout-v2-views button")].map(el=>el.textContent)'),['结果','边缘','蒙版']);
    await b.click('.cutout-v2-views button:nth-child(2)');
    assert.equal(await b.evaluate('document.querySelector(".cutout-v2-views button:nth-child(2)").getAttribute("aria-pressed")'),'true');
    await b.click('.cutout-v2-views button:first-child');
    assert.equal(await b.evaluate('document.querySelector(".cutout-v2-views button:first-child").getAttribute("aria-pressed")'),'true');
    assert.equal(await b.evaluate('document.querySelectorAll(".cutout-v2-size-fields input[type=number]").length'),2);
    const canvasBefore=await b.evaluate('(()=>{const r=document.querySelector("#cutout-canvas").getBoundingClientRect();return [r.width,r.height];})()');
    const initialShot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    await writeFile(`${output}/${width}x${height}-default.png`,Buffer.from(initialShot.data,'base64'));
    await b.click('.cutout-measure-toggle','.cutout-measure-guide');
    assert.ok(await b.evaluate('!!document.querySelector(".cutout-measure-turn")'));
    const rulerPoint=await b.evaluate('(()=>{const r=document.querySelector(".cutout-measure-line").getBoundingClientRect();return {x:r.left+30,y:r.top+4};})()');
    const before=await b.evaluate('document.querySelector(".cutout-measure-guide").getBoundingClientRect().x');
    await b.command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...rulerPoint});
    await b.command('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:rulerPoint.x+30,y:rulerPoint.y+20});
    await b.command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,x:rulerPoint.x+30,y:rulerPoint.y+20});
    await b.sleep(100);
    assert.notEqual(await b.evaluate('document.querySelector(".cutout-measure-guide").getBoundingClientRect().x'),before);
    const turn=await b.evaluate('(()=>{const r=document.querySelector(".cutout-measure-turn").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
    await b.command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...turn});
    await b.command('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:turn.x-50,y:turn.y+50});
    await b.command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,x:turn.x-50,y:turn.y+50});
    await b.sleep(100);
    assert.ok(Math.abs(Number((await b.evaluate('document.querySelector(".cutout-measure-guide").getAttribute("style")')).match(/rotate\((-?[\d.]+)/)?.[1]||0))>5);
    assert.deepEqual(await b.evaluate('(()=>{const r=document.querySelector("#cutout-canvas").getBoundingClientRect();return [r.width,r.height];})()'),canvasBefore);
    const shot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    await writeFile(`${output}/${width}x${height}.png`,Buffer.from(shot.data,'base64'));
    if(width===1440){
      await b.evaluate(`(()=>{const input=document.querySelector('.cutout-v2-size-fields input[type=number]');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'160');
        input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
      await b.sleep(100);
      assert.equal(await b.evaluate('document.querySelector(".cutout-v2-size-fields input[type=number]").value'),'160');
      await b.click('#cutout-apply');
      await b.wait('.candidate-choice',30000);
      const started=Date.now();while(await b.evaluate('!!document.querySelector("#cutout-canvas")')){
        if(Date.now()-started>30000)throw Error('Cutout dialog did not finish applying');await b.sleep(100);}
      assert.ok((await b.evaluate('document.querySelector(".candidate-choice").textContent')).includes('160'));
    }else await b.click('#cutout-cancel');
  }
  console.log('Unified cutout review browser verification passed:',output);
}finally{await b.close();}
