import {addQuantity} from './inventory-quantity.js';
import {searchableAssetText} from './asset-query.js';
import {materialUsageCount,stockCount,inventoryCountIndex} from './material-inventory.js';
import {purchaseMethodLabel} from './purchase-details.js';
export function seriesInventoryTotals(assets,projects=[],records=[]){
  const totals=new Map();
  const inventoryIndex=inventoryCountIndex(records);
  for(const asset of assets){
    if(!asset.seriesID||asset.isProjectInternal)continue;
    const total=totals.get(asset.seriesID)||{usage:0,stock:0};
    total.usage=addQuantity(total.usage,materialUsageCount(asset,projects,records,inventoryIndex));
    total.stock=addQuantity(total.stock,stockCount(asset,inventoryIndex));
    totals.set(asset.seriesID,total);
  }
  return totals;
}
// A tidy cover has nine cells; a layered cover may use every selected item.
export function seriesCovers(series, assets) {
  const members = assets.filter(a => (series.virtual?!a.seriesID:a.seriesID===series.id)&&!a.isProjectInternal);
  const byID=new Map(members.map(asset=>[asset.id,asset]));
  const chosen=[...new Set(series.coverAssetIDs||[])].filter(id=>byID.has(id));
  const selected=chosen.length?chosen.map(id=>byID.get(id)):members;
  return series.coverLayout==='grid'?selected.slice(0,9):selected;
}
export function parseTags(text) {
  return [...new Set(String(text || '').split(/[,，、]/).map(s => s.trim()).filter(Boolean))];
}
export function searchableSeries(series, assets) {
  return [series.title, series.introduction,series.purchaseMerchant,
    series.purchaseMethod?purchaseMethodLabel(series.purchaseMethod):'',
    ...(series.styleTags || []), ...(series.semanticTags || []),
    ...assets.filter(a => (series.virtual?!a.seriesID:a.seriesID===series.id)&&!a.isProjectInternal).flatMap(a =>
      [searchableAssetText(a)])]
    .join(' ').normalize('NFKC').toLocaleLowerCase();
}

export function usedAssetIDs(assets = []) {
  return new Set(assets.filter(asset => asset.usageStatus === 'used').map(asset => asset.id));
}
export function withUsageStatus(asset, used, at = new Date().toISOString()) {
  return {...asset, usageStatus: used ? 'used' : 'unused', usageUpdatedAt: at, updatedAt: at};
}
export function projectAssetIDs(project) {
  const current=project?.drafts?.find(d=>d.id===project.activeDraftID)||project?.drafts?.[0];
  return new Set((current?.items||[]).filter(item=>!item.isParked&&!item.hidden&&!item.isHidden)
    .map(item=>item.assetID).filter(Boolean));
}
export function markProjectAssetsUsed(project, assets, at = new Date().toISOString()) {
  const ids = projectAssetIDs(project);
  return assets.filter(asset => ids.has(asset.id) && asset.kind!=='tape' && !asset.isCreativePreset &&
    asset.usageStatus !== 'used').map(asset => withUsageStatus(asset, true, at));
}
export function seriesMembers(seriesID, assets, filters = {},projects=[],records=[],series=[]) {
  const sort=filters.sort==='name'?(filters.ascending?'name':'name-desc'):
    filters.sort==='updated'?(filters.ascending?'updated-oldest':'updated'):
    filters.sort==='relevance'?(filters.ascending?'relevance-asc':'relevance'):
    filters.sort==='usage'||filters.sort==='stock'?
      filters.ascending?`${filters.sort}-asc`:filters.sort:
    filters.ascending?'oldest':'newest';
  return queryAssets(assets,{query:filters.query,kind:filters.kind,statusFilter:filters.status,
    seriesID,sort,usageByCount:import.meta.env?.VITE_SHIYE_SITE_MODE==='public',projects,
    inventoryRecords:records,series});
}
import {queryAssets} from './asset-query.js';
