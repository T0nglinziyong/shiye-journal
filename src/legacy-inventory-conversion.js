import {addQuantity,validInventoryQuantity} from './inventory-quantity.js';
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
  const intake=asset.nonConsumable===true&&nonConsumable===true?stock:addQuantity(stock,used);
  if(!validInventoryQuantity(intake)||intake>999999999||used>999999999)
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

// A photo is the unit of an automatic import. Older imports retain at least
// one of these identifiers; assets without provenance must not be guessed into
// the same purchase record merely because their dates happen to match.
export function legacySourcePhotoKey(asset){
  if(asset?.sourcePageID)return `page:${asset.sourcePageID}`;
  if(asset?.importBatchID&&asset.sourcePageIndex!==null&&
    asset.sourcePageIndex!==undefined&&Number.isSafeInteger(Number(asset.sourcePageIndex)))
    return `batch:${asset.importBatchID}:${asset.sourcePageIndex}`;
  if(asset?.photoBlobId)return `blob:${asset.photoBlobId}`;
  return null;
}

const isAutomaticLegacyIntake=row=>row?.direction==='intake'&&
  row.note==='旧数据转换：历史入库汇总'&&
  row.fieldSources?.at==='default'&&row.fieldSources?.note==='default'&&
  row.fieldSources?.purchaseMerchant==='default'&&
  row.fieldSources?.purchaseMethod==='default'&&
  row.fieldSources?.purchaseAmountCents==='default'&&
  !row.purchaseMerchant&&!row.purchaseMethod&&row.purchaseAmountCents===null;

export function planLegacyPhotoIntakeConsolidation(assets,records){
  const byAsset=new Map((assets||[]).map(asset=>[asset.id,asset]));
  const groups=new Map();
  for(const row of records||[]){
    if(!isAutomaticLegacyIntake(row)||!row.lines?.length)continue;
    const keys=new Set(row.lines.map(line=>legacySourcePhotoKey(byAsset.get(line.assetId))));
    if(keys.size!==1||keys.has(null))continue;
    const key=[...keys][0];
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(row);
  }
  const revisedRecords=[],removedRecords=[],changes=[];
  for(const rows of groups.values()){
    if(rows.length<2)continue;
    const [target,...others]=rows.sort((a,b)=>
      (Date.parse(a.createdAt)||0)-(Date.parse(b.createdAt)||0)||a.id.localeCompare(b.id));
    const revised=editInventoryRecord(target,{
      lines:rows.flatMap(row=>row.lines),
      at:rows.map(row=>row.at).filter(Boolean).sort()[0]||target.at,
      photoBlobIds:[...new Set(rows.flatMap(row=>row.photoBlobIds||[]))],
    });
    revisedRecords.push(revised);
    removedRecords.push(...others);
    changes.push({revisedRecord:revised,removedRecords:others});
  }
  return {revisedRecords,removedRecords,changes};
}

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
  const generated=plans.flatMap(plan=>plan.records);
  const consolidated=planLegacyPhotoIntakeConsolidation(plans.map(plan=>plan.asset),generated);
  const removedIds=new Set(consolidated.removedRecords.map(row=>row.id));
  const revised=new Map(consolidated.revisedRecords.map(row=>[row.id,row]));
  return {assets:plans.map(plan=>plan.asset),
    records:generated.filter(row=>!removedIds.has(row.id)).map(row=>revised.get(row.id)||row),
    revisedTrash,
    ...changes,
    backups:plans.map(plan=>plan.backup)};
}
