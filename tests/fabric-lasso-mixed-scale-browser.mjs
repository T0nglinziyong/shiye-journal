import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';

const browser=await browserHarness('shiye-lasso-mixed-scale',
  (process.env.SHIYE_TEST_URL||'http://127.0.0.1:5173')+'/tests/fixtures/fabric-preview.html');
const {command,evaluate,wait,click,sleep}=browser;
const redPixels=()=>evaluate(`(()=>{const canvas=document.querySelector('.lower-canvas');
  const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
  let count=0;for(let i=0;i<data.length;i+=4)if(data[i]>190&&data[i+1]>70&&
    data[i+1]<160&&data[i+2]>60&&data[i+2]<155)count++;return count;})()`);
try{
  await wait('.upper-canvas');
  await command('Emulation.setDeviceMetricsOverride',
    {width:1440,height:1200,deviceScaleFactor:1,mobile:false});
  await click('[data-tool="lasso"]');
  const at=async(x,y)=>evaluate(`(()=>{const canvas=document.querySelector('.upper-canvas');
    const box=canvas.getBoundingClientRect();return {x:box.left+${x}*box.width/canvas.width,
      y:box.top+${y}*box.height/canvas.height}})()`);
  const polygon=[[40,250],[550,250],[550,690],[40,690],[40,250]];
  await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,
    clickCount:1,...await at(...polygon[0])});
  for(const point of polygon.slice(1))await command('Input.dispatchMouseEvent',{
    type:'mouseMoved',button:'left',buttons:1,...await at(...point)});
  await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,
    clickCount:1,...await at(...polygon.at(-1))});
  assert.equal(await evaluate('document.querySelector("#events").textContent'),
    '选中：paper-material, paper-text');
  const before=await evaluate(`(()=>{const d=window.__fabricFixture.draft;
    return {material:d.layers.find(n=>n.id==='paper-material').width,
      font:d.layers.find(n=>n.id==='paper-text').fontSize,
      materialScale:window.__fabricCanvas.getObjects().find(n=>n.sceneID==='paper-material').scaleX,
      textScale:window.__fabricCanvas.getObjects().find(n=>n.sceneID==='paper-text').scaleX};})()`);
  const beforePixels=await redPixels();
  const handle=await evaluate('document.querySelector(".upper-canvas").sceneLassoHandleClient()');
  assert.ok(handle);
  await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...handle});
  for(let step=1;step<=6;step++)await command('Input.dispatchMouseEvent',{
    type:'mouseMoved',button:'left',buttons:1,x:handle.x+step*12,y:handle.y+step*10});
  await sleep(70);
  const during=await evaluate(`(()=>{const d=window.__fabricFixture.draft,c=window.__fabricCanvas;
    const objects=c.getObjects(),material=objects.find(n=>n.sceneID==='paper-material'),
      text=objects.find(n=>n.sceneID==='paper-text');
    return {objects:objects.map(n=>({id:n.sceneID,type:n.sceneType,scale:n.scaleX,canvas:!!n.canvas,group:!!n.group})),
      materialWidth:d.layers.find(n=>n.id==='paper-material').width,
      font:d.layers.find(n=>n.id==='paper-text').fontSize,
      materialScale:material?.scaleX,textScale:text?.scaleX};})()`);
  assert.equal(during.materialWidth,before.material,'pointer preview must not edit Scene early');
  assert.equal(during.font,before.font,'pointer preview must not edit text data early');
  const previewScale=during.textScale/before.textScale;
  assert.ok(previewScale>1.1&&Math.abs(during.materialScale/before.materialScale-previewScale)<.02,
    `text and material must visibly scale together before pointer release: ${JSON.stringify(during)}`);
  const previewPixels=await redPixels();
  assert.ok(previewPixels>beforePixels*1.15,
    `masked material pixels must grow with the frame during the gesture: ${JSON.stringify({beforePixels,previewPixels})}`);
  await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,
    clickCount:1,x:handle.x+72,y:handle.y+60});
  await sleep(80);
  const after=await evaluate(`(()=>{const d=window.__fabricFixture.draft;
    const material=d.layers.find(n=>n.id==='paper-material'),text=d.layers.find(n=>n.id==='paper-text');
    return {material:material.width,font:text.fontSize,materialHeight:material.height,
      textWidth:text.width,textHeight:text.height,events:document.querySelector('#events').textContent,
      commits:window.__fabricFixture.commits,checkpoints:window.__fabricFixture.checkpoints,
      handle:document.querySelector('.upper-canvas').sceneLassoHandleClient()};})()`);
  assert.ok(after.material>before.material*1.1&&after.font>before.font*1.1,
    `material and text must persist the same scale: ${JSON.stringify({before,after})}`);
  assert.ok(Math.abs(after.material/before.material-after.font/before.font)<.02,
    `text font and material must keep their relative sizes: ${JSON.stringify({before,after})}`);
  const finalPixels=await redPixels();
  assert.ok(finalPixels>beforePixels*1.15,
    `masked material pixels must stay enlarged after commit: ${JSON.stringify({beforePixels,finalPixels})}`);
  assert.deepEqual(browser.errors,[]);
  console.log('Lasso preview and commit scale text and material together');
}finally{await browser.close();}
