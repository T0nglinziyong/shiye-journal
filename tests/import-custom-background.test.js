import test from 'node:test';
import assert from 'node:assert/strict';
import {candidateMetadata,importHasMeasuredPaper,importPaperDimensions} from '../src/import-save.js';

test('custom background without measurements preserves reviewable unknown material dimensions',()=>{
  const record={paperSize:'custom',customImportWidth:0,customImportHeight:0,
    bitmap:{width:1200,height:800},paperOrientation:'auto'};
  assert.equal(importHasMeasuredPaper(record),false);
  const [width,height]=importPaperDimensions(record);
  assert.ok(width>height);
  const material=candidateMetadata({title:'素材',width:null,height:null},record,null);
  assert.equal(material.physicalWidthMM,null);
  assert.equal(material.physicalHeightMM,null);
  assert.equal(material.dimensionSource,'unmeasured');
});

test('measured custom background preserves physical dimensions',()=>{
  const record={paperSize:'custom',customImportWidth:200,customImportHeight:100,
    bitmap:{width:1200,height:600},paperOrientation:'auto'};
  assert.equal(importHasMeasuredPaper(record),true);
  assert.deepEqual(importPaperDimensions(record),[200,100]);
});
