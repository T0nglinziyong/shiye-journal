import {pathToFileURL} from 'node:url';
import {signCloudbaseRequest,TEST_ENV} from './cloudbase-test-release.mjs';
import {selectRows} from './cloudbase-migrate-inventory.mjs';
import {convertMaterialTaxonomyV2} from '../src/material-taxonomy-conversion.js';
import {validateMaterialClassification} from '../src/material-classification.js';

const literal=value=>`'${String(value).replaceAll("'","''")}'`;
const secretId=process.env.TCB_DEPLOY_SECRET_ID?.trim();
const secretKey=process.env.TCB_DEPLOY_SECRET_KEY?.trim();
export const taxonomyBackupTableSQL=`CREATE TABLE IF NOT EXISTS public.shiye_material_taxonomy_v2_backup (
 user_id text NOT NULL,store text NOT NULL,id text NOT NULL,record jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,store,id))`;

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

export function taxonomyMigrationSQL(userID,revision,operations){
 if(!/^\d+$/.test(String(revision))||!Array.isArray(operations)||!operations.length||operations.length>80)
  throw Error('Invalid taxonomy migration batch');
 if(operations.some(op=>!['assets','trash'].includes(op.store)||op.id!==op.original?.id||
   op.id!==op.converted?.id))throw Error('Invalid taxonomy migration record');
 const changes=operations.map(op=>({store:op.store,action:'put',id:op.id}));
 return `DO $taxonomy_migration$
DECLARE current_revision bigint; next_revision bigint; op jsonb; old_record jsonb;
BEGIN
 SELECT revision INTO current_revision FROM public.shiye_revisions
   WHERE user_id=${literal(userID)} FOR UPDATE;
 IF current_revision IS DISTINCT FROM ${revision}
   THEN RAISE EXCEPTION 'taxonomy migration revision changed'; END IF;
 FOR op IN SELECT value FROM jsonb_array_elements(${literal(JSON.stringify(operations))}::jsonb) LOOP
  SELECT record INTO old_record FROM public.shiye_records
    WHERE user_id=${literal(userID)} AND store=op->>'store' AND id=op->>'id' FOR UPDATE;
  IF old_record IS DISTINCT FROM op->'original'
    THEN RAISE EXCEPTION 'taxonomy migration material changed'; END IF;
  INSERT INTO public.shiye_material_taxonomy_v2_backup(user_id,store,id,record)
    VALUES(${literal(userID)},op->>'store',op->>'id',old_record)
    ON CONFLICT(user_id,store,id) DO NOTHING;
  UPDATE public.shiye_records SET record=op->'converted'
    WHERE user_id=${literal(userID)} AND store=op->>'store' AND id=op->>'id';
 END LOOP;
 UPDATE public.shiye_revisions SET revision=revision+1
   WHERE user_id=${literal(userID)} RETURNING revision INTO next_revision;
 INSERT INTO public.shiye_changes(user_id,revision,keys)
   VALUES(${literal(userID)},next_revision,${literal(JSON.stringify(changes))}::jsonb);
 DELETE FROM public.shiye_changes WHERE user_id=${literal(userID)} AND revision<next_revision-250;
END $taxonomy_migration$`;
}

async function main(){
 const apply=process.argv.includes('--apply');
 if(!apply&&!process.argv.includes('--dry-run'))throw Error('Use --dry-run or --apply');
 if(!secretId||!secretKey)throw Error('Missing scoped Tencent CAM credentials');
 if(process.env.SHIYE_TAXONOMY_MIGRATION_ENV!==TEST_ENV)
  throw Error('Taxonomy migration target is not the reviewed CloudBase environment');
 const totals={scanned:0,changed:0,byType:{},ambiguousStamps:0,accounts:0};
 let cursor=['','',''],lastAccount='',batch=[];
 const flush=async()=>{
  if(!batch.length)return;
  if(apply){
   const revision=selectRows(await execute(`SELECT revision::text FROM public.shiye_revisions
     WHERE user_id=${literal(lastAccount)}`))[0]?.revision;
   if(revision==null)throw Error('Account revision unavailable');
   await execute(taxonomyMigrationSQL(lastAccount,revision,batch));
  }
  batch=[];
 };
 if(apply)await execute(taxonomyBackupTableSQL);
 for(;;){
  const page=selectRows(await execute(`SELECT user_id,store,id,record::text FROM public.shiye_records
   WHERE (user_id,store,id)>(${cursor.map(literal).join(',')})
     AND ((store='assets' AND record->>'kind' IN ('stamp','background'))
       OR (store='trash' AND record->>'kind'='asset'
         AND record->'item'->>'kind' IN ('stamp','background')))
   ORDER BY user_id,store,id LIMIT 80`));
  if(!page.length)break;
  for(const row of page){
   cursor=[row.user_id,row.store,row.id];totals.scanned++;
   if(row.user_id!==lastAccount){await flush();lastAccount=row.user_id;totals.accounts++;}
   const original=typeof row.record==='string'?JSON.parse(row.record):row.record;
   const asset=row.store==='trash'?original.item:original;
   if(asset.kind==='stamp'&&asset.kindDetail==null)totals.ambiguousStamps++;
   const converted=convertMaterialTaxonomyV2(asset);
   if(!converted)continue;
   validateMaterialClassification(converted);
   const newRecord=row.store==='trash'?{...original,item:converted}:converted;
   batch.push({store:row.store,id:row.id,original,converted:newRecord});
   totals.changed++;
   const key=`${asset.kind}${asset.kindDetail?`/${asset.kindDetail}`:''}→${converted.kind}`;
   totals.byType[key]=(totals.byType[key]||0)+1;
   if(batch.length>=80)await flush();
  }
 }
 await flush();
 if(apply){
  const remaining=selectRows(await execute(`SELECT count(*)::text AS count FROM public.shiye_records
    WHERE (store='assets' AND (record->>'kind'='background' OR
      record->>'kind'='stamp' AND record->>'kindDetail' IN
        ('stamp.postmark','stamp.seal','stamp.imprint')))
    OR (store='trash' AND record->>'kind'='asset' AND
      (record->'item'->>'kind'='background' OR record->'item'->>'kind'='stamp' AND
        record->'item'->>'kindDetail' IN ('stamp.postmark','stamp.seal','stamp.imprint')))`))[0];
  if(Number(remaining?.count)!==0)throw Error('Taxonomy migration left old material values');
  const backups=selectRows(await execute(`SELECT count(*)::text AS count
    FROM public.shiye_material_taxonomy_v2_backup`))[0];
  if(Number(backups?.count)<totals.changed)throw Error('Taxonomy migration backup incomplete');
 }
 console.log(JSON.stringify({mode:apply?'applied':'dry-run',...totals}));
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
 main().catch(error=>{console.error(error.message);process.exitCode=1;});
