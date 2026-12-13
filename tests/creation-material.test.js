import test from 'node:test';
import assert from 'node:assert/strict';
import {initialMaterialClassification,applyAIClassification,userMaterialClassification} from '../src/material-classification.js';
import {materialProcessingSource} from '../src/material-postprocess.js';
import {creationMaterial} from '../src/creation-material.js';
import {applyMatchingStage} from '../src/matching-stage.js';
import {draft} from '../src/domain.js';
import {createTapeStrip,tapeBandPixels,validateTapeStrip} from '../src/tape-strip.js';

test('seal default follows category changes and respects subsequent overrides',()=>{
  const a=initialMaterialClassification({kind:'sticker'});
  const ai={kind:'seal',modelVersion:'test'};
  const seal=userMaterialClassification(a,{kind:'seal'});
  assert.equal(seal.nonConsumable,true);
  assert.equal(applyAIClassification(a,ai).nonConsumable,true);
  assert.equal(applyAIClassification({...seal,nonConsumable:false},ai).nonConsumable,false);
});
test('matching preserves the imprint and repeatable tape geometry when serialized',()=>{
  const page=draft(),seal={id:'seal',kind:'seal',blobId:'original',staticPath:'photo.png',physicalWidthMM:20,physicalHeightMM:25};
  seal.imprintProcessing={confirmed:true,blobId:'print',source:materialProcessingSource(seal),
    contentBounds:{left:.1,right:.9,top:0,bottom:1}};
  const tape={id:'tape',kind:'tape',physicalWidthMM:120,physicalHeightMM:15,
    tapeRepeatMode:'repeatablePattern',tapeRepeatPeriodMM:20};
  applyMatchingStage(page,[seal,tape],['seal','tape'],{});
  const [print,ribbon]=JSON.parse(JSON.stringify(page.layers));
  assert.equal(print.sourceBlobId,'print');
  assert.equal(print.sourceStaticPath,undefined);
  assert.equal(print.imprintPlacement.sourceBlobId,'print');
  assert.equal(ribbon.tapeStrip.textureMode,'repeat');
  validateTapeStrip(ribbon.tapeStrip,tape);
  assert.equal(creationMaterial({...seal,blobId:'new'},page,10,10).imprintPlacement,undefined);
});
test('dragging a short sample stops at its edge, while repeatable tape extends',()=>{
  const page=draft(),a={id:'sample',kind:'tape',physicalWidthMM:30,physicalHeightMM:8};
  const path=[[0,0],[page.canvas.height/2,0]];
  const sample={textureMode:'sample',limitSample:true};
  const strip=createTapeStrip(a,page,path,1,sample).tapeStrip;
  assert.ok(Math.abs(strip.pathLengthMM-30)<.01);
  validateTapeStrip(strip,a);
  assert.throws(()=>createTapeStrip(a,page,path,1,{textureMode:'sample'}),/只拍到/);
  const repeat={...a,tapeRepeatMode:'repeatablePattern',tapeRepeatPeriodMM:15};
  assert.ok(createTapeStrip(repeat,page,path,1,{...sample,textureMode:'repeat'}).tapeStrip.pathLengthMM>30);
});
test('direct placement creates the same editable strip as a drag for unprocessed tape',()=>{
  const page=draft(),asset={id:'plain',kind:'tape',physicalWidthMM:12,physicalHeightMM:45};
  const placed=creationMaterial(asset,page,300,300);
  const half=22.5*page.canvas.height/(page.physicalPageHeightMM||297);
  const pulled=createTapeStrip(asset,page,[[300-half,300],[300+half,300]]);
  assert.deepEqual(placed.tapeStrip,pulled.tapeStrip);
  assert.equal(placed.tapeStrip.textureMode,'sample');
  validateTapeStrip(placed.tapeStrip,asset);
});

test('tape preview and placement share physical widths independent of pen limits',()=>{
  const page=draft(),asset={id:'wide',kind:'tape',physicalWidthMM:35.4,physicalHeightMM:185.3};
  for(const widthMM of [.5,16,30,35.4,200]){
    const options={widthMM};
    const node=createTapeStrip(asset,page,[[10,10],[100,10]],10,options);
    assert.equal(tapeBandPixels(asset,page,options),node.tapeStrip.bandWidthScene);
    assert.equal(validateTapeStrip(node.tapeStrip,asset),widthMM);
  }
  for(const widthMM of [.49,201])assert.throws(()=>tapeBandPixels(asset,page,{widthMM}),/胶带宽度/);
});
