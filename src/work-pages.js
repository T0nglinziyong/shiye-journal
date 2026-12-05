import {draft,uid} from './domain.js';
import {worldBox,convertNodeFrame,IDENTITY,rigidMatrix} from './scene-spatial.js';
import {paperColorFor} from './paper-colors.js';
import {planSceneCut,localPointToScene} from './scene-cut-ops.js';
import {itemSourceGeometry} from './craft-region-ops.js';
import {normalizeGeometry,geometryBounds,geometryIntersection,transformGeometry} from './craft-topology.js';
import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';

const LEAF_SEPARATOR='::leaf:';
export const workDisplayMode=work=>work?.pageDisplayMode||workPages(work)[0]?.pageMode||'single';
export function workLeafID(page,side='page'){
  return page.pageMode==='spread'?`${page.id}${LEAF_SEPARATOR}${side}`:page.id;
}
export function workLeafEntries(work){
  return workPages(work).flatMap(page=>page.pageMode==='spread'?[
    {id:workLeafID(page,'left'),draftID:page.id,side:'left',page},
    ...(!page.virtualRight?[{id:workLeafID(page,'right'),draftID:page.id,side:'right',page}]:[])
  ]:[{id:page.id,draftID:page.id,side:'page',page}]);
}
export function workOverviewPages(work){
  return workLeafEntries(work).map((leaf,index)=>({...leaf,index,leaves:[leaf]}));
}
export function resolveWorkLeaf(work,id){
  return workLeafEntries(work).find(entry=>entry.id===id||entry.draftID===id)||null;
}
export function workVisiblePages(work){
  const leaves=workLeafEntries(work);
  if(workDisplayMode(work)==='single')return workOverviewPages(work);
  const linkedSingles=new Set(workLinkedPagePairs(work).filter(([left,right])=>
    !left.includes(LEAF_SEPARATOR)&&!right.includes(LEAF_SEPARATOR)).map(pair=>pair[0]));
  const visible=[];
  for(let index=0;index<leaves.length;){
    const first=leaves[index],second=leaves[index+1];
    // A legacy spread with content across the seam is an indivisible pair.
    // If it begins after an unpaired leaf, leave a visual blank alongside
    // that leaf rather than showing the two halves on different spreads.
    if(second&&((second.page.pageMode==='spread'&&second.side==='left'&&
      spreadHasCrossPageContent(second.page))||linkedSingles.has(second.id))){
      visible.push({...first,index,leaves:[first]});index++;continue;
    }
    if(first.page.pageMode==='spread'&&second?.draftID===first.draftID){
      visible.push({...first,id:first.draftID,index,leaves:[first,second]});index+=2;
    }else if(second&&first.page.pageMode==='single'&&second.page.pageMode==='single'){
      visible.push({...first,index,leaves:[first,second]});index+=2;
    }else{visible.push({...first,index,leaves:[first]});index++;}
  }
  return visible;
}

function bounds(box){
  const a=(box.rotation||0)*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a));
  const extent=(box.w||0)*c/2+(box.h||0)*s/2;
  return [box.cx-extent,box.cx+extent];
}
function horizontalExtent(page,node){
  if(node.type!=='group'&&node.vectorMask?.outer?.length&&
    Number.isFinite(node.x)&&Number.isFinite(node.width)&&Number.isFinite(node.height)){
    const angle=(node.rotation||0)*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
    const values=node.vectorMask.outer.map(([x,y])=>node.x+(x-.5)*node.width*c-
      (y-.5)*node.height*s);
    return [Math.min(...values),Math.max(...values)];
  }
  return bounds(worldBox(page,node.id));
}
export function spreadHasCrossPageContent(page){
  if(page?.pageMode!=='spread')return false;
  const seam=page.canvas.width/2;
  // Paper styling is not a cross-page object. Only a scene object that really
  // occupies both physical leaves makes those leaves an inseparable pair.
  return (page.layers||[]).some(node=>{
    try{const [left,right]=horizontalExtent(page,node);return left<seam-1&&right>seam+1;}
    catch{return false;}
  });
}

// Legacy spread scenes can own objects that cross the centre fold. Their two
// leaves are one movable unit until those objects are explicitly separated.
export function workLinkedPagePairs(work){
  const spreads=workPages(work).filter(spreadHasCrossPageContent).map(page=>[
    workLeafID(page,'left'),workLeafID(page,'right')
  ]);
  const pages=workPages(work);
  for(let index=0;index<pages.length-1;index++){
    const left=pages[index],right=pages[index+1];
    if(left.pageMode!=='single'||right.pageMode!=='single')continue;
    if(displayPairLinks(left,right).linked.length)
      spreads.push([left.id,right.id]);
  }
  return spreads;
}

export function workOverviewGroups(work){
  const pages=workOverviewPages(work),linked=new Map(workLinkedPagePairs(work));
  const groups=[];
  for(let index=0;index<pages.length;){
    const first=pages[index],second=pages[index+1];
    if(second&&linked.get(first.id)===second.id){
      groups.push({id:first.draftID,pages:[first,second],linked:true});index+=2;
    }else{groups.push({id:first.page.virtualRight?first.draftID:first.id,
      pages:[first],linked:false});index++;}
  }
  return groups;
}

