import assert from 'node:assert/strict';
import test from 'node:test';
import {selectCapturedPaperCorners,validCameraCorners} from '../src/camera-paper-corners.js';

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
