import {addQuantity,validInventoryQuantity} from './inventory-quantity.js';
import {stockCount,setStockCount} from './material-inventory.js';
import {normalizePurchaseDetails,purchaseAmountCents,purchaseMethodLabel,formatPurchaseAmount} from './purchase-details.js';

export function inventoryRecordSummary(record){
  if(record?.direction!=='intake')return record?.note||record?.reason||'使用';
  const parts=[String(record.purchaseMerchant||'').trim(),
    record.purchaseMethod?purchaseMethodLabel(record.purchaseMethod):'',
    Number.isSafeInteger(record.purchaseAmountCents)?formatPurchaseAmount(record.purchaseAmountCents):'']
    .filter(Boolean);
  return parts.length?parts.join(' · '):record.note||'未填写备注';
}

export const INVENTORY_RECORD_PREFIX='inventory:';
export const isInventoryRecord=row=>row?.kind==='inventoryRecord'&&
  typeof row.id==='string'&&row.id.startsWith(INVENTORY_RECORD_PREFIX)&&
  ['intake','outflow'].includes(row.direction);
export const inventoryRecords=rows=>(rows||[]).filter(isInventoryRecord)
  .sort((a,b)=>(Date.parse(b.updatedAt)||0)-(Date.parse(a.updatedAt)||0));

function validQuantity(value){
  const number=Number(value);
  if(value===''||value===null||typeof value==='boolean'||
    !validInventoryQuantity(number)||number<=0||number>999999999)
    throw Error('每种素材的数量须为 0.01 到 999999999，最多两位小数');
  return number;
}

export function normalizeInventoryLines(lines){
  if(!Array.isArray(lines)||!lines.length)throw Error('记录至少需要关联一种素材');
  const totals=new Map();
  for(const line of lines){
    if(typeof line?.assetId!=='string'||!line.assetId)throw Error('关联素材无效');
    const total=addQuantity(totals.get(line.assetId)||0,validQuantity(line.quantity));
    if(total>999999999)throw Error('单种素材的数量不能超过 999999999');
    totals.set(line.assetId,total);
  }
  return [...totals].map(([assetId,quantity])=>({assetId,quantity}));
}

const fields=['purchaseMerchant','purchaseMethod','purchaseAmountCents','at','note'];
const hasValue=value=>value!==null&&value!==undefined&&value!=='';
export function createInventoryRecord({id=crypto.randomUUID(),direction='intake',reason='',lines,photoBlobIds=[],
  purchaseMerchant='',purchaseMethod='',totalAmount='',purchaseAmountCents:storedAmount,
  at='',note='',fieldSources={},deductStock=true,sourceMatchJobIds=[],
  createdAt=new Date().toISOString(),updatedAt=createdAt}={}){
  if(!['intake','outflow'].includes(direction))throw Error('记录方向无效');
  const details=direction==='intake'?normalizePurchaseDetails({purchaseMerchant,purchaseMethod}):
    {purchaseMerchant:'',purchaseMethod:''};
  const cents=storedAmount===undefined?purchaseAmountCents(totalAmount):storedAmount;
  if(cents!==null&&(!Number.isSafeInteger(cents)||cents<0||cents>999999999))
    throw Error('入库总金额无效');
  const timestamp=at?new Date(at).toISOString():createdAt;
  if(!Number.isFinite(Date.parse(timestamp)))throw Error('入库日期无效');
  const cleanNote=String(note||'').trim();
  if(cleanNote.length>500)throw Error('备注不能超过 500 个字');
  const sources={};
  const values={...details,purchaseAmountCents:direction==='intake'?cents:null,at:timestamp,note:cleanNote};
  for(const key of fields)sources[key]=fieldSources[key]==='default'?'default':
    fieldSources[key]==='user'||hasValue(values[key])?'user':'default';
  return {id:id.startsWith(INVENTORY_RECORD_PREFIX)?id:INVENTORY_RECORD_PREFIX+id,
    kind:'inventoryRecord',direction,reason:direction==='outflow'?String(reason||'使用').trim():'',
    deductStock:direction==='outflow'?deductStock!==false:true,
    sourceMatchJobIds:[...new Set(sourceMatchJobIds.filter(Boolean))],
    ...values,fieldSources:sources,
    lines:normalizeInventoryLines(lines),photoBlobIds:[...new Set(photoBlobIds.filter(Boolean))],
    createdAt,updatedAt};
}