// A spanning root has one reversible fragment per physical page. Signatures
// keep the conversion compact while preventing a modified half from being
// silently restored as if it were still the original object.
function bridgeSignature(node){
  const ids=[];
  const collect=item=>{ids.push(item.id);for(const child of item.children||[])collect(child);};
  collect(node);
  const local=new Map(ids.map((id,index)=>[id,`#${index}`]));
  const normalized=JSON.stringify(node,(key,value)=>{
    if(key==='pageBridge')return undefined;
    if(typeof value==='string'){
      if(local.has(value))return local.get(value);
      if(value.startsWith('node:')&&local.has(value.slice(5)))
        return 'node:'+local.get(value.slice(5));
    }
    return value;
  });
  return bytesToHex(sha256(new TextEncoder().encode(normalized)));
}
function renewNodeIDs(node){
  const ids=new Map();
  const assign=item=>{const previous=item.id;item.id=uid();ids.set(previous,item.id);
    for(const child of item.children||[])assign(child);};
  assign(node);
  const revise=item=>{
    if(item.creativeGroupID&&ids.has(item.creativeGroupID))
      item.creativeGroupID=ids.get(item.creativeGroupID);
    if(item.lettering?.slots)item.lettering.slots=item.lettering.slots.map(id=>ids.get(id)||id);
    for(const channel of ['place','size']){
      const ref=item.layoutConstraint?.[channel]?.reference;
      if(ref?.startsWith('node:')&&ids.has(ref.slice(5)))
        item.layoutConstraint[channel].reference='node:'+ids.get(ref.slice(5));
    }
    for(const slice of item.craftDisplaySlices||[])
      if(ids.has(slice.targetId))slice.targetId=ids.get(slice.targetId);
    for(const key of ['target','target2'])if(ids.has(item.materialRelation?.[key]))
      item.materialRelation[key]=ids.get(item.materialRelation[key]);
    for(const child of item.children||[])revise(child);
  };
  revise(node);
}
function splitSpread(work,id,{linked=false}={}){
  const source=work.drafts.find(page=>page.id===id);
  if(!source||source.pageMode!=='spread')throw Error('双页不存在');
  if(source.virtualRight){
    const single=structuredClone(source);
    single.canvas={...single.canvas,width:single.canvas.width/2};
    single.pageMode='single';single.paperColor=paperColorFor(source,'left');
    delete single.paperColors;delete single.virtualRight;
    work.drafts=work.drafts.map(page=>page.id===id?single:page);
    work.activeLeafSide='page';
    (work.draftHistorySnapshots||={})[id]=structuredClone(single);
    return {left:single,right:null};
  }
  if(!linked&&spreadHasCrossPageContent(source))throw Error('这一组双页有跨页对象，请同时选择左右两页移动');
  if(linked&&(source.craftScraps?.length||source.paperBackground))
    throw Error('当前双页使用整页背景或碎片，暂时不能无损转换为单页');
  const half=source.canvas.width/2;
  const sourceRightID=work.pageMergeSources?.[source.id];
  const recoveredRight=sourceRightID&&(work.drafts.find(page=>page.id===sourceRightID)||
    work.draftHistorySnapshots?.[sourceRightID]);
  const left=structuredClone(source),right=structuredClone(recoveredRight||source);
  right.id=recoveredRight?sourceRightID:uid();
  right.createdAt=new Date().toISOString();
  left.canvas={...left.canvas,width:half};right.canvas={...right.canvas,width:half};
  left.pageMode=right.pageMode='single';
  left.paperColor=paperColorFor(source,'left');right.paperColor=paperColorFor(source,'right');
  right.paperPattern=source.paperPattern;right.paperColumns=source.paperColumns;
  right.paperRuling=structuredClone(source.paperRuling);
  right.drawCenterGutter=source.drawCenterGutter;
  delete left.paperColors;delete right.paperColors;
  left.layers=[];right.layers=[];
  for(const original of source.layers||[]){
    const node=structuredClone(original),[min,max]=horizontalExtent(source,original);
    const crosses=min<half-1&&max>half+1;
    if(crosses&&linked){
      const other=structuredClone(original),linkId=uid();
      renewNodeIDs(other);
      convertNodeFrame(other,IDENTITY,rigidMatrix(half,0),source.canvas);
      if(other.type==='material'&&Number.isFinite(other.generationBaseline?.x))
        other.generationBaseline.x-=half;
      node.pageBridge={linkId,side:'left',signature:bridgeSignature(node)};
      other.pageBridge={linkId,side:'right',signature:bridgeSignature(other)};
      left.layers.push(node);right.layers.push(other);
    }else if((min+max)/2<half)left.layers.push(node);
    else{
      convertNodeFrame(node,IDENTITY,rigidMatrix(half,0),source.canvas);
      if(node.type==='material'&&Number.isFinite(node.generationBaseline?.x))
        node.generationBaseline.x-=half;
      right.layers.push(node);
    }
  }
  const ids=workPageIDs(work),at=ids.indexOf(id);
  if(work.pageMergeSources)delete work.pageMergeSources[source.id];
  work.drafts=work.drafts.map(page=>page.id===id?left:page.id===right.id?right:page);
  if(!work.drafts.some(page=>page.id===right.id))work.drafts.push(right);
  work.pageDraftIDs=[...ids.slice(0,at),left.id,right.id,...ids.slice(at+1)];
  if(work.activeDraftID===id&&work.activeLeafSide==='right')work.activeDraftID=right.id;
  if(work.activeDraftID===left.id||work.activeDraftID===right.id)work.activeLeafSide='page';
  (work.draftHistorySnapshots||={})[left.id]=structuredClone(left);
  work.draftHistorySnapshots[right.id]=structuredClone(right);
  return {left,right};
}
export function splitIndependentSpread(work,id){return splitSpread(work,id);}

