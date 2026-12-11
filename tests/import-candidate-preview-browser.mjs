import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const output='/tmp/shiye-focused-cutout-review';await mkdir(output,{recursive:true});
const b=await browserHarness('shiye-focused-cutout-review',process.env.SHIYE_TEST_URL||'http://127.0.0.1:4173',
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
    const transfer=new DataTransfer();transfer.items.add(new File([blob],'抠图验收.png',{type:'image/png'}));
    const input=document.querySelector('#file-input');input.files=transfer.files;input.dispatchEvent(new Event('change'));
  })()`);
  await b.wait('.import-review-candidate',90000);
  for(const [width,height] of [[1440,900],[390,844]]){
    await b.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<700});
    await b.click('.import-review-candidate','#cutout-canvas');
    await b.wait('#cutout-apply:not([disabled])',30000);
    assert.equal(await b.evaluate('document.querySelector("#modal").matches(":modal")'),true);
    assert.equal(await b.evaluate('document.querySelectorAll(".cutout-v2-size-fields,.cutout-measure-guide,.cutout-v2-advanced").length'),0);
    assert.deepEqual(await b.evaluate('[...document.querySelectorAll(".cutout-v2-toolrow button")].map(el=>el.textContent)'),['补回','擦除','撤销']);
    const center=await b.evaluate('(()=>{const r=document.querySelector(".cutout-v2-preview").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
    const initialLeft=await b.evaluate('document.querySelector("#cutout-canvas").getBoundingClientRect().left');
    await b.command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...center});
    await b.command('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:center.x+36,y:center.y+20});
    await b.command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,x:center.x+36,y:center.y+20});
    assert.ok((await b.evaluate('document.querySelector("#cutout-canvas").getBoundingClientRect().left'))-initialLeft>20,
      'Dragging the object directly moves the canvas before a brush is selected');
    const box=await b.evaluate('(()=>{const r=document.querySelector(".cutout-v2-preview").getBoundingClientRect();return {x:r.left+r.width*.9,y:r.top+r.height*.8};})()');
    const before=await b.evaluate('document.querySelector("#cutout-canvas").getBoundingClientRect().left');
    await b.command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...box});
    await b.command('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:box.x-40,y:box.y-25});
    await b.command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,x:box.x-40,y:box.y-25});
    assert.ok(Math.abs((await b.evaluate('document.querySelector("#cutout-canvas").getBoundingClientRect().left'))-before)>20,
      'Dragging on transparent space should move the canvas');
    await b.command('Input.dispatchMouseEvent',{type:'mouseWheel',x:box.x,y:box.y,deltaY:-240,deltaX:0});
    assert.ok(Number((await b.evaluate('document.querySelector("#cutout-zoom-value").textContent')).replace('%',''))>100);
    await b.click('#cutout-fit');
    if(width<700){
      const center=await b.evaluate('(()=>{const r=document.querySelector(".cutout-v2-preview").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
      const points=spread=>[{x:center.x-spread,y:center.y,id:1},{x:center.x+spread,y:center.y,id:2}];
      await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points(35)});
      await b.command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points(75)});
      await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      assert.ok(Number((await b.evaluate('document.querySelector("#cutout-zoom-value").textContent')).replace('%',''))>130,
        'Two-finger pinch should zoom the canvas');
      await b.click('#cutout-fit');
    }
    const shot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    await writeFile(`${output}/${width}x${height}.png`,Buffer.from(shot.data,'base64'));
    await b.click('#cutout-cancel');
  }
  await b.evaluate(`(()=>{const select=document.querySelector('#paper-size');select.value='none';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await b.wait('.import-candidate-size input',30000);
  await b.evaluate(`(()=>{const input=document.querySelector('.import-candidate-size input');input.focus();input.value='80';input.blur();})()`);
  await b.evaluate(`(()=>{const input=document.querySelectorAll('.import-candidate-size input')[1];input.focus();input.value='120';input.blur();})()`);
  assert.ok((await b.evaluate('document.querySelector(".candidate-choice").textContent')).includes('80'));
  console.log('Focused cutout dialog browser verification passed:',output);
}finally{await b.close();}
