import {spawnSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {setTimeout} from 'node:timers/promises';

const name='shiye-feature-test-'+randomUUID().slice(0,8);
const run=(args,input)=>{
  const result=spawnSync('docker',args,{input,encoding:'utf8',timeout:30000,maxBuffer:2_000_000});
  if(result.status!==0)throw Error(result.stderr||result.error?.message||'隔离 PostgreSQL 测试失败');
  return result.stdout;
};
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
    'deploy/cloudbase/020-material-match-shortlist.sql',
    'deploy/cloudbase/021-manual-material-match.sql',
    'deploy/cloudbase/022-material-match-all-regions.sql',
    'tests/sql/material-features.assert.sql',
    'deploy/cloudbase/017-public-signup-and-compute-limits.sql',
    'tests/sql/public-compute-limits.assert.sql',
    'deploy/cloudbase/018-fair-compute-claims.sql',
    'tests/sql/fair-compute-claims.assert.sql',
    'deploy/cloudbase/025-inline-compute-results.sql',
    'tests/sql/inline-compute.assert.sql']){
    run(['exec','-i',name,'psql','-h','127.0.0.1','-U','postgres','-v','ON_ERROR_STOP=1'],
      await readFile(new URL('../'+file,import.meta.url),'utf8'));
    console.log('Passed:',file);
  }
}finally{run(['stop',name]);}
