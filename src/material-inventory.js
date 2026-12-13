import {addQuantity,validInventoryQuantity} from './inventory-quantity.js';
// Current-format library assets calculate balance directly from inventory
// records. Legacy assets retain their prior stock field until user conversion.
import {normalizePurchaseDetails,purchaseAmountCents} from './purchase-details.js';
export function inventoryCountIndex(records=[]){
  const counts=new Map();
  for(const row of records){
    if(row.direction!=='intake'&&row.direction!=='outflow')continue;
    for(const line of row.lines||[]){
      if(!counts.has(line.assetId))counts.set(line.assetId,{intake:0,outflow:0});
      counts.get(line.assetId)[row.direction]=addQuantity(counts.get(line.assetId)[row.direction],line.quantity);
    }
  }
  return counts;
}
export function stockCount(asset,recordsOrIndex){
  if(asset?.inventoryRecordTracking===true){
    if(!recordsOrIndex)throw Error('缺少库存记录，无法计算余量');
    const counts=(recordsOrIndex instanceof Map?recordsOrIndex:
      inventoryCountIndex(recordsOrIndex)).get(asset.id)||{intake:0,outflow:0};
    return addQuantity(counts.intake,asset.nonConsumable===true?0:-counts.outflow);
  }
  const value=asset?.stockCount;
  return validInventoryQuantity(value)&&value>=0?value:1;
}

export function setStockCount(asset,value,at=new Date().toISOString()){
  if(asset?.inventoryRecordTracking===true)throw Error('当前格式余量由入库与消耗记录计算');
  if(value===''||value===null||typeof value==='boolean')
    throw Error('库存数量无效');
  const count=Number(value);
  if(!validInventoryQuantity(count)||count<0||count>99999)
    throw Error('库存数量无效');
  return {...asset,stockCount:count,stockUpdatedAt:at,updatedAt:at};
}

// Directly edited works count once per work. A confirmed photo match records
// each distinct physical use, even when the work is later removed; match job
// IDs prevent retries and generated works from double-counting those uses.
export function materialUsageCount(asset,projects=[],records=[],recordIndex=null){
  if(asset?.inventoryRecordTracking===true)return (recordIndex||inventoryCountIndex(records)).get(asset.id)?.outflow||0;
  const unmatched=new Set(asset?.inventoryMatchIds||[]);
  const quantities=new Map((asset?.inventoryMatchUses||[]).map(item=>[item.matchId,item.quantity]));
  const recordedOutflows=(records||[]).filter(row=>row.direction==='outflow')
    .filter(row=>row.lines?.some(line=>line.assetId===asset?.id));
  const matchedRecordIds=new Set(recordedOutflows.flatMap(row=>row.sourceMatchJobIds||[]));
  const newUses=recordedOutflows.reduce((sum,row)=>addQuantity(sum,(row.lines||[])
    .filter(line=>line.assetId===asset?.id).reduce((count,line)=>addQuantity(count,line.quantity),0)),0);
  let works=0,legacyImports=0;
  for(const work of projects){
    if(work?.isDraft||work?.isTemplate)continue;
    const used=new Set(work?.usedAssetIDs||[]);
    for(const draft of work?.drafts||[]){
      const visit=node=>{
        if(node.type==='material'&&node.assetID&&!node.imprintPlacement)used.add(node.assetID);
        for(const child of node.children||[])visit(child);
      };
      for(const node of draft.layers?.length?draft.layers:(draft.items||[]))visit(node);
    }
    if(!used.has(asset?.id))continue;
    if(work.sourceMatchJobId&&(quantities.has(work.sourceMatchJobId)||
      matchedRecordIds.has(work.sourceMatchJobId)))continue;
    works++;
    if(work.sourceMatchJobId)unmatched.delete(work.sourceMatchJobId);
    else if(work.source==='imported')legacyImports++;
  }
  const recorded=works+newUses+[...quantities.values()].reduce((sum,count)=>addQuantity(sum,count),0)+
    Math.max(0,[...unmatched].filter(id=>!quantities.has(id)).length-legacyImports);
  return Math.max(0,addQuantity(recorded,validInventoryQuantity(asset?.usageCountAdjustment)?asset.usageCountAdjustment:0));
}

