import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,existsSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {plan,convertAsset,parseSafe} from './migrate-v3.mjs';
import {buildSql} from './db-plan.mjs';
import {resolveV2,mappings} from '../../src/material-taxonomy-v3-mappings.js';
import {guide,materialKindDetails,isMaterialKindDetail} from '../../src/material-taxonomy.js';
import {sample,materialClassificationPrompt} from '../../server/cloudbase/prompt-v3.mjs';
import {guardClassification} from '../../server/cloudbase/guard-v3.mjs';
const load=p=>readFileSync(new URL('./'+p,import.meta.url),'utf8');
const data=JSON.parse(load('sample-v2.json')),old=JSON.parse(load('v2-dictionary.json'));
const base=data[0].record;
const fixture=(key)=>({...base,kind:key.split('.')[0],kindDetail:key});
test('13 unique two-character kinds and 98 unique detail keys',()=>{
 assert.equal(guide.length,13);
 assert.equal(new Set(guide.map(c=>c.name)).size,13);
 assert.equal(new Set(guide.map(c=>c.id)).size,13);
 assert.ok(guide.every(c=>/^\p{Script=Han}{2}$/u.test(c.name)));
 assert.equal(new Set(materialKindDetails.map(d=>d[0])).size,98);
 assert.equal(materialKindDetails.length,98);
});
for(const [k,,ds] of old){
 test('all details and null for '+k,()=>{
  assert.deepEqual(Object.keys(mappings[k][1]).sort(),ds.map(([id])=>id).sort());
  for(const id of [null,...ds.map(([id])=>k+'.'+id)]){
   const z=convertAsset({...base,kind:k,kindDetail:id});
   assert.ok(z.value.kindDetail===null||isMaterialKindDetail(z.value.kindDetail,z.value.kind));
   assert.equal(z.value.categoryEvidence.kind.source,'user');
   assert.equal(z.value.categoryEvidence.kindDetail.source,'user');
  }
 });
}
test('no unsupported inference',()=>{
 for(const k of ['tape.transparent','ticket.stub','seal.seal','photo.screenshot','paper.grid','note.sticky']){
  assert.equal(convertAsset(fixture(k)).value.kindDetail,null);
 }
 assert.equal(convertAsset(fixture('stamp.postage')).value.kindDetail,'postal.postage');
 assert.equal(convertAsset(fixture('card.postcard')).value.kindDetail,'postal.postcard');
 assert.equal(convertAsset(fixture('seal.imprint')).value.kind,'seal');
});
test('assets/trash conversion, journal untouched, idempotent, 61 mappings',()=>{
 const source=structuredClone(data);
 source.push({store:'trash',record:{kind:'project',id:'z',item:{kind:'stamp'}}});
 const before=structuredClone(source),a=plan(source);
 assert.equal(a.report.changed,61);assert.equal(a.report.skip,1);assert.equal(a.report.blocked,0);
 assert.deepEqual(a.rows.at(-1),source.at(-1));assert.deepEqual(source,before);
 const b=plan(a.rows);assert.equal(b.report.changed,0);assert.deepEqual(a.rows,b.rows);
 for(const row of a.rows.slice(0,-1))assert.equal((row.store==='trash'?row.record.item:row.record).classificationVersion,3);
});
test('all other fields survive and original evidence is recoverable',()=>{
 const a={...fixture('tape.transparent'),tapeRepeatPeriodMM:47,blobId:'foo',imageHash:'a',tags:['透明'],tagsExtra:['x'],
  categoryEvidence:{kindDetail:{source:'user',confidence:1}},nonConsumable:false,updatedAt:'now',inventory:5};
 const v=convertAsset(a).value;
 for(const k of Object.keys(a))if(!['categoryEvidence','kindDetail','classificationVersion'].includes(k))assert.deepEqual(v[k],a[k]);
 assert.equal(v.categoryEvidence.kindDetail.originalId,'tape.transparent');
 assert.deepEqual(v.categoryEvidence.kindDetail.priorEvidence,a.categoryEvidence.kindDetail);
});
test('invalid data blocks writes',()=>{
 assert.equal(plan([fixture('tape.xxx'),{...base,classificationVersion:4},{...base,kindDetail:'seal.seal'}]).report.blocked,3);
 assert.throws(()=>resolveV2('constructor',null));assert.throws(()=>parseSafe('[9007199254740993]'));
 assert.throws(()=>buildSql([...data,data[0]],'abc'));
});
test('offline PostgreSQL plan includes revision, epoch, backup and guarded reverse',()=>{
 const p=buildSql(data,'abc');
 assert.equal(p.batches.length,2);
 assert.match(p.batches[1].apply,/rev <> 6/);
 assert.match(p.batches[0].apply,/INSERT INTO public.shiye_material_taxonomy_v3_backup/);
 assert.match(p.batches[0].rollback,/b.original,b.converted INTO new_doc,expected_doc/);
 assert.match(p.batches[0].rollback,/old_doc IS DISTINCT FROM expected_doc/);
 assert.match(p.batches[0].apply,/ep IS DISTINCT FROM/);
 assert.equal(buildSql(plan(data).rows,'abc').batches.length,0);
});
test('prompt covers every enum and has strict 20-field example',()=>{
 const s=materialClassificationPrompt();assert.equal(s.trim(),load('DeepSeek-Prompt-v3.txt').trim());
 assert.equal(Object.keys(sample).length,20);assert.deepEqual(guardClassification(JSON.parse(s.split('\n').at(-1))),sample);
 for(const [id,name] of materialKindDetails)assert.ok(s.includes(id+'='+name));
 for(const [id,,kind] of materialKindDetails)guardClassification({...sample,kind:{id:kind,confidence:1},kindDetail:{id,confidence:.8}});
 for(const v of [{kindDetail:{id:'seal.imprint',confidence:.9}},{role:{id:'focal',confidence:'1'}},{digitalMaterial:1},{tags:['文字']},{layoutFits:[{id:'strip',confidence:1}]}])assert.throws(()=>guardClassification({...sample,...v}));
});
test('CLI scan, convert, rollback, overwrite prevention and blocked batch',()=>{
 const dir=mkdtempSync(join(tmpdir(),'shiye3-')),file=join(dir,'input.json'),out=join(dir,'out');
 writeFileSync(file,load('sample-v2.json'));
 const run=(...args)=>spawnSync(process.execPath,[fileURLToPath(new URL('./migrate-v3.mjs',import.meta.url)),...args]).status;
 assert.equal(run('--dry-run',file,out),0);assert.equal(existsSync(join(out,'converted.json')),false);
 assert.notEqual(run('--convert',file,out),0);
 assert.equal(run('--convert',file,out+'2'),0);
 assert.equal(run('--restore',out+'2',out+'.json'),0);assert.equal(readFileSync(out+'.json','utf8'),load('sample-v2.json'));
 writeFileSync(file,JSON.stringify([base,{...base,id:'bad',kind:'new'}]));
 assert.equal(run('--convert',file,out+'3'),2);assert.equal(existsSync(join(out+'3','converted.json')),false);
});
