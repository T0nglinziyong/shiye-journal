import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const output='/tmp/shiye-candidate-preview';await mkdir(output,{recursive:true});
const b=await browserHarness('shiye-candidate-preview',process.env.SHIYE_TEST_URL||'http://127.0.0.1:4173',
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
  await b.wait('.import-enlarge-candidate',90000);
  assert.deepEqual(await b.evaluate('[...document.querySelector("#paper-size").options].slice(0,2).map(option=>option.value)'),['none','custom']);
  for(const [width,height] of [[1440,900],[390,844]]){
    await b.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<700});
    await b.click('.import-enlarge-candidate','.import-enlarge-dialog');
    const result=await b.evaluate(`(()=>{const dialog=document.querySelector('.import-enlarge-dialog');
      const stage=dialog.querySelector('.import-enlarge-stage');const r=dialog.getBoundingClientRect();
      return {title:dialog.querySelector('h2').textContent,dialogWidth:r.width,stageHeight:stage.clientHeight,
        bodyOverflow:document.documentElement.scrollWidth-innerWidth,hasSource:!!dialog.querySelector('.import-enlarge-photo img')};})()`);
    assert.equal(result.title,'检查分割结果');assert.ok(result.stageHeight>150,JSON.stringify(result));
    assert.ok(result.bodyOverflow<=1,JSON.stringify(result));assert.equal(result.hasSource,false);
    assert.ok(await b.evaluate('!!document.querySelector(".import-enlarge-ruler")'));
    assert.ok(await b.evaluate('!!document.querySelector(".import-ruler-rotate")'));
    assert.equal(await b.evaluate('document.querySelectorAll(".import-enlarge-zoom input").length'),0);
    assert.equal(await b.evaluate('document.querySelectorAll(".import-enlarge-size input[type=range]").length'),2);
    if(width===1440){
      const center=await b.evaluate('(()=>{const r=document.querySelector(".import-enlarge-stage").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
      await b.command('Input.dispatchMouseEvent',{type:'mouseWheel',x:center.x,y:center.y,deltaY:-300,deltaX:0});
      assert.ok(Number((await b.evaluate('document.querySelector(".import-enlarge-view-actions output").textContent')).replace('%',''))>100);
      await b.click('.import-enlarge-view-actions button');
      const rulerBefore=await b.evaluate('document.querySelector(".import-enlarge-ruler").getBoundingClientRect().x');
      const rulerPoint=await b.evaluate('(()=>{const r=document.querySelector(".import-ruler-horizontal").getBoundingClientRect();return {x:r.left+25,y:r.top+10};})()');
      await b.command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...rulerPoint});
      await b.command('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:rulerPoint.x+35,y:rulerPoint.y+20});
      await b.command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,x:rulerPoint.x+35,y:rulerPoint.y+20});
      await b.sleep(100);
      assert.notEqual(await b.evaluate('document.querySelector(".import-enlarge-ruler").getBoundingClientRect().x'),rulerBefore);
      const rotatePoint=await b.evaluate('(()=>{const r=document.querySelector(".import-ruler-rotate").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
      await b.command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...rotatePoint});
      await b.command('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:rotatePoint.x-55,y:rotatePoint.y+50});
      await b.command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,x:rotatePoint.x-55,y:rotatePoint.y+50});
      assert.ok(Math.abs(Number((await b.evaluate('document.querySelector(".import-enlarge-ruler").getAttribute("aria-label")')).match(/-?\d+/)?.[0]||0))>5);
      const before=await b.evaluate('(()=>{const r=document.querySelector(".import-enlarge-stage img").getBoundingClientRect();return [r.width,r.height];})()');
      await b.evaluate('(()=>{const input=document.querySelector(".import-enlarge-size input[type=number]");input.focus();input.value="160";input.blur();})()');
      await b.wait('.import-ruler-horizontal');
      assert.ok((await b.evaluate('document.querySelector(".import-ruler-horizontal").textContent')).includes('160'));
      const after=await b.evaluate('(()=>{const r=document.querySelector(".import-enlarge-stage img").getBoundingClientRect();return [r.width,r.height];})()');
      assert.deepEqual(after,before,'setting physical dimensions must not resize the preview');
    }else{
      const center=await b.evaluate('(()=>{const r=document.querySelector(".import-enlarge-stage").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
      await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[
        {x:center.x-30,y:center.y,id:1},{x:center.x+30,y:center.y,id:2}]});
      await b.command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[
        {x:center.x-75,y:center.y,id:1},{x:center.x+75,y:center.y,id:2}]});
      await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await b.sleep(100);
      assert.ok(Number((await b.evaluate('document.querySelector(".import-enlarge-view-actions output").textContent')).replace('%',''))>100);
    }
    const shot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    await writeFile(`${output}/${width}x${height}.png`,Buffer.from(shot.data,'base64'));
    await b.click('.import-enlarge-dialog>header button');
  }
  console.log('Candidate preview browser verification passed:',output);
}finally{await b.close();}
