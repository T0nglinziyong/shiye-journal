import {materialUsageCount,stockCount} from './material-inventory.js';
import {createInventoryRecord,editInventoryRecord} from './inventory-records.js';

// CloudBase migration summarizes each old material in at most one intake and
// one outflow row. Related original rows are backed up atomically.
function detachLegacyLines(records,ids){
  const removedRecords=[],revisedRecords=[];
  for(const row of records){
    const old=row.lines?.filter(line=>ids.has(line.assetId))||[];
    if(!old.length)continue;
    const remaining=row.lines.filter(line=>!ids.has(line.assetId));
    if(remaining.length)revisedRecords.push(editInventoryRecord(row,{lines:remaining}));
    else removedRecords.push(row);
  }
  return {removedRecords,revisedRecords};
}
export function planLegacyInventoryConversion(asset,records=[],projects=[],nonConsumable=asset.nonConsumable===true){
  if(asset.inventoryRecordTracking===true)return null;
  const related=records.filter(row=>(row.lines||[]).some(line=>line.assetId===asset.id));
  const stock=stockCount(asset),used=materialUsageCount(asset,projects,records);
  const intake=asset.nonConsumable===true&&nonConsumable===true?stock:stock+used;
  if(!Number.isSafeInteger(intake)||intake>999999999||used>999999999)
    throw Error(`「${asset.title||'素材'}」的历史数量超过记录范围`);
  const now=new Date().toISOString(),added=[];
  const add=(direction,quantity)=>{
    if(quantity>0){
      added.push(createInventoryRecord({direction,reason:'使用',
        lines:[{assetId:asset.id,quantity}],
        sourceMatchJobIds:direction==='outflow'?[...(asset.inventoryMatchIds||[]),
          ...(asset.inventoryMatchUses||[]).map(item=>item.matchId),
          ...related.flatMap(row=>row.sourceMatchJobIds||[])]:[],
        at:direction==='intake'&&Number.isFinite(Date.parse(asset.createdAt))?asset.createdAt:now,
        note:direction==='intake'?'旧数据转换：历史入库汇总':'旧数据转换：历史消耗汇总',
        fieldSources:{at:'default',note:'default'}}));
    }
  };
  add('intake',intake);add('outflow',used);
  const converted={...asset,inventoryRecordTracking:true,nonConsumable:nonConsumable===true,
    updatedAt:now};
  delete converted.stockCount;
  const backup={id:`inventory:legacy-backup:${asset.id}`,kind:'inventoryLegacyBackup',
    asset:structuredClone(asset),records:structuredClone(related),createdAt:now};
  return {asset:converted,records:added,...detachLegacyLines(records,new Set([asset.id])),backup};
}

// Match the JSON text predicates used by the CloudBase account scan. Older
// rows can contain string flags such as "false", which are truthy in JS.
export const isLegacyMaterialCandidate=asset=>asset?.inventoryRecordTracking!==true&&
  (String(asset?.isProjectInternal??'false')!=='true'||
    String(asset?.hiddenFromLibraryAt??'')!=='')&&
  String(asset?.isCreativePreset??'false')!=='true';

export function planLegacyInventoryBatchConversion(assets,records=[],projects=[],trash=[]){
  const plans=(assets||[]).filter(isLegacyMaterialCandidate)
    .map(asset=>planLegacyInventoryConversion(asset,records,projects));
  const converted=new Map(plans.map(plan=>[plan.asset.id,plan]));
  const revisedTrash=(trash||[]).filter(entry=>entry.kind==='asset'&&
    converted.has(entry.item?.id)).map(entry=>{
      const plan=converted.get(entry.item.id);
      plan.backup.trashEntries=[...(plan.backup.trashEntries||[]),structuredClone(entry)];
      const item={...entry.item,inventoryRecordTracking:true,
        nonConsumable:plan.asset.nonConsumable,updatedAt:plan.asset.updatedAt};
      delete item.stockCount;
      return {...entry,item};
    });
  const changes=detachLegacyLines(records,new Set(plans.map(plan=>plan.asset.id)));
  return {assets:plans.map(plan=>plan.asset),
    records:plans.flatMap(plan=>plan.records),
    revisedTrash,
    ...changes,
    backups:plans.map(plan=>plan.backup)};
}
