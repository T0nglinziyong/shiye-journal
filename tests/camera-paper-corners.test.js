import assert from 'node:assert/strict';
import test from 'node:test';
import {selectCapturedPaperCorners,validCameraCorners,trackCameraCorners} from '../src/camera-paper-corners.js';

const camera=[{x:.1,y:.1},{x:.9,y:.1},{x:.9,y:.9},{x:.1,y:.9}];

test('post-capture refinement is used only when it agrees with the camera frame',()=>{
  const close=camera.map(point=>({x:point.x+.01,y:point.y+.01}));
  const shifted=camera.map(point=>({x:point.x+.08,y:point.y}));
  const smaller=[{x:.25,y:.25},{x:.75,y:.25},{x:.75,y:.75},{x:.25,y:.75}];
  assert.equal(selectCapturedPaperCorners(camera,close),close);
  assert.equal(selectCapturedPaperCorners(camera,shifted),camera);
  assert.equal(selectCapturedPaperCorners(camera,smaller),camera);
  assert.equal(selectCapturedPaperCorners(null,close),close);
  assert.equal(selectCapturedPaperCorners(camera,null),camera);
  assert.equal(validCameraCorners([{x:0,y:0}]),false);
});

test('single-frame insert or dropout cannot move the outline or trigger a capture',()=>{
  const a=trackCameraCorners(null,camera);
  const inner=camera.map(p=>({x:p.x*.5+.25,y:p.y*.5+.25}));
  for(const noise of [null,inner]){
    const held=trackCameraCorners(a,noise);
    assert.equal(held.outline,camera);
    assert.equal(held.capture,null);
    assert.deepEqual(trackCameraCorners(held,camera).capture,camera);
    const second=trackCameraCorners(held,noise);
    assert.equal(second.outline,camera);
    assert.equal(second.capture,null);
    const third=trackCameraCorners(second,noise);
    if(noise)assert.equal(third.capture,inner);
    else assert.equal(trackCameraCorners(third,null).outline,null);
  }
});

test('stable frame ignores flutter and alternating inner boxes but follows pans',()=>{
  const shift=x=>camera.map(p=>({...p,x:p.x+x}));
  let state=trackCameraCorners(null,camera);
  for(let i=0;i<20;i++){
    state=trackCameraCorners(state,shift(.07));
    assert.equal(state.capture,null);
    state=trackCameraCorners(state,shift(i%2?.002:-.002));
    assert.equal(state.outline,camera);
  }
  for(let i=1;i<=7;i++)state=trackCameraCorners(state,shift(i*.01));
  assert.ok(state.outline[0].x>.15);
});
