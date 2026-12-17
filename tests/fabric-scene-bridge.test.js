import {USER_SCENE_POLICY} from '../src/scene-edit-policy.js';
const testPage=node=>({sceneVersion:2,canvas:{width:1000,height:1000},physicalPageHeightMM:297,layers:[node]});
import assert from 'node:assert/strict';
import test from 'node:test';
import {createCanvas,loadImage} from 'canvas';
import * as fabric from 'fabric/node';
import {createFabricSceneBridge} from '../src/fabric-scene-bridge.js';
import {renderSceneCanvas} from '../src/scene-renderer.js';
import {configureShape,shapeSVG} from '../src/editor-tools-model.js';
import {materialImageBox} from '../src/material-paint.js';
import {applySceneNodePatch} from '../src/scene-edit-kernel.js';

const bridge=createFabricSceneBridge(fabric);

test('patterned advanced shapes keep their chosen colour and cell counts in the actual Fabric canvas',async()=>{
  const canvas=new fabric.StaticCanvas(null,{width:230,height:170,backgroundColor:'#ffffff'});
  try{
    for(const kind of ['grid','dots','stripes']){
      canvas.clear();canvas.backgroundColor='#ffffff';
      const node={...configureShape({id:kind},kind),type:'shape',x:112,y:82,
        width:150,height:105,stroke:'#527da4',shapeOptions:kind==='grid'?{rows:4,columns:6}:undefined};
      const object=await bridge.fromNode(node);
      canvas.add(object);canvas.renderAll();
      const pixels=canvas.getContext().getImageData(0,0,230,170).data;
      let black=0,blue=0;
      for(let i=0;i<pixels.length;i+=4){
        if(pixels[i]<45&&pixels[i+1]<45&&pixels[i+2]<45)black++;
        if(pixels[i+2]>pixels[i]&&pixels[i+1]>pixels[i])blue++;
      }
      assert.equal(black,0,`${kind} painted a black block`);
      assert.ok(blue>100,`${kind} lost its chosen colour`);
      if(kind==='grid'){
        const before=shapeSVG(node);
        node.shapeOptions={rows:8,columns:3};
        assert.notEqual(shapeSVG(node),before,'row and column edits must change the actual Scene projection');
      }
    }
  }finally{await canvas.dispose();}
});

test('Fabric projects a Scene shape without changing its saved geometry',async()=>{
  const node={id:'shape-1',type:'shape',kind:'roundedRectangle',x:230,y:160,
    width:140,height:90,rotation:12,fill:'#aabbcc',stroke:'#112233',lineWidth:3,opacity:.7};
  const before=structuredClone(node),object=await bridge.fromNode(node);
  assert.equal(object.sceneID,node.id);
  assert.equal(object.sceneType,'shape');
  assert.equal(object.angle,12);
  assert.equal(object.opacity,.7);
  assert.deepEqual(node,before);
  bridge.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY,confirm:()=>true});
  for(const key of ['x','y','width','height','rotation','opacity'])
    assert.ok(Math.abs(node[key]-before[key])<.001,key+' changed');
});

test('Fabric text edits round-trip through the existing Scene text record',async()=>{
  const node={id:'text-1',type:'text',content:'原文',x:210,y:105,width:180,height:95,
    fontSize:40,style:'serif',color:'#30463d',alignment:'center',rotation:0};
  const object=await bridge.fromNode(node);
  assert.equal(object.text,'原文');
  object.set({text:'新文字',left:250,top:70,scaleX:1.2});
  bridge.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY,confirm:()=>true});
  assert.equal(node.content,'新文字');
  assert.ok(Math.abs(node.x-250)<1e-9);
  assert.ok(Math.abs(node.y-117.5)<1e-9);
  assert.equal(node.width,216);
  assert.equal(node.height,95);
});

test('long unbroken input stays inside a fixed text frame and can still be resized',async()=>{
  const node={id:'text-wrap',type:'text',content:'文字',x:210,y:105,width:180,height:95,
    fontSize:40,style:'serif',color:'#30463d'};
  const object=await bridge.fromNode(node);
  assert.equal(object.splitByGrapheme,true);
  object.set({text:'这是一整行没有空格的中文文字和ExtraLongEnglishWord'});
  object.initDimensions();
  assert.equal(object.width,180,'typing must wrap without widening the frame');
  object.set({width:240});
  bridge.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY,confirm:()=>true});
  assert.equal(node.width,240,'a width grip remains effective after typing');
  assert.equal(node.content,object.text);
});