export function setMaterialUsageCount(asset,value,currentCount){
  const count=Number(value);
  if(value===''||value===null||typeof value==='boolean'||
    !validInventoryQuantity(count)||count<0||count>99999)
    throw Error('使用次数须为 0 到 99999，最多两位小数');
  if(!validInventoryQuantity(currentCount)||currentCount<0)
    throw Error('当前使用次数无效');
  return {...asset,usageCountAdjustment:addQuantity(asset.usageCountAdjustment||0,addQuantity(count,-currentCount))};
}

// Manual inventory entries are append-only. Corrections set a target count;
// earlier imports and uses remain visible in the history.
export function recordMaterialInventory(asset,{kind,quantity,at,note='',photoBlobId=null,
  purchaseMerchant='',purchaseMethod='',totalAmount=''},currentUsageCount){
  const amount=Number(quantity),before=stockCount(asset),usedBefore=Number(currentUsageCount);
  if(!validInventoryQuantity(amount)||amount<0||amount>99999||
    (kind!=='correct-stock'&&kind!=='correct-usage'&&amount===0))
    throw Error('数量须为 0 到 99999，最多两位小数');
  if(!['intake','use','correct-stock','correct-usage'].includes(kind))throw Error('记录类型无效');
  if(!validInventoryQuantity(usedBefore)||usedBefore<0)throw Error('当前使用次数无效');
  const date=new Date(at||Date.now());
  if(!Number.isFinite(date.getTime()))throw Error('时间无效');
  const timestamp=date.toISOString(),updatedAt=new Date().toISOString();
  const after=kind==='intake'?addQuantity(before,amount):kind==='use'?addQuantity(before,-amount):
    kind==='correct-stock'?amount:before;
  if(after<0||after>99999)throw Error('库存不足或超出数量上限');
  const usedAfter=kind==='use'?addQuantity(usedBefore,amount):
    kind==='correct-usage'?amount:usedBefore;
  if(usedAfter>99999)throw Error('使用次数超出上限');
  let next={...asset,updatedAt};
  if(after!==before)next=setStockCount(next,after,updatedAt);
  if(usedAfter!==usedBefore)next=setMaterialUsageCount(next,usedAfter,usedBefore);
  const event={id:crypto.randomUUID(),kind,quantity:amount,at:timestamp,note:String(note).trim(),
    stockBefore:before,stockAfter:after,usageBefore:usedBefore,usageAfter:usedAfter,
    ...(photoBlobId?{photoBlobId}:{})};
  if(kind==='intake'){
    const details=normalizePurchaseDetails({purchaseMerchant,purchaseMethod});
    const cents=purchaseAmountCents(totalAmount);
    if(details.purchaseMerchant)event.purchaseMerchant=details.purchaseMerchant;
    if(details.purchaseMethod)event.purchaseMethod=details.purchaseMethod;
    if(cents!==null){event.purchaseAmountCents=cents;event.purchaseCurrency='CNY';}
  }
  next.inventoryLedger=[...(asset.inventoryLedger||[]),event];
  return next;
}

export function consumeMatchedAssets(assets,ids,matchId,at=new Date().toISOString(),
  {deductStock=true,correctedPhotoBlobId=null}={}){
  if(!/^[a-f0-9-]{36}$/i.test(matchId||''))throw Error('匹配任务编号无效');
  const quantities=new Map();
  for(const id of ids)quantities.set(id,(quantities.get(id)||0)+1);
  if(!quantities.size)throw Error('请先选择使用的素材');
  const byId=new Map(assets.map(item=>[item.id,item]));
  const changed=[];
  for(const [id,quantity] of quantities){
    const asset=byId.get(id);
    if(!asset||asset.hidden||asset.isProjectInternal||asset.isCreativePreset)throw Error('所选素材已不在可用素材库中');
    if((asset.inventoryMatchUses||[]).some(item=>item.matchId===matchId)||
      (asset.inventoryMatchIds||[]).includes(matchId))continue;
    const count=stockCount(asset);
    if(deductStock&&count<quantity)throw Error(`${asset.title||'素材'}库存不足；可选择不扣库存后继续`);
    changed.push({...(deductStock?setStockCount(asset,addQuantity(count,-quantity),at):{...asset,updatedAt:at}),
      inventoryMatchUses:[...(asset.inventoryMatchUses||[]),{matchId,quantity,deductStock,
        at,stockBefore:count,stockAfter:deductStock?addQuantity(count,-quantity):count,
        ...(correctedPhotoBlobId?{correctedPhotoBlobId}:{})}]});
  }
  return changed;
}