function displayPairLinks(left,right){
  const linked=[];
  const partnerIDs=new Set();
  for(const node of left?.layers||[]){
    if(node.pageBridge?.side!=='left')continue;
    const other=right?.layers?.find(item=>item.pageBridge?.linkId===node.pageBridge.linkId&&
      item.pageBridge.side==='right');
    // A changed or deleted fragment is now an independent object. Keep both
    // actual scene nodes and drop their old bridge metadata on conversion.
    if(!other||bridgeSignature(node)!==node.pageBridge.signature||
      bridgeSignature(other)!==other.pageBridge.signature)continue;
    linked.push(node);
    partnerIDs.add(other.id);
  }
  return {linked,partnerIDs};
}
function mergeDisplayPair(work,leftID,rightID){
  const left=work.drafts.find(page=>page.id===leftID),right=work.drafts.find(page=>page.id===rightID);
  const {linked,partnerIDs}=displayPairLinks(left,right);
  const merged=mergeIndependentSingles(work,leftID,rightID);
  if(linked.length)merged.layers=merged.layers.filter(node=>!partnerIDs.has(node.id));
  for(const node of merged.layers)if(node.pageBridge)delete node.pageBridge;
  (work.draftHistorySnapshots||={})[merged.id]=structuredClone(merged);
  return merged;
}
function makeVirtualSpread(work,id){
  const source=work.drafts.find(page=>page.id===id);
  if(!source||source.pageMode!=='single')throw Error('单页不存在');
  const spread=structuredClone(source);
  spread.canvas={...spread.canvas,width:spread.canvas.width*2};
  spread.pageMode='spread';spread.virtualRight=true;
  spread.paperColors={left:spread.paperColor||'#fcfaf0',right:spread.paperColor||'#fcfaf0'};
  work.drafts=work.drafts.map(page=>page.id===id?spread:page);
  if(work.activeDraftID===id)work.activeLeafSide='left';
  (work.draftHistorySnapshots||={})[id]=structuredClone(spread);
  return spread;
}

// An explicit switch to two-page editing gives adjacent independent leaves
// one shared scene. This is the same representation used by the original
// spread editor, so an object can cross the fold without a static neighbour.
// Keep only the merged spread in the active draft set. The former right
// page's metadata lives in immutable history until a single-page conversion.
function assertMergeCompatible(work,leftID,rightID){
  const ids=workPageIDs(work),at=ids.indexOf(leftID);
  if(at<0||ids[at+1]!==rightID)throw Error('只能合并相邻的两个页面');
  const left=work.drafts.find(page=>page.id===leftID),right=work.drafts.find(page=>page.id===rightID);
  if(left?.pageMode!=='single'||right?.pageMode!=='single'||
    left.canvas.width!==right.canvas.width||left.canvas.height!==right.canvas.height||
    left.pageRatio!==right.pageRatio)throw Error('页面尺寸不同，无法组成双页');
  const paperFields=['paperPattern','paperColumns','paperRuling','drawCenterGutter'];
  if(paperFields.some(key=>JSON.stringify(left[key]??null)!==JSON.stringify(right[key]??null))||
    left.paperBackground||right.paperBackground||left.craftScraps?.length||right.craftScraps?.length)
    throw Error('两页纸张样式不同，暂时无法在同一画布跨页编辑');
  const nodeIDs=(nodes,result)=>{for(const node of nodes||[]){result.push(node.id);nodeIDs(node.children,result);}};
  const idsInLayers=[];nodeIDs(left.layers,idsInLayers);nodeIDs(right.layers,idsInLayers);
  if(new Set(idsInLayers).size!==idsInLayers.length)throw Error('两个页面有相同图层编号，暂时不能合并');
  return {ids,at,left,right};
}
export function mergeIndependentSingles(work,leftID,rightID){
  const {ids,at,left,right}=assertMergeCompatible(work,leftID,rightID);
  const half=left.canvas.width,merged=structuredClone(left);
  merged.canvas={...merged.canvas,width:half*2};merged.pageMode='spread';
  merged.paperColors={left:left.paperColor||'#fcfaf0',right:right.paperColor||'#fcfaf0'};
  merged.paperColor=merged.paperColors.left;
  merged.layers=[...(left.layers||[]).map(node=>structuredClone(node)),...(right.layers||[]).map(original=>{
    const node=structuredClone(original);
    convertNodeFrame(node,IDENTITY,rigidMatrix(-half,0),right.canvas);
    if(node.type==='material'&&Number.isFinite(node.generationBaseline?.x))
      node.generationBaseline.x+=half;
    return node;
  })];
  work.drafts=work.drafts.filter(page=>page.id!==right.id)
    .map(page=>page.id===left.id?merged:page);
  work.pageDraftIDs=[...ids.slice(0,at),left.id,...ids.slice(at+2)];
  (work.pageMergeSources||={})[left.id]=right.id;
  (work.draftHistorySnapshots||={})[right.id]=structuredClone(right);
  if(work.activeDraftID===right.id){work.activeDraftID=left.id;work.activeLeafSide='right';}
  else if(work.activeDraftID===left.id)work.activeLeafSide='left';
  (work.draftHistorySnapshots||={})[merged.id]=structuredClone(merged);
  return merged;
}

