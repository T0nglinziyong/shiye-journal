// One query contract for the whole library and an individual series. Querying
// always precedes pagination; missing dates and duplicate titles have a stable
// ID tie-break so a card cannot jump between pages on repeated renders.
import {materialKindName,materialRoleName,materialKindDetails,contentCategories,layoutFits,tagGroups} from './material-taxonomy.js';
import {materialUsageCount,stockCount,inventoryCountIndex} from './material-inventory.js';
import {normalizeStatusFilter} from './catalog-filter-state.js';
import {materialReviewStatus} from './material-classification.js';
const normalized=value=>String(value??'').normalize('NFKC').toLocaleLowerCase();
export const assetSearchTerms=query=>normalized(query).split(/[\s+]+/u).filter(Boolean);
const date=value=>{const parsed=Date.parse(value||'');return Number.isFinite(parsed)?parsed:0;};
function assetSearchFields(asset,seriesById){
  const label=(list,id)=>list.find(([value])=>value===id)?.[1]||id;
  const series=seriesById?.get(asset.seriesID??null);
  return {name:normalized(asset.title),series:normalized(series?.title),tags:normalized([
    materialKindName(asset.kind),label(materialKindDetails,asset.kindDetail),
    materialRoleName(asset.role),...(asset.secondaryRoles||[]).map(materialRoleName),
    ...(asset.contentCategories||[]).map(id=>label(contentCategories,id)),
    ...(asset.layoutFits||[]).map(id=>label(layoutFits,id)),
    ...tagGroups.flatMap(([key])=>asset[key]||[]),...(asset.tags||[]),...(asset.semanticTags||[]),
    ...(asset.palette||[]),
    asset.isCreativePreset?'预设':null].filter(Boolean).join(' ')),
    description:normalized([asset.description,asset.templateUseNotes].filter(Boolean).join(' '))};
}
export function searchableAssetText(asset,seriesById){return Object.values(assetSearchFields(asset,seriesById)).join(' ');}
export function assetRelevanceScore(asset,terms,seriesById){
  const fields=assetSearchFields(asset,seriesById);
  return terms.reduce((score,term)=>score+(fields.name.includes(term)?100:
    fields.series.includes(term)?30:fields.tags.includes(term)?10:
      fields.description.includes(term)?1:0),0);
}
export function searchAssets(assets,query,{series=[],limit=Infinity}={}){
  const terms=assetSearchTerms(query),seriesById=new Map(series.map(row=>[row.id,row]));
  const matches=assets.filter(asset=>terms.every(term=>searchableAssetText(asset,seriesById).includes(term)));
  if(terms.length)matches.sort((a,b)=>assetRelevanceScore(b,terms,seriesById)-
    assetRelevanceScore(a,terms,seriesById)||String(a.id).localeCompare(String(b.id)));
  return matches.slice(0,limit);
}
export function queryAssets(assets,{query='',kind='all',status='all',seriesID='all',
  kindFilter='all',statusFilter='all',seriesFilter='all',
  sort='newest',recent=false,now=Date.now(),usageByCount=false,projects=[],inventoryRecords=[],series=[]}={}){
  const terms=assetSearchTerms(query);
  const seriesById=new Map(series.map(row=>[row.id,row]));
  const inventoryIndex=inventoryCountIndex(inventoryRecords);
  const choices=value=>String(value||'all').split('|').filter(Boolean);
  const statusMatch=(asset,value)=>{
    switch(value){
      case 'ready':return materialReviewStatus(asset)==='ready'&&!asset.isCreativePreset;
      case 'pendingReview':case 'unready':return materialReviewStatus(asset)!=='ready'&&!asset.isCreativePreset;
      case 'used':return usageByCount?materialUsageCount(asset,projects,inventoryRecords,inventoryIndex)>0:asset.usageStatus==='used';
      case 'unused':return (usageByCount?materialUsageCount(asset,projects,inventoryRecords,inventoryIndex)===0:asset.usageStatus!=='used')&&!asset.isCreativePreset;
      case 'consumable':return asset.nonConsumable!==true&&!asset.isCreativePreset;
      case 'nonConsumable':return asset.nonConsumable===true&&!asset.isCreativePreset;
      case 'inStock':return stockCount(asset,inventoryIndex)>0;
      case 'outOfStock':return stockCount(asset,inventoryIndex)<=0;
      case 'preset':return !!asset.isCreativePreset;
      case 'favorite':return !!asset.isFavorite;
      case 'inside':return !!asset.seriesID;
      case 'outside':return !asset.seriesID;
      default:return true;
    }
  };
  const matchesAny=(value,check)=>choices(value).includes('all')||choices(value).some(check);
  const matches=assets.filter(asset=>{
    if(asset.isProjectInternal)return false;
    if(seriesID!=='all'&&(seriesID==='none'?!!asset.seriesID:asset.seriesID!==seriesID))return false;
    if(!matchesAny(seriesFilter,id=>id==='none'?!asset.seriesID:asset.seriesID===id))return false;
    if(!matchesAny(kind,id=>asset.kind===id)||!matchesAny(kindFilter,id=>asset.kind===id))return false;
    if(!matchesAny(status,id=>statusMatch(asset,id)))return false;
    if(!choices(normalizeStatusFilter(statusFilter)).every(id=>id==='all'||statusMatch(asset,id)))return false;
    if(recent&&(!Number.isFinite(Date.parse(asset.createdAt))||now-date(asset.createdAt)>30*864e5))return false;
    if(terms.length){const text=searchableAssetText(asset,seriesById);
      if(!terms.every(term=>text.includes(term)))return false;}
    return true;
  });
  const byName=sort==='name'||sort==='name-desc';
  const basis=sort==='oldest'||sort==='newest'?'created':sort.replace(/-asc$|-desc$/,'');
  const relevance=sort==='relevance'||sort==='relevance-asc';
  const byUsage=sort==='usage'||sort==='usage-asc';
  const byStock=sort==='stock'||sort==='stock-asc';
  const ascending=sort==='name'||sort==='oldest'||sort==='updated-oldest'||
    sort==='relevance-asc'||sort==='usage-asc'||sort==='stock-asc';
  const relevanceScores=relevance&&terms.length?
    new Map(matches.map(asset=>[asset,assetRelevanceScore(asset,terms,seriesById)])):null;
  const usageScores=byUsage?
    new Map(matches.map(asset=>[asset,materialUsageCount(asset,projects,inventoryRecords,inventoryIndex)])):null;
  matches.sort((a,b)=>{
    const first=relevanceScores?relevanceScores.get(a)-relevanceScores.get(b):
      usageScores?usageScores.get(a)-usageScores.get(b):
      byStock?stockCount(a,inventoryIndex)-stockCount(b,inventoryIndex):
      byName?normalized(a.title).localeCompare(normalized(b.title),'zh-CN'):
      sort.startsWith('updated')?date(a.updatedAt||a.createdAt)-date(b.updatedAt||b.createdAt):
      date(a.createdAt)-date(b.createdAt);
    if(first)return ascending?first:-first;
    if(relevance&&terms.length){
      const added=date(a.createdAt)-date(b.createdAt);
      if(added)return -added;
    }
    // Keep materials from one imported photo together regardless of UUID.
    if(basis==='created'&&a.importBatchID&&a.importBatchID===b.importBatchID){
      const page=(Number(a.sourcePageIndex)||0)-(Number(b.sourcePageIndex)||0);
      const item=(Number(a.sourceCandidateIndex)||0)-(Number(b.sourceCandidateIndex)||0);
      if(page||item)return page||item;
    }
    return String(a.id).localeCompare(String(b.id));
  });
  return matches;
}
