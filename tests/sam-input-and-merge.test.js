import test from 'node:test';
import assert from 'node:assert/strict';
import {samInputSize,samInputBox} from '../src/sam-input.js';
import {mergeSamRegions} from '../src/sam-region-merge.js';
import {mergeSharedCarriers,expandSavedRegions} from '../src/sam-postprocess.js';

test('nested SAM position remains available for splitting without duplicate default cards',()=>{
  const child={mask:{width:1,height:1,alpha:Uint8Array.of(255)}};
  const parent={deferSplitSources:true,splitSources:[child]};
  assert.deepEqual(expandSavedRegions(parent),[parent]);
});

test('SAM input preserves A4 orientation and maps manual boxes',()=>{
  assert.deepEqual(samInputSize(4096,2897),{width:1024,height:724});
  assert.deepEqual(samInputSize(2897,4096),{width:724,height:1024});
  assert.deepEqual(samInputSize(700,990),{width:724,height:1024});
  assert.deepEqual(samInputBox([1024,1000,2048,2000],{width:4096,height:2897},
    {width:1024,height:724}),[256,249,512,500]);
});

test('disconnected materials cannot be merged without a model-proposed common backing',()=>{
  const frame={segmentationFrameWidth:8,segmentationFrameHeight:4,segmentationMethod:'sam2-small'};
  const regions=[
    {...frame,x:0,y:0,w:3/8,h:3/4,mask:{width:3,height:3,alpha:Uint8Array.from([255,255,255,255,0,255,255,255,255])}},
    {...frame,x:5/8,y:0,w:3/8,h:3/4,mask:{width:3,height:3,alpha:Uint8Array.from([255,255,255,255,255,255,255,255,255])}}
  ];
  assert.throws(()=>mergeSamRegions(regions,[0,1]),/没有检测到.*共同底纸/);
});

test('calibration-board masks reaching the page edge cannot fill a manual merge',()=>{
  const frame={segmentationFrameWidth:10,segmentationFrameHeight:6,segmentationMethod:'fastsam-s'};
  const child=x=>({...frame,x:x/10,y:2/6,w:.2,h:2/6,
    mask:{width:2,height:2,alpha:new Uint8Array(4).fill(255)}});
  const regions=[child(1),child(6)];
  const board={...frame,x:0,y:0,w:1,h:1,
    mask:{width:10,height:6,alpha:new Uint8Array(60).fill(255)}};
  assert.throws(()=>mergeSamRegions(regions,[0,1],[board]),/没有检测到.*共同底纸/);
});

test('touching model masks may be joined without inventing pixels',()=>{
  const frame={segmentationFrameWidth:8,segmentationFrameHeight:4,segmentationMethod:'fastsam-s'};
  const first={...frame,x:1/8,y:1/4,w:2/8,h:2/4,
    mask:{width:2,height:2,alpha:Uint8Array.from([255,255,255,0])}};
  const second={...frame,x:2/8,y:1/4,w:2/8,h:2/4,
    mask:{width:2,height:2,alpha:Uint8Array.from([255,255,0,255])}};
  const merged=mergeSamRegions([first,second],[0,1]);
  assert.equal(merged.mergeBasis,'mask-union');
  assert.equal(merged.pixels,5);
  assert.equal(merged.mask.alpha[1*merged.mask.width+1],0);
});

test('detected carrier absorbs all child print regions and keeps the card outline',()=>{
  const frame={segmentationFrameWidth:10,segmentationFrameHeight:6,segmentationMethod:'sam2-small'};
  const child=(x,y)=>({...frame,x:x/10,y:y/6,w:.1,h:1/6,
    mask:{width:1,height:1,alpha:Uint8Array.of(255)}});
  const regions=[child(2,2),child(5,2),child(7,3),child(0,0)];
  const background={...frame,x:.1,y:1/6,w:.8,h:4/6,
    mask:{width:8,height:4,alpha:Uint8Array.from(Array(32).fill(255))}};
  const merged=mergeSamRegions(regions,[0,1],[background]);
  assert.equal(merged.mergeBasis,'sam-background');
  assert.deepEqual(merged.absorbedIndices,[0,1,2]);
  assert.equal(merged.mask.width,8);
  assert.equal(merged.mask.height,4);
  assert.equal(merged.pixels,32);
});

