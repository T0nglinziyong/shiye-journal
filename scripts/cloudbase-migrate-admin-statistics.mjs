// Install the read-only administrator report before releasing the API that calls it.
// The preflight and backup make this safe to retry without altering user records.
import {readFile,writeFile} from 'node:fs/promises';
import {signCloudbaseRequest,TEST_ENV} from './cloudbase-test-release.mjs';
import {splitSql} from './cloudbase-migrate-material-match.mjs';

const secretId=process.env.TCB_DEPLOY_SECRET_ID?.trim();
const secretKey=process.env.TCB_DEPLOY_SECRET_KEY?.trim();
const signature='public.shiye_admin_statistics_v1()';

async function execute(sql){
  const request=signCloudbaseRequest('ExecutePGSql',{EnvId:TEST_ENV,Sql:sql},secretId,secretKey);
  const response=await fetch('https://tcb.tencentcloudapi.com/',{
    method:'POST',headers:{...request.headers,'X-TC-Region':'ap-shanghai'},body:request.payload,
    signal:AbortSignal.timeout(180000),redirect:'error'});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||data.Response?.Error)
    throw Error(`ExecutePGSql failed: ${data.Response?.Error?.Code||`HTTP ${response.status}`}`);
  return data.Response;
}
function firstRow(response){
  if(!Array.isArray(response?.Columns)||!Array.isArray(response?.Rows)||!response.Rows.length)
    throw Error('SQL preflight returned no rows');
  const values=JSON.parse(response.Rows[0]);
  return Object.fromEntries(response.Columns.map((column,index)=>[column,values[index]]));
}
function isTrue(value){return value===true||value==='true';}

async function migrate(){
  if(!secretId||!secretKey)throw Error('Missing scoped Tencent CAM credentials');
  const before=firstRow(await execute(`select
    (select count(*) from public.shiye_accounts a join auth.users u
      on u.id::text=a.user_id and u.username=a.username
      where a.username='administrator') as matched_accounts,
    to_regprocedure('${signature}') is not null as function_installed,
    coalesce(pg_get_functiondef(to_regprocedure('${signature}')),'') as previous_definition`));
  if(Number(before.matched_accounts)!==1)
    throw Error('Expected exactly one existing Shiye login named administrator');
  await writeFile(process.env.SHIYE_ADMIN_SCHEMA_BACKUP||'admin-statistics-schema-before.json',
    JSON.stringify({at:new Date().toISOString(),environment:TEST_ENV,...before},null,2));
  const source=await readFile(new URL('../deploy/cloudbase/023-admin-statistics.sql',import.meta.url),'utf8');
  const statements=splitSql(source).map(value=>value.replace(/^(?:--[^\n]*\n\s*)+/,'').trim())
    .filter(value=>value&&!/^(?:begin|commit|set local\b)/i.test(value));
  if(statements.length!==3||statements.some(value=>! /^(?:create|revoke|grant)\b/i.test(value)))
    throw Error('Unexpected administrator migration shape');
  for(const sql of statements){
    const body=`DO $cloud_migration$ BEGIN EXECUTE '${sql.replaceAll("'","''")}'; END $cloud_migration$`;
    await execute(body);
  }
  const installed=firstRow(await execute(`select
    to_regprocedure('${signature}') is not null as installed,
    has_function_privilege('authenticated','${signature}','EXECUTE') as callable`));
  if(!isTrue(installed.installed)||!isTrue(installed.callable))
    throw Error('Administrator statistics function verification failed');
  console.log('Administrator statistics migration verified',{environment:TEST_ENV,
    previouslyInstalled:isTrue(before.function_installed)});
}

if(process.argv[1]&&new URL(`file://${process.argv[1]}`).href===import.meta.url)
  migrate().catch(error=>{console.error(error.message);process.exitCode=1;});
