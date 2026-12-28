import {fillCandidateMaskHoles} from './mask-hole-fill.js';
import {mergeSamRegions,maskCoverage} from './sam-region-merge.js';
import {splitSources,splitBySource,intersectRegion} from './sam-region-split.js';
export function expandSavedRegions(region,depth=0){
  if(depth>8)return [region];
  if(region.deferSplitSources)return [region];
  const sources=splitSources(region);
  if(sources.length>1)return sources.flatMap(source=>expandSavedRegions(source,depth+1));
  if(sources.length===1){
    try{return splitBySource(region,0).flatMap(part=>expandSavedRegions(part,depth+1));}
    catch{/* The single child covers its parent. */}
  }
  return [region];
}

// Both variants were prepared from the same detection. Keep the original
// untouched so changing the switch never sends a job or initializes OpenCV.
const contourSources=new WeakMap();
const fallbackContours=new WeakMap();
// Box prompts and older workers can return only the raw alpha. Use the
// model's foreground cutoff so even a soft one-pixel rim seals a hole.
function fallbackContour(source){
  if(!source.mask?.alpha || source.mergeBasis || fineParents.has(source) ||
    source.apertureCount || source.smartContour?.apertureCount || source.mask.apertureRegions?.length ||
    !(source.serverContour || /^(fastsam|sam2)/.test(source.segmentationMethod)))return source;
  if(!fallbackContours.has(source)){
    const filled=source.mask.alpha.some(a=>a<128)?fillCandidateMaskHoles(source,128):source;
    fallbackContours.set(source,filled);
  }
  return fallbackContours.get(source);
}
export function selectSmartContour(region,smart){
  const source=contourSources.get(region)||region;
  if(region.manualGeometry||region.manuallyMerged)return region;
  const base=smart&&!source.smartContour?.mask?fallbackContour(source):source;
  if(!source.smartContour){
    if(base!==source)contourSources.set(base,source);
    return base;
  }
  const {smartContour,...original}=base;
  const variant=smart?{...original,...smartContour}:original;
  contourSources.set(variant,source);
  return variant;
}

// Crop both variants against their matching parent. Keep the pair together
// even when trimming changes the child bounds or a later toggle restores raw.
const fineParents=new WeakMap();
export function fineRegions(parent,smart=true){
  const raw=contourSources.get(parent)||parent;
  const optimized=selectSmartContour(raw,true);
  const parts=[];
  for(const source of splitSources(raw)){
    try{
      const original=intersectRegion(raw,source);
      // Changing only the parent's contour must not raise the child size threshold.
      const child=selectSmartContour(source,true);
      const adjusted=intersectRegion(optimized,child,raw.pixels);
      if(optimized!==raw||child!==source)original.smartContour=adjusted;
      parts.push(original);
    }catch(error){
      if(error.message!=='局部分割没有从当前对象中分出有效区域')throw error;
    }
  }
  if(parts.length<2)return [];
  const group={parent:raw,count:parts.length};
  for(const part of parts)fineParents.set(part,group);
  return parts.map(part=>selectSmartContour(part,smart));
}

export function restoreFineParent(chosen,smart){
  const groupOf=part=>fineParents.get(contourSources.get(part)||part);
  const group=groupOf(chosen[0]);
  if(group&&chosen.length===group.count&&chosen.every(part=>groupOf(part)===group))
    return selectSmartContour(group.parent,smart);
}

export function postprocessSamCandidates(raw,{mergeSharedCarrier=true,smart=true,backgrounds=[]}={}){
  if(mergeSharedCarrier)
    return mergeSharedCarriers(raw,backgrounds).map(region=>selectSmartContour(region,smart));
  // Full-sheet partitions are an alternate fine layer, not extra coarse
  // objects. Manual edits create a new list and invalidate this layer.
  if(raw.paperPanels?.length>=2)return raw.paperPanels.map(part=>selectSmartContour(part,smart));
  return raw.flatMap(region=>{
    // Ambiguous suggestions stay available for an explicit region split.
    if(region.deferSplitSources&&region.autoFine!==false&&splitSources(region).length>=2){
      const parts=fineRegions(region,smart);
      if(parts.length)return parts;
    }
    return expandSavedRegions(region).map(part=>selectSmartContour(part,smart));
  });
}

function maskPixels(region){
  if(Number.isFinite(region?.pixels))return region.pixels;
  let count=0;
  for(const alpha of region?.mask?.alpha||[])if(alpha>=128)count++;
  return count;
}

export function mergeSharedCarriers(raw,backgrounds){
  const candidates=(backgrounds||[]).filter(background=>background?.carrierModel==='sam2-auto'&&
    background?.mask?.alpha&&
    maskPixels(background)/Math.max(1,background.segmentationFrameWidth*
      background.segmentationFrameHeight)<.65&&
    maskPixels(background)/Math.max(1,background.segmentationFrameWidth*
      background.segmentationFrameHeight)>.002)
    .sort((a,b)=>maskPixels(b)-maskPixels(a));
  const used=new Set(),merged=[];
  for(const background of candidates){
    const group=raw.flatMap((region,index)=>{
      if(used.has(index))return [];
      const coverage=maskCoverage(region,background);
      return coverage>=.7&&region.w*region.h<background.w*background.h*.75?[index]:[];
    });
    if(group.length<2)continue;
    // Keep the confirmed carrier as one option and retain its individual
    // children as split sources for a later change of granularity.
    const backgroundPixels=maskPixels(background);
    if(!backgroundPixels)continue;
    let result;
    try{result=mergeSamRegions(raw,group,[background]);}catch{continue;}
    if(result.mergeBasis!=='sam-background')continue;
    for(const index of result.absorbedIndices||group)used.add(index);
    merged.push(result);
  }
  // The largest confirmed carrier is the first material-group choice. Its
  // splitSources retain any smaller groups and their own source proposals.
  return [...merged,...raw.filter((_,index)=>!used.has(index))];
}
