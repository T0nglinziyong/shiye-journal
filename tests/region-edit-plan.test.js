import test from 'node:test';
import assert from 'node:assert/strict';
import {planRegionMerge,planRegionSplit,regionMergeWarning} from '../src/region-edit-plan.js';

const frame={segmentationFrameWidth:20,segmentationFrameHeight:20,segmentationMethod:'sam2-small'};
const region=(x,y,w,h)=>({...frame,x:x/20,y:y/20,w:w/20,h:h/20,pixels:w*h,
  mask:{width:w,height:h,alpha:new Uint8Array(w*h).fill(255)}});

test('merge previews the carrier and split restores the original masks without modifying current candidates',()=>{
  const original=[region(2,2,2,2),region(6,2,2,2),region(14,2,2,2)];
  const merged=planRegionMerge(original,[0,1],[region(2,2,6,2)],{width:20,height:20});
  assert.equal(original.length,3);
  assert.equal(merged.regions.length,2);
  assert.deepEqual(merged.highlight,[1]);
  const split=planRegionSplit(merged.regions,1);
  assert.equal(split.regions.length,3);
  assert.deepEqual(split.highlight,[1,2]);
  assert.equal(split.regions[0],original[2]);
  assert.equal(planRegionSplit(original,0),null);
});

test('a mask union across empty paper needs no carrier-size warning',()=>{
  const first=region(1,1,2,2),second=region(16,1,2,2);
  assert.equal(regionMergeWarning([first,second],[0,1]),false);
  assert.equal(regionMergeWarning([first,second],[0]),false);
});

test('a tiny child does not block splitting the other valid collage sources',()=>{
  const parent=region(0,0,20,20);
  parent.splitSources=[region(2,2,4,4),region(12,12,4,4),region(19,19,1,1)];
  const draft=planRegionSplit([parent],0);
  assert.equal(draft?.kind,'split');
  assert.equal(draft.regions.length,2);
  assert.deepEqual(draft.regions.map(item=>item.pixels),[16,16]);
});

test('a disproportionately large detected material carrier still needs review',()=>{
  const first=region(3,3,2,2),second=region(14,3,2,2);
  assert.equal(regionMergeWarning([first,second],[0,1],[region(2,2,16,16)]),true);
});

test('suggested FastSAM splits stay inside one parent until confirmed',()=>{
  const parent=region(0,0,12,12),other=region(14,4,4,4);
  parent.deferSplitSources=true;
  parent.splitSources=[region(0,0,6,12),region(6,0,7,12)];
  const original=[parent,other],before=structuredClone(original);
  const draft=planRegionSplit(original,0);
  assert.deepEqual(original,before);
  assert.equal(draft.regions[0],other);
  assert.deepEqual(draft.highlight,[1,2]);
  assert.equal(draft.regions[2].mask.width,6);
  assert.equal(planRegionSplit(draft.regions,1),null);
  assert.match(draft.message,/预览 2 件/);
});
