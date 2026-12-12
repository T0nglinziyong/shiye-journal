import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createHash,randomBytes,createCipheriv,createDecipheriv,publicEncrypt,createPublicKey} from 'node:crypto';
import {signCloudbaseRequest,TEST_ENV} from '../cloudbase-test-release.mjs';
import {selectRows} from '../cloudbase-migrate-inventory.mjs';
import {plan,parseSafe} from './migrate-v3.mjs';
import {buildSql,ddl} from './db-plan.mjs';
import {inventorySQL} from '../cloudbase-verify-material-taxonomy-v3.mjs';

const output=resolve(process.env.SHIYE_V3_OUTPUT||'/tmp/shiye-v3-live-plan');
const secretId=process.env.TCB_DEPLOY_SECRET_ID?.trim();
const secretKey=process.env.TCB_DEPLOY_SECRET_KEY?.trim();
const mode=process.argv[2];
const sha=data=>createHash('sha256').update(data).digest('hex');
const literal=value=>`'${String(value).replaceAll("'","''")}'`;
async function execute(sql){
 if(!secretId||!secretKey)throw Error('缺少受限 CloudBase 管理凭据');
 const request=signCloudbaseRequest('ExecutePGSql',{EnvId:TEST_ENV,Sql:sql},secretId,secretKey);
 const response=await fetch('https://tcb.tencentcloudapi.com/',{method:'POST',
  headers:{...request.headers,'X-TC-Region':'ap-shanghai'},body:request.payload,
  signal:AbortSignal.timeout(180000),redirect:'error'});
 const data=await response.json().catch(()=>({}));
 if(!response.ok||data.Response?.Error)throw Error('CloudBase SQL 失败：'+
  (data.Response?.Error?.Code||`HTTP ${response.status}`));
 return data.Response;
}
async function exportRows(){
 const rows=[];let cursor=['','',''];
 for(;;){
  const sql=`SELECT r.user_id,r.store,r.id,r.record::text AS record,
   v.revision::text AS revision,v.account_epoch::text AS account_epoch
   FROM public.shiye_records r LEFT JOIN public.shiye_revisions v ON r.user_id=v.user_id
   WHERE (r.user_id,r.store,r.id)>(${cursor.map(literal).join(',')})
    AND (r.store='assets' OR (r.store='trash' AND r.record->>'kind'='asset'))
   ORDER BY r.user_id,r.store,r.id LIMIT 20`;
  const page=selectRows(await execute(sql));
  if(!page.length)break;
  for(const row of page){
   if(typeof row.record!=='string')throw Error('云端素材记录未以原始 JSON 字符串返回');
   rows.push({...row,record:parseSafe(row.record)});
  }
  const last=page.at(-1);cursor=[last.user_id,last.store,last.id];
  if(page.length<20)break;
 }
 return rows;
}
function publicSummary(report,rows){
 const accounts=new Set(rows.map(row=>row.user_id)).size;
 const {total,changed,current,skip,blocked,needsReview,byType}=report;
 return {environment:TEST_ENV,accounts,total,changed,current,skip,blocked,needsReview,byType};
}
async function prepare(){
 if(!process.env.SHIYE_V3_BACKUP_PUBLIC_KEY)throw Error('缺少离线备份公钥');
 const pub=Buffer.from(process.env.SHIYE_V3_BACKUP_PUBLIC_KEY,'base64').toString('utf8');
 const key=createPublicKey(pub);
 const rows=await exportRows(),raw=JSON.stringify(rows,null,2)+'\n';
 const expected=process.env.SHIYE_V3_EXPECTED_ORIGINAL_SHA256;
 if(process.env.SHIYE_V3_MIGRATION_MODE==='apply'&&!/^[0-9a-f]{64}$/.test(expected||''))
  throw Error('执行迁移前必须提供已审阅预演快照的 SHA-256');
 if(expected&&expected!==sha(raw))throw Error('真实资料与已审阅的预演快照不同，拒绝继续');
 const {rows:converted,report}=plan(rows),summary=publicSummary(report,rows);
 await mkdir(output,{recursive:false,mode:0o700});
 await writeFile(join(output,'original.json'),raw,{mode:0o600,flag:'wx'});
 await writeFile(join(output,'report.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600,flag:'wx'});
 await writeFile(join(output,'public-report.json'),JSON.stringify(summary,null,2)+'\n',{mode:0o600,flag:'wx'});
 if(report.blocked){console.log(JSON.stringify(summary));throw Error('真实资料有阻断项；未生成 SQL，也未写数据库');}
 const convertedRaw=JSON.stringify(converted,null,2)+'\n';
 await writeFile(join(output,'converted.json'),convertedRaw,{mode:0o600,flag:'wx'});
 const {batches}=rows.length?buildSql(rows,sha(raw)):{batches:[]};
 for(let i=0;i<batches.length;i++){
  const number=String(i+1).padStart(6,'0');
  await writeFile(join(output,number+'-apply.sql'),batches[i].apply,{mode:0o600,flag:'wx'});
  await writeFile(join(output,number+'-rollback.sql'),batches[i].rollback,{mode:0o600,flag:'wx'});
 }
 const manifest={environment:TEST_ENV,originalSHA256:sha(raw),convertedSHA256:sha(convertedRaw),
  batches:batches.length,summary};
 await writeFile(join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{mode:0o600,flag:'wx'});
 const files=await readdir(output),payload=JSON.stringify(Object.fromEntries(await Promise.all(
  files.filter(name=>name!=='backup.enc').map(async name=>[name,(await readFile(join(output,name))).toString('base64')]))));
 const aes=randomBytes(32),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',aes,iv);
 const encrypted=Buffer.concat([cipher.update(payload,'utf8'),cipher.final()]),tag=cipher.getAuthTag();
 const backup={format:'shiye-taxonomy-v3-encrypted-backup',version:1,algorithm:'AES-256-GCM/RSA-OAEP-SHA256',
  encryptedKey:publicEncrypt({key,oaepHash:'sha256'},aes).toString('base64'),
  iv:iv.toString('base64'),tag:tag.toString('base64'),ciphertext:encrypted.toString('base64'),
  plaintextSHA256:sha(payload)};
 const check=createDecipheriv('aes-256-gcm',aes,iv);check.setAuthTag(tag);
 if(sha(Buffer.concat([check.update(encrypted),check.final()]))!==backup.plaintextSHA256)
  throw Error('备份加密自检失败');
 await writeFile(join(output,'backup.enc'),JSON.stringify(backup),{mode:0o600,flag:'wx'});
 console.log(JSON.stringify({...summary,batches:batches.length,originalSHA256:sha(raw),backupEncrypted:true,
  backupSHA256:sha(JSON.stringify(backup))}));
}
async function apply(){
 const manifest=JSON.parse(await readFile(join(output,'manifest.json'),'utf8'));
 if(manifest.environment!==TEST_ENV)throw Error('迁移目标环境不符');
 const raw=await readFile(join(output,'original.json'),'utf8');
 const converted=await readFile(join(output,'converted.json'),'utf8');
 if(sha(raw)!==manifest.originalSHA256||sha(converted)!==manifest.convertedSHA256)
  throw Error('迁移预演文件校验失败');
 const fresh=JSON.stringify(await exportRows(),null,2)+'\n';
 if(sha(fresh)!==manifest.originalSHA256)throw Error('预演后真实库已变化，拒绝写入；需重新导出和预演');
 const encrypted=await readFile(join(output,'backup.enc'),'utf8');
 if(!encrypted||!manifest.batches&&manifest.summary.changed)throw Error('独立加密备份缺失');
 const schema=selectRows(await execute(`SELECT to_regclass('public.shiye_material_taxonomy_v3_backup')::text AS name`))[0]?.name;
 if(schema)throw Error('V3 备份表已存在，请先人工核对结构和旧批次');
 await execute(ddl);
 let completed=0;
 for(let i=0;i<manifest.batches;i++){
  const sql=await readFile(join(output,String(i+1).padStart(6,'0')+'-apply.sql'),'utf8');
  await execute(sql);completed++;
  console.log(JSON.stringify({batch:completed,total:manifest.batches,status:'applied'}));
 }
 const verified=selectRows(await execute(inventorySQL))[0];
 if(Number(verified?.not_v3)!==0||Number(verified?.old_kinds)!==0)
  throw Error('数据库仍有非 V3 素材，请保持停写并检查迁移报告');
 console.log(JSON.stringify({status:'verified',...publicSummary(manifest.summary,parseSafe(raw)),
  completed,assets:Number(verified.assets),trash:Number(verified.trash)}));
}
if(!['prepare','apply'].includes(mode))throw Error('Use prepare or apply');
(mode==='prepare'?prepare():apply()).catch(error=>{console.error(error.message);process.exitCode=1});
