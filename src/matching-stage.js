import {paperDimensions} from './paper-sizes.js';
import {creationMaterial} from './creation-material.js';
import {sceneLayerEntries} from './scene-model.js';

const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const inside=(value,size)=>size>=1?.5:clamp(value,size/2,1-size/2);
export const keepCornerVisible=(value,size)=>clamp(value,-size/2+.01,1+size/2-.01);
export const matchingScale=(value,asset,ratio='a4')=>{
  const requested=Number.isFinite(Number(value))&&Number(value)>0?Number(value):1;
  const shortest=Math.min(Number(asset?.physicalWidthMM),Number(asset?.physicalHeightMM));
  if(!(shortest>0))return clamp(requested,.1,10);
  const paper=paperDimensions(ratio)||paperDimensions('a4');
  const minimum=Math.min(10,Math.max(.1,2/shortest));
  const maximum=Math.max(.1,Math.min(10,Math.max(paper.width,paper.height)/shortest));
  return clamp(requested,Math.min(minimum,maximum),maximum);
};
export function matchingSizeLabel(asset,scale=1,ratio='a4'){
  const width=Number(asset?.physicalWidthMM)*matchingScale(scale,asset,ratio);
  const height=Number(asset?.physicalHeightMM)*matchingScale(scale,asset,ratio);
  if(!(width>0&&height>0))return '';
  const mm=value=>Number(value.toFixed(1)).toString();
  return `${mm(width)} × ${mm(height)} mm`;
}

export function matchingPageSize(ratio){
  const paper=paperDimensions(ratio)||paperDimensions('a4');
  return {width:paper.width*2,height:paper.height};
}

export function matchingStageItems(assets,positions,ratio){
  const page=matchingPageSize(ratio),placed=[];
  return assets.map(asset=>{
    const stored=positions?.[asset.id];
    const scale=matchingScale(stored?.scale,asset,ratio);
    const rotation=Number.isFinite(Number(stored?.rotation))?Number(stored.rotation):0;
    const width=(asset.physicalWidthMM||35)*scale/page.width;
    const height=(asset.physicalHeightMM||35)*scale/page.height;
    let x=stored?.x,y=stored?.y;
    if(!Number.isFinite(x)||!Number.isFinite(y)){
      const margin=.012,step=.018;
      let best={x:.5,y:.5,overlap:Infinity};
      for(let top=margin;top<=Math.max(margin,1-height-margin);top+=step){
        for(let left=margin;left<=Math.max(margin,1-width-margin);left+=step){
          const candidate={x:inside(left+width/2,width),y:inside(top+height/2,height)};
          const overlap=placed.reduce((area,other)=>area+Math.max(0,(width+other.width)/2-Math.abs(candidate.x-other.x))*
            Math.max(0,(height+other.height)/2-Math.abs(candidate.y-other.y)),0);
          if(overlap<best.overlap)best={...candidate,overlap};
          if(overlap===0)break;
        }
        if(best.overlap===0)break;
      }
      x=best.x;y=best.y;
    }
    const item={asset,x:stored?keepCornerVisible(x,width):inside(x,width),y:stored?keepCornerVisible(y,height):inside(y,height),width,height,scale,rotation};
    placed.push(item);
    return item;
  });
}

export function applyMatchingStage(draft,assets,basket,positions){
  const selected=basket.map(id=>assets.find(asset=>asset.id===id)).filter(Boolean);
  const stage=matchingStageItems(selected,positions,draft.pageRatio);
  draft.items=stage.map(({asset,x,y,scale,rotation},index)=>{
    // Matching uses a two-sheet workspace even when the chosen output is a
    // single sheet. Map its left sheet to the full single-page canvas.
    const pageX=draft.pageMode==='single'?x*2:x;
    const item=creationMaterial(asset,draft,pageX*draft.canvas.width,y*draft.canvas.height,10+index,true,scale);
    if(!item.tapeStrip){item.width*=scale;item.height*=scale;}
    item.rotation=rotation;
    // In single mode the dimmed right half of the matching workspace maps
    // beyond the real sheet. Preserve that coordinate for the standby tray.
    item.x=(draft.pageMode==='single'?pageX:
      keepCornerVisible(pageX,item.width/draft.canvas.width))*draft.canvas.width;
    item.y=keepCornerVisible(y,item.height/draft.canvas.height)*draft.canvas.height;
    item.generationBaseline={...item.generationBaseline,x:item.x,y:item.y,width:item.width,height:item.height,rotation:item.rotation};
    return item;
  });
  return {placed:draft.items.length,remaining:0,template:'素材页'};
}

// The basket and the temporary Scene are two views of the same selection.
// A library/detail action can change the basket while the canvas is unmounted;
// add only missing materials when it is opened again, retaining every edit.
export function addMissingMatchingMaterials(page,assets,basket){
  if(!page)return 0;
  const entries=sceneLayerEntries(page,{hidden:true});
  const present=new Set(entries.filter(entry=>entry.kind==='material')
    .map(entry=>entry.value.assetID));
  const byID=new Map(assets.map(asset=>[asset.id,asset]));
  const occupied=entries.filter(entry=>entry.kind==='material').map(entry=>entry.value);
  let added=0;
  for(const id of basket){
    if(present.has(id))continue;
    const asset=byID.get(id);
    if(!asset||asset.isProjectInternal)continue;
    const item=creationMaterial(asset,page,page.canvas.width/2,page.canvas.height/2,
      10+page.layers.length+added,false);
    let best=null;
    for(let row=0;row<5;row++)for(let col=0;col<5;col++){
      const x=page.canvas.width*(.12+.19*col),y=page.canvas.height*(.12+.19*row);
      const overlap=occupied.reduce((sum,other)=>sum+
        Math.max(0,(item.width+other.width)/2-Math.abs(x-other.x))*
        Math.max(0,(item.height+other.height)/2-Math.abs(y-other.y)),0);
      if(!best||overlap<best.overlap)best={x,y,overlap};
    }
    item.x=best.x;item.y=best.y;
    item.generationBaseline={...item.generationBaseline,x:item.x,y:item.y};
    page.items.push(item);
    occupied.push(item);present.add(id);added++;
  }
  return added;
}
