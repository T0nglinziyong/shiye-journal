import {draft,uid} from './domain.js';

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
  const ids=workPageIDs(work),first=workPages(work)[0],
    source=work.drafts.find(page=>page.id===afterID)||first;
  if(!source)throw Error('当前作品没有可编辑页面');
  if(ids.length>=100)throw Error('单个作品最多 100 页');
  const page=duplicate?structuredClone(source):draft({mode:first.pageMode,ratio:first.pageRatio,style:source.style});
  page.id=uid();page.createdAt=new Date().toISOString();
  if(duplicate){
    const renew=nodes=>{for(const node of nodes||[]){node.id=uid();renew(node.children);}};
    renew(page.layers);page.makingSteps=[];
  }else{
    page.paperColor=source.paperColor;page.paperPattern=source.paperPattern;
    page.paperBackground=structuredClone(source.paperBackground||null);
  }
  const at=Math.max(0,ids.indexOf(afterID)+1);
  ids.splice(at,0,page.id);
  work.drafts.push(page);work.pageDraftIDs=ids;work.activeDraftID=page.id;
  (work.draftHistorySnapshots||={})[page.id]=structuredClone(page);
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

export function compatibleWorkPageTarget(source,target){
  if(!source||!target||source.id===target.id||target.isSnapshot)return false;
  const first=workPages(source)[0],other=workPages(target)[0];
  if(!first||!other)return false;
  const same=(a,b)=>Math.abs(a-b)<0.001;
  return first.pageMode===other.pageMode&&
    same(first.canvas?.width,other.canvas?.width)&&
    same(first.canvas?.height,other.canvas?.height)&&
    same(first.physicalPageHeightMM,other.physicalPageHeightMM);
}

export function moveWorkPagesToWork(source,target,selectedIDs){
  if(!compatibleWorkPageTarget(source,target))throw Error('只能移动到纸张尺寸和单双页模式相同的作品');
  const ids=workPageIDs(source),picked=new Set(selectedIDs||[]);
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
  const ids=workPageIDs(work),index=ids.indexOf(id);
  if(index<0)throw Error('页面不存在');
  if(ids.length===1)throw Error('作品至少保留一页');
  ids.splice(index,1);work.pageDraftIDs=ids;
  work.drafts=work.drafts.filter(page=>page.id!==id);
  if(work.draftHistorySnapshots)delete work.draftHistorySnapshots[id];
  if(work.activeDraftID===id)work.activeDraftID=ids[Math.min(index,ids.length-1)];
  return work.activeDraftID;
}
