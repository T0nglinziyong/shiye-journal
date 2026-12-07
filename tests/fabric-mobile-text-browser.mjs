import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';

const url=process.env.SHIYE_TEST_URL||'http://127.0.0.1:5173';
const browser=await browserHarness('shiye-mobile-text',url+'/tests/fixtures/fabric-preview.html',
  async({command})=>command('Emulation.setDeviceMetricsOverride',
    {width:390,height:844,deviceScaleFactor:3,mobile:true}));
const {command,evaluate,wait,sleep}=browser;
try{
  await wait('.upper-canvas');
  await sleep(250);
  await evaluate('window.__fabricFixture.select(["paper-text"])');
  await sleep(100);
  const before=await evaluate(`(()=>{const object=window.__fabricCanvas.getObjects().find(item=>item.sceneID==='paper-text');
    return {scrollX:window.scrollX,scrollY:window.scrollY,width:object.width,
      controls:Object.keys(object.controls)};})()`);
  assert.ok(before.controls.includes('mb')&&before.controls.includes('mr'),
    'text has independent vertical and horizontal handles');
  const grip=side=>evaluate(`(()=>{const canvas=window.__fabricCanvas,object=canvas.getActiveObject();
    const corners=object.getCoords(),a=corners[${side==='mr'?1:2}],b=corners[${side==='mr'?2:3}];
    const point={x:(a.x+b.x)/2,y:(a.y+b.y)/2},rect=canvas.upperCanvasEl.getBoundingClientRect();
    return {x:rect.left+point.x*rect.width/canvas.width,y:rect.top+point.y*rect.height/canvas.height};})()`);
  const drag=async(from,to)=>{
    await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...from});
    await command('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,...to});
    await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,...to});
    await sleep(120);
  };
  const original=await evaluate(`(()=>{const node=window.__fabricFixture.draft.layers.find(item=>item.id==='paper-text');
    const object=window.__fabricCanvas.getActiveObject(),start=object.getPointByOrigin('left','top');
    return {width:node.width,height:node.height,fontSize:node.fontSize,
      start:{x:start.x,y:start.y}};})()`);
  const right=await grip('mr');
  await drag(right,{x:right.x+28,y:right.y});
  const bottom=await grip('mb');
  await drag(bottom,{x:bottom.x,y:bottom.y+28});
  const stretched=await evaluate(`(()=>{const node=window.__fabricFixture.draft.layers.find(item=>item.id==='paper-text');
    const object=window.__fabricCanvas.getActiveObject(),start=object.getPointByOrigin('left','top');
    return {width:node.width,height:node.height,fontSize:node.fontSize,
      start:{x:start.x,y:start.y}};})()`);
  assert.ok(stretched.width>original.width+10,'right grip changes text frame width');
  assert.ok(stretched.height>original.height+10,'bottom grip changes text frame height');
  assert.equal(stretched.fontSize,original.fontSize,'side grips preserve text size');
  assert.ok(Math.hypot(stretched.start.x-original.start.x,
    stretched.start.y-original.start.y)<1,'side grips keep the text starting corner fixed');
  const narrowGrip=await grip('mr');
  await drag(narrowGrip,{x:narrowGrip.x-230,y:narrowGrip.y});
  const narrowed=await evaluate(`(()=>{const node=window.__fabricFixture.draft.layers.find(item=>item.id==='paper-text');
    const object=window.__fabricCanvas.getActiveObject(),start=object.getPointByOrigin('left','top');
    return {width:node.width,fontSize:node.fontSize,start:{x:start.x,y:start.y},
      lineCount:object._textLines.length};})()`);
  assert.ok(narrowed.width<stretched.width-30,'narrower right edge reflows text');
  assert.equal(narrowed.fontSize,original.fontSize);
  assert.ok(Math.hypot(narrowed.start.x-original.start.x,
    narrowed.start.y-original.start.y)<1,'narrowing does not move the first glyph anchor');
  assert.ok(narrowed.lineCount>2,'text wraps at the narrowed boundary: '+JSON.stringify(narrowed));
  await evaluate(`(()=>{const canvas=window.__fabricCanvas;
    const object=canvas.getObjects().find(item=>item.sceneID==='paper-text');
    canvas.setActiveObject(object);object.enterEditing();})()`);
  await command('Input.insertText',{text:'连续输入中文没有空格以及ExtraLongEnglishWord'});
  const after=await evaluate(`(()=>{const object=window.__fabricCanvas.getActiveObject();
    const input=object.hiddenTextarea,rect=input.getBoundingClientRect();
    return {scrollX:window.scrollX,scrollY:window.scrollY,width:object.width,
      sceneWidth:window.__fabricFixture.draft.layers.find(item=>item.id==='paper-text').width,
      inputPosition:input.style.position,inputLeft:rect.left,inputTop:rect.top,
      visualWidth:window.visualViewport.width,visualHeight:window.visualViewport.height};})()`);
  assert.equal(after.scrollX,before.scrollX,'editing must not pan the document horizontally');
  assert.equal(after.scrollY,before.scrollY,'editing must not pan the document vertically');
  assert.equal(after.inputPosition,'fixed');
  assert.ok(after.inputLeft>=0&&after.inputLeft<after.visualWidth&&after.inputTop>=0&&after.inputTop<after.visualHeight);
  assert.ok(Math.abs(after.width-narrowed.width)<.01&&Math.abs(after.sceneWidth-narrowed.width)<.01,
    'continuous typing wraps inside the existing text frame');
  console.log('Mobile text input stays in viewport and keeps its frame:',JSON.stringify(after));
}finally{await browser.close();}