test('bottom text grip saves the taller frame without changing glyph size',async()=>{
  const node={id:'text-height',type:'text',content:'文字',x:210,y:105,width:180,height:95,
    fontSize:40,style:'serif',color:'#30463d'};
  const object=await bridge.fromNode(node);
  const top=object.top;
  assert.equal(object.controls.mb.actionHandler(null,{target:object},object.left,top+120),true);
  bridge.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY,confirm:()=>true});
  assert.equal(node.height,120);
  assert.equal(node.textLayout.minimumHeight,120);
  assert.equal(node.fontSize,40);
  assert.ok(Math.abs(node.y-node.height/2-top)<.001);
});

test('resizing a text frame preserves typography across font changes',async()=>{
  const node={id:'text-scale',type:'text',content:'你好 A',x:210,y:105,width:180,height:95,
    fontSize:40,fixedLineHeight:52,letterSpacing:2,style:'serif',color:'#30463d'};
  const side=await bridge.fromNode(node);
  side.set({scaleX:1.5,scaleY:1});bridge.applyObject(testPage(node),side,{policy:USER_SCENE_POLICY,confirm:()=>true});
  assert.equal(node.width,270);
  assert.equal(node.fontSize,40);
  const corner=await bridge.fromNode(node);
  corner.sceneTextFontScale=true;
  corner.set({scaleX:2,scaleY:2});bridge.applyObject(testPage(node),corner,{policy:USER_SCENE_POLICY,confirm:()=>true});
  assert.equal(node.width,540);
  assert.equal(node.fontSize,80);
  assert.equal(node.fixedLineHeight,104);
  assert.equal(node.letterSpacing,4);
  const scaledHeight=node.height;
  applySceneNodePatch(testPage(node),node.id,{fontName:'sans-serif',height:scaledHeight,
    textLayout:{...node.textLayout,minimumHeight:scaledHeight}},{policy:USER_SCENE_POLICY});
  assert.equal(node.fontSize,80);
  assert.ok(node.height>=scaledHeight,'changing font keeps the resized text frame');
});

test('the text corner commits uniform font and effect scaling',async()=>{
  const node={id:'corner-font',type:'text',content:'放大',x:210,y:105,
    width:180,height:95,fontSize:40,fixedLineHeight:52,
    textOutline:{color:'#30463d',width:2,offsetX:1,offsetY:1},
    textBacking:{kind:'closed',color:'#ffffff',padding:4}};
  const object=await bridge.fromNode(node),center=object.getCenterPoint();
  const start={x:center.x+90,y:center.y+47.5};
  assert.equal(object.controls.br.actionHandler(null,{target:object,
    ex:start.x,ey:start.y,theta:0,scaleX:1,scaleY:1},
    center.x+135,center.y+71.25),true);
  bridge.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY,confirm:()=>true});
  assert.equal(node.fontSize,60);
  assert.equal(node.width,270);
  assert.equal(node.height,142.5);
  assert.equal(node.fixedLineHeight,78);
  assert.equal(node.textOutline.width,3);
  assert.equal(node.textBacking.padding,6);
  const restored=await bridge.fromNode(node);
  assert.equal(restored.fontSize,60);
  assert.equal(restored.scaleX,1);
  assert.equal(restored.scaleY,1);
});

test('a second text gesture uses only the new scale delta',async()=>{
  const node={id:'repeated-text-scale',type:'text',content:'你好，世界',x:210,y:105,
    width:180,height:95,fontSize:40,fixedLineHeight:52};
  const object=await bridge.fromNode(node);
  object.sceneTextFontScale=true;
  object.set({scaleX:1.5,scaleY:1.5});
  bridge.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY,confirm:()=>true});
  assert.equal(node.fontSize,60);assert.equal(node.width,270);
  // The same Fabric object can stay selected until its asynchronous Scene
  // replacement finishes. Merely moving or stretching it must not enlarge
  // the already committed text a second time.
  object.set({left:object.left+12});
  bridge.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY,confirm:()=>true});
  assert.equal(node.fontSize,60);assert.equal(node.width,270);
  object.set({width:object.width+20});
  bridge.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY,confirm:()=>true});
  assert.equal(node.fontSize,60);assert.equal(node.width,300);
});

