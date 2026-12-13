import {OUTSIDE,isFolder,scopedAssets} from './library-hierarchy.js';
import {libraryMatches} from './library-page-data.js';
import {inventoryCountIndex,materialUsageCount,stockCount} from './material-inventory.js';
import {addQuantity} from './inventory-quantity.js';

// Keep the stored series ID intact for "inside"/"outside". Only the search
// text includes ancestor names, so a folder query still works inside it.
export function catalogScope(state,index,id){
  const series=state.query?.trim()?[...index.groups.values()].filter(x=>!isFolder(x)).map(x=>({
    id:x.id===OUTSIDE?null:x.id,
    title:index.path(x.id).map(k=>{
      const g=index.groups.get(k);
      return [g.title,g.introduction,...g.styleTags||[],...g.semanticTags||[]].filter(Boolean).join(' ');
    }).join(' ')
  })):state.series;
  return {...state,seriesID:'all',series,assets:scopedAssets(index,id)};
}

// Run the same material query before pagination for every branch. Keep the
// full index for navigation, editing and moving into non-matching groups.
export function catalogBranches(state,index,id,filtering){
  const items=libraryMatches(catalogScope(state,index,id));
  const members=new Map(),visible=new Set(),rank=new Map(),totals=new Map();
  const inventory=['usage','stock'].some(key=>state.sort?.startsWith(key))?
    inventoryCountIndex(state.inventoryRecords||[]):null;
  for(const [i,a] of items.entries()){
    const parent=index.parent.get(a.id);
    if(!members.has(parent))members.set(parent,[]);
    members.get(parent).push(a);
    rank.set(a.id,i);
    const amount=!inventory?0:state.sort.startsWith('stock')?stockCount(a,inventory):
      materialUsageCount(a,state.projects||[],state.inventoryRecords||[],inventory);
    for(const k of index.path(parent)){
      visible.add(k);
      if(!rank.has(k))rank.set(k,i);
      if(inventory)totals.set(k,addQuantity(totals.get(k)||0,amount));
    }
  }
  const children=filtering?new Map([...index.children].map(([k,list])=>[k,list.filter(x=>visible.has(x.id))])):index.children;
  return {members,children,visible,rank,totals};
}
