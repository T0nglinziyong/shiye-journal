import test from 'node:test';
import assert from 'node:assert/strict';
import {transformSceneGroupChildren} from '../src/scene-group-transform.js';

test('scaling an outer group carries a nested group frame and its text together',()=>{
  const nested={type:'group',id:'nested',localTransform:[1,0,0,1,30,20],
    layoutBox:{width:60,height:30},children:[
      {type:'text',id:'label',x:10,y:0,width:20,height:10,fontSize:12,rotation:0},
      {type:'material',id:'photo',x:-10,y:0,width:20,height:10,rotation:0}
    ]};
  transformSceneGroupChildren([nested],{x:0,y:0},{x:0,y:0},0,2,2);
  assert.equal(nested.localTransform[4],60);
  assert.equal(nested.localTransform[5],40);
  assert.equal(nested.layoutBox.width,120);
  assert.equal(nested.children[0].x,20);
  assert.equal(nested.children[0].fontSize,24);
  assert.equal(nested.children[1].x,-20);
  assert.equal(nested.children[1].width,40);
});