test('Fabric text keeps its paper-space frame center after rotation and grows on input',async()=>{
  const node={id:'text-rotate',type:'text',content:'甲',x:200,y:180,width:180,height:95,
    fontSize:40,style:'serif',color:'#30463d',rotation:30};
  const object=await bridge.fromNode(node);
  bridge.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY,confirm:()=>true});
  assert.ok(Math.abs(node.x-200)<.001);
  assert.ok(Math.abs(node.y-180)<.001);
  assert.equal(node.rotation,30);
  object.set({text:'甲\n乙\n丙\n丁\n戊'});
  bridge.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY,confirm:()=>true});
  assert.ok(node.height>=95);
  assert.equal(node.content,'甲\n乙\n丙\n丁\n戊');
});
test('curved text projects the same visible arc in Fabric and the Scene exporter',async()=>{
  const node={id:'arc-title',type:'text',content:'HELLO',x:160,y:90,width:240,height:95,
    fontSize:34,curveHeight:-28,style:'sans',color:'#254637',alignment:'center',rotation:0};
  const draft={sceneVersion:2,canvas:{width:320,height:180},paperColor:'#ffffff',
    paperPattern:'plain',layers:[node]};
  const display=new fabric.StaticCanvas(null,{width:320,height:180,backgroundColor:'#ffffff'});
  try{
    display.add(await bridge.fromNode(node));display.renderAll();
    const exported=(await renderSceneCanvas(draft,{waitForFonts:false,
      createCanvas:()=>createCanvas(1,1)})).canvas;
    const imageA=display.getContext().getImageData(0,0,320,180).data;
    const imageB=exported.getContext('2d').getImageData(0,0,320,180).data;
    const bounds=data=>{const xs=[],ys=[];for(let y=0;y<180;y++)for(let x=0;x<320;x++){
      const i=(y*320+x)*4;if(data[i]<180&&data[i+1]<180&&data[i+2]<180){xs.push(x);ys.push(y);}
    }return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];};
    const a=bounds(imageA),b=bounds(imageB);
    for(let i=0;i<4;i++)assert.ok(Math.abs(a[i]-b[i])<=3,`arc bound ${i}: ${a[i]} vs ${b[i]}`);
  }finally{await display.dispose();}
});

test('Fabric material projection preserves crop and a compound physical mask',async()=>{
  const image=createCanvas(40,20);
  image.getContext('2d').fillRect(0,0,40,20);
  const node={id:'material-1',type:'material',assetID:'asset-1',x:120,y:100,
    width:200,height:80,rotation:0,opacity:1,
    cropRect:{x:.25,y:0,width:.5,height:1},
    materialMask:{shape:'compound',outer:{shape:'rounded',radius:.1},
      holes:[{shape:'rectangle',box:[.35,.35,.3,.3]}]}};
  let loaded=0;
  const object=await createFabricSceneBridge(fabric,{assetURL:async()=>{
    loaded++;return image.toDataURL();
  }}).fromNode(node);
  assert.equal(loaded,1);
  assert.equal(object.width,20);
  assert.equal(object.height,20);
  assert.equal(object.cropX,10);
  assert.equal(object.cropY,0);
  assert.ok(object.clipPath?.path?.length>10);
  bridge.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY,confirm:()=>true});
  assert.deepEqual(node.cropRect,{x:.25,y:0,width:.5,height:1});
  assert.equal(node.width,200);
  assert.equal(node.height,80);
});

test('a horizontal photo with swapped physical axes is shown without squeezing',async()=>{
 const image=createCanvas(150,37);image.getContext('2d').fillRect(0,0,150,37);
 const node={id:'strip',type:'material',assetID:'cloud-strip',x:100,y:100,width:37,height:150};
 const projected=createFabricSceneBridge(fabric,{assetURL:()=>image.toDataURL()});
 const object=await projected.fromNode(node);
 assert.equal(object.scaleX,object.scaleY);
 assert.equal(materialImageBox(node,150,37).height,37*37/150);
 projected.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY});
 assert.equal(node.width,37);assert.equal(node.height,150);
 object.set({scaleX:object.scaleX*2,scaleY:object.scaleY*2});
 projected.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY});
 assert.equal(node.width,74);assert.equal(node.height,300);
 assert.equal(node.manualVisualResize,true);
});

