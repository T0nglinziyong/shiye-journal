// A library asset is one physical design. stockCount records how many usable
// copies the owner has; scene materialUnitIndex remains a separate page-level
// allocation rule and never changes this count by itself.
export function stockCount(asset){
  const value=asset?.stockCount;
  return Number.isSafeInteger(value)&&value>=0?value:1;
}

export function setStockCount(asset,value,at=new Date().toISOString()){
  if(value===''||value===null||typeof value==='boolean')
    throw Error('库存数量须为 0 到 99999 的整数');
  const count=Number(value);
  if(!Number.isSafeInteger(count)||count<0||count>99999)
    throw Error('库存数量须为 0 到 99999 的整数');
  return {...asset,stockCount:count,stockUpdatedAt:at,updatedAt:at};
}

// A placed material counts once per finished work. Inventory deductions without
// a surviving work still count; the match job ID prevents double counting.
export function materialUsageCount(asset,projects=[]){
  const unmatched=new Set(asset?.inventoryMatchIds||[]);
  let works=0,legacyImports=0;
  for(const work of projects){
    if(work?.isDraft||work?.isTemplate)continue;
    const used=new Set(work?.usedAssetIDs||[]);
    for(const draft of work?.drafts||[]){
      const visit=node=>{
        if(node.type==='material'&&node.assetID)used.add(node.assetID);
        for(const child of node.children||[])visit(child);
      };
      for(const node of draft.layers?.length?draft.layers:(draft.items||[]))visit(node);
    }
    if(!used.has(asset?.id))continue;
    works++;
    if(work.sourceMatchJobId)unmatched.delete(work.sourceMatchJobId);
    else if(work.source==='imported')legacyImports++;
  }
  return works+Math.max(0,unmatched.size-legacyImports);
}

export function consumeMatchedAssets(assets,ids,matchId,at=new Date().toISOString()){
  if(!/^[a-f0-9-]{36}$/i.test(matchId||''))throw Error('匹配任务编号无效');
  const unique=[...new Set(ids)];
  if(!unique.length)throw Error('请先选择使用的素材');
  const byId=new Map(assets.map(item=>[item.id,item]));
  const changed=[];
  for(const id of unique){
    const asset=byId.get(id);
    if(!asset||asset.hidden||asset.isProjectInternal||asset.isCreativePreset)throw Error('所选素材已不在可用素材库中');
    if((asset.inventoryMatchIds||[]).includes(matchId))continue;
    const count=stockCount(asset);
    if(count<1)throw Error(`${asset.title||'素材'}库存不足；可取消该项扣减后继续保存作品`);
    changed.push({...setStockCount(asset,count-1,at),
      inventoryMatchIds:[...(asset.inventoryMatchIds||[]),matchId]});
  }
  return changed;
}
