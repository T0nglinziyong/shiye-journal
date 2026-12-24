import test from 'node:test';
import assert from 'node:assert/strict';
import {fillEnclosedAlphaHoles,fillCandidateMaskHoles} from '../src/mask-hole-fill.js';
import {postprocessSamCandidates,selectSmartContour} from '../src/sam-postprocess.js';

test('fills an enclosed transparent hole without changing the outer edge',()=>{
  const width=9,height=9,alpha=new Uint8Array(width*height);
  for(let y=1;y<8;y++)for(let x=1;x<8;x++)alpha[y*width+x]=255;
  alpha[4*width+4]=0;
  alpha[4*width+3]=180;
  const candidate={pixels:47,mask:{width,height,alpha,topologyPreserved:true}};
  const result=fillCandidateMaskHoles(candidate);
  assert.equal(result.mask.alpha[4*width+4],255);
  assert.equal(result.mask.alpha[4*width+3],255);
  assert.equal(result.mask.alpha[0],0);
  assert.equal(alpha[4*width+4],0);
  assert.equal(result.pixels,49);
});

test('keeps notches and diagonal openings connected to the outside',()=>{
  const width=7,height=7,alpha=new Uint8Array(width*height);
  for(let y=1;y<6;y++)for(let x=1;x<6;x++)alpha[y*width+x]=255;
  alpha[1*width+1]=0;
  alpha[2*width+2]=0;
  alpha[3*width+3]=0;
  const filled=fillEnclosedAlphaHoles(alpha,width,height);
  assert.equal(filled,alpha);
});

test('does not add unsupported foreground when a region has no mask',()=>{
  const region={x:0,y:0,w:1,h:1};
  assert.equal(fillCandidateMaskHoles(region),region);
});

test('SAM toggles server contours without reading source pixels or changing the raw mask',async()=>{
  const width=5,height=5,alpha=new Uint8Array(width*height).fill(255);
  alpha[2*width+2]=0;
  const raw=[{x:0,y:0,w:1,h:1,mask:{width,height,alpha}}];
  const optimized=alpha.slice();optimized[12]=255;
  raw[0].smartContour={mask:{width,height,alpha:optimized},pixels:25};
  const filled=await postprocessSamCandidates(raw,{mergeSharedCarrier:true,smart:true});
  const original=await postprocessSamCandidates(raw,{mergeSharedCarrier:true,smart:false});
  assert.equal(filled[0].mask.alpha[2*width+2],255);
  assert.equal(original[0].mask.alpha[2*width+2],0);
  assert.equal(raw[0].mask.alpha[2*width+2],0);
  const restored=selectSmartContour(filled[0],false);
  assert.equal(restored.mask,raw[0].mask);
  assert.equal(selectSmartContour(restored,true).mask.alpha,optimized);
  const edited={...raw[0],manualGeometry:true};
  assert.equal(selectSmartContour(edited,true),edited);
});

test('shared-carrier merge keeps gaps absent from every model mask transparent',async()=>{
  const frame={segmentationFrameWidth:100,segmentationFrameHeight:100,
    segmentationMethod:'fastsam-sam2-small'};
  const child=(x)=>({...frame,x:x/100,y:.2,w:.05,h:.05,pixels:25,
    mask:{width:5,height:5,alpha:new Uint8Array(25).fill(255)}});
  const alpha=new Uint8Array(70*70).fill(255);
  alpha[40*70+40]=0;
  const carrier={...frame,x:.1,y:.1,w:.7,h:.7,pixels:4899,carrierModel:'sam2-auto',
    mask:{width:70,height:70,alpha}};
  const regions=await postprocessSamCandidates([child(20),child(45)],
    {mergeSharedCarrier:true,smart:true,
      backgrounds:[carrier]});
  assert.equal(regions.length,1);
  assert.equal(regions[0].mergeBasis,'sam-background');
  assert.equal(regions[0].mask.alpha[40*70+40],0);
  assert.equal(regions[0].pixels,4899);
});

test('soft closed rims fill without a server delta or a box prompt contour',()=>{
  const alpha=new Uint8Array(49);
  for(let i=1;i<=5;i++)alpha[7+i]=alpha[35+i]=alpha[i*7+1]=alpha[i*7+5]=160;
  for(const extra of [{serverContour:true,smartContour:{apertureCount:0}},{segmentationMethod:'sam2-small'}]){
    const raw={...extra,mask:{width:7,height:7,alpha}};
    const [result]=postprocessSamCandidates([raw]);
    assert.equal(result.mask.alpha[24],255);
    assert.equal(result.mask.alpha[8],160);
    assert.equal(result.mask.alpha[0],0);
    assert.equal(result.pixels,25);
    assert.equal(selectSmartContour(result,false).mask,raw.mask);
    for(const flag of [{manualGeometry:true},{apertureCount:3},{manuallyMerged:true}])
      assert.equal(selectSmartContour({...raw,...flag},true).mask,raw.mask);
    const open=alpha.slice();open[8]=0;
    assert.equal(selectSmartContour({...raw,mask:{...raw.mask,alpha:open}},true).mask.alpha[24],0);
  }
});