export function makeWorkPagesEditableAsSpreads(work){
  // Check every pair before changing any project state, so an unsupported
  // paper style cannot leave a half-converted book behind.
  const pairs=[...workVisiblePages({...work,pageDisplayMode:'spread'})]
    .filter(view=>view.leaves.length===2&&view.leaves.every(leaf=>leaf.page.pageMode==='single'))
    .map(view=>view.leaves.map(leaf=>leaf.draftID));
  for(const [left,right] of pairs){
    assertMergeCompatible(work,left,right);
    const a=work.drafts.find(page=>page.id===left),b=work.drafts.find(page=>page.id===right);
    displayPairLinks(a,b);
  }
  for(const [left,right] of pairs)mergeDisplayPair(work,left,right);
  for(const page of [...workPages(work)])if(page.pageMode==='single')makeVirtualSpread(work,page.id);
}

export function makeWorkPagesEditableAsSingles(work){
  // The active single-page document contains only single-page scenes. Each
  // spanning root is represented by two canvas-clipped, reversibly linked
  // fragments; the spread itself is no longer an active draft.
  const spreads=workPages(work).filter(page=>page.pageMode==='spread');
  if(spreads.some(page=>page.craftScraps?.length||page.paperBackground))
    throw Error('当前双页使用整页背景或碎片，暂时不能无损转换为单页');
  for(const page of spreads)for(const node of page.layers||[])horizontalExtent(page,node);
  for(const page of spreads)
    splitSpread(work,page.id,{linked:spreadHasCrossPageContent(page)});
}

// Keep the persisted scene representation and the requested viewing mode in
// sync. Reopening the already active mode should not reconvert every page.
export function setWorkDisplayMode(work,mode){
  if(!['single','spread'].includes(mode))throw Error('未知页面显示模式');
  const pages=workPages(work);
  if(workDisplayMode(work)===mode&&pages.every(page=>page.pageMode===mode))return false;
  if(mode==='spread')makeWorkPagesEditableAsSpreads(work);
  else makeWorkPagesEditableAsSingles(work);
  work.pageDisplayMode=mode;
  return true;
}

// Single-page browsing crops a spanning object visually, without changing
// its source. The first actual move of one cropped half calls this operation
// only after confirmation. A cut is made from the pre-drag scene, then the
// delta is applied to the fragment on the visible side.
export function splitMovedCrossPageObject(before,after,nodeID,side,assets=[]){
  if(before?.pageMode!=='spread'||!['left','right'].includes(side))return null;
  const original=before.layers?.find(node=>node.id===nodeID),changed=after.layers?.find(node=>node.id===nodeID);
  if(!original||!changed||!['material','shape','text','ink'].includes(original.type))return null;
  const seam=before.canvas.width/2,[min,max]=horizontalExtent(before,original);
  if(!(min<seam-1&&max>seam+1))return null;
  if(original.type==='ink')return null;
  const dx=changed.x-original.x,dy=changed.y-original.y;
  if(Math.hypot(dx,dy)<.5||['width','height','rotation'].some(key=>
    Math.abs((changed[key]||0)-(original[key]||0))>.001))return null;
  const plan=planSceneCut(before,{operation:'split',scope:'object',selectedID:nodeID,
    sceneVerticalSplitX:seam,pathType:'line',points:[{x:seam,y:0},{x:seam,y:before.canvas.height}]},assets);
  const groupIndex=plan.draft.layers.findIndex(node=>node.cutSourceID===nodeID);
  if(groupIndex<0)throw Error('跨页对象未能分成两片');
  const group=plan.draft.layers[groupIndex],candidates=plan.pieces.filter(piece=>{
    const mean=piece.outline.reduce((sum,point)=>sum+point[0],0)/piece.outline.length;
    return side==='left'?mean<seam:mean>=seam;
  }).sort((a,b)=>b.area-a.area);
  const piece=candidates[0],moved=group.children.find(node=>node.id===piece?.nodeID);
  if(!moved)throw Error('未找到当前页面的裁片');
  moved.x+=dx;moved.y+=dy;
  group.children.forEach(node=>{delete node.creativeGroupID;});
  plan.draft.layers.splice(groupIndex,1,...group.children);
  return {draft:plan.draft,selectedID:moved.id};
}

