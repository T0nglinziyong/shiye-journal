import test from 'node:test';
import assert from 'node:assert/strict';
import {guide,materialKinds,materialKindDetails,materialRoles,contentCategories,layoutFits,layoutFitGroups,
  tagGroups,MATERIAL_TAXONOMY_VERSION} from '../src/material-taxonomy.js';
import {initialMaterialClassification,userMaterialClassification,applyAIClassification,materialReviewStatus,
  validateMaterialClassification} from '../src/material-classification.js';
import {migrateMaterialV1} from '../src/data-migrations/material-v1-to-v2.js';

test('V3 catalogue is the only source for 13 kinds and 98 details',()=>{
 assert.equal(MATERIAL_TAXONOMY_VERSION,3);
 assert.equal(guide.length,13);
 assert.equal(materialKindDetails.length,98);
 assert.deepEqual(materialKinds.map(([id])=>id),guide.map(row=>row.id));
 for(const [kind,name,details] of materialKinds){
  assert.equal([...name].length,2);
  assert.deepEqual(materialKindDetails.filter(([, ,parent])=>parent===kind).map(([id])=>id),
   guide.find(row=>row.id===kind).details.map(row=>row.id));
  assert.equal(Array.isArray(details),false);
 }
 assert.equal(materialKinds.at(-1)[0],'other');
 assert.equal(materialKindDetails.some(([id])=>id.startsWith('other.')),false);
 for(const rows of [materialKinds,materialKindDetails,materialRoles,contentCategories,layoutFits,tagGroups])
  assert.equal(new Set(rows.map(([id])=>id)).size,rows.length);
 assert.equal(layoutFitGroups.length,9);
});

test('new records and parent changes keep subtype empty until evidence exists',()=>{
 const blank=initialMaterialClassification();
 assert.equal(blank.kind,'other');assert.equal(blank.kindDetail,null);
 const typed=userMaterialClassification({...blank,kind:'postal'}, {kind:'sticker'});
 assert.equal(typed.kindDetail,null);
 assert.throws(()=>validateMaterialClassification({...typed,kindDetail:'postal.postage'}));
});

test('manual parent and subtype survive model suggestions',()=>{
 const prior=userMaterialClassification(initialMaterialClassification({kind:'sticker'}),
  {kindDetail:'sticker.decorate'},{confirm:true});
 const result=applyAIClassification(prior,{modelVersion:'test',kind:{id:'paper',confidence:.99},
  kindDetail:{id:'paper.basic',confidence:.95},role:{id:'background',confidence:.9}});
 assert.equal(result.kind,'sticker');assert.equal(result.kindDetail,'sticker.decorate');
});

test('V3 AI keeps uncertain subtype empty and completes the organization',()=>{
 const prior=initialMaterialClassification();
 const confident=applyAIClassification(prior,{modelVersion:'test',kind:{id:'tape',confidence:.9},
  kindDetail:null,role:{id:'accent',confidence:.8}},{minConfidence:.6});
 assert.equal(confident.kind,'tape');assert.equal(confident.kindDetail,null);
 assert.equal(confident.reviewStatus,'ready');
 const uncertain=applyAIClassification(prior,{modelVersion:'test',kind:{id:'tape',confidence:.45},
  kindDetail:null,role:{id:'accent',confidence:.8}},{minConfidence:.6});
 assert.equal(uncertain.kind,'other');assert.equal(uncertain.reviewStatus,'ready');
 const established=applyAIClassification(confident,{modelVersion:'test',
  kind:{id:'tape',confidence:.95},kindDetail:{id:'tape.washi',confidence:.9}},
  {minConfidence:.6});
 const uncertainRetry=applyAIClassification(established,{modelVersion:'test',
  kind:{id:'sticker',confidence:.3},kindDetail:null},{minConfidence:.6});
 assert.equal(uncertainRetry.kind,'tape');assert.equal(uncertainRetry.kindDetail,'tape.washi');
});
test('previously organized materials are displayed as complete unless a user requested review',()=>{
 assert.equal(materialReviewStatus({autoOrganized:true,reviewStatus:'pendingReview',reviewStatusSource:'import'}),'ready');
 assert.equal(materialReviewStatus({autoOrganized:true,reviewStatus:'pendingReview',reviewStatusSource:'user'}),'pendingReview');
 assert.equal(materialReviewStatus({autoOrganized:true,reviewStatus:'pendingReview',reclassificationPendingAt:'now'}),'pendingReview');
});

test('legacy explicit conversion writes V3 and preserves user tags',()=>{
 const converted=migrateMaterialV1({id:'a',title:'小纸片',kind:'sticker',role:'annotation',
  texture:'贴纸纸',tags:['用户标签'],contentTags:['猫'],semanticColorNames:['蓝色']});
 assert.equal(converted.classificationVersion,3);assert.equal(converted.kindDetail,null);
 assert.equal(converted.role,'marker');assert.deepEqual(converted.tags,['用户标签']);
 assert.deepEqual(converted.materialTags,['贴纸纸']);
});
