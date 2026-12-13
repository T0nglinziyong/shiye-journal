import {validInventoryQuantity} from './inventory-quantity.js';
import {journalMatchPresentation,journalMatchResultWithOverrides,polygonBox} from './journal-match-policy.js';

export function matchRecordDeductsStock(record,batchDeductStock=true){
  return record.matchDeductStock===undefined?batchDeductStock!==false:record.matchDeductStock!==false;
}

// A library asset can appear more than once on a page. Count distinct located
// placements, but keep one review card for each asset.
export function selectedMatchUses(record){
  const selected=record.matchSelected||new Set();
  const result=journalMatchResultWithOverrides(record.matchResult,record.matchOverrides);
  const locations=new Map();
  const shown=journalMatchPresentation(result,selected);
  const reliableIds=new Set(shown.reliable.map(item=>item.assetId));
  for(const match of [...shown.reliable,...shown.uncertain.filter(item=>!reliableIds.has(item.assetId))]){
    if(!selected.has(match.assetId)||!polygonBox(match.polygon))continue;
    const box=polygonBox(match.polygon);
    if(!locations.has(match.assetId))locations.set(match.assetId,[]);
    const existing=locations.get(match.assetId);
    const area=value=>Math.max(0,value[2]-value[0])*Math.max(0,value[3]-value[1]);
    const overlap=(a,b)=>Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0]))*
      Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1]));
    if(!existing.some(prior=>overlap(box,prior)/Math.max(1,Math.min(area(box),area(prior)))>.8&&
      Math.min(area(box),area(prior))/Math.max(1,Math.max(area(box),area(prior)))>.7))existing.push(box);
  }
  return [...selected].map(assetId=>{
    const detected=Math.max(1,locations.get(assetId)?.length||0);
    const override=record.matchUseOverrides?.[assetId];
    return {assetId,uses:validInventoryQuantity(override)&&override>0&&override<=99999?override:detected};
  });
}
