import test from 'node:test';
import assert from 'node:assert/strict';
import {quickUsePaperCorners} from '../src/quick-use-paper.js';

test('quick use rejects a material card falsely detected as the full sheet',()=>{
  const small=[{x:.15,y:.08},{x:.85,y:.08},{x:.85,y:.47},{x:.15,y:.47}];
  assert.equal(quickUsePaperCorners(small),null);
  const paper=[{x:.12,y:.1},{x:.9,y:.08},{x:.91,y:.91},{x:.1,y:.89}];
  assert.deepEqual(quickUsePaperCorners(paper),paper);
});
