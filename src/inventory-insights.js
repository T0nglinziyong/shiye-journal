import {materialKindName,tagGroups} from './material-taxonomy.js';

const monthKey=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}`;
const safeQuantity=value=>Number.isSafeInteger(value)&&value>0?value:0;

export function assetInsightKeywords(asset){
  const tags=tagGroups.flatMap(([key])=>Array.isArray(asset?.[key])?asset[key]:[]);
  return [...new Set([...tags,...(Array.isArray(asset?.semanticTags)?asset.semanticTags:[])]
    .map(value=>String(value||'').trim()).filter(Boolean))];
}

export function inventoryInsights(assets=[],records=[],now=new Date()){
  const visible=assets.filter(asset=>!asset.hidden&&!asset.isProjectInternal&&!asset.isCreativePreset);
  const byKind=new Map(),byKeyword=new Map(),usageByAsset=new Map();
  for(const asset of visible){
    const kind=asset.kind||'other';
    byKind.set(kind,(byKind.get(kind)||0)+1);
    for(const keyword of assetInsightKeywords(asset))
      byKeyword.set(keyword,(byKeyword.get(keyword)||0)+1);
  }
  const months=Array.from({length:6},(_,index)=>{
    const date=new Date(now.getFullYear(),now.getMonth()-5+index,1);
    return {key:monthKey(date),label:`${date.getMonth()+1}月`,intake:0,outflow:0,assetIDs:new Set()};
  });
  const byMonth=new Map(months.map(month=>[month.key,month]));
  for(const record of records){
    if(record.direction!=='intake'&&record.direction!=='outflow')continue;
    const date=new Date(record.at||record.createdAt);
    if(!Number.isFinite(date.getTime()))continue;
    const month=byMonth.get(monthKey(date));
    for(const line of record.lines||[]){
      const quantity=safeQuantity(line.quantity);
      if(!quantity||!line.assetId)continue;
      if(month){month[record.direction]+=quantity;month.assetIDs.add(line.assetId);}
      if(record.direction==='outflow')
        usageByAsset.set(line.assetId,(usageByAsset.get(line.assetId)||0)+quantity);
    }
  }
  return {
    kinds:[...byKind].map(([id,count])=>({id,name:materialKindName(id),count}))
      .sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'zh-CN')),
    keywords:[...byKeyword].map(([name,count])=>({name,count}))
      .sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'zh-CN')).slice(0,24),
    months:months.map(month=>({...month,assetIDs:[...month.assetIDs]})),
    usageByAsset
  };
}
