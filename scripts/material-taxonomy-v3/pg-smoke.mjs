// Disposable Docker container only. No network, live credentials or persistent database required.
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {ddl,buildSql} from './db-plan.mjs';
const name='shiye-v3-'+randomUUID().slice(0,10);
function docker(args,input,fail=false){
 const r=spawnSync('docker',args,{input,encoding:'utf8',timeout:args[0]==='run'?120000:45000});
 if(r.error||r.status==null)throw r.error||Error('docker unavailable');
 if(fail){assert.notEqual(r.status,0);return r.stderr}
 if(r.status!==0)throw Error(r.stderr);return r.stdout.trim()
}
const sql=(s,fail=false)=>docker(['exec','-i',name,'psql','-h','127.0.0.1','-U','postgres','-v','ON_ERROR_STOP=1','-Atq'],s,fail);
const epoch='00000000-0000-4000-8000-000000000001';
const data=JSON.parse(readFileSync(new URL('./sample-v2.json',import.meta.url)))
 .map(row=>({...row,revision:'5',account_epoch:epoch}));
const {batches}=buildSql(data,'smoke');
docker(['run',`--pull=${process.env.CI?'missing':'never'}`,'-d','--rm','--name',name,'--network','none','--tmpfs','/var/lib/postgresql/data','-e','POSTGRES_HOST_AUTH_METHOD=trust','postgres:16-alpine']);
try{
 for(let n=0;n<80;n++){try{if(sql('select 1;')==='1')break}catch{}await delay(250)}
 sql(`create role anon; create role authenticated;
 create schema auth;
 create table auth.users(sub text,username text);
 insert into auth.users values('fixture','lzy');
 create function auth.uid() returns text language sql stable as $uid$
 select nullif(current_setting('shiye.user_id',true),'') $uid$;`);
 sql(readFileSync(new URL('../../deploy/cloudbase/schema.sql',import.meta.url),'utf8'));
 sql(`update public.shiye_revisions set revision=5,account_epoch='${epoch}' where user_id='fixture';
 insert into public.shiye_records select user_id,store,id,record from jsonb_to_recordset($seed$${JSON.stringify(data)}$seed$::jsonb) as d(user_id text,store text,id text,record jsonb);
 create table original as table public.shiye_records;`+ddl);
 sql(batches[0].apply);assert.match(sql(batches[0].apply,true),/changed revision/);
 sql(batches[1].apply);
 assert.equal(sql('select count(*) from public.shiye_material_taxonomy_v3_backup;'),'61');
 assert.equal(sql('select count(*) from public.shiye_changes;'),'2');
 assert.match(sql(`set role authenticated; set shiye.user_id='fixture'; select count(*) from public.shiye_material_taxonomy_v3_backup;`,true),/permission denied/);
 sql("update public.shiye_records set record=record||'{\"concurrent\":true}'::jsonb where id='a61';");
 assert.match(sql(batches[1].rollback,true),/record conflict/);
 sql("update public.shiye_records set record=record-'concurrent' where id='a61';");
 sql(batches[1].rollback);sql(batches[0].rollback);
 assert.equal(sql('select count(*) from (table original except table public.shiye_records) s;'),'0');
 assert.equal(sql('select revision from public.shiye_revisions;'),'9');
 console.log('数据库预演通过');
}finally{docker(['rm','-f',name])}
