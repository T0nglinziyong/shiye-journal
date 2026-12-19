import {geometryArea,geometryIntersection,rectangleGeometry,transformGeometry} from './craft-topology.js';
import {materialMaskGeometry} from './material-mask.js';
import {spatialPath,transformPoint} from './scene-spatial.js';

// A temporary matching page uses the actual sheet as its only active surface.
// The rest of the same Scene coordinate plane is the standby area; moving a
// material across that boundary changes its tray state, not its identity.
export function materialTouchesPaper(page,item,asset){
  if(!page||!item||item.type!=='material'||!(item.width>0&&item.height>0)||
      (item.opacity??1)<=0)return false;
  const path=spatialPath(page.layers,item.id);
  if(!path)return false;
  const shape=materialMaskGeometry(item.materialMask);
  let geometry=shape?[[shape.outer,...shape.holes]]:rectangleGeometry(0,0,1,1);
  const visible=asset?.visibleBounds,crop=item.cropRect||{x:0,y:0,width:1,height:1};
  if(visible&&crop.width>0&&crop.height>0){
    const x=Math.max(0,(visible.x-crop.x)/crop.width),y=Math.max(0,(visible.y-crop.y)/crop.height);
    const right=Math.min(1,(visible.x+visible.width-crop.x)/crop.width);
    const bottom=Math.min(1,(visible.y+visible.height-crop.y)/crop.height);
    if(right<=x||bottom<=y)return false;
    geometry=geometryIntersection(geometry,rectangleGeometry(x,y,right-x,bottom-y));
  }
  if(!geometry.length)return false;
  const world=transformGeometry(geometry,([u,v])=>{
    const point=transformPoint(path.world,(u-.5)*item.width,(v-.5)*item.height);
    return [point.x,point.y];
  });
  return geometryArea(geometryIntersection(world,
    rectangleGeometry(0,0,page.canvas.width,page.canvas.height)))>1e-6;
}

// A discarded piece keeps its paper coordinates for restore, unlike a piece
// dragged into the matching shelf beside the paper.
export function matchingStandbyVisible(page,node){
  return node.type==='material'&&!node.cutHiddenByMask&&
    (!node.splitParentId||!materialTouchesPaper(page,node));
}

export function reconcileMatchingMaterialPresence(page,assets){
  const byID=new Map(assets.map(asset=>[asset.id,asset]));
  let changed=false;
  const visit=nodes=>{for(const node of nodes||[]){
    if(node.type==='group')visit(node.children);
    else if(node.type==='material'){
      if(node.isParked&&(node.splitParentId||node.cutHiddenByMask))continue;
      const parked=!materialTouchesPaper(page,node,byID.get(node.assetID));
      if(!!node.isParked!==parked){node.isParked=parked;changed=true;}
    }
  }};
  visit(page?.layers);
  return changed;
}
