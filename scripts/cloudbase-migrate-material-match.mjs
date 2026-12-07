// Additive, operator-triggered migration for the material matching RPCs.
// Refuse to replace an existing function; preserve its definition before any DDL.
import {readFile,writeFile} from 'node:fs/promises';
import {signCloudbaseRequest,TEST_ENV} from './cloudbase-test-release.mjs';

const secretId=process.env.TCB_DEPLOY_SECRET_ID?.trim();
const secretKey=process.env.TCB_DEPLOY_SECRET_KEY?.trim();

const targets=[
  {name:'shiye_material_match_candidates_v2',signature:'text,integer[],jsonb,integer,integer',
    file:'020-material-match-shortlist.sql'},
  {name:'shiye_material_match_manual_candidates_v1',signature:'text,jsonb',
    file:'021-manual-material-match.sql'},
];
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
function row(response){
  if(!Array.isArray(response?.Columns)||!Array.isArray(response?.Rows)||!response.Rows.length)
    throw Error('SQL verification returned no rows');
  const values=JSON.parse(response.Rows[0]);
  return Object.fromEntries(response.Columns.map((column,index)=>[column,values[index]]));
}
export function splitSql(source){
  const statements=[];let start=0,quote=null,lineComment=false,blockComment=false;
  for(let i=0;i<source.length;i++){
    const c=source[i],next=source[i+1];
    if(lineComment){if(c==='\n')lineComment=false;continue;}
    if(blockComment){if(c==='*'&&next==='/'){blockComment=false;i++;}continue;}
    if(quote){
      if(quote==="'"){if(c==="'"&&next==="'"){i++;continue;}if(c==="'")quote=null;}
      else if(quote==='"'){if(c==='"'&&next==='"'){i++;continue;}if(c==='"')quote=null;}
      else if(source.startsWith(quote,i)){i+=quote.length-1;quote=null;}
      continue;
    }
    if(c==='-'&&next==='-'){lineComment=true;i++;continue;}
    if(c==='/'&&next==='*'){blockComment=true;i++;continue;}
    if(c==="'"||c==='"'){quote=c;continue;}
    if(c==='$'){
      const tag=source.slice(i).match(/^\$[A-Za-z_][A-Za-z_0-9]*\$|^\$\$/)?.[0];
      if(tag){quote=tag;i+=tag.length-1;continue;}
    }
    if(c===';'){
      const sql=source.slice(start,i).trim();if(sql)statements.push(sql);start=i+1;
    }
  }
  const tail=source.slice(start).trim();if(tail)statements.push(tail);
  if(quote||blockComment)throw Error('Unclosed SQL quote or comment');
  return statements;
}

async function migrate(){
  if(!secretId||!secretKey)throw Error('Missing scoped Tencent CAM credentials');
  const before=[];
  for(const target of targets){
    const signature=`public.${target.name}(${target.signature})`;
    before.push({name:target.name,...row(await execute(`select
      to_regprocedure('${signature}') is not null as installed,
      coalesce(pg_get_functiondef(to_regprocedure('${signature}')),'') as definition`))});
  }
  // The migration touches only these two functions and their EXECUTE grants.
  // Save exact existing definitions for an interrupted/retried run.
  const backup=process.env.SHIYE_MATERIAL_SCHEMA_BACKUP||'material-match-schema-before.json';
  await writeFile(backup,JSON.stringify({at:new Date().toISOString(),functions:before},null,2));
  for(const [index,target] of targets.entries()){
    if(before[index].installed===true||before[index].installed==='true')continue;
    const source=await readFile(new URL(`../deploy/cloudbase/${target.file}`,import.meta.url),'utf8');
    for(const statement of splitSql(source)){
      const sql=statement.replace(/^(?:--[^\n]*\n\s*)+/,'').trim();
      if(!sql)continue;
      // CloudBase's SQL API accepts DDL through an anonymous block.
      const body=/^(?:create|alter|revoke|grant|drop)\b/i.test(sql)
        ?`DO $cloud_migration$ BEGIN EXECUTE '${sql.replaceAll("'","''")}'; END $cloud_migration$`
        :sql;
      await execute(body);
    }
  }
  for(const target of targets){
    const signature=`public.${target.name}(${target.signature})`;
    const installed=row(await execute(`select to_regprocedure('${signature}') is not null as installed`)).installed;
    if(installed!==true&&installed!=='true')throw Error(`${target.name} migration verification failed`);
  }
  console.log('Material match RPCs installed and verified',{functions:targets.map(x=>x.name)});
}
if(process.argv[1]&&new URL(`file://${process.argv[1]}`).href===import.meta.url)
  migrate().catch(error=>{console.error(error.message);process.exitCode=1;});
