import test from 'node:test';
import assert from 'node:assert/strict';
import * as fabric from 'fabric/node';
import {configureFabricEditorFrame,syncEditorFrame} from '../src/fabric-editor-frame.js';

test('editor frame exposes right and bottom resize grips plus bottom-right transform',()=>{
  const object=new fabric.Rect({width:100,height:80});
  configureFabricEditorFrame(fabric,object);
  assert.deepEqual(Object.keys(object.controls).sort(),['br','mb','mr']);
  assert.equal(object.controls.br.actionName,'rotate');
  assert.equal(object.borderColor,'#087df5');
});

test('text grips resize its frame and the corner uniformly scales the font',()=>{
  const object=new fabric.Textbox('文字',{width:120,fontSize:24,left:100,top:50,
    originX:'center',originY:'top'});
  object.sceneTextNode={type:'text'};
  object.sceneTextFrameHeight=80;
  object.set({height:80});
  configureFabricEditorFrame(fabric,object);
  const bottom=object.controls.mb.actionHandler(null,{target:object},100,150);
  assert.equal(bottom,true);
  assert.equal(object.sceneTextFrameHeight,100);
  assert.equal(object.top,50);
  assert.equal(object.fontSize,24);
  const center=object.getCenterPoint();
  const start={x:center.x+60,y:center.y+50};
  const turned=object.controls.br.actionHandler(null,{target:object,
    ex:start.x,ey:start.y,theta:0,scaleX:1,scaleY:1},
    center.x+75,center.y+55);
  assert.equal(turned,true);
  assert.ok(object.scaleX>1);
  assert.equal(object.scaleX,object.scaleY);
  assert.equal(object.sceneTextFontScale,true);
  assert.equal(object.fontSize,24);
});

test('right text grip reflows lines during each pointer move and keeps the left edge fixed',()=>{
  const object=new fabric.Textbox('这是需要在拖动时实时换行的文字',{
    width:240,fontSize:24,left:200,top:50,originX:'center',originY:'top',splitByGrapheme:true});
  object.sceneTextNode={type:'text'};
  object.sceneTextFrameHeight=80;object.sceneTextMinimumHeight=80;
  object.set({height:80});configureFabricEditorFrame(fabric,object);
  const before=object._textLines.length,left=object.left-object.width/2;
  const changed=object.controls.mr.actionHandler(null,{target:object},left+110,90);
  assert.equal(changed,true);
  assert.ok(object._textLines.length>before,'the visual Textbox must wrap before pointer release');
  assert.ok(Math.abs(object.left-object.width/2-left)<.01);
  assert.equal(object.sceneTextFrameHeight,Math.max(80,object.calcTextHeight()));
});

test('CSS zoom keeps the selection grips legible without changing scene dimensions',()=>{
  const object=new fabric.Rect({width:360,height:300});
  configureFabricEditorFrame(fabric,object);
  for(const scale of [.2,.5,1,2]){
    syncEditorFrame(object,scale);
    assert.equal(object.sceneFrameUnit*scale,1);
    assert.equal(object.controls.br.sizeX*scale,24);
    assert.ok(object.controls.mr.touchSizeX*scale>=30);
    assert.ok(object.controls.mb.length>=20);
    assert.equal(object.width,360);
    assert.equal(object.height,300);
  }
});
