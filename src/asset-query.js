// One query contract for the whole library and an individual series. Querying
// always precedes pagination; missing dates and duplicate titles have a stable
// ID tie-break so a card cannot jump between pages on repeated renders.
import {materialKindName,materialRoleName,materialKindDetails,contentCategories,layoutFits,tagGroups} from './material-taxonomy.js';
import {materialUsageCount} from './material-inventory.js';
const normalized=value=>String(value??'').normalize('NFKC').toLocaleLowerCase();
const date=value=>{const parsed=Date.parse(value||'');return Number.isFinite(parsed)?parsed:0;};
export function searchableAssetText(asset){
  const label=(list,id)=>list.find(([value])=>value===id)?.[1]||id;
  return normalized([asset.title,materialKindName(asset.kind),label(materialKindDetails,asset.kindDetail),
    materialRoleName(asset.role),...(asset.secondaryRoles||[]).map(materialRoleName),
    ...(asset.contentCategories||[]).map(id=>label(contentCategories,id)),
    ...(asset.layoutFits||[]).map(id=>label(layoutFits,id)),
    ...tagGroups.flatMap(([key])=>asset[key]||[]),...(asset.palette||[]),
    asset.isCreativePreset?'预设':null].filter(Boolean).join(' '));
}
export function queryAssets(assets,{query='',kind='all',status='all',seriesID='all',
  sort='newest',recent=false,now=Date.now(),usageByCount=false,projects=[]}={}){
  const needle=normalized(query).trim();
  const matches=assets.filter(asset=>{
    if(asset.isProjectInternal)return false;
    if(seriesID!=='all'&&(seriesID==='none'?!!asset.seriesID:asset.seriesID!==seriesID))return false;
    if(kind!=='all'&&asset.kind!==kind)return false;
    if(recent&&(!Number.isFinite(Date.parse(asset.createdAt))||now-date(asset.createdAt)>30*864e5))return false;
    if(needle&&!searchableAssetText(asset).includes(needle))return false;
    switch(status){
      case 'ready':return asset.reviewStatus==='ready'&&!asset.isCreativePreset;
      case 'pendingReview':case 'unready':return asset.reviewStatus!=='ready'&&!asset.isCreativePreset;
      case 'used':return usageByCount?materialUsageCount(asset,projects)>0:asset.usageStatus==='used';
      case 'unused':return (usageByCount?materialUsageCount(asset,projects)===0:asset.usageStatus!=='used')&&!asset.isCreativePreset;
      case 'preset':return !!asset.isCreativePreset;
      case 'favorite':return !!asset.isFavorite;
      case 'inside':return !!asset.seriesID;
      case 'outside':return !asset.seriesID;
      default:return true;
    }
  });
  const byName=sort==='name'||sort==='name-desc';
  const ascending=sort==='name'||sort==='oldest'||sort==='updated-oldest';
  matches.sort((a,b)=>{
    const first=byName?normalized(a.title).localeCompare(normalized(b.title),'zh-CN'):
      sort.startsWith('updated')?date(a.updatedAt||a.createdAt)-date(b.updatedAt||b.createdAt):
      date(a.createdAt)-date(b.createdAt);
    if(first)return ascending?first:-first;
    // Keep materials from one imported photo together regardless of UUID.
    if(!byName&&a.importBatchID&&a.importBatchID===b.importBatchID){
      const page=(Number(a.sourcePageIndex)||0)-(Number(b.sourcePageIndex)||0);
      const item=(Number(a.sourceCandidateIndex)||0)-(Number(b.sourceCandidateIndex)||0);
      if(page||item)return page||item;
    }
    return String(a.id).localeCompare(String(b.id));
  });
  return matches;
}
