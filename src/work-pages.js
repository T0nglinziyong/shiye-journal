import {draft,uid} from './domain.js';
import {worldBox,convertNodeFrame,IDENTITY,rigidMatrix} from './scene-spatial.js';
import {paperColorFor} from './paper-colors.js';

const LEAF_SEPARATOR='::leaf:';
export const workDisplayMode=work=>work?.pageDisplayMode||workPages(work)[0]?.pageMode||'single';
export function workLeafID(page,side='page'){
  return page.pageMode==='spread'?`${page.id}${LEAF_SEPARATOR}${side}`:page.id;
}
export function workLeafEntries(work){
  return workPages(work).flatMap(page=>page.pageMode==='spread'?[
    {id:workLeafID(page,'left'),draftID:page.id,side:'left',page},
    {id:workLeafID(page,'right'),draftID:page.id,side:'right',page}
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
  const visible=[];
  for(let index=0;index<leaves.length;){
    const first=leaves[index],second=leaves[index+1];
    // A legacy spread with content across the seam is an indivisible pair.
    // If it begins after an unpaired leaf, leave a visual blank alongside
    // that leaf rather than showing the two halves on different spreads.
    if(second?.page.pageMode==='spread'&&second.side==='left'&&
      spreadHasCrossPageContent(second.page)){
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
export function spreadHasCrossPageContent(page){
  if(page?.pageMode!=='spread')return false;
  if(page.craftScraps?.length||page.paperBackground)return true;
  const seam=page.canvas.width/2;
  const masked=node=>!!node.vectorMask||(node.children||[]).some(masked);
  return (page.layers||[]).some(node=>{
    if(masked(node))return true;
    try{const [left,right]=bounds(worldBox(page,node.id));return left<seam-1&&right>seam+1;}
    catch{return true;}
  });
}

// Legacy spread scenes can own objects that cross the centre fold. Their two
// leaves are one movable unit until those objects are explicitly separated.
export function workLinkedPagePairs(work){
  return workPages(work).filter(spreadHasCrossPageContent).map(page=>[
    workLeafID(page,'left'),workLeafID(page,'right')
  ]);
}

export function workOverviewGroups(work){
  const pages=workOverviewPages(work),linked=new Set(workLinkedPagePairs(work).map(pair=>pair[0]));
  const groups=[];
  for(let index=0;index<pages.length;){
    const first=pages[index],second=pages[index+1];
    if(linked.has(first.id)&&second?.draftID===first.draftID){
      groups.push({id:first.draftID,pages:[first,second],linked:true});index+=2;
    }else{groups.push({id:first.id,pages:[first],linked:false});index++;}
  }
  return groups;
}

// Split only when every root object belongs to exactly one leaf. A spanning
// object stays one object in its original two-leaf scene; moving one leaf then
// requires selecting the pair, so its image and coordinates are never cropped.
export function splitIndependentSpread(work,id){
  const source=work.drafts.find(page=>page.id===id);
  if(!source||source.pageMode!=='spread')throw Error('双页不存在');
  if(spreadHasCrossPageContent(source))throw Error('这一组双页有跨页对象，请同时选择左右两页移动');
  const half=source.canvas.width/2;
  const left=structuredClone(source),right=structuredClone(source);
  right.id=uid();right.createdAt=new Date().toISOString();
  left.canvas={...left.canvas,width:half};right.canvas={...right.canvas,width:half};
  left.pageMode=right.pageMode='single';
  left.paperColor=paperColorFor(source,'left');right.paperColor=paperColorFor(source,'right');
  delete left.paperColors;delete right.paperColors;
  left.layers=[];right.layers=[];
  for(const original of source.layers||[]){
    const node=structuredClone(original),box=worldBox(source,original.id);
    if(box.cx<half)left.layers.push(node);
    else{
      convertNodeFrame(node,IDENTITY,rigidMatrix(half,0),source.canvas);
      if(node.type==='material'&&Number.isFinite(node.generationBaseline?.x))
        node.generationBaseline.x-=half;
      right.layers.push(node);
    }
  }
  const ids=workPageIDs(work),at=ids.indexOf(id);
  work.drafts=work.drafts.map(page=>page.id===id?left:page);work.drafts.push(right);
  work.pageDraftIDs=[...ids.slice(0,at),left.id,right.id,...ids.slice(at+1)];
  if(work.activeDraftID===id&&work.activeLeafSide==='right')work.activeDraftID=right.id;
  if(work.activeDraftID===left.id||work.activeDraftID===right.id)work.activeLeafSide='page';
  (work.draftHistorySnapshots||={})[left.id]=structuredClone(left);
  work.draftHistorySnapshots[right.id]=structuredClone(right);
  return {left,right};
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

export function addWorkPage(work,{afterID=work.activeDraftID,duplicate=false}={}){
  const leaf=resolveWorkLeaf(work,afterID);
  if(leaf?.side==='left'&&leaf.id===afterID){
    if(duplicate)throw Error('请在双页视图中复制整组双页');
    const pair=splitIndependentSpread(work,leaf.draftID);
    afterID=pair.left.id;
  }
  const ids=workPageIDs(work),first=workPages(work)[0],
    source=work.drafts.find(page=>page.id===(resolveWorkLeaf(work,afterID)?.draftID||afterID))||first;
  if(!source)throw Error('当前作品没有可编辑页面');
  if(ids.length>=100)throw Error('单个作品最多 100 页');
  const page=duplicate?structuredClone(source):draft({mode:'single',ratio:first.pageRatio,style:source.style});
  page.id=uid();page.createdAt=new Date().toISOString();
  if(duplicate){
    const renew=nodes=>{for(const node of nodes||[]){node.id=uid();renew(node.children);}};
    renew(page.layers);page.makingSteps=[];
  }else{
    page.paperColor=source.paperColor;page.paperPattern=source.paperPattern;
    page.paperBackground=structuredClone(source.paperBackground||null);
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
  const insertionIndex=workPageIDs(work).indexOf(anchor);
  const added=addWorkPage(work,{afterID:anchor});
  if(before)moveWorkPage(work,added.id,insertionIndex);
  return added;
}

export function moveWorkPage(work,id,toIndex){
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
  return ids;
}

export function moveWorkVisiblePage(work,id,toIndex){
  const views=workVisiblePages(work),from=views.findIndex(view=>view.id===id);
  if(from<0)throw Error('页面不存在');
  const source=views[from];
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
    return remaining;
  }
  const draftIDs=[...new Set(source.leaves.map(leaf=>leaf.draftID))];
  const remaining=workPageIDs(work).filter(pageID=>!draftIDs.includes(pageID));
  const after=views.filter(view=>view.id!==id),before=after[toIndex];
  const at=before?remaining.indexOf(before.leaves[0].draftID):remaining.length;
  remaining.splice(Math.max(0,at),0,...draftIDs);
  work.pageDraftIDs=remaining;
  return remaining;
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
    translated.set(leftID,split.left.id);translated.set(rightID,split.right.id);
  }
  const sourceID=translated.get(id)||id,groups=workOverviewGroups(work);
  const from=groups.findIndex(group=>group.id===sourceID);
  if(from<0)throw Error('页面不存在');
  const remaining=groups.filter(group=>group.id!==sourceID),
    position=Math.max(0,Math.min(remaining.length,Number(toIndex)||0));
  remaining.splice(position,0,groups[from]);
  work.pageDraftIDs=remaining.map(group=>group.id);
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
  const picked=selectedDraftIDs(source,selectedIDs),ids=workPageIDs(source);
  const moving=ids.filter(id=>picked.has(id));
  if(!moving.length)throw Error('请先选择要移动的页面');
  if(moving.length===ids.length)throw Error('原作品至少保留一页');
  if(workPageIDs(target).length+moving.length>100)throw Error('目标作品最多 100 页');
  const pages=new Map(source.drafts.map(page=>[page.id,page]));
  const targetIDs=new Set(target.drafts.map(page=>page.id));
  if(moving.some(id=>targetIDs.has(id)))throw Error('目标作品已有同名页面');
  source.pageDraftIDs=ids.filter(id=>!picked.has(id));
  source.drafts=source.drafts.filter(page=>!picked.has(page.id));
  if(picked.has(source.activeDraftID))source.activeDraftID=source.pageDraftIDs[0];
  target.pageDraftIDs=[...workPageIDs(target),...moving];
  target.drafts.push(...moving.map(id=>pages.get(id)));
  for(const id of moving){
    if(source.draftHistorySnapshots?.[id]){
      (target.draftHistorySnapshots||={})[id]=source.draftHistorySnapshots[id];
      delete source.draftHistorySnapshots[id];
    }
  }
  return moving;
}

export function removeWorkPage(work,id){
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
  if(work.activeDraftID===id)work.activeDraftID=ids[Math.min(index,ids.length-1)];
  return work.activeDraftID;
}

export function removeWorkLeaves(work,selectedIDs){
  const picked=selectedDraftIDs(work,selectedIDs),ids=workPageIDs(work);
  const removing=ids.filter(id=>picked.has(id));
  if(!removing.length)throw Error('请先选择页面');
  if(removing.length>=ids.length)throw Error('作品至少保留一页');
  for(const id of removing)removeWorkPage(work,id);
  return removing;
}
