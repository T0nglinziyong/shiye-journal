import test from 'node:test';
import assert from 'node:assert/strict';
import {postprocessSamCandidates,selectSmartContour} from '../src/sam-postprocess.js';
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

test('manual-only suggestions keep their parent in fine mode and remain splittable after restoring it',()=>{
  const parent={...region(0,0,10,12),deferSplitSources:true,autoFine:false,
    splitSources:[region(0,0,5,12),region(5,0,5,12)],
    smartContour:{mask:region(0,0,10,12).mask,pixels:120}};
  const neighbor={...region(10,0,10,12),deferSplitSources:true,
    splitSources:[region(10,0,5,12),region(15,0,5,12)]};
  const input=[parent,neighbor],before=structuredClone(input);
  for(const smart of [true,false]){
    const fine=postprocessSamCandidates(input,{mergeSharedCarrier:false,smart});
    assert.equal(fine.length,3);
    assert.equal(fine[0].autoFine,false);
    assert.equal(fine[0].pixels,120);
    const preview=planRegionSplit(fine,0,smart);
    assert.deepEqual(preview.highlight,[2,3]);
    assert.deepEqual(preview.regions.slice(0,2),fine.slice(1));
    assert.deepEqual(preview.regions.slice(2).map(part=>part.pixels),[60,60]);
    const restored=planRegionMerge(preview.regions,preview.highlight,[],null,smart).regions;
    assert.equal(restored.at(-1).autoFine,false);
    assert.equal(planRegionSplit(restored,2,smart).regions.length,4);
    assert.equal(postprocessSamCandidates(input,{smart}).length,2);
  }
  assert.deepEqual(input,before);
});

test('fine mode and a single split share reversible contours and restore the complete source',()=>{
  const parent=region(0,0,12,12),other=region(14,4,4,4);
  const a=region(0,0,6,12),b=region(6,0,6,12);
  a.mask.alpha[9]=0;a.pixels--;
  a.smartContour={mask:region(0,0,6,12).mask,pixels:72};
  const adjusted=region(0,0,12,12).mask;
  adjusted.alpha[0]=0;
  Object.assign(parent,{deferSplitSources:true,splitSources:[a,b],smartContour:{mask:adjusted,pixels:143}});
  const input=[parent,other],copy=structuredClone(input);
  const coarse=postprocessSamCandidates(input);
  assert.equal(coarse.length,2);
  const fine=postprocessSamCandidates(input,{mergeSharedCarrier:false});
  const preview=planRegionSplit(coarse,0);
  assert.deepEqual(preview.regions,[other,fine[0],fine[1]]);
  assert.equal(fine[0].mask.alpha[0],0);
  assert.equal(fine[0].mask.alpha[9],255);
  const raw=fine.map(c=>selectSmartContour(c,false));
  assert.deepEqual(raw,postprocessSamCandidates(input,{mergeSharedCarrier:false,smart:false}));
  assert.equal(raw[0].mask.alpha[0],255);
  assert.equal(raw[0].mask.alpha[9],0);
  assert.deepEqual(planRegionMerge(raw,[0,1],[],null,false).regions,[other,selectSmartContour(parent,false)]);
  assert.deepEqual(input,copy);
});

test('a larger optimized parent cannot suppress a small valid fine region',()=>{
  const box=(x,y,w,h)=>({...region(x,y,w,h),x:x/40,y:y/40,w:w/40,h:h/40,
    segmentationFrameWidth:40,segmentationFrameHeight:40});
  const parent=box(0,0,25,28);
  parent.mask.alpha.fill(0,600);
  parent.pixels=600;
  parent.smartContour={mask:box(0,0,25,28).mask,pixels:700};
  parent.deferSplitSources=true;
  parent.splitSources=[box(0,0,1,3),box(5,5,8,8)];
  const parts=postprocessSamCandidates([parent],{mergeSharedCarrier:false});
  assert.deepEqual(parts.map(p=>p.pixels),[3,64]);
  parent.splitSources[0]=box(0,0,1,2);
  assert.equal(postprocessSamCandidates([parent],{mergeSharedCarrier:false}).length,1);
});

test('rectified paper panels are fine-only and do not override user edits',()=>{
  const a=region(0,0,10,20),b=region(10,0,10,20),ink=region(3,3,4,6);
  for(const raw of [[],[ink]]){
    raw.paperPanels=[a,b];
    assert.deepEqual(postprocessSamCandidates(raw),[...raw]);
    assert.deepEqual(postprocessSamCandidates(raw,{mergeSharedCarrier:false}),[a,b]);
    assert.deepEqual(postprocessSamCandidates([...raw],{mergeSharedCarrier:false}),[...raw]);
    assert.deepEqual(postprocessSamCandidates(raw),[...raw]);
  }
});
