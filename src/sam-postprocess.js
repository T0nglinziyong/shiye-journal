import {visionTask} from './vision-runtime.js';
import {sourcePixels} from './recognition-raster.js';
import {mergeSamRegions,maskCoverage} from './sam-region-merge.js';
import {splitSources,splitBySource} from './sam-region-split.js';
import {detectRemovedPhysicalInterior} from './material-physical-mask-guard.js';
import {fillCandidateMaskHoles} from './mask-hole-fill.js';

export function expandSavedRegions(region,depth=0){
  if(depth>4)return [region];
  if(region.deferSplitSources)return [region];
  const sources=splitSources(region);
  if(sources.length>1)return sources.flatMap(source=>expandSavedRegions(source,depth+1));
  if(sources.length===1){
    try{return splitBySource(region,0).flatMap(part=>expandSavedRegions(part,depth+1));}
    catch{/* The single child covers its parent. */}
  }
  return [region];
}

// These operations consume saved SAM masks and the already corrected page.
// The caller retains `raw` so toggling an option off restores the original.
export async function postprocessSamCandidates(raw,source,{
  mergeSharedCarrier=false,fillMaskHoles=false,shapeRegularization=false,apertures=false,
  backgrounds=[],paperWidthMM=210,paperHeightMM=297
}={}){
  if(!raw?.length||!source)return raw||[];
  // Manual re-correction may use a 1536px preview while SAM still returns a
  // 1024px mask. Keep all postprocessed masks in the model's coordinate frame.
  const width=raw[0].segmentationFrameWidth||source.width;
  const height=raw[0].segmentationFrameHeight||source.height;
  let frame=source;
  if(source.width!==width||source.height!==height){
    frame=document.createElement('canvas');frame.width=width;frame.height=height;
    const context=frame.getContext('2d',{willReadFrequently:true});
    context.imageSmoothingQuality='high';context.drawImage(source,0,0,width,height);
  }
  const pixels=shapeRegularization||apertures?sourcePixels(frame):null;
  let regions=mergeSharedCarrier?mergeSharedCarriers(raw,backgrounds):
    raw.flatMap(region=>expandSavedRegions(region));
  // A merged carrier is already the union of observed model masks. Running
  // geometry postprocessing on that union can paint areas that no model
  // proposed, especially the gaps between separate printed pieces.
  if(fillMaskHoles)regions=regions.map(region=>
    region.manuallyMerged?region:fillCandidateMaskHoles(region));
  if(shapeRegularization){
    const targets=regions.filter(region=>!region.manuallyMerged);
    const shaped=targets.length?await visionTask('material-boundary-refine',{
      pixels,width,height,candidates:targets,mode:'postprocess',
      postprocess:{edgePolish:false,shapeRegularization:true,curveSmooth:false,apertures:false}
    }):[];
    let targetIndex=0;
    regions=regions.map((before,index)=>{
      if(before.manuallyMerged)return before;
      const after=shaped?.[targetIndex++];
      if(!after?.mask?.alpha?.length)return before;
      const loss=after.pixels&&before.pixels?after.pixels/before.pixels:1;
      const interior=detectRemovedPhysicalInterior(before,after);
      return loss<.9||interior.sampled&&interior.removed>Math.max(5,interior.sampled*.01)
        ?before:{...before,...after,segmentationMethod:before.segmentationMethod,
          splitSources:before.splitSources};
    });
  }
  if(apertures){
    const before=regions;
    const targets=regions.filter(region=>!region.manuallyMerged);
    const restored=targets.length?await visionTask('restore-repeated-apertures',{
      pixels,width,height,candidates:targets,paperWidthMM,paperHeightMM
    }):[];
    let targetIndex=0;
    regions=before.map(region=>{
      if(region.manuallyMerged)return region;
      const updated=restored[targetIndex++];
      return updated?{...region,...updated,
        segmentationMethod:region.segmentationMethod,
        splitSources:updated.splitSources||region.splitSources}:region;
    });
  }
  return regions.map(region=>({...region,
    maskAntialias:!!shapeRegularization&&!region.manuallyMerged}));
}

function maskPixels(region){
  if(Number.isFinite(region?.pixels))return region.pixels;
  let count=0;
  for(const alpha of region?.mask?.alpha||[])if(alpha>=128)count++;
  return count;
}

export function mergeSharedCarriers(raw,backgrounds){
  const candidates=(backgrounds||[]).filter(background=>background?.mask?.alpha&&
    maskPixels(background)/Math.max(1,background.segmentationFrameWidth*
      background.segmentationFrameHeight)<.65&&
    maskPixels(background)/Math.max(1,background.segmentationFrameWidth*
      background.segmentationFrameHeight)>.002)
    .sort((a,b)=>(b.carrierModel==='sam2-auto')-(a.carrierModel==='sam2-auto')||
      maskPixels(b)-maskPixels(a));
  const used=new Set(),merged=[];
  for(const background of candidates){
    const group=raw.flatMap((region,index)=>{
      if(used.has(index))return [];
      const coverage=maskCoverage(region,background);
      return coverage>=.7&&region.w*region.h<background.w*background.h*.75?[index]:[];
    });
    if(group.length<2)continue;
    // A collage with several physical pieces covers much of its carrier.
    // Small printed fragments occupy little area, regardless of ink or paper
    // color. Prefer keeping distinct pieces over accidentally joining them.
    const backgroundPixels=maskPixels(background);
    if(!backgroundPixels)continue;
    const childPixels=group.map(index=>maskPixels(raw[index]));
    if(background.carrierModel!=='sam2-auto'&&
       (Math.max(...childPixels)>backgroundPixels*.18||
        childPixels.reduce((sum,value)=>sum+value,0)>backgroundPixels*.35))continue;
    let result;
    try{result=mergeSamRegions(raw,group,[background]);}catch{continue;}
    if(result.mergeBasis!=='sam-background')continue;
    for(const index of result.absorbedIndices||group)used.add(index);
    merged.push(result);
  }
  return [...raw.filter((_,index)=>!used.has(index)),...merged];
}
