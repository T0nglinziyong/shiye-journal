import test from 'node:test';
import assert from 'node:assert/strict';
import {backgroundCropGeometry} from '../src/cutout-background-geometry.js';

test('background photo and aligned candidate frame share reversible brush coordinates',()=>{
  for(const angle of [0,30,90]){
    const rad=angle*Math.PI/180,
      frameWidth=Math.ceil(Math.abs(120*Math.cos(rad))+Math.abs(80*Math.sin(rad))),
      frameHeight=Math.ceil(Math.abs(80*Math.cos(rad))+Math.abs(120*Math.sin(rad))),
      geometry=backgroundCropGeometry({x:.2,y:.25,width:.4,height:.4,
        cropWidth:120,cropHeight:80,frameWidth,frameHeight,rotation:angle},
      600,400,frameWidth/2,frameHeight/2);
    assert.ok(geometry);
    for(const point of [{x:0,y:0},{x:frameWidth/4,y:frameHeight/4},
      {x:frameWidth/2,y:frameHeight/2}]){
      const mapped=geometry.toFrame(...Object.values(geometry.toBackground(point.x,point.y)));
      assert.ok(Math.abs(mapped.x-point.x)<1e-6);
      assert.ok(Math.abs(mapped.y-point.y)<1e-6);
    }
  }
});

test('background projection rejects missing photo coordinates',()=>{
  assert.equal(backgroundCropGeometry(null,600,400,100,100),null);
});
