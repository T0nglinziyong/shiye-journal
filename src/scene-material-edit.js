import {decorativeRole,placementShape,renderPlacementShape} from './placement-shapes.js';
import {canReplaceWholeMaterial} from './editor-matching.js';
import {buildMaterialLedger,compactMaterialLedger} from './material-ledger.js';
// Trusted material operations reuse production geometry + ledger validation.
// Ordinary property edits cannot use this module to bypass physical limits.
import {assertSceneEditable,findSceneNode,sceneLayerEntries} from './scene-v2.js';
import {sceneStructureTransaction} from './scene-structure-edit.js';
import {validateScenePhysical,validateUserSceneEdit} from './creative.js';
import {replaceSceneMaterial} from './scene-advanced-ops.js';
import {reshapeTapeStrip} from './tape-strip.js';
import {materialMaskGeometry} from './material-mask.js';
import {USER_SCENE_POLICY,AI_SCENE_POLICY,requireScenePolicy,assertPolicyOwnership,assertSceneCapability} from './scene-edit-policy.js';

function editValidator(page,assets,policy){
 if(!policy.takeover)return ()=>validateScenePhysical(page,assets);
 const before={canvas:{...page.canvas},physicalPageHeightMM:page.physicalPageHeightMM,
   items:page.items.map(item=>structuredClone({...item}))};
 return ()=>validateUserSceneEdit(before,page,assets);
}
function target(page,id,policy){requireScenePolicy(policy);const node=assertSceneEditable(page,id);assertPolicyOwnership(node,policy);if(node.type!=='material')throw Error('请选择实体素材');return node;}
export function naturalMaterialSize(page,node,asset){
 const crop=node?.cropRect||{width:1,height:1};
 const scale=page?.canvas?.height/page?.physicalPageHeightMM;
 const width=asset?.physicalWidthMM*crop.width*scale;
 const height=asset?.physicalHeightMM*crop.height*scale;
 return width>0&&height>0&&Number.isFinite(width)&&Number.isFinite(height)?{width,height}:null;
}
export function replaceEditableMaterial(page,id,assetID,assets,{policy=AI_SCENE_POLICY}={}){
 target(page,id,policy);
 const validate=editValidator(page,assets,policy);
 return sceneStructureTransaction(page,()=>{replaceSceneMaterial(page,id,assetID,assets);validate();return findSceneNode(page,id);},{policy});
}
// This route is only offered by the user's replacement picker. Derive the
// decoration again from the selected asset, never accept arbitrary SVG.
export function replaceMaterialWithShape(page,id,expectedAssetID,assets){
 const policy=USER_SCENE_POLICY;
 const node=target(page,id,policy);
 const asset=assets.find(a=>a.id===node.assetID);
 const style=asset&&placementShape(decorativeRole(asset),asset);
 if(!style||asset.id!==expectedAssetID||!canReplaceWholeMaterial({kind:'material',value:node},asset))
  throw Error('该素材不能替换为图形');
 const validate=editValidator(page,assets,policy);
 return sceneStructureTransaction(page,()=>{
  const shape=renderPlacementShape(page,style,node);
  shape.id=node.id;
  for(const key of ['layoutConstraint','opacity','isFlippedHorizontally','blendMode']){
   if(node[key]!=null)shape[key]=node[key];
  }
  // Preserve local coordinates and sibling order, including within groups.
  for(const key of Object.keys(node))delete node[key];
  Object.assign(node,shape);
  page.craftLedger=compactMaterialLedger(buildMaterialLedger(page,assets));
  validate();
  return node;
 },{policy});
}
export function reshapeEditableTape(page,id,asset,points,options,assets,{policy=AI_SCENE_POLICY}={}){
 const node=target(page,id,policy);if(!node.tapeStrip)throw Error('请选择胶带段');
 // Geometry helper expects page-space centerline and material pose. Convert
 // through the canonical world view before applying its validated result.
 const view=sceneLayerEntries(page,{hidden:true}).find(entry=>entry.value.id===id).value;
 const next=reshapeTapeStrip(view,asset,page,points,options);
 const validate=editValidator(page,assets,policy);
 return sceneStructureTransaction(page,()=>{Object.assign(view,next);validate();return node;},{policy});
}
export function editMaterialGeometry(page,id,geometry,assets,{policy=AI_SCENE_POLICY,confirmation}={}){
 const node=target(page,id,policy);assertSceneCapability(policy,'material.geometry',[node],confirmation);
 if(!geometry||typeof geometry!=='object'||Array.isArray(geometry)||Object.keys(geometry).some(key=>!['cropRect','materialMask','craftDisplaySlices'].includes(key)))throw Error('素材裁片数据格式无效');
 const asset=assets.find(a=>a.id===node.assetID);if(!asset)throw Error('原素材不存在');
 const crop=(Object.hasOwn(geometry,'cropRect')?geometry.cropRect:node.cropRect)||{x:0,y:0,width:1,height:1};
 const mask=Object.hasOwn(geometry,'materialMask')?geometry.materialMask:node.materialMask;
 const slices=Object.hasOwn(geometry,'craftDisplaySlices')?geometry.craftDisplaySlices:node.craftDisplaySlices;
 if(['x','y','width','height'].some(key=>!Number.isFinite(crop[key]))||crop.x<0||crop.y<0||crop.width<=0||crop.height<=0||crop.x+crop.width>1+1e-9||crop.y+crop.height>1+1e-9||crop.width*asset.physicalWidthMM<2||crop.height*asset.physicalHeightMM<2)throw Error('裁片必须在原素材内，且短边不少于 2 mm');
 if(mask)materialMaskGeometry(mask);
 const validate=editValidator(page,assets,policy);
 return sceneStructureTransaction(page,()=>{
  const oldCrop=node.cropRect||{width:1,height:1},scale=page.canvas.height/(page.physicalPageHeightMM||297);
  const sx=node.manualVisualResize?node.width/(oldCrop.width*asset.physicalWidthMM*scale):1;
  const sy=node.manualVisualResize?node.height/(oldCrop.height*asset.physicalHeightMM*scale):1;
  node.cropRect=crop.x===0&&crop.y===0&&crop.width===1&&crop.height===1?null:structuredClone(crop);node.materialMask=mask?structuredClone(mask):null;
  if(slices)node.craftDisplaySlices=structuredClone(slices);else delete node.craftDisplaySlices;
  node.width=crop.width*asset.physicalWidthMM*scale*sx;node.height=crop.height*asset.physicalHeightMM*scale*sy;
  node.manualGeometryOverride=true;node.userOverrideFlags=[...new Set([...(node.userOverrideFlags||[]),'cropRect','materialMask','craftDisplaySlices'])];
  validate();return node;
 },{policy});
}
export function restoreMaterialBaseline(page,id,assets,{policy=AI_SCENE_POLICY}={}){
 const node=target(page,id,policy);if(!policy.takeover)throw Error('恢复人工参考基线只能由用户主动执行');if(!node.generationBaseline)return node;
 const validate=editValidator(page,assets,policy);
 return sceneStructureTransaction(page,()=>{Object.assign(node,structuredClone(node.generationBaseline));delete node.manualGeometryOverride;node.userOverrideFlags=[];validate();return node;},{policy});
}
