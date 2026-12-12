import test from 'node:test';
import assert from 'node:assert/strict';
import {createCanvas} from 'canvas';
import {restoreCandidateFramePixels} from '../src/cutout-source-repair.js';

test('rotated candidate frame recovers missing pixels from the corrected photo',()=>{
  const previous=globalThis.document;
  globalThis.document={createElement:()=>createCanvas(1,1)};
  try{
    const photo=createCanvas(200,200),photoContext=photo.getContext('2d');
    photoContext.fillStyle='#f00';photoContext.fillRect(0,0,200,200);
    const frame=createCanvas(140,140),frameContext=frame.getContext('2d');
    frameContext.fillStyle='#00f';frameContext.fillRect(45,45,50,50);
    const corrected=restoreCandidateFramePixels(frame,photo,{x:.25,y:.25,width:.5,height:.5,
      cropWidth:100,cropHeight:100,frameWidth:140,frameHeight:140,rotation:45});
    const context=corrected.getContext('2d');
    assert.deepEqual([...context.getImageData(15,15,1,1).data],[255,0,0,255]);
    assert.deepEqual([...context.getImageData(70,70,1,1).data],[0,0,255,255]);
  }finally{globalThis.document=previous;}
});
