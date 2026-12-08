import {materialKindName,tagGroups} from './material-taxonomy.js';

const monthKey=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}`;
const safeQuantity=value=>Number.isSafeInteger(value)&&value>0?value:0;
const keywordWeights=Object.freeze({contentTags:1.4,themeTags:1.5,styleTags:1,
  moodTags:1.1,tags:1,semanticTags:1.1,colorTags:.65,materialTags:.7});
const genericKeywords=new Set(['素材','手帐','手账','其他','普通','未分类','暂未归类',
  '未知','不确定','无具体内容','无','装饰']);

export function assetInsightKeywords(asset){
  const tags=tagGroups.flatMap(([key])=>Array.isArray(asset?.[key])?asset[key]:[]);
  return [...new Set([...tags,...(Array.isArray(asset?.semanticTags)?asset.semanticTags:[])]
    .map(value=>String(value||'').trim()).filter(Boolean))];
}

export function inventoryKeywordInsights(assets=[],{metric='discover',includeColorMaterial=false}={}){
  const visible=assets.filter(asset=>!asset.hidden&&!asset.isProjectInternal&&!asset.isCreativePreset);
  const entries=new Map();
  for(const asset of visible){
    const perAsset=new Map();
    const colorMaterial=new Set([...(Array.isArray(asset.colorTags)?asset.colorTags:[]),
      ...(Array.isArray(asset.materialTags)?asset.materialTags:[])]);
    for(const field of [...tagGroups.map(([key])=>key),'semanticTags']){
      if(!includeColorMaterial&&(field==='colorTags'||field==='materialTags'))continue;
      for(const raw of Array.isArray(asset[field])?asset[field]:[]){
        const name=String(raw||'').trim();
        if(!name||genericKeywords.has(name.toLowerCase()))continue;
        if(!includeColorMaterial&&(field==='tags'||field==='semanticTags')&&colorMaterial.has(name))continue;
        perAsset.set(name,Math.max(perAsset.get(name)||0,keywordWeights[field]||1));
      }
    }
    for(const [name,weight] of perAsset){
      const entry=entries.get(name)||{name,count:0,weight:0};
      entry.count++;
      entry.weight+=weight;
      entries.set(name,entry);
    }
  }
  const total=visible.length;
  return [...entries.values()].map(entry=>({name:entry.name,count:entry.count,
    score:metric==='count'?entry.count:
      entry.weight*Math.log((total+1)/(entry.count+.5))}))
    .sort((a,b)=>b.score-a.score||b.count-a.count||a.name.localeCompare(b.name,'zh-CN'))
    .slice(0,40);
}

export function inventoryInsights(assets=[],records=[],now=new Date()){
  const visible=assets.filter(asset=>!asset.hidden&&!asset.isProjectInternal&&!asset.isCreativePreset);
  const byKind=new Map(),usageByAsset=new Map();
  for(const asset of visible){
    const kind=asset.kind||'other';
    byKind.set(kind,(byKind.get(kind)||0)+1);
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
    keywords:inventoryKeywordInsights(visible),
    months:months.map(month=>({...month,assetIDs:[...month.assetIDs]})),
    usageByAsset
  };
}
