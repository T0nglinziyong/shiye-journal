import {addQuantity,validInventoryQuantity} from './inventory-quantity.js';
import {materialKindName,materialKindDetails,materialRoleName,contentCategories,tagGroups} from './material-taxonomy.js';
import {purchaseMethodLabel} from './purchase-details.js';

const monthKey=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}`;
const dayKey=date=>`${monthKey(date)}-${String(date.getDate()).padStart(2,'0')}`;
const safeQuantity=value=>validInventoryQuantity(value)&&value>0?value:0;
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
    .slice(0,80);
}

export function inventoryDimensionInsights(assets=[],records=[],dimension='kind'){
  const visible=assets.filter(asset=>!asset.hidden&&!asset.isProjectInternal&&!asset.isCreativePreset);
  const present=new Set(visible.map(asset=>asset.id));
  const groups=new Map();
  const add=(id,name,assetIDs,recordID=null)=>{
    if(!id)return;
    let row=groups.get(id);
    if(!row){row={id,name,count:0,assetIDs:new Set(),recordIDs:new Set()};groups.set(id,row);}
    if(recordID){if(row.recordIDs.has(recordID))return;row.recordIDs.add(recordID);row.count++;}
    else row.count++;
    for(const assetID of assetIDs)if(present.has(assetID))row.assetIDs.add(assetID);
  };
  if(dimension==='method'||dimension==='merchant'){
    for(const record of records){
      if(record.direction!=='intake')continue;
      const id=String(dimension==='method'?record.purchaseMethod:record.purchaseMerchant||'').trim();
      if(!id)continue;
      add(id,dimension==='method'?purchaseMethodLabel(id):id,
        (record.lines||[]).map(line=>line.assetId),record.id);
    }
  }else{
    const detailNames=new Map(materialKindDetails.map(([id,name])=>[id,name]));
    const categoryNames=new Map(contentCategories);
    for(const asset of visible){
      const values=dimension==='detail'?[[asset.kindDetail,detailNames.get(asset.kindDetail)]]:
        dimension==='content'?(Array.isArray(asset.contentCategories)?asset.contentCategories:[])
          .map(id=>[id,categoryNames.get(id)]):
        dimension==='role'?[[asset.role,materialRoleName(asset.role)]]:
          [[asset.kind||'other',materialKindName(asset.kind||'other')]];
      for(const [id,name] of new Map(values.filter(([id])=>id)).entries())
        add(id,name||id,[asset.id]);
    }
  }
  return [...groups.values()].map(({assetIDs,recordIDs,...row})=>({...row,assetIDs:[...assetIDs]}))
    .sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'zh-CN'));
}

export function pieDimensionItems(items=[]){
  const total=items.reduce((sum,item)=>sum+item.count,0);
  if(!total)return items;
  const visible=items.filter(item=>item.count/total>=0.02);
  const small=items.filter(item=>item.count/total<0.02);
  if(!small.length)return items;
  return [...visible,{
    id:'__shiye_other_dimensions__',name:`其余${small.length}项`,
    count:small.reduce((sum,item)=>sum+item.count,0),
    assetIDs:[...new Set(small.flatMap(item=>item.assetIDs))]
  }];
}

export function niceTrendCeiling(value,minimum=1){
  if(!Number.isFinite(value)||value<=0)return minimum;
  const magnitude=10**Math.floor(Math.log10(Math.max(value,minimum)));
  return Math.max(minimum,Math.ceil(value/magnitude)*magnitude);
}

export function niceTrendFloor(value){
  if(!Number.isFinite(value)||value<=0)return 0;
  return 10**Math.floor(Math.log10(value));
}

export function inventoryInsights(assets=[],records=[],now=new Date(),range='halfYear'){
  const visible=assets.filter(asset=>!asset.hidden&&!asset.isProjectInternal&&!asset.isCreativePreset);
  const byKind=new Map(),usageByAsset=new Map();
  for(const asset of visible){
    const kind=asset.kind||'other';
    byKind.set(kind,(byKind.get(kind)||0)+1);
  }
  const recordDates=records.filter(record=>record.direction==='intake'||record.direction==='outflow')
    .map(record=>new Date(record.at||record.createdAt)).filter(date=>Number.isFinite(date.getTime()));
  const first=recordDates.length?new Date(recordDates.reduce((min,date)=>Math.min(min,date.getTime()),Infinity)):now;
  const last=range==='all'&&recordDates.length?
    new Date(recordDates.reduce((max,date)=>Math.max(max,date.getTime()),now.getTime())):now;
  const end=new Date(last.getFullYear(),last.getMonth(),last.getDate()+1);
  const start=range==='month'?new Date(now.getFullYear(),now.getMonth(),now.getDate()-29):
    range==='year'?new Date(now.getFullYear(),now.getMonth()-11,1):
      range==='all'?new Date(first.getFullYear(),first.getMonth(),1):
        new Date(now.getFullYear(),now.getMonth()-5,1);
  const months=[];
  for(let date=new Date(start.getFullYear(),start.getMonth(),1);date<end;
    date=new Date(date.getFullYear(),date.getMonth()+1,1))months.push(monthKey(date));
  const buckets=[];
  if(range==='month'){
    for(let date=new Date(start);date<end;date=new Date(date.getFullYear(),date.getMonth(),date.getDate()+7)){
      const bucketEnd=new Date(Math.min(end.getTime(),new Date(date.getFullYear(),date.getMonth(),date.getDate()+7).getTime()));
      buckets.push({key:`w-${dayKey(date)}`,label:`${date.getMonth()+1}/${date.getDate()}`,
        start:new Date(date),end:bucketEnd,intake:0,outflow:0,assetIDs:new Set(),
        intakeIDs:new Set(),outflowIDs:new Set(),spendCents:0});
    }
  }else{
    for(let date=new Date(start.getFullYear(),start.getMonth(),1);date<end;
      date=new Date(date.getFullYear(),date.getMonth()+1,1)){
      buckets.push({key:`m-${monthKey(date)}`,label:range==='all'?`${String(date.getFullYear()).slice(2)}/${date.getMonth()+1}`:`${date.getMonth()+1}月`,
        start:new Date(date),end:new Date(date.getFullYear(),date.getMonth()+1,1),
        intake:0,outflow:0,assetIDs:new Set(),intakeIDs:new Set(),outflowIDs:new Set(),spendCents:0});
    }
  }
  const monthlyBuckets=range==='month'?null:new Map(buckets.map(bucket=>[bucket.key,bucket]));
  const days=new Map();
  let totalIntake=0,totalOutflow=0,totalSpendCents=0;
  for(const record of records){
    if(record.direction!=='intake'&&record.direction!=='outflow')continue;
    const date=new Date(record.at||record.createdAt);
    if(!Number.isFinite(date.getTime()))continue;
    const inRange=date>=start&&date<end;
    const bucket=inRange?(monthlyBuckets?.get(`m-${monthKey(date)}`)||
      buckets.find(item=>date>=item.start&&date<item.end)):null;
    const key=dayKey(date);
    let day=inRange?days.get(key):null;
    const spendCents=record.direction==='intake'&&Number.isSafeInteger(record.purchaseAmountCents)&&record.purchaseAmountCents>0?
      record.purchaseAmountCents:0;
    if(inRange&&spendCents){
      if(!day){day={key,intake:0,outflow:0,spendCents:0,assetIDs:new Set(),
        intakeIDs:new Set(),outflowIDs:new Set()};days.set(key,day);}
      day.spendCents+=spendCents;
      if(bucket)bucket.spendCents+=spendCents;
      totalSpendCents+=spendCents;
    }
    for(const line of record.lines||[]){
      const quantity=safeQuantity(line.quantity);
      if(!quantity||!line.assetId)continue;
      if(inRange){
        if(!day){day={key,intake:0,outflow:0,spendCents:0,assetIDs:new Set(),
          intakeIDs:new Set(),outflowIDs:new Set()};days.set(key,day);}
        day[record.direction]=addQuantity(day[record.direction],quantity);day.assetIDs.add(line.assetId);
        day[record.direction+'IDs'].add(line.assetId);
        if(bucket){bucket[record.direction]=addQuantity(bucket[record.direction],quantity);bucket.assetIDs.add(line.assetId);
          bucket[record.direction+'IDs'].add(line.assetId);}
        if(record.direction==='intake')totalIntake=addQuantity(totalIntake,quantity);
        else totalOutflow=addQuantity(totalOutflow,quantity);
      }
      if(record.direction==='outflow')
        usageByAsset.set(line.assetId,addQuantity(usageByAsset.get(line.assetId)||0,quantity));
    }
  }
  return {
    kinds:[...byKind].map(([id,count])=>({id,name:materialKindName(id),count}))
      .sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'zh-CN')),
    keywords:inventoryKeywordInsights(visible),
    months:buckets.map(bucket=>({...bucket,assetIDs:[...bucket.assetIDs],
      intakeIDs:[...bucket.intakeIDs],outflowIDs:[...bucket.outflowIDs]})),
    activity:{buckets:buckets.map(bucket=>({...bucket,assetIDs:[...bucket.assetIDs],
      intakeIDs:[...bucket.intakeIDs],outflowIDs:[...bucket.outflowIDs]})),
      days:new Map([...days].map(([key,day])=>[key,{...day,assetIDs:[...day.assetIDs],
        intakeIDs:[...day.intakeIDs],outflowIDs:[...day.outflowIDs]}])),
      months,totalIntake,totalOutflow,totalSpendCents},
    usageByAsset
  };
}
