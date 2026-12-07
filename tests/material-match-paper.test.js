import test from 'node:test';
import assert from 'node:assert/strict';
import {materialMatchPaperCorners} from '../src/material-match-paper.js';

test('material matching rejects a card falsely detected as the full sheet',()=>{
  const small=[{x:.15,y:.08},{x:.85,y:.08},{x:.85,y:.47},{x:.15,y:.47}];
  assert.equal(materialMatchPaperCorners(small),null);
  const paper=[{x:.12,y:.1},{x:.9,y:.08},{x:.91,y:.91},{x:.1,y:.89}];
  assert.deepEqual(materialMatchPaperCorners(paper),paper);
});
