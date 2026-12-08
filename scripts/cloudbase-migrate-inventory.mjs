// One-time CloudBase inventory migration. No browser session or user action is
// required. Each small account batch is backed up and committed atomically.
import {pathToFileURL} from 'node:url';
import {signCloudbaseRequest,TEST_ENV} from './cloudbase-test-release.mjs';
import {isLegacyMaterialCandidate,planLegacyInventoryBatchConversion,
  planLegacyPhotoIntakeConsolidation} from '../src/legacy-inventory-conversion.js';
import {inventoryRecords,isInventoryRecord} from '../src/inventory-records.js';
import {materialUsageCount,stockCount} from '../src/material-inventory.js';

const literal=value=>`'${String(value).replaceAll("'","''")}'`;
export const selectRows=response=>{
  // ExecutePGSql can retain column metadata while returning no rows.
  if(response?.Rows==null&&
    (response?.Columns==null||Array.isArray(response.Columns)))return [];
  if(!Array.isArray(response?.Columns)||!Array.isArray(response?.Rows))
    throw Error('CloudBase SQL returned an invalid row set');
  return response.Rows.map(row=>{const values=JSON.parse(row);
    return Object.fromEntries(response.Columns.map((column,index)=>[column,values[index]]));});
};
// Include accounts partly converted by an interrupted earlier run: they may
// have no old assets left, but still have one-row-per-asset migration records.
const accountWhere=cursor=>`r.user_id > ${literal(cursor)}`;

export function migrationOperations(plan){
  return [...plan.backups.map(item=>({store:'meta',action:'put',item})),
    ...plan.assets.map(item=>({store:'assets',action:'put',item})),
    ...(plan.revisedTrash||[]).map(item=>({store:'trash',action:'put',item})),
    ...plan.removedRecords.map(item=>({store:'meta',action:'delete',id:item.id})),
    ...plan.revisedRecords.map(item=>({store:'meta',action:'put',item})),
    ...plan.records.map(item=>({store:'meta',action:'put',item}))];
}

export function applyMigrationOperations(snapshot,operations){
  const stores={assets:new Map(snapshot.assets.map(row=>[row.id,row])),
    trash:new Map(snapshot.trash.map(row=>[row.id,row])),
    meta:new Map(snapshot.records.map(row=>[row.id,row]))};
  for(const op of operations){
    if(op.store==='meta'&&op.action==='put'&&!isInventoryRecord(op.item))continue;
    const rows=stores[op.store];
    if(!rows)continue;
    if(op.action==='put')rows.set(op.item.id,op.item);
    else rows.delete(op.id);
  }
  return {...snapshot,revision:(BigInt(snapshot.revision)+1n).toString(),
    assets:[...stores.assets.values()],trash:[...stores.trash.values()],
    records:inventoryRecords([...stores.meta.values()])};
}

export function consolidationOperations(change){
  return [{store:'meta',action:'put',item:change.revisedRecord},
    ...change.removedRecords.map(row=>({store:'meta',action:'delete',id:row.id}))];
}

export function migrationSQL(userID,revision,epoch,operations){
  if(!Array.isArray(operations)||!operations.length||operations.some(op=>
    !['assets','meta','trash'].includes(op.store)||!['put','delete'].includes(op.action)))
    throw Error('Invalid inventory migration operations');
  if(!/^\d+$/.test(String(revision))||!/^[-a-f0-9]{36}$/i.test(epoch))
    throw Error('Invalid account revision');
  const changes=operations.map(op=>({store:op.store,action:op.action,id:op.item?.id||op.id}));
  // ExecutePGSql accepts one statement. This DO block is one PostgreSQL
  // transaction, including the private backup, records and revision cursor.
  return `DO $inventory_migration$
DECLARE current_revision bigint; current_epoch uuid; op jsonb; next_revision bigint;
BEGIN
  SELECT revision,account_epoch INTO current_revision,current_epoch
    FROM public.shiye_revisions WHERE user_id=${literal(userID)} FOR UPDATE;
  IF current_revision IS DISTINCT FROM ${revision} OR current_epoch IS DISTINCT FROM ${literal(epoch)}::uuid
    THEN RAISE EXCEPTION 'inventory migration revision changed'; END IF;
  FOR op IN SELECT value FROM jsonb_array_elements(${literal(JSON.stringify(operations))}::jsonb) LOOP
    IF op->>'action'='put' THEN
      INSERT INTO public.shiye_records(user_id,store,id,record)
        VALUES(${literal(userID)},op->>'store',op->'item'->>'id',op->'item')
        ON CONFLICT(user_id,store,id) DO UPDATE SET record=excluded.record;
    ELSE
      DELETE FROM public.shiye_records
        WHERE user_id=${literal(userID)} AND store=op->>'store' AND id=op->>'id';
    END IF;
  END LOOP;
  UPDATE public.shiye_revisions SET revision=revision+1 WHERE user_id=${literal(userID)}
    RETURNING revision INTO next_revision;
  INSERT INTO public.shiye_changes(user_id,revision,keys)
    VALUES(${literal(userID)},next_revision,${literal(JSON.stringify(changes))}::jsonb);
  DELETE FROM public.shiye_changes
    WHERE user_id=${literal(userID)} AND revision<next_revision-250;
END $inventory_migration$`;
}

