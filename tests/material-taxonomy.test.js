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

test('reorganization can replace manually edited parent and subtype',()=>{
 const prior=userMaterialClassification(initialMaterialClassification({kind:'sticker'}),
  {kindDetail:'sticker.decorate'},{confirm:true});
 const result=applyAIClassification(prior,{modelVersion:'test',kind:'paper',
  kindDetail:'paper.basic',role:'background'});
 assert.equal(result.kind,'paper');assert.equal(result.kindDetail,'paper.basic');
});

test('V3 AI keeps unspecified subtype empty and completes the organization',()=>{
 const prior=initialMaterialClassification();
 const typed=applyAIClassification(prior,{modelVersion:'test',kind:'tape',
  kindDetail:null,role:'accent'});
 assert.equal(typed.kind,'tape');assert.equal(typed.kindDetail,null);
 assert.equal(typed.reviewStatus,'ready');
 const established=applyAIClassification(typed,{modelVersion:'test',
  kind:'tape',kindDetail:'tape.washi'});
 const reclassified=applyAIClassification(established,{modelVersion:'test',
  kind:'sticker',kindDetail:null});
 assert.equal(reclassified.kind,'sticker');assert.equal(reclassified.kindDetail,null);
});
test('reorganization clears an earlier manual review request',()=>{
 const prior={...initialMaterialClassification(),reviewStatus:'pendingReview',reviewStatusSource:'user'};
 const result=applyAIClassification(prior,{modelVersion:'test',kind:'sticker',kindDetail:null,role:'accent'});
 assert.equal(result.reviewStatus,'ready');
 assert.equal(result.reviewStatusSource,'ai');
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
