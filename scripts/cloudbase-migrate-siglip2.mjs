// One-time, operator-triggered CloudBase schema migration. Run only after an
// independently verified account snapshot and the isolated pgvector test.
import {readFile} from 'node:fs/promises';
import {signCloudbaseRequest,TEST_ENV} from './cloudbase-test-release.mjs';

const secretId=process.env.TCB_DEPLOY_SECRET_ID?.trim();
const secretKey=process.env.TCB_DEPLOY_SECRET_KEY?.trim();
if(!secretId||!secretKey)throw Error('Missing scoped Tencent CAM credentials');
if(process.env.SHIYE_VERIFIED_BACKUP!=='yes')throw Error('Verified CloudBase backup required');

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

// ExecutePGSql accepts one statement per request. Split on SQL semicolons only
// outside quoted strings and dollar-quoted function bodies.
export function splitPgSqlStatements(source){
  const parts=[];let start=0,quote=null,lineComment=false,blockComment=false;
  for(let i=0;i<source.length;i++){
    const char=source[i],next=source[i+1];
    if(lineComment){if(char==='\n')lineComment=false;continue;}
    if(blockComment){if(char==='*'&&next==='/'){blockComment=false;i++;}continue;}
    if(quote){
      if(quote==="'"){if(char==="'"&&next==="'"){i++;continue;}if(char==="'")quote=null;}
      else if(quote==='"'){if(char==='"'&&next==='"'){i++;continue;}if(char==='"')quote=null;}
      else if(source.startsWith(quote,i)){i+=quote.length-1;quote=null;}
      continue;
    }
    if(char==='-'&&next==='-'){lineComment=true;i++;continue;}
    if(char==='/'&&next==='*'){blockComment=true;i++;continue;}
    if(char==="'"||char==='"'){quote=char;continue;}
    if(char==='$'){
      const tag=source.slice(i).match(/^\$[A-Za-z_][A-Za-z_0-9]*\$|^\$\$/)?.[0];
      if(tag){quote=tag;i+=tag.length-1;continue;}
    }
    if(char===';'){
      const part=source.slice(start,i).trim();if(part)parts.push(part);
      start=i+1;
    }
  }
  const tail=source.slice(start).trim();if(tail)parts.push(tail);
  if(quote||blockComment)throw Error('Unclosed SQL quote or comment');
  return parts;
}

function firstRow(response){
  const columns=response?.Columns,rows=response?.Rows;
  if(!Array.isArray(columns)||!Array.isArray(rows)||!rows.length)throw Error('SQL verification returned no rows');
  const values=JSON.parse(rows[0]);
  return Object.fromEntries(columns.map((column,index)=>[column,values[index]]));
}

const migration=await readFile(new URL('../deploy/cloudbase/019-siglip2-image-vectors.sql',import.meta.url),'utf8');
const status=firstRow(await execute(`select to_regclass('public.shiye_material_siglip2_vectors') is not null as installed`));
for(const statement of splitPgSqlStatements(migration)){
  const sql=statement.replace(/^(?:--[^\n]*\n\s*)+/,'').trim();
  if(!sql||/^(?:begin|commit|set local\b)/i.test(sql))continue;
  // A DDL wrapped as one anonymous block avoids the Cloud API's direct DDL
  // parser limitation. The SQL itself is fixed in this reviewed migration.
  const body=/^(?:create|alter|revoke|grant|drop)\b/i.test(sql)
    ?`DO $cloud_migration$ BEGIN EXECUTE '${sql.replaceAll("'","''")}'; END $cloud_migration$`
    :sql;
  await execute(body);
}
const verified=firstRow(await execute(`select
  to_regclass('public.shiye_material_siglip2_vectors') is not null as installed,
  to_regprocedure('public.shiye_material_image_backfill_v2(text,text,integer)') is not null as backfill,
  to_regprocedure('public.shiye_upsert_material_image_vectors_v2(text,jsonb)') is not null as upsert`));
if(!Object.values(verified).every(value=>value===true||value==='true'))throw Error('SigLIP 2 schema verification failed');
console.log('SigLIP 2 schema migration submitted and verified',{
  previouslyInstalled:status.installed,
  result:verified});
