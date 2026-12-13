import {spawnSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {setTimeout} from 'node:timers/promises';

const name='shiye-admin-test-'+randomUUID().slice(0,8);
function run(args,input){
  const result=spawnSync('docker',args,{input,encoding:'utf8',timeout:30000,maxBuffer:2_000_000});
  if(result.status!==0)throw Error(result.stderr||result.error?.message||'Administrator SQL test failed');
  return result.stdout;
}
function sql(value){return run(['exec','-i',name,'psql','-h','127.0.0.1','-U','postgres',
  '-v','ON_ERROR_STOP=1'],value);}

run(['run','--detach','--rm','--name',name,'--network','none','--tmpfs','/var/lib/postgresql/data',
  '-e','POSTGRES_HOST_AUTH_METHOD=trust','postgres:16-alpine']);
try{
  let ready=false;
  for(let i=0;i<100;i++){
    const result=spawnSync('docker',['exec',name,'pg_isready','-h','127.0.0.1','-U','postgres'],
      {stdio:'ignore',timeout:2000});
    if(result.status===0){ready=true;break;}await setTimeout(100);
  }
  if(!ready)throw Error('Isolated PostgreSQL did not start');
  sql(`create role authenticated;
    create role anon;
    create schema auth;
    create table auth.users(id text primary key,username text not null);
    create function auth.uid() returns text language sql stable as
      'select current_setting(''app.user_id'',true)';
    create table public.shiye_accounts(user_id text primary key,username text not null,
      is_admin boolean not null default false,created_at timestamptz default now());
    create table public.shiye_records(user_id text not null,store text not null,record jsonb not null);
    insert into auth.users values ('admin-id','lzy'),('user-id','ordinary'),
      ('former-admin-id','administrator');
    insert into public.shiye_accounts(user_id,username) values
      ('admin-id','lzy'),('user-id','ordinary'),('former-admin-id','administrator');
    insert into public.shiye_records values
      ('user-id','assets','{"title":"Sticker"}'),
      ('user-id','assets','{"hidden":true}'),
      ('user-id','series','{}'),
      ('user-id','meta','{"kind":"inventoryRecord","direction":"intake","lines":[{"quantity":3},{"quantity":0.25},{"quantity":0.001}]}'),
      ('user-id','meta','{"kind":"inventoryRecord","direction":"outflow","lines":[{"quantity":1},{"quantity":0.1},{"quantity":0.02}]}');`);
  const migration=await readFile(new URL('../deploy/cloudbase/023-admin-statistics.sql',import.meta.url),'utf8');
  sql(migration);
  sql(migration); // idempotent retry
  sql(`do $$ begin
    if (select is_admin from public.shiye_accounts where username='lzy')
      then raise exception 'Statistics migration must not grant broader admin permissions'; end if;
    end $$;`);
  sql(`grant usage on schema auth to authenticated;
    set role authenticated;
    set app.user_id='admin-id';
    do $$ declare report jsonb; begin
      report:=public.shiye_admin_statistics_v1();
      if report->>'accountCount'<>'3' or report->>'materialCount'<>'1'
        or report->>'intakeQuantity'<>'3.25' or report->>'outflowQuantity'<>'1.12'
        then raise exception 'Incorrect report: %',report; end if;
    end $$;
    set app.user_id='user-id';
    do $$ begin
      perform public.shiye_admin_statistics_v1();
      raise exception 'Unauthorized user reached statistics';
    exception when insufficient_privilege then null; end $$;`);
  sql(`set role authenticated;
    set app.user_id='former-admin-id';
    do $$ begin
      perform public.shiye_admin_statistics_v1();
      raise exception 'Former administrator login reached statistics';
    exception when insufficient_privilege then null; end $$;`);
  console.log('Administrator statistics migration and permission test passed');
}finally{run(['stop',name]);}
