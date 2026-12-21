import {mergeSamRegions,maskCoverage} from './sam-region-merge.js';
import {splitSources,splitBySource} from './sam-region-split.js';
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
export function selectSmartContour(region,smart){
  const source=contourSources.get(region)||region;
  if(!source.smartContour||region.manualGeometry||region.manuallyMerged)return region;
  const {smartContour,...original}=source;
  const variant=smart?{...original,...smartContour}:original;
  contourSources.set(variant,source);
  return variant;
}

export function postprocessSamCandidates(raw,{mergeSharedCarrier=false,smart=true,backgrounds=[]}={}){
  const regions=mergeSharedCarrier?mergeSharedCarriers(raw,backgrounds):
    raw.flatMap(region=>expandSavedRegions(region));
  return regions.map(region=>selectSmartContour(region,smart));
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
