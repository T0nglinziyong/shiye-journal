import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {setTimeout} from 'node:timers/promises';
import {taxonomyBackupTableSQL,taxonomyMigrationSQL} from './cloudbase-migrate-material-taxonomy.mjs';

const name='shiye-taxonomy-test-'+randomUUID().slice(0,8);
function run(args,input){
 const result=spawnSync('docker',args,{input,encoding:'utf8',timeout:30000,maxBuffer:2_000_000});
 if(result.status!==0)throw Error(result.stderr||result.error?.message||'Isolated PostgreSQL test failed');
 return result.stdout;
}
const sql=value=>run(['exec','-i',name,'psql','-h','127.0.0.1','-U','postgres',
 '-v','ON_ERROR_STOP=1','-At'],value);

run(['run','--detach','--rm','--name',name,'--network','none','--tmpfs','/var/lib/postgresql/data',
 '-e','POSTGRES_HOST_AUTH_METHOD=trust','postgres:16-alpine']);
try{
 let ready=false;
 for(let i=0;i<100;i++){
  const result=spawnSync('docker',['exec',name,'pg_isready','-h','127.0.0.1','-U','postgres'],
   {stdio:'ignore',timeout:2000});
  if(result.status===0){ready=true;break;}
  await setTimeout(100);
 }
 if(!ready)throw Error('Isolated PostgreSQL did not start');
 sql(`create table public.shiye_revisions(user_id text primary key,revision bigint not null);
  create table public.shiye_records(user_id text not null,store text not null,id text not null,
    record jsonb not null,primary key(user_id,store,id));
  create table public.shiye_changes(user_id text not null,revision bigint not null,keys jsonb not null);
  ${taxonomyBackupTableSQL};`);
 const old={id:'a',kind:'background',kindDetail:'background.page'};
 const next={id:'a',kind:'paper',kindDetail:null};
 sql(`insert into public.shiye_revisions values ('account',4);
  insert into public.shiye_records values ('account','assets','a','${JSON.stringify(old)}'::jsonb);
  ${taxonomyMigrationSQL('account',4,[{store:'assets',id:'a',original:old,converted:next}])};`);
 const result=sql(`select (select record->>'kind' from public.shiye_records) || ',' ||
    (select record->>'kind' from public.shiye_material_taxonomy_v2_backup) || ',' ||
    (select revision::text from public.shiye_revisions) || ',' ||
    (select keys->0->>'id' from public.shiye_changes);`).trim();
 if(result!=='paper,background,5,a')throw Error('Taxonomy migration did not preserve backup and sync revision');
 const stale=spawnSync('docker',['exec','-i',name,'psql','-h','127.0.0.1','-U','postgres',
  '-v','ON_ERROR_STOP=1'],{input:taxonomyMigrationSQL('account',4,[
  {store:'assets',id:'a',original:old,converted:next}]),encoding:'utf8',timeout:30000});
 if(stale.status===0)throw Error('Stale taxonomy migration was accepted');
 console.log('Material taxonomy PostgreSQL migration verified');
}finally{run(['stop',name]);}