export function editInventoryRecord(before,changes){
  if(!isInventoryRecord(before))throw Error('库存记录无效');
  const next=createInventoryRecord({...before,...changes,
    id:before.id,createdAt:before.createdAt,updatedAt:new Date().toISOString(),
    fieldSources:{...before.fieldSources,...changes.fieldSources}});
  return next;
}

export function applyInventoryRecordMutation(changes,assets,{at=new Date().toISOString()}={}){
  const deltas=new Map();
  const directions=new Map();
  for(const {before,after} of changes){
    for(const [record,sign] of [[before,-1],[after,1]])for(const line of record?.lines||[]){
      const direction=record.direction;
      if(!directions.has(line.assetId))directions.set(line.assetId,{intake:0,outflow:0});
      directions.get(line.assetId)[direction]=addQuantity(directions.get(line.assetId)[direction],sign*line.quantity);
      // Legacy assets retain their existing stock baseline until their data is converted.
      const legacyFactor=direction==='intake'?1:record.deductStock===false?0:-1;
      deltas.set(line.assetId,addQuantity(deltas.get(line.assetId)||0,sign*line.quantity*legacyFactor));
    }
  }
  const byId=new Map((assets||[]).map(asset=>[asset.id,asset]));
  for(const {before,after} of changes)for(const line of [...(before?.lines||[]),...(after?.lines||[])]){
    const asset=byId.get(line.assetId);
    if(!asset||asset.hidden||asset.isProjectInternal||asset.isCreativePreset)
      throw Error('记录关联了不存在或不可用的素材');
  }
  return [...directions].map(([id])=>{
    const asset=byId.get(id);
    if(!asset||asset.hidden||asset.isProjectInternal||asset.isCreativePreset)
      throw Error('记录关联了不存在或不可用的素材');
    if(asset.inventoryRecordTracking===true)return null;
    const delta=deltas.get(id);
    return delta?setStockCount(asset,addQuantity(stockCount(asset),delta),at):null;
  }).filter(Boolean);
}

export function recordedIntakeCount(assetId,records){
  return (records||[]).filter(row=>row.direction==='intake').reduce((count,row)=>addQuantity(count,
    (row.lines||[]).filter(line=>line.assetId===assetId).reduce((sum,line)=>addQuantity(sum,line.quantity),0)),0);
}

export function applyMaterialConsumptionMode(asset,nonConsumable){
  return {...asset,nonConsumable:nonConsumable===true};
}

export function createMatchedInventoryRecord(ids,matchJobId,{deductStock=true,correctedPhotoBlobId=null,
  at=new Date().toISOString()}={}){
  if(!/^[a-f0-9-]{36}$/i.test(matchJobId||''))throw Error('匹配任务编号无效');
  const quantities=new Map();
  for(const item of ids){
    const id=typeof item==='string'?item:item.assetId;
    const quantity=typeof item==='string'?1:validQuantity(item.uses);
    quantities.set(id,addQuantity(quantities.get(id)||0,quantity));
  }
  return createInventoryRecord({direction:'outflow',reason:'使用',
    lines:[...quantities].map(([assetId,quantity])=>({assetId,quantity})),
    at,deductStock,sourceMatchJobIds:[matchJobId],
    photoBlobIds:correctedPhotoBlobId?[correctedPhotoBlobId]:[]});
}

export function recordedOutflowCount(assetId,records){
  return (records||[]).filter(row=>row.direction==='outflow').reduce((count,row)=>addQuantity(count,
    (row.lines||[]).filter(line=>line.assetId===assetId).reduce((sum,line)=>addQuantity(sum,line.quantity),0)),0);
}