function visibleMaterialSide(node,seam,assets){
  if(node.type!=='material')return null;
  const asset=assets.find(item=>item.id===node.assetID);
  if(!(asset?.physicalWidthMM>0&&asset?.physicalHeightMM>0))return null;
  const crop=node.cropRect||{x:0,y:0,width:1,height:1};
  let geometry=itemSourceGeometry(node,asset);
  if(asset.sourceSilhouette?.length){
    const silhouette=transformGeometry(asset.sourceSilhouette,p=>
      [p[0]*asset.physicalWidthMM,p[1]*asset.physicalHeightMM]);
    geometry=geometryIntersection(geometry,silhouette);
  }
  if(node.vectorMask?.outer?.length){
    const mask=normalizeGeometry([[node.vectorMask.outer,...node.vectorMask.holes||[]]]);
    const physicalMask=transformGeometry(mask,p=>[
      (crop.x+p[0]*crop.width)*asset.physicalWidthMM,
      (crop.y+p[1]*crop.height)*asset.physicalHeightMM]);
    geometry=geometryIntersection(geometry,physicalMask);
  }
  if(!geometry.length)return null;
  const scene=transformGeometry(geometry,p=>localPointToScene(node,[
    (p[0]/asset.physicalWidthMM-crop.x)/crop.width,
    (p[1]/asset.physicalHeightMM-crop.y)/crop.height]));
  const box=geometryBounds(scene);
  if(box.x+box.width<=seam+1)return 'left';
  if(box.x>=seam-1)return 'right';
  return null;
}

// A single-page scene can hold a temporary half of a cross-page root. On the
// first committed move, cut the original at the physical seam, then replace
// both temporary halves together. Until that confirmation the linked pair is
// only a reversible display conversion.
export function splitMovedLinkedFragment(work,beforePage,afterPage,nodeID,assets=[]){
  const previous=beforePage?.layers?.find(node=>node.id===nodeID),
    changed=afterPage?.layers?.find(node=>node.id===nodeID),bridge=previous?.pageBridge;
  if(!bridge||!changed)throw Error('跨页对象片段不存在');
  if(!['material','shape','text'].includes(previous.type))
    throw Error('这个跨页组合或笔迹请切换双页模式后编辑');
  const pair=workLinkedPagePairs(work).find(ids=>ids.includes(afterPage.id));
  if(!pair)throw Error('跨页对象的两页关联已丢失');
  const [leftID,rightID]=pair,left=work.drafts.find(page=>page.id===leftID),
    right=work.drafts.find(page=>page.id===rightID);
  const leftNode=(bridge.side==='left'?previous:left.layers.find(node=>node.pageBridge?.linkId===bridge.linkId));
  const rightNode=(bridge.side==='right'?previous:right.layers.find(node=>node.pageBridge?.linkId===bridge.linkId));
  if(!leftNode||!rightNode)throw Error('跨页对象的左右两片不完整');
  const same=structuredClone(changed);same.x=previous.x;same.y=previous.y;
  if(bridgeSignature(same)!==bridgeSignature(previous))
    throw Error('请先切换双页模式调整跨页对象的大小或角度');
  const dx=changed.x-previous.x,dy=changed.y-previous.y;
  if(Math.hypot(dx,dy)<1e-6)return null;
  const half=left.canvas.width,original=structuredClone(leftNode);
  delete original.pageBridge;
  const source={...structuredClone(left),pageMode:'spread',
    canvas:{...left.canvas,width:half*2},layers:[original]};
  const moved=structuredClone(source);moved.layers[0].x+=dx;moved.layers[0].y+=dy;
  let cut;
  try{cut=splitMovedCrossPageObject(source,moved,original.id,bridge.side,assets);}
  catch(error){
    // A rectangular source can cross the seam while all its visible pixels
    // live on just one page. It has no second physical fragment to cut.
    if(!String(error.message).includes('切线没有把可见对象分成两片')||
      visibleMaterialSide(original,half,assets)!==bridge.side)throw error;
    const nextLeft=structuredClone(left),nextRight=structuredClone(right);
    nextLeft.layers=nextLeft.layers.filter(node=>node.pageBridge?.linkId!==bridge.linkId);
    nextRight.layers=nextRight.layers.filter(node=>node.pageBridge?.linkId!==bridge.linkId);
    const independent=structuredClone(changed);delete independent.pageBridge;
    const owner=bridge.side==='left'?nextLeft:nextRight;
    owner.layers.push(independent);
    return {left:nextLeft,right:nextRight,selectedID:independent.id,ownerID:owner.id};
  }
  if(!cut)throw Error('这个跨页对象暂时无法自动分割，请切换双页模式编辑');
  const nextLeft=structuredClone(left),nextRight=structuredClone(right),
    leftAt=nextLeft.layers.findIndex(node=>node.pageBridge?.linkId===bridge.linkId),
    rightAt=nextRight.layers.findIndex(node=>node.pageBridge?.linkId===bridge.linkId),
    leftPieces=[],rightPieces=[];
  for(const piece of cut.draft.layers){
    const node=structuredClone(piece),[min,max]=horizontalExtent(cut.draft,piece);
    if((min+max)/2<half)leftPieces.push(node);
    else{
      convertNodeFrame(node,IDENTITY,rigidMatrix(half,0),source.canvas);
      if(node.type==='material'&&Number.isFinite(node.generationBaseline?.x))
        node.generationBaseline.x-=half;
      rightPieces.push(node);
    }
  }
  if(leftAt<0||rightAt<0||!leftPieces.length||!rightPieces.length)
    throw Error('跨页对象未能完整分成左右两片');
  nextLeft.layers.splice(leftAt,1,...leftPieces);
  nextRight.layers.splice(rightAt,1,...rightPieces);
  const ownerID=leftPieces.some(node=>node.id===cut.selectedID)?leftID:rightID;
  return {left:nextLeft,right:nextRight,selectedID:cut.selectedID,ownerID};
}

