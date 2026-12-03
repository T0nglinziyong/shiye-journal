import test from 'node:test';
import assert from 'node:assert/strict';
import * as fabric from 'fabric/node';
import {configureFabricEditorFrame} from '../src/fabric-editor-frame.js';

test('editor frame exposes top and right resize grips plus bottom-right transform',()=>{
  const object=new fabric.Rect({width:100,height:80});
  configureFabricEditorFrame(fabric,object);
  assert.deepEqual(Object.keys(object.controls).sort(),['br','mr','mt']);
  assert.equal(object.controls.br.actionName,'rotate');
  assert.equal(object.borderColor,'#168bd2');
});
