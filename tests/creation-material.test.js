import test from 'node:test';
import assert from 'node:assert/strict';
import {initialMaterialClassification,applyAIClassification,userMaterialClassification} from '../src/material-classification.js';
import {materialProcessingSource} from '../src/material-postprocess.js';
import {creationMaterial} from '../src/creation-material.js';
import {applyMatchingStage} from '../src/matching-stage.js';
import {draft} from '../src/domain.js';
import {validateTapeStrip} from '../src/tape-strip.js';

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