test('a side grip stretches only its material axis and the saved scene paints that stretch',async()=>{
 const image=createCanvas(80,40);image.getContext('2d').fillRect(0,0,80,40);
 const node={id:'stretch',type:'material',assetID:'asset-stretch',x:120,y:100,
   width:160,height:80,rotation:0,opacity:1};
 const projected=createFabricSceneBridge(fabric,{assetURL:()=>image.toDataURL()});
 const object=await projected.fromNode(node);
 assert.ok(object.controls.mr&&object.controls.mb);
 assert.equal(object.controls.ml,undefined);
 assert.equal(object.controls.mt,undefined);
 object.set({scaleX:object.scaleX*1.5});
 projected.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY});
 assert.equal(node.width,240);assert.equal(node.height,80);
 assert.equal(node.manualVisualStretch,true);
 const saved=await projected.fromNode(node);
 assert.ok(Math.abs(saved.getScaledWidth()-240)<.01);
 assert.ok(Math.abs(saved.getScaledHeight()-80)<.01);
 // The same selected Fabric object is reused for the next edge gesture.
 object.set({scaleY:object.scaleY*1.25});
 projected.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY});
 assert.equal(node.width,240);
 assert.equal(node.height,100);
 object.set({scaleX:object.scaleX*1.2});
 projected.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY});
 assert.ok(Math.abs(node.width-288)<.001);
 assert.equal(node.height,100);
});

test('Fabric ink projection retains its editable stroke identity',async()=>{
  const node={id:'ink-1',type:'ink',points:[{x:10,y:20,p:.4},{x:20,y:30,p:.8}],
    width:4,color:'#123456'};
  const object=await bridge.fromNode(node);
  assert.equal(object.sceneID,'ink-1');
  assert.equal(object.stroke,'#123456');
  assert.equal(object.selectable,false);
  assert.equal(object.evented,false);
  bridge.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY,confirm:()=>true});
  assert.deepEqual(node.points,[{x:10,y:20,p:.4},{x:20,y:30,p:.8}]);
});

test('Fabric ink rotation writes transformed points without losing pressure',async()=>{
  const node={id:'ink-rotate',type:'ink',points:[{x:10,y:20,p:.4},{x:30,y:20,p:.8}],
    width:4,color:'#123456'};
  const object=await bridge.fromNode(node),center=object.getCenterPoint();
  object.set({angle:90});
  bridge.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY,confirm:()=>true});
  assert.ok(Math.abs(node.points[0].x-center.x)<.001);
  assert.ok(Math.abs(node.points[1].x-center.x)<.001);
  assert.ok(Math.abs(node.points[0].y-(center.y-10))<.001);
  assert.ok(Math.abs(node.points[1].y-(center.y+10))<.001);
  assert.deepEqual(node.points.map(point=>point.p),[.4,.8]);
});

test('new pressure ink projects as one editable filled Fabric object',async()=>{
  const node={id:'pressure-1',type:'ink',penStyle:'pressure',width:3,color:'#123456',
    points:[{x:10,y:20,p:.2},{x:30,y:22,p:.8},{x:50,y:30,p:.4}]};
  const object=await bridge.fromNode(node);
  assert.equal(object.sceneID,node.id);
  assert.equal(object.fill,node.color);
  assert.equal(object.stroke,null);
  bridge.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY,confirm:()=>true});
  assert.deepEqual(node.points,[{x:10,y:20,p:.2},{x:30,y:22,p:.8},{x:50,y:30,p:.4}]);
});

test('Fabric group move and rotation write through to absolute Scene child geometry',async()=>{
  const node={id:'group-1',type:'group',children:[
    {id:'child-1',type:'shape',kind:'rectangle',x:100,y:100,width:40,height:30,rotation:0},
    {id:'child-2',type:'shape',kind:'rectangle',x:200,y:100,width:40,height:30,rotation:15}
  ]};
  const object=await bridge.fromNode(node),before=object.getCenterPoint();
  assert.deepEqual(Object.keys(object.controls).sort(),['br','mb','mr']);
  object.set({left:object.left+20,top:object.top+10,angle:90});
  bridge.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY,confirm:()=>true});
  const after=object.getCenterPoint();
  // The group center is calculated by Fabric; no child gets a new size.
  assert.ok(Math.abs(node.children[0].x-(after.x-(100-before.y)))<.001);
  assert.ok(Math.abs(node.children[0].y-(after.y+(100-before.x)))<.001);
  assert.equal(node.children[0].rotation,90);
  assert.equal(node.children[1].rotation,105);
  assert.equal(node.children[0].width,40);
  assert.equal(node.children[1].height,30);
  const snapshot=structuredClone(node.children);
  bridge.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY,confirm:()=>true});
  assert.deepEqual(node.children,snapshot);
});