// A default never overrides information explicitly entered by the user.
// Conflicting explicit values are returned for the UI to resolve, not guessed.
export function mergeInventoryRecordValues(target,source,resolutions={}){
  if(!isInventoryRecord(target)||!isInventoryRecord(source)||target.id===source.id||
    target.direction!==source.direction)
    throw Error('只能合并两笔不同且同方向的库存记录');
  if(target.direction==='outflow'&&target.reason!==source.reason&&
    !Object.hasOwn(resolutions,'reason'))return {conflicts:[{field:'reason',left:target.reason,right:source.reason}],record:null};
  if(target.direction==='outflow'&&target.deductStock!==source.deductStock)
    throw Error('扣库存与只计使用次数的记录不能合并');
  const conflicts=[],values={},fieldSources={};
  for(const key of fields){
    const left=target[key],right=source[key];
    if(key==='purchaseAmountCents'){
      // Amounts belong to transactions, not to individual materials. Merging
      // two complete amounts adds them; a missing amount keeps the total unknown.
      values[key]=left===null||right===null?null:left+right;
      fieldSources[key]=values[key]===null?'default':'user';
      continue;
    }
    const leftUser=target.fieldSources?.[key]==='user'&&hasValue(left);
    const rightUser=source.fieldSources?.[key]==='user'&&hasValue(right);
    if(leftUser&&rightUser&&left!==right&&!Object.hasOwn(resolutions,key)){
      conflicts.push({field:key,left,right});continue;
    }
    values[key]=Object.hasOwn(resolutions,key)?resolutions[key]:
      rightUser&&!leftUser?right:left;
    fieldSources[key]=leftUser||rightUser||Object.hasOwn(resolutions,key)?'user':'default';
  }
  if(conflicts.length)return {conflicts,record:null};
  const quantities=new Map();
  for(const line of [...target.lines,...source.lines])
    quantities.set(line.assetId,addQuantity(quantities.get(line.assetId)||0,line.quantity));
  const record=editInventoryRecord(target,{...values,fieldSources,
    reason:resolutions.reason??target.reason,
    sourceMatchJobIds:[...new Set([...(target.sourceMatchJobIds||[]),...(source.sourceMatchJobIds||[])])],
    lines:[...quantities].map(([assetId,quantity])=>({assetId,quantity})),
    photoBlobIds:[...target.photoBlobIds,...source.photoBlobIds]});
  return {conflicts:[],record};
}

// Asset-detail operations may move only that material. Other lines and their
// portion of a known purchase amount remain in the source record.
export function mergeInventoryRecordForAsset(target,source,assetId,
  {resolutions={},allocatedAmountCents=null}={}){
  if(!target.lines.every(line=>line.assetId===assetId))
    throw Error('素材详情中只能合并仅含当前素材的目标记录');
  const line=source.lines.find(item=>item.assetId===assetId);
  if(!line)throw Error('当前素材不在这笔记录中');
  const preview=mergeInventoryRecordValues(target,source,resolutions);
  if(preview.conflicts.length)return {conflicts:preview.conflicts,changes:[]};
  const remainder=source.lines.filter(item=>item.assetId!==assetId);
  if(!remainder.length)return {conflicts:[],changes:[
    {before:target,after:preview.record},{before:source,after:null}]};
  if(source.purchaseAmountCents!==null&&
    (!Number.isSafeInteger(allocatedAmountCents)||allocatedAmountCents<0||
      allocatedAmountCents>source.purchaseAmountCents))
    throw Error('请确认当前素材分配金额，不能超过原记录金额');
  const allocated=source.purchaseAmountCents===null?null:allocatedAmountCents;
  const targetAfter=editInventoryRecord(preview.record,{
    lines:[...target.lines,line],purchaseAmountCents:
      target.purchaseAmountCents!==null&&allocated!==null?target.purchaseAmountCents+allocated:null});
  const sourceAfter=editInventoryRecord(source,{lines:remainder,
    purchaseAmountCents:allocated===null?null:source.purchaseAmountCents-allocated});
  return {conflicts:[],changes:[
    {before:target,after:targetAfter},{before:source,after:sourceAfter}]};
}
