import {mergeSamRegions,maskCoverage} from './sam-region-merge.js';
import {fineRegions,restoreFineParent} from './sam-postprocess.js';
import {splitSources,splitBySource} from './sam-region-split.js';

const pageArea=region=>region?.pixels&&region.segmentationFrameWidth&&region.segmentationFrameHeight
  ?region.pixels/(region.segmentationFrameWidth*region.segmentationFrameHeight):region.w*region.h;
export function regionMergeWarning(regions,selected,backgrounds=[]){
  if(selected.length<2)return false;
  const chosen=selected.map(index=>regions[index]).filter(Boolean);
  if(chosen.length!==selected.length)return false;
  const selectedArea=chosen.reduce((sum,item)=>sum+pageArea(item),0);
  const carrier=backgrounds.filter(item=>item?.mask?.alpha&&item.x>.01&&item.y>.01&&
    item.x+item.w<.99&&item.y+item.h<.99&&item.w*item.h<.65&&
    chosen.every(child=>maskCoverage(child,item)>=.7))
    .sort((a,b)=>pageArea(a)-pageArea(b))[0];
  if(!carrier)return false;
  return pageArea(carrier)>selectedArea*2.5;
}

export function planRegionMerge(regions,selected,backgrounds,frame,smart=true){
  const restored=restoreFineParent(selected.map(i=>regions[i]),smart);
  if(restored){
    const next=regions.filter((_,i)=>!selected.includes(i));
    return {kind:'merge',regions:[...next,restored],highlight:[next.length],message:'将恢复为原来的整件素材。'};
  }
  const merged=mergeSamRegions(regions,selected,backgrounds,frame);
  const excluded=new Set(merged.absorbedIndices||selected);
  const next=regions.filter((_,index)=>!excluded.has(index));
  next.push(merged);
  return {kind:'merge',regions:next,highlight:[next.length-1],message:merged.mergeBasis==='sam-background'
    ?'将恢复为整件素材。请检查彩色预览。':'仅合并所选区域，间隙保持透明。请检查彩色预览。'};
}

export function planRegionSplit(regions,index,smart=true){
  const parent=regions[index],sources=splitSources(parent);
  if(!parent?.mask?.alpha||!sources.length)return null;
  let parts;
  try{parts=parent.deferSplitSources&&sources.length>=2?fineRegions(parent,smart):splitBySource(parent,0);}catch{return null;}
  if(parts.length<2)return null;
  const next=regions.filter((_,at)=>at!==index),first=next.length;
  next.push(...parts);
  return {kind:'split',regions:next,highlight:parts.map((_,at)=>first+at),
    message:parent.deferSplitSources?`预览 ${parts.length} 件细分素材，确认后只替换所选整件。`:
      `将恢复 ${parts.length} 个原始区域。请检查彩色预览。`};
}
