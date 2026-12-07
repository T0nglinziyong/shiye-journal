// Apply the reviewed dense-sheet matching RPC after saving its live definition.
// The worker must be released only after this migration succeeds.
import {readFile,writeFile} from 'node:fs/promises';
import {signCloudbaseRequest,TEST_ENV} from './cloudbase-test-release.mjs';
import {splitSql} from './cloudbase-migrate-material-match.mjs';

const id=process.env.TCB_DEPLOY_SECRET_ID?.trim();
const key=process.env.TCB_DEPLOY_SECRET_KEY?.trim();
if(!id||!key)throw Error('Missing scoped Tencent CAM credentials');
async function execute(sql){
  const request=signCloudbaseRequest('ExecutePGSql',{EnvId:TEST_ENV,Sql:sql},id,key);
  const response=await fetch('https://tcb.tencentcloudapi.com/',{
    method:'POST',headers:{...request.headers,'X-TC-Region':'ap-shanghai'},
    body:request.payload,signal:AbortSignal.timeout(180000),redirect:'error'});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||data.Response?.Error)throw Error(`ExecutePGSql failed: ${data.Response?.Error?.Code||response.status}`);
  return data.Response;
}
function first(response){
  if(!response?.Columns?.length||!response?.Rows?.length)throw Error('SQL returned no verification row');
  return Object.fromEntries(response.Columns.map((name,index)=>[name,JSON.parse(response.Rows[0])[index]]));
}
const signature='public.shiye_material_match_candidates_v2(text,integer[],jsonb,integer,integer)';
const before=first(await execute(`select pg_get_functiondef(to_regprocedure('${signature}')) as definition`));
if(!before.definition)throw Error('Existing material match RPC was not found');
const backup=process.env.SHIYE_MATERIAL_SCHEMA_BACKUP||'material-match-regions-before.json';
await writeFile(backup,JSON.stringify({at:new Date().toISOString(),signature,
  definition:before.definition},null,2));
const source=await readFile(new URL('../deploy/cloudbase/022-material-match-all-regions.sql',import.meta.url),'utf8');
for(const statement of splitSql(source)){
  const sql=statement.replace(/^(?:--[^\n]*\n\s*)+/,'').trim();
  if(!sql)continue;
  await execute(`DO $cloud_migration$ BEGIN EXECUTE '${sql.replaceAll("'","''")}'; END $cloud_migration$`);
}
const after=first(await execute(`select pg_get_functiondef(to_regprocedure('${signature}')) as definition`));
if((!after.definition?.includes('jsonb_array_length(p_regions) > 192')&&
    !after.definition?.includes('jsonb_array_length(p_regions)>192'))||
   !after.definition?.includes('request.jwt.claims'))
  throw Error('Dense-sheet region limit was not installed');
console.log('Dense-sheet material match RPC installed and verified');
