import {catalogDataPage} from './catalog-pagination.js';
import {queryAssets} from './asset-query.js';
const publicSite=import.meta.env?.VITE_SHIYE_SITE_MODE==='public';

export function libraryPageData(state){
  const items=queryAssets(state.assets,{query:state.query,kind:state.kind,status:state.status,
    seriesID:state.seriesID,kindFilter:state.catalogKindFilter,
    statusFilter:state.catalogStatusFilter,seriesFilter:state.catalogSeriesFilter,
    sort:state.sort,recent:state.libraryRecent,
    usageByCount:publicSite,projects:state.projects});
  const range=catalogDataPage('library',items.length,state.preferences.maxPageItems);
  return {items:items.slice(range.start,range.end),nextItems:items.slice(range.end,range.end+2),total:items.length,...range};
}
