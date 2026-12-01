import {spawn,spawnSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {setTimeout} from 'node:timers/promises';

const name='shiye-feature-test-'+randomUUID().slice(0,8);
const run=(args,input)=>{
  const result=spawnSync('docker',args,{input,encoding:'utf8',timeout:30000,maxBuffer:2_000_000});
  if(result.status!==0)throw Error(result.stderr||result.error?.message||'隔离 PostgreSQL 测试失败');
  return result.stdout;
};
const runConcurrent=(input)=>new Promise(resolve=>{
  const child=spawn('docker',['exec','-i',name,'psql','-h','127.0.0.1','-U','postgres',
    '-v','ON_ERROR_STOP=1'],{stdio:['pipe','pipe','pipe']});
  let output='';
  child.stdout.on('data',chunk=>{output+=chunk;});
  child.stderr.on('data',chunk=>{output+=chunk;});
  child.on('close',code=>resolve({code,output}));
  child.stdin.end(input);
});
run(['run','--detach','--rm','--name',name,'--network','none','--tmpfs','/var/lib/postgresql/data',
  '-e','POSTGRES_HOST_AUTH_METHOD=trust','postgres:16-alpine']);
try{
  let ready=false;
  for(let i=0;i<100;i++){
    const result=spawnSync('docker',['exec',name,'pg_isready','-h','127.0.0.1','-U','postgres'],{stdio:'ignore',timeout:2000});
    if(result.status===0){ready=true;break;}await setTimeout(100);
  }
  if(!ready)throw Error('隔离数据库未启动');
  for(const file of ['tests/sql/material-features.fixture.sql','deploy/cloudbase/009-compute-jobs.sql',
    'deploy/cloudbase/013-journal-material-match.sql','deploy/cloudbase/014-material-feature-index.sql',
    'deploy/cloudbase/015-material-feature-v3.sql',
    'tests/sql/material-feature-small-reindex.seed.sql',
    'deploy/cloudbase/016-material-feature-v4.sql',
    'tests/sql/material-features.assert.sql',
    'deploy/cloudbase/017-public-signup-and-compute-limits.sql',
    'tests/sql/public-compute-limits.assert.sql']){
    if(file==='deploy/cloudbase/017-public-signup-and-compute-limits.sql')
      run(['exec','-i',name,'psql','-h','127.0.0.1','-U','postgres','-v','ON_ERROR_STOP=1'],`
        insert into public.shiye_compute_jobs
          (id,user_id,request_id,kind,model,parameters,input_path,created_at) values
          ('99999999-9999-4999-8999-999999999999','10000000002',
           '99999999-9999-4999-8999-999999999999','material-recognition','sam2-small','{}',
           '10000000002/compute/99999999-9999-4999-8999-999999999999/input.png',now()-interval '1 hour'),
          ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','10000000002',
           'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','material-recognition','sam2-small','{}',
           '10000000002/compute/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/input.png',now()-interval '25 hours');
      `);
    run(['exec','-i',name,'psql','-h','127.0.0.1','-U','postgres','-v','ON_ERROR_STOP=1'],
      await readFile(new URL('../'+file,import.meta.url),'utf8'));
    console.log('Passed:',file);
    if(file==='deploy/cloudbase/017-public-signup-and-compute-limits.sql'){
      const backfilled=run(['exec','-i',name,'psql','-h','127.0.0.1','-U','postgres',
        '-v','ON_ERROR_STOP=1','-t','-A','-c',
        "select count(*) from public.shiye_compute_daily_usage where user_id='10000000002'"],null).trim();
      if(backfilled!=='1')throw Error('Migration backfill count: '+backfilled);
      console.log('Passed: recent-job quota backfill excludes expired jobs');
    }
  }
  // At 199 uses, two concurrent requests from the same account must not both pass.
  const ids=['77777777-7777-4777-8777-777777777777',
    '88888888-8888-4888-8888-888888888888'];
  run(['exec','-i',name,'psql','-h','127.0.0.1','-U','postgres','-v','ON_ERROR_STOP=1'],`
    insert into public.shiye_compute_daily_usage(user_id,request_id)
      select '10000000002',gen_random_uuid() from generate_series(1,198);
    insert into storage.objects(bucket_id,name) values
      ${ids.map(id=>`('shiye-private','10000000002/compute/${id}/input.png')`).join(',')};
  `);
  const outcomes=await Promise.all(ids.map(id=>runConcurrent(`
    select set_config('request.jwt.claim.sub','10000000002',false);
    select public.shiye_enqueue_compute_job_v1('${id}','${id}',
      'material-recognition','sam2-small','{}',
      '10000000002/compute/${id}/input.png');
  `)));
  if(outcomes.filter(item=>item.code===0).length!==1||
     outcomes.filter(item=>item.code!==0&&item.output.includes('已达 200 次')).length!==1)
    throw Error('Concurrent quota check failed: '+JSON.stringify(outcomes));
  const count=run(['exec','-i',name,'psql','-h','127.0.0.1','-U','postgres',
    '-v','ON_ERROR_STOP=1','-t','-A','-c',
    "select count(*) from public.shiye_compute_daily_usage where user_id='10000000002'"],null).trim();
  if(count!=='200')throw Error('Concurrent quota ledger count: '+count);
  console.log('Passed: concurrent quota enforcement at 199/200');
}finally{run(['stop',name]);}
