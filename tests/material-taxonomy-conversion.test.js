import test from 'node:test';
import assert from 'node:assert/strict';
import {convertMaterialTaxonomyV2} from '../src/material-taxonomy-conversion.js';
import {initialMaterialClassification,validateMaterialClassification} from '../src/material-classification.js';
import {plan,parseSafe} from '../scripts/material-taxonomy-v3/migrate-v3.mjs';
import {buildSql} from '../scripts/material-taxonomy-v3/db-plan.mjs';
import {readFileSync} from 'node:fs';

const v2=(kind,kindDetail)=>({...initialMaterialClassification({kind:'other'}),id:'asset',
  classificationVersion:2,kind,kindDetail});

test('V2 records map only class fields and preserve user evidence',()=>{
 const original={...v2('stamp','stamp.postage'),tags:['保留'],categoryEvidence:{kind:{source:'user'}}};
 const converted=convertMaterialTaxonomyV2(original);
 assert.equal(converted.kind,'postal');assert.equal(converted.kindDetail,'postal.postage');
 assert.equal(converted.classificationVersion,3);
 assert.deepEqual(converted.tags,['保留']);
 assert.equal(converted.categoryEvidence.kind.source,'user');
 assert.equal(converted.categoryEvidence.kind.originalId,'stamp');
 validateMaterialClassification(converted);
});

test('ambiguous V2 detail remains empty and cannot be assigned by shape',()=>{
 const converted=convertMaterialTaxonomyV2(v2('tape','tape.transparent'));
 assert.equal(converted.kind,'tape');assert.equal(converted.kindDetail,null);
 assert.equal(converted.categoryEvidence.kindDetail.originalId,'tape.transparent');
 assert.throws(()=>convertMaterialTaxonomyV2(v2('tape','sticker.decorate')));
 assert.throws(()=>convertMaterialTaxonomyV2({...v2('tape','tape.washi'),classificationVersion:1}));
});

test('offline migration scans all relevant rows and SQL plans guarded batches',()=>{
 const rows=parseSafe(readFileSync(new URL('../scripts/material-taxonomy-v3/sample-v2.json',import.meta.url),'utf8'));
 const output=plan(rows);
 assert.equal(output.report.changed,61);assert.equal(output.report.needsReview,29);
 assert.equal(output.report.blocked,0);
 const sql=buildSql(rows,'test-run');
 assert.equal(sql.batches.length,2);
 assert.match(sql.batches[0].apply,/record conflict/);
 assert.match(sql.batches[0].rollback,/missing backup/);
});
