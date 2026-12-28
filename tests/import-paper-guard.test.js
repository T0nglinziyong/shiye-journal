import test from 'node:test';
import assert from 'node:assert/strict';
import {replaceAutomaticCrop,suspectInteriorCrop,reviewSuggestedPaper} from '../src/import-paper-guard.js';

const corners=[[.2,.2],[.8,.2],[.8,.8],[.2,.8]].map(([x,y])=>({x,y}));
function sample(draw){
  const w=400,h=320,rgba=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const inside=x>=w*.2&&x<w*.8&&y>=h*.2&&y<h*.8;
    const v=draw(inside,((x>>3)+(y>>3))%2===0);
    rgba.set([v,v,v,255],(y*w+x)*4);
  }
  return suspectInteriorCrop(rgba,w,h,corners);
}
test('automatic paper crop protects a repeating sheet cut through its interior',()=>{
  assert.equal(sample((inside,mark)=>mark?54:185),true);
});
test('a quiet margin, white paper on a desk, and dark paper on light cloth keep the suggested corners',()=>{
  assert.equal(sample(()=>215),false);
  assert.equal(sample((inside,mark)=>inside?(mark?240:195):(mark?24:95)),false);
  assert.equal(sample((inside,mark)=>inside?(mark?24:95):(mark?240:195)),false);
  assert.equal(sample((inside,mark)=>inside&&mark?0:255),false);
});
test('unknown background size resets only an unconfirmed, automatic material crop',()=>{
  const s={importMode:'material',paperSize:'custom',paperCorners:structuredClone(corners),
    customImportWidth:0,customImportHeight:0},r={autoPaperCorners:corners};
  assert.equal(replaceAutomaticCrop(s,r),true);
  for(const extra of [{cameraCorners:corners},{paperCornersConfirmed:true},{manualEdits:true},
    {autoPaperCorners:null},{autoPaperCorners:undefined}]){
    assert.equal(replaceAutomaticCrop(s,{...r,...extra}),false);
  }
  for(const extra of [{importMode:'match'},{importMode:'snapshot'},{paperSize:'a4'},
    {customImportWidth:210},{customImportHeight:297},{paperCorners:null}]){
    assert.equal(replaceAutomaticCrop({...s,...extra},r),false);
  }
  s.paperCorners[0].x+=.001;
  assert.equal(replaceAutomaticCrop(s,r),false);
});
test('other tools, camera geometry and reviewed corners bypass automatic import screening',()=>{
  let reads=0;
  const bitmap={get width(){reads++;return 512;},height:200};
  for(const [mode,record] of [['snapshot',{}],['match',{}],['material',{cameraCorners:corners}],
    ['material',{paperCornersConfirmed:true}]]){
    assert.equal(reviewSuggestedPaper(bitmap,corners,mode,record),corners);
  }
  assert.equal(reviewSuggestedPaper(bitmap,null,'material',{}),null);
  assert.equal(reads,0);
  assert.equal(reviewSuggestedPaper(bitmap,corners,'material',{}),corners);
  assert.ok(reads>0);
});

test('only continuous print across the crop of a white digital page cancels the crop',()=>{
  function decision(border,through){
    const w=480,h=400,rgba=new Uint8ClampedArray(w*h*4);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const onFrame=x<15||x>=w-15||y<15||y>=h-15;
      const ink=x>=145&&x<310&&y>=95&&y<(through?338:318);
      const value=onFrame?border:ink?155:255;
      rgba.set([value,value,value,255],4*(y*w+x));
    }
    return suspectInteriorCrop(rgba,w,h,corners);
  }
  assert.equal(decision(255,true),true);
  assert.equal(decision(255,false),false);
  assert.equal(decision(199,true),false);
});