// Older works may contain several saved versions. Only the active version is
// their first page; the other drafts remain available in version history.
export function workPageIDs(work){
  const known=new Set((work?.drafts||[]).map(page=>page.id));
  const saved=(work?.pageDraftIDs||[]).filter(id=>known.has(id));
  if(saved.length)return [...new Set(saved)];
  const first=known.has(work?.activeDraftID)?work.activeDraftID:work?.drafts?.[0]?.id;
  return first?[first]:[];
}

export function workPages(work){
  const drafts=new Map((work?.drafts||[]).map(page=>[page.id,page]));
  return workPageIDs(work).map(id=>drafts.get(id)).filter(Boolean);
}

export function addWorkPage(work,{afterID=work.activeDraftID,duplicate=false,fillVirtualRight=true}={}){
  const linked=workLinkedPagePairs(work).find(pair=>pair[0]===afterID);
  if(linked)afterID=linked[1];
  const leaf=resolveWorkLeaf(work,afterID);
  if(leaf?.page.virtualRight&&leaf.id===afterID)afterID=leaf.draftID;
  else if(leaf?.side==='left'&&leaf.id===afterID){
    if(duplicate)throw Error('请在双页视图中复制整组双页');
    const pair=splitIndependentSpread(work,leaf.draftID);
    afterID=pair.left.id;
  }
  const ids=workPageIDs(work),first=workPages(work)[0],
    source=work.drafts.find(page=>page.id===(resolveWorkLeaf(work,afterID)?.draftID||afterID))||first;
  if(!source)throw Error('当前作品没有可编辑页面');
  if(workLeafEntries(work).length>=100)throw Error('单个作品最多 100 页');
  if(!duplicate&&fillVirtualRight&&source.virtualRight&&workDisplayMode(work)==='spread'){
    source.virtualRight=false;work.activeDraftID=source.id;work.activeLeafSide='right';
    (work.draftHistorySnapshots||={})[source.id]=structuredClone(source);
    return source;
  }
  const page=duplicate?structuredClone(source):draft({mode:'single',ratio:first.pageRatio,style:source.style});
  page.id=uid();page.createdAt=new Date().toISOString();
  if(duplicate){
    const renew=nodes=>{for(const node of nodes||[]){node.id=uid();renew(node.children);}};
    renew(page.layers);page.makingSteps=[];
  }else{
    page.paperColor=source.paperColor;page.paperPattern=source.paperPattern;
    page.paperBackground=structuredClone(source.paperBackground||null);
    if(workDisplayMode(work)==='spread'&&source.pageMode==='spread'){
      page.canvas={...page.canvas,width:page.canvas.width*2};
      page.pageMode='spread';page.virtualRight=true;
      page.paperColors={left:page.paperColor,right:page.paperColor};
    }
  }
  const at=Math.max(0,ids.indexOf(source.id)+1);
  ids.splice(at,0,page.id);
  work.drafts.push(page);work.pageDraftIDs=ids;work.activeDraftID=page.id;
  (work.draftHistorySnapshots||={})[page.id]=structuredClone(page);
  return page;
}

export function addWorkOverviewPage(work,leafID,{before=false}={}){
  const leaf=resolveWorkLeaf(work,leafID);
  if(!leaf)throw Error('页面不存在');
  let anchor=leaf.draftID;
  if(leaf.side!=='page'&&!spreadHasCrossPageContent(leaf.page)){
    const split=splitIndependentSpread(work,leaf.draftID);
    anchor=leaf.side==='left'?split.left.id:split.right.id;
  }
  const linked=workLinkedPagePairs(work).find(pair=>pair.includes(anchor));
  const insertionIndex=workPageIDs(work).indexOf(linked?.[0]||anchor);
  const added=addWorkPage(work,{afterID:before?linked?.[0]||anchor:linked?.[1]||anchor});
  if(before)moveWorkPage(work,added.id,insertionIndex,{normalize:false});
  if(workDisplayMode(work)==='spread')makeWorkPagesEditableAsSpreads(work);
  return added;
}

export function moveWorkPage(work,id,toIndex,{normalize=true}={}){
  if(workLinkedPagePairs(work).some(pair=>pair.includes(id)&&pair[0]!==pair[1]))
    throw Error('跨页对象所在的两页需要一起移动');
  const leaf=resolveWorkLeaf(work,id);
  if(leaf&&leaf.side!=='page'&&leaf.id===id){
    if(spreadHasCrossPageContent(leaf.page))
      throw Error('这一组双页有跨页对象，请在双页视图中一起移动');
    const pair=splitIndependentSpread(work,leaf.draftID);
    id=leaf.side==='left'?pair.left.id:pair.right.id;
  }
  const ids=workPageIDs(work),from=ids.indexOf(id);
  if(from<0)throw Error('页面不存在');
  ids.splice(from,1);
  ids.splice(Math.max(0,Math.min(ids.length,toIndex)),0,id);
  work.pageDraftIDs=ids;
  if(normalize&&workDisplayMode(work)==='spread'&&workPages(work).some(page=>page.pageMode==='single'))
    makeWorkPagesEditableAsSpreads(work);
  return workPageIDs(work);
}

