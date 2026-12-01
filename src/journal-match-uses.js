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
  for(const match of [...shown.reliable,...shown.uncertain]){
    if(!selected.has(match.assetId)||!polygonBox(match.polygon))continue;
    const key=match.polygon.map(point=>point.map(value=>Math.round(value/4)).join(',')).join(';');
    if(!locations.has(match.assetId))locations.set(match.assetId,new Set());
    locations.get(match.assetId).add(key);
  }
  return [...selected].map(assetId=>{
    const detected=Math.max(1,locations.get(assetId)?.size||0);
    const override=record.matchUseOverrides?.[assetId];
    return {assetId,uses:Number.isSafeInteger(override)&&override>=1&&override<=99999?override:detected};
  });
}