test('a user can scale a group containing a physical material',async()=>{
  const image=createCanvas(20,20);image.getContext('2d').fillRect(0,0,20,20);
  const grouped=createFabricSceneBridge(fabric,{assetURL:()=>image.toDataURL()});
  const node={id:'arrangement',type:'group',children:[
    {id:'physical',type:'material',assetID:'a',x:100,y:120,width:40,height:30},
    {id:'letter',type:'text',content:'字',x:200,y:120,width:80,height:40,fontSize:20}
  ]};
  const object=await grouped.fromNode(node);
  assert.equal(object.lockScalingX,false);
  assert.equal(object.lockScalingY,false);
  object.set({scaleX:1.5,scaleY:1.5});
  grouped.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY});
  assert.equal(node.children[0].width,60);
  assert.equal(node.children[0].height,45);
  assert.equal(node.children[0].manualVisualResize,true);
  assert.equal(node.children[0].assetID,'a');
  assert.equal(node.children[1].width,120);
  assert.equal(node.children[1].fontSize,30);
  object.set({left:object.left+15});
  grouped.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY});
  assert.equal(node.children[0].width,60,
    'moving a still-selected group must not scale its material twice');
  assert.equal(node.children[1].fontSize,30,
    'moving a still-selected group must not scale its text twice');
});

test('local group text and material keep their ratio across consecutive gestures',async()=>{
  const image=createCanvas(20,20);image.getContext('2d').fillRect(0,0,20,20);
  const grouped=createFabricSceneBridge(fabric,{assetURL:()=>image.toDataURL()});
  const node={id:'local-arrangement',type:'group',localTransform:[1,0,0,1,300,300],
    layoutBox:{width:220,height:100},children:[
      {id:'local-material',type:'material',assetID:'a',x:-60,y:0,width:60,height:40},
      {id:'local-text',type:'text',content:'文字',x:60,y:0,width:100,height:40,fontSize:24}
    ]};
  const object=await grouped.fromNode(node);
  object.set({scaleX:1.4,scaleY:1.4});
  grouped.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY});
  assert.equal(node.children[0].width,84);
  assert.ok(Math.abs(node.children[1].fontSize-33.6)<1e-6);
  object.set({left:object.left+10});
  grouped.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY});
  assert.equal(node.children[0].width,84);
  assert.ok(Math.abs(node.children[1].fontSize-33.6)<1e-6);
  object.set({scaleX:1.5,scaleY:1.5});
  grouped.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY});
  assert.ok(Math.abs(node.children[0].width-90)<1e-6);
  assert.ok(Math.abs(node.children[1].fontSize-36)<1e-6);
});

test('a group containing a locked child cannot be transformed through Fabric',async()=>{
  const node={id:'locked-group',type:'group',children:[
    {id:'locked-child',type:'shape',kind:'rectangle',x:100,y:100,
      width:40,height:30,locked:true}]};
  const object=await bridge.fromNode(node);
  assert.equal(object.selectable,false);
  assert.equal(object.evented,false);
  object.set({left:object.left+30});
  assert.throws(()=>bridge.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY,confirm:()=>true}),/锁定/);
  assert.equal(node.children[0].x,100);
});

test('Fabric material corner resizes proportionally and rotates without changing source identity',async()=>{
  const image=createCanvas(40,20);
  const node={id:'material-locked-size',type:'material',assetID:'asset-1',x:120,y:100,
    width:200,height:80,rotation:0,opacity:1};
  const object=await createFabricSceneBridge(fabric,{assetURL:()=>image.toDataURL()}).fromNode(node);
  assert.equal(object.lockScalingX,false);
  assert.equal(object.lockScalingY,false);
  assert.equal(object.controls.br.visible,true);
  assert.deepEqual(Object.keys(object.controls).sort(),['br','mb','mr']);
  const startScale=object.scaleX;
  assert.equal(object.controls.br.actionHandler({},
    {target:object,ex:220,ey:140,theta:0,scaleX:object.scaleX,scaleY:object.scaleY},230,170),true);
  assert.ok(object.scaleX>startScale);
  assert.equal(object.scaleX,object.scaleY);
  assert.ok(object.angle>3);
  bridge.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY,confirm:()=>true});
  assert.ok(node.width>200);assert.ok(node.height>80);
  assert.ok(Math.abs(node.width/200-node.height/80)<1e-6);
  assert.ok(node.rotation>3);
  assert.equal(node.manualVisualResize,true);
  assert.equal(node.assetID,'asset-1');
});