export function moveWorkVisiblePage(work,id,toIndex){
  const views=workVisiblePages(work),from=views.findIndex(view=>view.id===id);
  if(from<0)throw Error('页面不存在');
  const source=views[from];
  const linked=workLinkedPagePairs(work).find(pair=>pair.includes(source.id)&&
    pair.every(pageID=>!pageID.includes(LEAF_SEPARATOR)));
  if(linked){
    const remainder=views.filter(view=>!linked.includes(view.id));
    const destination=remainder[Math.max(0,Math.min(remainder.length,toIndex))];
    const groups=workOverviewGroups(work).filter(group=>group.id!==linked[0]);
    const groupAt=destination?groups.findIndex(group=>group.pages.some(page=>page.id===destination.id)):
      groups.length;
    return moveWorkOverviewGroup(work,linked[0],groupAt<0?groups.length:groupAt);
  }
  if(source.leaves.length===1&&source.side!=='page'&&
    spreadHasCrossPageContent(source.page))
    throw Error('跨页素材所在的两页需要一起移动，请切换双页视图');
  if(source.leaves.length===1){
    let splitPair=null;
    if(source.side!=='page'){
      splitPair=splitIndependentSpread(work,source.draftID);
      id=source.side==='left'?splitPair.left.id:splitPair.right.id;
    }
    const remaining=workPageIDs(work).filter(pageID=>pageID!==id);
    const before=views.filter(view=>view.id!==source.id)[toIndex];
    const anchor=before&&(resolveWorkLeaf(work,before.leaves[0].id)?.draftID||
      (splitPair&&before.draftID===source.draftID?
        before.side==='left'?splitPair.left.id:splitPair.right.id:null));
    const at=anchor?remaining.indexOf(anchor):remaining.length;
    remaining.splice(Math.max(0,at),0,id);work.pageDraftIDs=remaining;
    if(workDisplayMode(work)==='spread')makeWorkPagesEditableAsSpreads(work);
    return workPageIDs(work);
  }
  const draftIDs=[...new Set(source.leaves.map(leaf=>leaf.draftID))];
  const remaining=workPageIDs(work).filter(pageID=>!draftIDs.includes(pageID));
  const after=views.filter(view=>view.id!==id),before=after[toIndex];
  const at=before?remaining.indexOf(before.leaves[0].draftID):remaining.length;
  remaining.splice(Math.max(0,at),0,...draftIDs);
  work.pageDraftIDs=remaining;
  if(workDisplayMode(work)==='spread')makeWorkPagesEditableAsSpreads(work);
  return workPageIDs(work);
}

export function moveWorkOverviewGroup(work,id,toIndex){
  // Normalize independently movable legacy halves once. This preserves their
  // objects but gives every drag unit a stable draft ID. Cross-page spreads
  // remain one draft and therefore move atomically.
  const translated=new Map();
  for(const page of [...workPages(work)]){
    if(page.pageMode!=='spread'||spreadHasCrossPageContent(page))continue;
    const leftID=workLeafID(page,'left'),rightID=workLeafID(page,'right');
    const split=splitIndependentSpread(work,page.id);
    translated.set(leftID,split.left.id);
    if(split.right)translated.set(rightID,split.right.id);
  }
  const sourceID=translated.get(id)||id,groups=workOverviewGroups(work);
  const from=groups.findIndex(group=>group.id===sourceID);
  if(from<0)throw Error('页面不存在');
  const remaining=groups.filter(group=>group.id!==sourceID),
    position=Math.max(0,Math.min(remaining.length,Number(toIndex)||0));
  remaining.splice(position,0,groups[from]);
  work.pageDraftIDs=remaining.flatMap(group=>[...new Set(group.pages.map(page=>page.draftID))]);
  if(workDisplayMode(work)==='spread')makeWorkPagesEditableAsSpreads(work);
  return work.pageDraftIDs;
}

export function compatibleWorkPageTarget(source,target){
  if(!source||!target||source.id===target.id||target.isSnapshot)return false;
  const first=workPages(source)[0],other=workPages(target)[0];
  if(!first||!other)return false;
  const same=(a,b)=>Math.abs(a-b)<0.001;
  return same(first.canvas?.width/(first.pageMode==='spread'?2:1),
    other.canvas?.width/(other.pageMode==='spread'?2:1))&&
    same(first.canvas?.height,other.canvas?.height)&&
    same(first.physicalPageHeightMM,other.physicalPageHeightMM);
}

function selectedDraftIDs(work,selectedIDs){
  const picked=new Set(selectedIDs||[]);
  for(const [left,right] of workLinkedPagePairs(work)){
    if(left.includes(LEAF_SEPARATOR)||right.includes(LEAF_SEPARATOR))continue;
    if(picked.has(left)!==picked.has(right))
      throw Error('这一组双页有跨页对象，请同时选择左右两页移动');
  }
  // Validate every requested split before changing the work. Otherwise a
  // later spanning page could leave earlier pages split after an error.
  for(const page of workPages(work)){
    if(page.pageMode!=='spread')continue;
    const left=picked.has(workLeafID(page,'left')),
      right=picked.has(workLeafID(page,'right'));
    if(left!==right&&!picked.has(page.id)&&spreadHasCrossPageContent(page))
      throw Error('这一组双页有跨页对象，请同时选择左右两页移动');
  }
  for(const page of workPages(work)){
    if(page.pageMode!=='spread')continue;
    const left=workLeafID(page,'left'),right=workLeafID(page,'right');
    if(picked.has(page.id)){picked.delete(page.id);picked.add(left);picked.add(right);}
    const leftPicked=picked.has(left),rightPicked=picked.has(right);
    if(leftPicked===rightPicked)continue;
    const split=splitIndependentSpread(work,page.id);
    picked.delete(left);picked.delete(right);
    picked.add(leftPicked?split.left.id:split.right.id);
  }
  for(const page of workPages(work))if(page.pageMode==='spread'){
    const left=workLeafID(page,'left'),right=workLeafID(page,'right');
    if(picked.has(left)&&picked.has(right)){
      picked.delete(left);picked.delete(right);picked.add(page.id);
    }
  }
  return picked;
}

