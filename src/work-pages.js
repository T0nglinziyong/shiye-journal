import {draft,uid} from './domain.js';
import {worldBox} from './scene-spatial.js';

// A notebook's mode is fixed at creation. Each stored page is one complete
// editable Scene: a spread owns its full two-page canvas and all crossing nodes.
export const workDisplayMode=work=>workPages(work).some(page=>page.pageMode==='spread')?
  'spread':work?.bookPageMode||work?.pageDisplayMode||'single';
export const workLeafID=page=>page.id;
export function workPageIDs(work){
  const known=new Set((work?.drafts||[]).map(page=>page.id));
  const ordered=(work?.pageDraftIDs||[]).filter(id=>known.has(id));
  if(ordered.length)return [...new Set(ordered)];
  const first=known.has(work?.activeDraftID)?work.activeDraftID:work?.drafts?.[0]?.id;
  return first?[first]:[];
}
export function workPages(work){
  const drafts=new Map((work?.drafts||[]).map(page=>[page.id,page]));
  return workPageIDs(work).map(id=>drafts.get(id)).filter(Boolean);
}
export function normalizeWorkPageFormat(work){
  const pages=workPages(work);
  if(!pages.length)return false;
  const mode=workDisplayMode(work);
  let changed=work.bookPageMode!==mode||work.pageDisplayMode!==mode||work.activeLeafSide!=='page';
  work.bookPageMode=work.pageDisplayMode=mode;work.activeLeafSide='page';
  for(const page of pages){
    if(page.pageMode===mode){
      if(page.virtualRight){delete page.virtualRight;changed=true;}
      continue;
    }
    if(page.pageMode!=='single'||mode!=='spread')throw Error('旧手帐页面规格无法无损迁移');
    page.canvas={...page.canvas,width:page.canvas.width*2};
    page.pageMode='spread';page.paperColors={left:page.paperColor,right:page.paperColor};
    delete page.virtualRight;
    (work.draftHistorySnapshots||={})[page.id]=structuredClone(page);
    changed=true;
  }
  return changed;
}
export function workLeafEntries(work){
  return workPages(work).map(page=>({id:page.id,draftID:page.id,side:'page',page}));
}
export function workOverviewPages(work){
  return workLeafEntries(work).map((leaf,index)=>({...leaf,index,leaves:[leaf]}));
}
export const workVisiblePages=workOverviewPages;
export function resolveWorkLeaf(work,id){
  return workLeafEntries(work).find(entry=>entry.id===id)||null;
}
export function workOverviewGroups(work){
  return workOverviewPages(work).map(page=>({id:page.id,pages:[page],linked:false}));
}
export function workLinkedPagePairs(){return [];}
export function rememberWorkLinkedPairs(){}
export function spreadHasCrossPageContent(page){
  if(page?.pageMode!=='spread')return false;
  const seam=page.canvas.width/2;
  return (page.layers||[]).some(node=>{
    try{const box=worldBox(page,node.id),radius=(Math.abs(box.w*Math.cos((box.rotation||0)*Math.PI/180))+
      Math.abs(box.h*Math.sin((box.rotation||0)*Math.PI/180)))/2;
      return box.cx-radius<seam-1&&box.cx+radius>seam+1;
    }catch{return false;}
  });
}
export function renewNodeIDs(root){
  const ids=new Map();
  const assign=node=>{const old=node.id;node.id=uid();ids.set(old,node.id);
    for(const child of node.children||[])assign(child);};
  assign(root);
  const revise=node=>{
    if(node.creativeGroupID&&ids.has(node.creativeGroupID))node.creativeGroupID=ids.get(node.creativeGroupID);
    if(node.lettering?.slots)node.lettering.slots=node.lettering.slots.map(id=>ids.get(id)||id);
    for(const channel of ['place','size']){
      const ref=node.layoutConstraint?.[channel]?.reference;
      if(ref?.startsWith('node:')&&ids.has(ref.slice(5)))
        node.layoutConstraint[channel].reference='node:'+ids.get(ref.slice(5));
    }
    for(const slice of node.craftDisplaySlices||[])
      if(ids.has(slice.targetId))slice.targetId=ids.get(slice.targetId);
    for(const key of ['target','target2'])if(ids.has(node.materialRelation?.[key]))
      node.materialRelation[key]=ids.get(node.materialRelation[key]);
    for(const child of node.children||[])revise(child);
  };
  revise(root);
}
export function setWorkDisplayMode(work,mode){
  if(!['single','spread'].includes(mode))throw Error('未知页面显示模式');
  if(workDisplayMode(work)!==mode)throw Error('手帐本的单页／双页在创建后不可更改');
  return false;
}
export function addWorkPage(work,{afterID=work.activeDraftID,duplicate=false}={}){
  const ids=workPageIDs(work),first=workPages(work)[0],source=work.drafts.find(page=>page.id===afterID)||first;
  if(!source)throw Error('当前手帐没有可编辑页面');
  if(ids.length>=100)throw Error('单个手帐最多 100 页');
  const mode=workDisplayMode(work);
  if(source.pageMode!==mode)throw Error('手帐本中存在不同规格的旧页面，请先完成迁移');
  const page=duplicate?structuredClone(source):draft({mode,ratio:first.pageRatio,style:source.style});
  page.id=uid();page.createdAt=new Date().toISOString();
  if(duplicate){
    renewNodeIDs({id:'page-copy-root',children:page.layers||[]});
    page.makingSteps=[];
  }else{
    page.paperColor=source.paperColor;page.paperPattern=source.paperPattern;
    page.paperBackground=structuredClone(source.paperBackground||null);
    if(mode==='spread')page.paperColors=structuredClone(source.paperColors||
      {left:page.paperColor,right:page.paperColor});
  }
  ids.splice(Math.max(0,ids.indexOf(source.id)+1),0,page.id);
  work.drafts.push(page);work.pageDraftIDs=ids;work.activeDraftID=page.id;work.activeLeafSide='page';
  (work.draftHistorySnapshots||={})[page.id]=structuredClone(page);
  return page;
}
export function addWorkOverviewPage(work,id,{before=false}={}){
  if(!resolveWorkLeaf(work,id))throw Error('页面不存在');
  const at=workPageIDs(work).indexOf(id);
  const page=addWorkPage(work,{afterID:id});
  if(before)moveWorkPage(work,page.id,at);
  return page;
}
export function moveWorkPage(work,id,toIndex){
  const ids=workPageIDs(work),from=ids.indexOf(id);
  if(from<0)throw Error('页面不存在');
  ids.splice(from,1);
  ids.splice(Math.max(0,Math.min(ids.length,toIndex)),0,id);
  work.pageDraftIDs=ids;
  return ids;
}
export const moveWorkVisiblePage=moveWorkPage;
export const moveWorkOverviewGroup=moveWorkPage;
export function compatibleWorkPageTarget(source,target){
  if(!source||!target||source.id===target.id||target.isSnapshot)return false;
  const a=workPages(source)[0],b=workPages(target)[0];
  if(!a||!b||workDisplayMode(source)!==workDisplayMode(target))return false;
  const same=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<.001;
  return same(a.canvas.width,b.canvas.width)&&same(a.canvas.height,b.canvas.height)&&
    same(a.physicalPageHeightMM,b.physicalPageHeightMM);
}
export function moveWorkPagesToWork(source,target,selectedIDs){
  if(!compatibleWorkPageTarget(source,target))throw Error('只能移动到纸张尺寸及单双页规格相同的手帐');
  const ids=workPageIDs(source),picked=new Set(selectedIDs||[]),moving=ids.filter(id=>picked.has(id));
  if(!moving.length)throw Error('请先选择要移动的页面');
  if(moving.length===ids.length)throw Error('原手帐至少保留一页');
  if(workPageIDs(target).length+moving.length>100)throw Error('目标手帐最多 100 页');
  const existing=new Set(target.drafts.map(page=>page.id));
  if(moving.some(id=>existing.has(id)))throw Error('目标手帐已有同名页面');
  const pages=moving.map(id=>source.drafts.find(page=>page.id===id));
  source.pageDraftIDs=ids.filter(id=>!picked.has(id));
  source.drafts=source.drafts.filter(page=>!picked.has(page.id));
  if(picked.has(source.activeDraftID))source.activeDraftID=source.pageDraftIDs[0];
  source.activeLeafSide='page';
  target.pageDraftIDs=[...workPageIDs(target),...moving];target.drafts.push(...pages);
  for(const id of moving){
    if(source.draftHistorySnapshots?.[id]){
      (target.draftHistorySnapshots||={})[id]=source.draftHistorySnapshots[id];
      delete source.draftHistorySnapshots[id];
    }
  }
  return moving;
}
export function removeWorkPage(work,id){
  const ids=workPageIDs(work),at=ids.indexOf(id);
  if(at<0)throw Error('页面不存在');
  if(ids.length===1)throw Error('手帐至少保留一页');
  ids.splice(at,1);work.pageDraftIDs=ids;
  work.drafts=work.drafts.filter(page=>page.id!==id);
  if(work.draftHistorySnapshots)delete work.draftHistorySnapshots[id];
  if(work.activeDraftID===id)work.activeDraftID=ids[Math.min(at,ids.length-1)];
  work.activeLeafSide='page';
  return work.activeDraftID;
}
export function removeWorkLeaves(work,selectedIDs){
  const ids=workPageIDs(work),picked=new Set(selectedIDs||[]),removing=ids.filter(id=>picked.has(id));
  if(!removing.length)throw Error('请先选择页面');
  if(removing.length>=ids.length)throw Error('手帐至少保留一页');
  for(const id of removing)removeWorkPage(work,id);
  return removing;
}
