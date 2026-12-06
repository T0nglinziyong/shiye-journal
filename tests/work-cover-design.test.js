import test from 'node:test';
import assert from 'node:assert/strict';
import {WORK_COVER_COLLECTIONS,WORK_COVER_PRESETS,patternImage,validCoverDesign,workCoverDesign} from '../src/work-cover-design.js';

test('preset covers use licensed local pattern data and require known IDs',()=>{
  assert.ok(WORK_COVER_PRESETS.length>=8);
  assert.equal(new Set(WORK_COVER_PRESETS.map(row=>row.id)).size,WORK_COVER_PRESETS.length);
  assert.equal(new Set(WORK_COVER_COLLECTIONS.map(row=>row.id)).size,WORK_COVER_COLLECTIONS.length);
  assert.ok(WORK_COVER_COLLECTIONS.length>=5);
  for(const collection of WORK_COVER_COLLECTIONS){
    assert.ok(WORK_COVER_PRESETS.filter(row=>row.collection===collection.id).length>=4,
      `${collection.name} should have multiple covers`);
  }
  assert.ok(WORK_COVER_PRESETS.some(row=>row.showTitle===false),
    'ordinary covers need not print the notebook name');
  for(const preset of WORK_COVER_PRESETS){
    assert.equal(validCoverDesign({kind:'preset',id:preset.id}),true);
    if(preset.pattern){
      const image=patternImage(preset.pattern,preset.accent);
      assert.match(decodeURIComponent(image),/<svg[^>]+>/);
      assert.match(decodeURIComponent(image),/<path /);
    }
  }
  assert.equal(validCoverDesign({kind:'preset',id:'missing'}),false);
  assert.equal(validCoverDesign(null),false);
  assert.equal(validCoverDesign({kind:'image',blobId:''}),false);
  assert.equal(validCoverDesign({kind:'image',blobId:'saved-image'}),true);
});

test('legacy works and draft notebooks resolve the same independent cover everywhere',()=>{
  const legacy={id:'old-work',title:'旧手帐'},draft={id:'draft-book',isDraftNotebook:true};
  const oldCover=workCoverDesign(legacy);
  assert.equal(oldCover.kind,'preset');
  assert.deepEqual(oldCover,{kind:'preset',id:'cocoa-herringbone'},
    'adding collections must not change the legacy default design');
  assert.deepEqual(workCoverDesign(structuredClone(legacy)),oldCover);
  assert.equal(workCoverDesign(draft).kind,'preset');
  assert.deepEqual(workCoverDesign({...legacy,coverDesign:{kind:'image',blobId:'mine'}}),
    {kind:'image',blobId:'mine'});
});
