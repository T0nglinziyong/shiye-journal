import {pathToFileURL} from 'node:url';
import {signCloudbaseRequest,TEST_ENV} from './cloudbase-test-release.mjs';
import {selectRows} from './cloudbase-migrate-inventory.mjs';

export const inventorySQL=`SELECT
 count(*) FILTER (WHERE store='assets')::text AS assets,
 count(*) FILTER (WHERE store='trash')::text AS trash,
 count(*) FILTER (WHERE (store='assets' AND record->>'classificationVersion' IS DISTINCT FROM '3')
   OR (store='trash' AND record->'item'->>'classificationVersion' IS DISTINCT FROM '3'))::text AS not_v3,
 count(*) FILTER (WHERE (store='assets' AND record->>'kind' IN ('stamp','frame','text','pattern'))
   OR (store='trash' AND record->'item'->>'kind' IN ('stamp','frame','text','pattern')))::text AS old_kinds
FROM public.shiye_records
WHERE store='assets' OR (store='trash' AND record->>'kind'='asset')`;

export async function verifyCloudTaxonomy({secretId=process.env.TCB_DEPLOY_SECRET_ID,
 secretKey=process.env.TCB_DEPLOY_SECRET_KEY,fetcher=fetch}={}){
 if(!secretId||!secretKey)throw Error('缺少受限 CloudBase 管理凭据');
 const request=signCloudbaseRequest('ExecutePGSql',{EnvId:TEST_ENV,Sql:inventorySQL},secretId,secretKey);
 const response=await fetcher('https://tcb.tencentcloudapi.com/',{method:'POST',
  headers:{...request.headers,'X-TC-Region':'ap-shanghai'},body:request.payload,
  signal:AbortSignal.timeout(180000),redirect:'error'});
 const data=await response.json();
 if(!response.ok||data.Response?.Error)throw Error('CloudBase 分类检查失败：'+
  (data.Response?.Error?.Code||response.status));
 const row=selectRows(data.Response)[0];
 if(!row)throw Error('CloudBase 分类检查没有返回计数');
 const counts=Object.fromEntries(Object.entries(row).map(([key,value])=>[key,Number(value)]));
 if(Object.values(counts).some(value=>!Number.isSafeInteger(value)||value<0))throw Error('CloudBase 分类计数无效');
 if(counts.not_v3||counts.old_kinds)throw Error(`真实数据库尚未完成 V3 转换：${counts.not_v3} 条非 V3，${counts.old_kinds} 条旧大类`);
 return counts;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
 verifyCloudTaxonomy().then(counts=>console.log(JSON.stringify(counts)))
  .catch(error=>{console.error(error.message);process.exitCode=1});