export function moveWorkPagesToWork(source,target,selectedIDs){
  if(!compatibleWorkPageTarget(source,target))throw Error('只能移动到纸张尺寸相同的作品');
  // Convert on copies: a failed pairing must leave both books untouched.
  const from=structuredClone(source),to=structuredClone(target);
  const sourceMode=workDisplayMode(from),targetMode=workDisplayMode(to);
  const picked=selectedDraftIDs(from,selectedIDs),ids=workPageIDs(from);
  const moving=ids.filter(id=>picked.has(id));
  if(!moving.length)throw Error('请先选择要移动的页面');
  if(moving.length===ids.length)throw Error('原作品至少保留一页');
  const pages=new Map(from.drafts.map(page=>[page.id,page]));
  const targetIDs=new Set(to.drafts.map(page=>page.id));
  if(moving.some(id=>targetIDs.has(id)))throw Error('目标作品已有同名页面');
  const movedPages=moving.map(id=>pages.get(id));
  const movedLeaves=movedPages.reduce((count,page)=>count+
    (page.pageMode==='spread'&&!page.virtualRight?2:1),0);
  if(workLeafEntries(to).length+movedLeaves>100)throw Error('目标作品最多 100 页');
  from.pageDraftIDs=ids.filter(id=>!picked.has(id));
  from.drafts=from.drafts.filter(page=>!picked.has(page.id));
  if(picked.has(from.activeDraftID))from.activeDraftID=from.pageDraftIDs[0];
  // Expand the target to physical single pages before appending. This also
  // fills an odd final spread instead of creating a second empty half.
  makeWorkPagesEditableAsSingles(to);
  to.pageDraftIDs=[...workPageIDs(to),...moving];
  to.drafts.push(...movedPages);
  for(const id of moving){
    if(from.draftHistorySnapshots?.[id]){
      (to.draftHistorySnapshots||={})[id]=from.draftHistorySnapshots[id];
      delete from.draftHistorySnapshots[id];
    }
    const right=from.pageMergeSources?.[id];
    if(right){
      (to.pageMergeSources||={})[id]=right;
      if(from.draftHistorySnapshots?.[right]){
        (to.draftHistorySnapshots||={})[right]=from.draftHistorySnapshots[right];
        delete from.draftHistorySnapshots[right];
      }
      delete from.pageMergeSources[id];
    }
  }
  makeWorkPagesEditableAsSingles(to);
  if(targetMode==='spread')makeWorkPagesEditableAsSpreads(to);
  if(sourceMode==='spread')makeWorkPagesEditableAsSpreads(from);
  Object.assign(source,from);Object.assign(target,to);
  return moving;
}

export function removeWorkPage(work,id,{allowLinked=false,normalize=true}={}){
  if(!allowLinked&&workLinkedPagePairs(work).some(pair=>pair.includes(id)&&pair[0]!==pair[1]))
    throw Error('跨页对象所在的两页需要一起删除');
  const leaf=resolveWorkLeaf(work,id);
  if(leaf&&leaf.side!=='page'&&leaf.id===id){
    const pair=splitIndependentSpread(work,leaf.draftID);
    id=leaf.side==='left'?pair.left.id:pair.right.id;
  }
  const ids=workPageIDs(work),index=ids.indexOf(id);
  if(index<0)throw Error('页面不存在');
  if(ids.length===1)throw Error('作品至少保留一页');
  ids.splice(index,1);work.pageDraftIDs=ids;
  work.drafts=work.drafts.filter(page=>page.id!==id);
  if(work.draftHistorySnapshots)delete work.draftHistorySnapshots[id];
  const formerRight=work.pageMergeSources?.[id];
  if(formerRight){
    delete work.pageMergeSources[id];
    if(work.draftHistorySnapshots)delete work.draftHistorySnapshots[formerRight];
  }
  if(work.activeDraftID===id)work.activeDraftID=ids[Math.min(index,ids.length-1)];
  if(normalize&&workDisplayMode(work)==='spread')makeWorkPagesEditableAsSpreads(work);
  return work.activeDraftID;
}

export function removeWorkLeaves(work,selectedIDs){
  const picked=selectedDraftIDs(work,selectedIDs),ids=workPageIDs(work);
  const removing=ids.filter(id=>picked.has(id));
  if(!removing.length)throw Error('请先选择页面');
  if(removing.length>=ids.length)throw Error('作品至少保留一页');
  for(const id of removing)removeWorkPage(work,id,{allowLinked:true,normalize:false});
  if(workDisplayMode(work)==='spread')makeWorkPagesEditableAsSpreads(work);
  return removing;
}