const recordFromText=value=>typeof value==='string'?JSON.parse(value):value;
async function main(){
  const apply=process.argv.includes('--apply');
  if(!apply&&!process.argv.includes('--dry-run'))throw Error('Use --dry-run or --apply');
  const secretId=process.env.TCB_DEPLOY_SECRET_ID?.trim();
  const secretKey=process.env.TCB_DEPLOY_SECRET_KEY?.trim();
  if(!secretId||!secretKey)throw Error('Missing scoped Tencent CAM credentials');
  if(process.env.SHIYE_INVENTORY_MIGRATION_ENV!==TEST_ENV)
    throw Error('Inventory migration target is not the reviewed CloudBase environment');
  const execute=async sql=>{
    const request=signCloudbaseRequest('ExecutePGSql',{EnvId:TEST_ENV,Sql:sql},secretId,secretKey);
    const response=await fetch('https://tcb.tencentcloudapi.com/',{
      method:'POST',headers:{...request.headers,'X-TC-Region':'ap-shanghai'},body:request.payload,
      signal:AbortSignal.timeout(180000),redirect:'error'});
    const data=await response.json().catch(()=>({}));
    if(!response.ok||data.Response?.Error)
      throw Error(`ExecutePGSql failed: ${data.Response?.Error?.Code||`HTTP ${response.status}`}`);
    return data.Response;
  };
  const readAccount=async userID=>{
    const header=selectRows(await execute(`SELECT revision::text,account_epoch::text
      FROM public.shiye_revisions WHERE user_id=${literal(userID)}`))[0];
    if(!header)throw Error('Account disappeared during inventory migration');
    const rows=[];
    for(let offset=0;;offset+=20){
      const page=selectRows(await execute(`SELECT store,id,record::text
        FROM public.shiye_records WHERE user_id=${literal(userID)}
          AND (store IN ('assets','projects','trash') OR
            (store='meta' AND id LIKE 'inventory:%'))
        ORDER BY store,id LIMIT 20 OFFSET ${offset}`));
      rows.push(...page.map(row=>({store:row.store,id:row.id,
        record:recordFromText(row.record)})));
      if(page.length<20)break;
    }
    return {revision:header.revision,epoch:header.account_epoch,
      assets:rows.filter(row=>row.store==='assets').map(row=>row.record),
      projects:rows.filter(row=>row.store==='projects').map(row=>row.record),
      trash:rows.filter(row=>row.store==='trash').map(row=>row.record),
      records:inventoryRecords(rows.filter(row=>row.store==='meta').map(row=>row.record))};
  };
  let accounts=0,materials=0,intakes=0,outflows=0,consolidated=0,cursor='';
  for(;;){
    const page=selectRows(await execute(`SELECT r.user_id FROM public.shiye_revisions r
      WHERE ${accountWhere(cursor)} ORDER BY r.user_id LIMIT 10`));
    if(!page.length)break;
    for(const {user_id:userID} of page){
      cursor=userID;accounts++;
      let data=await readAccount(userID),conflicts=0,changed=false;
      for(;;){
        const remaining=data.assets.filter(isLegacyMaterialCandidate);
        if(!remaining.length)break;
        const batch=apply?remaining.slice(0,12):remaining;
        const plan=planLegacyInventoryBatchConversion(batch,data.records,data.projects,data.trash);
        for(const before of batch){
          const after=plan.assets.find(asset=>asset.id===before.id);
          const newRows=plan.records.filter(row=>row.lines.some(line=>line.assetId===before.id));
          const used=materialUsageCount(before,data.projects,data.records);
          if(stockCount(before)!==stockCount(after,newRows)||
            used!==materialUsageCount(after,data.projects,newRows))
            throw Error('Inventory migration count check failed');
        }
        if(apply){
          const operations=migrationOperations(plan);
          try{await execute(migrationSQL(userID,data.revision,data.epoch,operations));}
          catch(error){if(++conflicts>=5)throw error;
            data=await readAccount(userID);continue;}
          conflicts=0;
          data=applyMigrationOperations(data,operations);changed=true;
        }
        materials+=plan.assets.length;
        intakes+=plan.records.filter(row=>row.direction==='intake').length;
        outflows+=plan.records.filter(row=>row.direction==='outflow').length;
        if(apply)console.log(JSON.stringify({phase:'convert',account:accounts,
          converted:materials,remainingInAccount:data.assets.filter(isLegacyMaterialCandidate).length}));
        if(!apply)break;
      }
      for(;;){
        const plan=planLegacyPhotoIntakeConsolidation(data.assets,data.records);
        if(!plan.changes.length)break;
        if(!apply){consolidated+=plan.removedRecords.length;break;}
        const operations=[];
        for(const change of plan.changes){
          const group=consolidationOperations(change);
          if(operations.length&&operations.length+group.length>80)break;
          operations.push(...group);
        }
        try{await execute(migrationSQL(userID,data.revision,data.epoch,operations));}
        catch(error){if(++conflicts>=5)throw error;
          data=await readAccount(userID);continue;}
        conflicts=0;data=applyMigrationOperations(data,operations);changed=true;
        consolidated+=operations.filter(op=>op.action==='delete').length;
        console.log(JSON.stringify({phase:'group-by-photo',account:accounts,
          mergedRecords:consolidated}));
      }
      if(apply&&changed){
        const verified=await readAccount(userID);
        if(verified.assets.some(isLegacyMaterialCandidate)||
          planLegacyPhotoIntakeConsolidation(verified.assets,verified.records).changes.length)
          throw Error('Inventory migration cloud verification failed');
      }
    }
  }
  const remaining=Number(selectRows(await execute(`SELECT count(*)::text AS count
    FROM public.shiye_records a WHERE a.store='assets'
      AND a.record->'inventoryRecordTracking' IS DISTINCT FROM 'true'::jsonb
      AND (coalesce(a.record->>'isProjectInternal','false') <> 'true'
        OR nullif(a.record->>'hiddenFromLibraryAt','') IS NOT NULL)
      AND coalesce(a.record->>'isCreativePreset','false') <> 'true'`))[0]?.count);
  const accountRemaining=Number(selectRows(await execute(`SELECT count(*)::text AS count
    FROM public.shiye_records a JOIN public.shiye_revisions r ON r.user_id=a.user_id
    WHERE a.store='assets'
      AND a.record->'inventoryRecordTracking' IS DISTINCT FROM 'true'::jsonb
      AND (coalesce(a.record->>'isProjectInternal','false') <> 'true'
        OR nullif(a.record->>'hiddenFromLibraryAt','') IS NOT NULL)
      AND coalesce(a.record->>'isCreativePreset','false') <> 'true'`))[0]?.count);
  if(!Number.isSafeInteger(remaining))throw Error('Could not verify remaining legacy materials');
  if(!Number.isSafeInteger(accountRemaining))throw Error('Could not verify account legacy materials');
  if(!apply&&materials!==accountRemaining)
    throw Error(`Inventory scan mismatch: planned ${materials}, active ${accountRemaining}`);
  if(apply&&remaining!==0)throw Error(`Inventory migration incomplete: ${remaining} old materials remain`);
  console.log(JSON.stringify({mode:apply?'applied':'dry-run',accounts,materials,intakes,outflows,
    consolidated,
    remaining,accountRemaining,unscopedRemaining:remaining-accountRemaining}));
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  await main();
