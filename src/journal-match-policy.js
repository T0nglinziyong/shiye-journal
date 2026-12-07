// Retrieval is not localization. Only independent geometric evidence may
// mark a library material as found on the page or select it for stock use.
const area=box=>Math.max(0,box[2]-box[0])*Math.max(0,box[3]-box[1]);
const intersection=(a,b)=>Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0]))*
  Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1]));
export const polygonBox=polygon=>{
  if(!Array.isArray(polygon)||polygon.length!==4||polygon.some(p=>
    !Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)))return null;
  return [Math.min(...polygon.map(p=>p[0])),Math.min(...polygon.map(p=>p[1])),
    Math.max(...polygon.map(p=>p[0])),Math.max(...polygon.map(p=>p[1]))];
};
const sameLocation=(left,right)=>{
  const a=polygonBox(left.polygon),b=polygonBox(right.polygon);
  return a&&b&&Math.min(area(a),area(b))/Math.max(1,Math.max(area(a),area(b)))>.7&&
    intersection(a,b)/Math.max(1,Math.min(area(a),area(b)))>.85;
};
export function journalMatchResultWithOverrides(result,overrides){
  if(!result||!overrides||!Object.keys(overrides).length)return result;
  return {...result,overriddenAssetIds:Object.keys(overrides),matches:(result.matches||[]).map(item=>{
    const replacement=overrides[item.assetId];
    return replacement?{...item,assetId:replacement,originalAssetId:item.assetId,
      manualOverride:true}:item;
  })};
}
// Adjusting a box refines this photo; it must not erase matches already found
// elsewhere on the page. An old manual suggestion, however, belongs to the
// old box and is replaced by the new result for that box.
export function mergeJournalMatchResults(previous,incoming){
  if(!previous||previous.width!==incoming?.width||previous.height!==incoming?.height)
    return incoming;
  const matches=[...(incoming.matches||[])];
  for(const old of previous.matches||[]){
    if(old.manualSuggestion)continue;
    if(polygonBox(old.polygon)){
      const oldLocation={...old};delete oldLocation.superseded;
      const current=matches.find(item=>sameLocation(item,old));
      // Preserve the earlier evidence for the replacement picker without
      // presenting two assets at the same photographed position.
      if(current?.assetId!==old.assetId)
        matches.push({...oldLocation,superseded:Boolean(current)});
    }else if(!matches.some(item=>item.assetId===old.assetId))matches.push(old);
  }
  const regions=[...(incoming.regions||[])],seen=new Set(regions.map(item=>
    JSON.stringify([item.bbox,item.searchKind,item.regularShape])));
  for(const old of previous.regions||[]){
    const key=JSON.stringify([old.bbox,old.searchKind,old.regularShape]);
    if(!seen.has(key)){regions.push(old);seen.add(key);}
  }
  return {...incoming,matches,regions,
    textBoxes:incoming.textBoxes?.length?incoming.textBoxes:previous.textBoxes||[],
    pageColor:incoming.pageColor||previous.pageColor};
}
export function reconcileJournalMatch(previous,incoming,{selected,inventorySelected,addedAssetIds,assetIds}={}){
  const result=mergeJournalMatchResults(previous,incoming);
  const priorIds=new Set([...(previous?.matches||[]).map(item=>item.assetId),
    ...(addedAssetIds||[])]);
  const nextSelected=new Set(selected||[]),nextInventorySelected=new Set(inventorySelected||[]),
    nextAddedAssetIds=new Set(addedAssetIds||[]);
  // An accepted suggestion from a moved box no longer has a trustworthy old
  // outline, but the user's explicit asset choice still belongs to this photo.
  for(const item of previous?.matches||[])
    if(item.manualSuggestion&&nextSelected.has(item.assetId)&&
      !(result.matches||[]).some(current=>current.assetId===item.assetId))
      nextAddedAssetIds.add(item.assetId);
  const shown=journalMatchPresentation(result,assetIds||[]);
  const visibleIds=new Set([...shown.reliable,...shown.uncertain].map(item=>item.assetId));
  for(const assetId of nextSelected)
    if(priorIds.has(assetId)&&!visibleIds.has(assetId)&&!nextAddedAssetIds.has(assetId)){
      nextSelected.delete(assetId);nextInventorySelected.delete(assetId);
    }
  for(const item of shown.reliable){
    if(priorIds.has(item.assetId))continue;
    nextSelected.add(item.assetId);nextInventorySelected.add(item.assetId);
  }
  return {result,selected:nextSelected,inventorySelected:nextInventorySelected,
    addedAssetIds:nextAddedAssetIds};
}
export function reliableJournalMatch(item){
  if(!polygonBox(item?.polygon))return false;
  if(item.manualSuggestion)return false;
  if(item.reviewOnly)return false;
  if(item.manualOverride)return true;
  if(item.colorMismatch===true)return false;
  if(item.matchSource==='local-template')return item.localConfidence>=.96&&
    (item.localMargin>=.04||item.localConfidence>=.995&&item.localMargin>=.015);
  if(item.matchSource==='local-orb'&&item.localMargin<.04)return false;
  const count=Number(item.inliers)||0,ratio=Number(item.inlierRatio)||0,
    coverage=Number(item.sourceCoverage)||0,score=Number(item.geometryScore)||0;
  return count>=9&&ratio>=.4&&coverage>=.04&&score>=8 ||
    count>=16&&ratio>=.35&&coverage>=.2&&score>=6;
}
export function journalMatchPresentation(result,assetIds){
  const visible=new Set(assetIds),suppressed=new Set(result?.overriddenAssetIds||[]),
    all=(result?.matches||[]).filter(item=>visible.has(item.assetId)&&
      !suppressed.has(item.assetId)&&!item.superseded);
  const reliable=[];
  for(const item of all.filter(reliableJournalMatch).sort((a,b)=>
    ((b.geometryScore||0)-(b.colorDistance||0)/4)-
    ((a.geometryScore||0)-(a.colorDistance||0)/4))){
    if(reliable.some(prior=>Number.isFinite(prior.colorDistance)&&
      Number.isFinite(item.colorDistance)&&sameLocation(prior,item)))continue;
    reliable.push(item);
  }
  const used=new Set(reliable.map(item=>item.assetId));
  const manual=all.filter(item=>item.manualSuggestion&&polygonBox(item.polygon))
    .sort((a,b)=>a.manualIndex-b.manualIndex);
  const uncertain=[...manual,...all.filter(item=>!item.manualSuggestion&&
    !reliable.some(prior=>prior.assetId===item.assetId&&sameLocation(prior,item))&&
    item.colorMismatch!==true&&
    !reliable.some(prior=>Number.isFinite(prior.colorDistance)&&
      Number.isFinite(item.colorDistance)&&
      item.colorDistance>prior.colorDistance+10&&sameLocation(prior,item))&&
    (item.manualOverride||item.matchSource==='local-template'&&item.localConfidence>=.82||
      item.reviewOnly&&item.inliers>=6&&item.sourceCoverage>=.02&&item.geometryScore>=2||
      item.polygon?.length===4&&
      item.inliers>=8&&item.sourceCoverage>=.035&&item.geometryScore>=5))
    .sort((a,b)=>(b.geometryScore||0)-(a.geometryScore||0)).slice(0,12)];
  const uncertainIds=new Set(uncertain.map(item=>item.assetId));
  // Low-texture paper may have no SIFT location. A separated region colour
  // winner is reviewable, but never becomes a located/auto-selected match.
  const colour=new Map();
  for(const region of result?.regions||[]){
    if(region.regularShape==='circle'||!Array.isArray(region.bbox)||
      area(region.bbox)<.006*(result.width||1)*(result.height||1)||
      reliable.some(item=>{
        const found=polygonBox(item.polygon),shared=intersection(region.bbox,found);
        return shared/area(region.bbox)>.85&&shared/area(found)>.7;
      }))continue;
    const [first,second]=region.candidates||[];
    if(!first||!visible.has(first.assetId)||suppressed.has(first.assetId)||used.has(first.assetId)||
      uncertainIds.has(first.assetId)||first.score<(region.searchKind==='colorTile'?.8:.68)||
      (first.score-(second?.score||0)<.07&&first.score<.82))continue;
    if(!colour.has(first.assetId)||first.score>colour.get(first.assetId).score)
      colour.set(first.assetId,{assetId:first.assetId,score:first.score,matchSource:'segment'});
  }
  uncertain.push(...[...colour.values()].sort((a,b)=>b.score-a.score).slice(0,Math.max(0,4-(uncertain.length-manual.length))));
  const occupied=reliable.map(item=>polygonBox(item.polygon));
  const outside=box=>Array.isArray(box)&&box.length===4&&area(box)>0&&
    !occupied.some(other=>intersection(box,other)/area(box)>.55);
  const textBoxes=(result?.textBoxes||[]).filter(item=>item.confidence>=.7&&outside(item.bbox))
    .sort((a,b)=>a.bbox[1]-b.bbox[1]||a.bbox[0]-b.bbox[0]);
  const circles=(result?.regions||[]).filter(item=>item.regularShape==='circle'&&outside(item.bbox));
  return {reliable,uncertain,textBoxes,circles};
}