test('Fabric leaf and group vector masks match the Scene export at sampled pixels',async()=>{
  const canvasSize={width:200,height:200};
  const image=createCanvas(100,100),ctx=image.getContext('2d');
  ctx.fillStyle='#ff0000';ctx.fillRect(0,0,100,100);
  const leftHalf={outer:[[0,0],[.5,0],[.5,1],[0,1]],holes:[]};
  const layers=[
    {id:'masked-shape',type:'shape',kind:'rectangle',x:50,y:50,width:70,height:70,
      fill:'#0000ff',vectorMask:leftHalf},
    {id:'masked-material',type:'material',assetID:'red',x:100,y:100,width:100,height:100,
      materialMask:{shape:'polygon',points:[[.1,.1],[.9,.1],[.9,.9],[.1,.9]]},
      vectorMask:{outer:[[0,0],[.6,0],[.6,1],[0,1]],
        holes:[[[.2,.2],[.4,.2],[.4,.4],[.2,.4]]]}},
    {id:'masked-group',type:'group',vectorMask:leftHalf,children:[
      {id:'group-shape',type:'shape',kind:'rectangle',x:100,y:170,width:100,height:40,fill:'#00aa00'}]}
  ];
  const draft={id:'masked-draft',sceneVersion:2,canvas:canvasSize,
    paperColor:'#ffffff',paperPattern:'plain',layers};
  const display=new fabric.StaticCanvas(null,{...canvasSize,backgroundColor:'#ffffff'});
  const projection=createFabricSceneBridge(fabric,{assetURL:()=>image.toDataURL(),canvasSize});
  try{
    for(const node of layers)display.add(await projection.fromNode(node));
    display.renderAll();
    const reference=(await renderSceneCanvas(draft,{waitForFonts:false,
      createCanvas:()=>createCanvas(1,1),loadMaterialImage:async()=>image,
      loadShapeImage:uri=>loadImage(Buffer.from(decodeURIComponent(uri.split(',')[1])
        .replace('<svg ','<svg width="1000" height="1000" ')))})).canvas;
    const actual=display.getContext(),expected=reference.getContext('2d');
    for(const [x,y] of [[30,50],[65,50],[60,60],[80,80],[105,100],
      [135,100],[65,130],[75,170],[125,170]]){
      const pixel=[...actual.getImageData(x,y,1,1).data];
      const target=[...expected.getImageData(x,y,1,1).data];
      assert.deepEqual(pixel,target,`mask mismatch at ${x},${y}`);
    }
  }finally{await display.dispose();}
});

test('Fabric group masks require a real page size and invalid vectors fail visibly',async()=>{
  const group={id:'g',type:'group',vectorMask:{outer:[[0,0],[1,0],[1,1],[0,1]]},
    children:[{id:'s',type:'shape',kind:'rectangle',x:100,y:100,width:50,height:50}]};
  await assert.rejects(bridge.fromNode(group),/缺少画布尺寸/);
  const invalid={id:'invalid',type:'shape',kind:'rectangle',x:100,y:100,width:50,height:50,
    vectorMask:{outer:[[0,0],[2,0],[1,1]]}};
  await assert.rejects(bridge.fromNode(invalid),/蒙版轮廓坐标无效/);
});

test('group initial selection uses transformed member frames and excludes the empty middle',async()=>{
  const {selectableFabricObjectAt}=await import('../src/fabric-hit-test.js');
  const node={id:'hit-group',type:'group',children:[
    {id:'hit-left',type:'shape',kind:'rectangle',x:50,y:60,width:20,height:20,fill:'#123456'},
    {id:'hit-right',type:'shape',kind:'rectangle',x:250,y:60,width:20,height:20,fill:'#123456'}]};
  const group=await bridge.fromNode(node);
  group.set({angle:35});group.setCoords();
  const canvas=new fabric.Canvas(null,{width:400,height:300});canvas.add(group);
  const center=group.getCenterPoint(),member=group.getObjects()[0].getCenterPoint();
  assert.equal(group.containsPoint(center),true);
  assert.equal(selectableFabricObjectAt(canvas,group,center,center),false);
  assert.equal(selectableFabricObjectAt(canvas,group,member,member),true);
  await canvas.dispose();
});