test('manual merge chooses the smallest mask with real pixel coverage, not the smallest box',()=>{
  const frame={segmentationFrameWidth:20,segmentationFrameHeight:20,segmentationMethod:'fastsam-s'};
  const region=(x)=>({...frame,x:x/20,y:5/20,w:2/20,h:2/20,
    mask:{width:2,height:2,alpha:new Uint8Array(4).fill(255)}});
  const regions=[region(5),region(10)];
  const large={...frame,x:2/20,y:2/20,w:16/20,h:12/20,pixels:192,
    mask:{width:16,height:12,alpha:new Uint8Array(192).fill(255)}};
  const small={...frame,x:4/20,y:4/20,w:9/20,h:4/20,pixels:36,
    mask:{width:9,height:4,alpha:new Uint8Array(36).fill(255)}};
  const impostor={...small,pixels:28,mask:{width:9,height:4,alpha:Uint8Array.from(
    Array.from({length:36},(_,i)=>i%9>=5&&i%9<=6?0:255))}};
  const merged=mergeSamRegions(regions,[0,1],[large,impostor,small]);
  assert.equal(merged.mergeBasis,'sam-background');
  assert.equal(merged.mask.width,9);
  assert.equal(merged.mask.height,4);
  assert.equal(merged.pixels,36);
});

test('automatic carrier grouping uses child structure rather than paper brightness',()=>{
  const frame={segmentationFrameWidth:100,segmentationFrameHeight:100,segmentationMethod:'sam2-small'};
  const child=(x,y,size=5)=>({...frame,x:x/100,y:y/100,w:size/100,h:size/100,
    mask:{width:size,height:size,alpha:new Uint8Array(size*size).fill(255)}});
  const background=(x)=>({...frame,x:x/100,y:.1,w:.25,h:.25,
    mask:{width:25,height:25,alpha:new Uint8Array(625).fill(255)}});
  const raw=[child(12,13),child(23,15),child(52,13),child(63,15)];
  assert.deepEqual(mergeSharedCarriers(raw,[background(10),background(50)]),raw,
    'FastSAM-only backing cannot merge otherwise valid small pieces');
  const joined=mergeSharedCarriers(raw,[
    {...background(10),carrierModel:'sam2-auto'},
    {...background(50),carrierModel:'sam2-auto'}]);
  assert.equal(joined.length,2);
  assert.ok(joined.every(region=>region.manuallyMerged));
  const distinct=[child(12,13,12),child(24,13,10)];
  assert.equal(mergeSharedCarriers(distinct,[{...background(10),carrierModel:'sam2-auto'}]).length,1,
    'SAM2-confirmed carrier can preserve large children as split sources');
});

test('SAM2 carrier groups dense collage pieces while an untrusted carrier does not',()=>{
  const frame={segmentationFrameWidth:100,segmentationFrameHeight:100,segmentationMethod:'fastsam-sam2-small'};
  const child=(x,y)=>({...frame,x:x/100,y:y/100,w:.22,h:.22,pixels:484,
    mask:{width:22,height:22,alpha:new Uint8Array(484).fill(255)}});
  const raw=[child(20,20),child(45,20),child(20,45),child(45,45)];
  const carrier={...frame,x:.1,y:.1,w:.7,h:.7,pixels:4900,
    mask:{width:70,height:70,alpha:new Uint8Array(4900).fill(255)}};
  assert.equal(mergeSharedCarriers(raw,[carrier]).length,4);
  const merged=mergeSharedCarriers(raw,[{...carrier,carrierModel:'sam2-auto'}]);
  assert.equal(merged.length,1);
  assert.equal(merged[0].mergeBasis,'sam-background');
  assert.equal(merged[0].pixels,4900);
});

test('largest SAM2 carrier appears first and retains nested split levels',()=>{
  const frame={segmentationFrameWidth:100,segmentationFrameHeight:100,
    segmentationMethod:'fastsam-sam2-small'};
  const region=(x,y,size)=>({...frame,x:x/100,y:y/100,w:size/100,h:size/100,
    pixels:size*size,mask:{width:size,height:size,
      alpha:new Uint8Array(size*size).fill(255)}});
  const inner={...region(12,12,20),splitSources:[region(13,13,5),region(19,19,5)]};
  const raw=[inner,region(44,12,20),region(90,90,5)];
  const carrier={...region(10,10,60),carrierModel:'sam2-auto'};
  const grouped=mergeSharedCarriers(raw,[carrier]);
  assert.equal(grouped.length,2);
  assert.equal(grouped[0].pixels,3600);
  assert.equal(grouped[0].splitSources.length,2);
  assert.equal(grouped[0].splitSources[0].splitSources.length,2);
  assert.equal(grouped[1],raw[2]);
});
