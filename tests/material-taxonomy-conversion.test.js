import test from 'node:test';
import assert from 'node:assert/strict';
import {convertMaterialTaxonomyV2} from '../src/material-taxonomy-conversion.js';
import {initialMaterialClassification,validateMaterialClassification} from '../src/material-classification.js';
import {materialKinds,materialKindDetails} from '../src/material-taxonomy.js';
import {taxonomyMigrationSQL} from '../scripts/cloudbase-migrate-material-taxonomy.mjs';

test('the same type dictionary drives selectors, detail choices and statistics labels',()=>{
 const names=new Map(materialKinds);
 assert.equal(names.get('stamp'),'邮票');assert.equal(names.get('seal'),'印章');
 assert.equal(names.get('frame'),'边框');assert.equal(names.get('text'),'文字');
 assert.equal(names.get('ornament'),'装饰');assert.equal(names.get('pattern'),'纹理');
 assert.equal(names.has('background'),false);
 assert.ok(materialKindDetails.some(([id,,parent])=>id==='seal.postmark'&&parent==='seal'));
 assert.ok(materialKindDetails.every(([id])=>!id.startsWith('background.')&&!id.startsWith('stamp.seal')));
});

test('postmarks and seals move to their own type without changing other metadata',()=>{
 for(const [oldDetail,newDetail] of [['stamp.postmark','seal.postmark'],
   ['stamp.seal','seal.seal'],['stamp.imprint','seal.imprint']]){
  const old={...initialMaterialClassification({kind:'stamp'}),id:'a',kindDetail:oldDetail,
    title:'旧素材',tags:['保留'],categoryEvidence:{kind:{source:'user'},kindDetail:{source:'user'}}};
  const next=convertMaterialTaxonomyV2(old);
  assert.equal(next.kind,'seal');assert.equal(next.kindDetail,newDetail);
  assert.deepEqual(next.tags,['保留']);assert.equal(next.categoryEvidence.kind.source,'user');
  validateMaterialClassification(next);
  assert.equal(convertMaterialTaxonomyV2(next),null);
 }
});

test('page templates become paper while postal stamps stay postal stamps',()=>{
 const old={...initialMaterialClassification({kind:'paper'}),kind:'background',kindDetail:'background.spread'};
 const next=convertMaterialTaxonomyV2(old);
 assert.equal(next.kind,'paper');assert.equal(next.kindDetail,null);
 assert.equal(next.categoryEvidence.kind.originalId,'background');
 assert.equal(next.categoryEvidence.kindDetail.originalId,'background.spread');
 validateMaterialClassification(next);
 assert.equal(convertMaterialTaxonomyV2({...old,kind:'stamp',kindDetail:'stamp.postage'}),null);
});

test('unsubtyped named seals are moved, ambiguous stamps remain reviewable as postage',()=>{
 const old={...initialMaterialClassification({kind:'stamp'}),title:'复古印章',kindDetail:null};
 assert.equal(convertMaterialTaxonomyV2(old).kind,'seal');
 assert.equal(convertMaterialTaxonomyV2({...old,title:'复古图案'}),null);
});

test('cloud migration backs up each source and publishes account revision changes atomically',()=>{
 const original={id:'a',kind:'background',kindDetail:'background.page'};
 const converted={id:'a',kind:'paper',kindDetail:null};
 const sql=taxonomyMigrationSQL('account',4,[{store:'assets',id:'a',original,converted}]);
 assert.match(sql,/shiye_material_taxonomy_v2_backup/);
 assert.match(sql,/shiye_revisions SET revision=revision\+1/);
 assert.match(sql,/INSERT INTO public\.shiye_changes/);
 assert.match(sql,/old_record IS DISTINCT FROM op->'original'/);
 assert.throws(()=>taxonomyMigrationSQL('account',4,[{store:'assets',id:'b',original,converted}]));
});