test('nested rotated spatial group masks use the stable local frame rather than page or child bounds',async()=>{
 const {rigidMatrix,transformPoint,spatialPath}=await import('../src/scene-spatial.js');
 const mask={outer:[[0,0],[.75,0],[.75,1],[0,1]],holes:[[[.3,.3],[.5,.3],[.5,.5],[.3,.5]]]};
 const inner={id:'inner',type:'group',localTransform:rigidMatrix(40,30,-25),layoutBox:{width:160,height:120},vectorMask:mask,children:[
  {id:'rectangle',type:'shape',kind:'rectangle',x:25,y:5,width:220,height:180,fill:'#336699',stroke:null,lineWidth:0}]};
 const outer={id:'outer',type:'group',localTransform:rigidMatrix(200,200,40),layoutBox:{width:300,height:280},children:[inner]};
 const page={sceneVersion:2,canvas:{width:450,height:450},paperColor:'#ffffff',paperPattern:'plain',layers:[outer]};
 const display=new fabric.StaticCanvas(null,{width:450,height:450,backgroundColor:'#ffffff'}),projection=createFabricSceneBridge(fabric,{canvasSize:page.canvas});
 try{
  display.add(await projection.fromNode(outer));display.renderAll();
  const expected=(await renderSceneCanvas(page,{createCanvas,waitForFonts:false,loadShapeImage:uri=>loadImage(Buffer.from(decodeURIComponent(uri.split(',')[1]).replace('<svg ','<svg width="1000" height="1000" ')))})).canvas;
  const matrix=spatialPath(page.layers,'inner').world;
  for(const [x,y,painted] of [[-60,0,true],[10,25,true],[65,0,false],[-16,-12,false],[0,-75,false]]){
   const p=transformPoint(matrix,x,y),px=Math.round(p.x),py=Math.round(p.y);
   const actual=[...display.getContext().getImageData(px,py,1,1).data],target=[...expected.getContext('2d').getImageData(px,py,1,1).data];
   assert.deepEqual(target,painted?[51,102,153,255]:[255,255,255,255]);assert.deepEqual(actual,target,`local mask at ${x},${y}`);
  }
  delete inner.layoutBox;await assert.rejects(projection.fromNode(outer),/layoutBox/);
 }finally{await display.dispose();}
});

test('Fabric focuses a fixed, readable keyboard target without scaling the page text',async()=>{
  const canvas=new fabric.Canvas(null,{width:400,height:400});
  try{
    const object=await bridge.fromNode({id:'focus',type:'text',content:'输入',x:140,y:90,
      width:120,height:80,fontSize:12,style:'serif',color:'#30463d'});
    canvas.add(object);canvas.setActiveObject(object);
    const size=object.fontSize;
    object.enterEditing();
    const input=object.hiddenTextarea;
    assert.equal(input.ownerDocument.activeElement,input);
    assert.equal(input.style.position,'fixed');
    assert.ok(parseFloat(input.style.fontSize)>=16);
    assert.equal(parseFloat(input.style.paddingTop),0);
    assert.equal(object.fontSize,size);
    object.exitEditing();
  }finally{await canvas.dispose();}
});

test('masked text moves as a graphic and returns to editable type without losing its font',async()=>{
  const node={id:'fragment',type:'text',content:'拾页',x:210,y:105,width:180,height:95,
    fontSize:40,style:'serif',color:'#30463d',alignment:'center',rotation:0,
    vectorMask:{outer:[[0,0],[.7,0],[.7,1],[0,1]],holes:[]}};
  const object=await bridge.fromNode(node);
  assert.equal(object.sceneTextGraphic,true);
  assert.equal(object.enterEditing,undefined);
  assert.ok(object.clipPath&&object.selectable);
  object.set({left:250,top:175});
  bridge.applyObject(testPage(node),object,{policy:USER_SCENE_POLICY});
  assert.ok(Math.abs(node.x-250)<1e-6&&Math.abs(node.y-175)<1e-6);
  delete node.vectorMask;
  const restored=await bridge.fromNode(node);
  assert.equal(restored.editable,true);
  assert.equal(restored.text,'拾页');
  assert.equal(restored.fontSize,40);
});
