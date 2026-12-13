// Folders are independent account metadata, like books. A missing parent
// means the library root. Existing series need no conversion.
export const folderRecords=rows=>(rows||[]).filter(r=>r.kind==='libraryFolder'&&r.id?.startsWith('library-folder:'));
export const isFolder=item=>item?.kind==='libraryFolder';
export const isGroupTrash=r=>r.kind==='folder'||r.kind==='series';
const eligible=a=>!a.hidden&&!a.isProjectInternal&&!a.isCreativePreset;
export function libraryIndex({folders=[],series=[],assets=[]}){
  const groups=new Map([...folders,...series].map(x=>[x.id,x]));
  const materials=new Map(assets.filter(eligible).map(a=>[a.id,a]));
  const parent=new Map(),children=new Map(),members=new Map();
  function append(map,key,item){
    if(!map.has(key))map.set(key,[]);
    map.get(key).push(item);
  }
  for(const g of groups.values()){
    parent.set(g.id,isFolder(groups.get(g.folderID))?g.folderID:null);
  }
  // Even concurrent moves from two offline devices must leave a navigable tree.
  const done=new Set();
  for(const g of folders){
    const seen=new Set();
    for(let id=g.id;id&&!done.has(id);id=parent.get(id)){
      if(seen.has(id)){parent.set(id,null);break;}
      seen.add(id);
    }
    for(const id of seen)done.add(id);
  }
  for(const g of groups.values())append(children,parent.get(g.id),g);
  for(const a of materials.values()){
    const s=groups.get(a.seriesID);
    const id=s&&!isFolder(s)?s.id:null;
    parent.set(a.id,id);append(members,id,a);
  }
  const path=id=>{
    const ids=[];
    for(let p=id;p&&groups.has(p);p=parent.get(p))ids.unshift(p);
    return ids;
  };
  return {groups,materials,parent,children,members,path,assets};
}

// This id exists only in the catalog projection. Never store it in asset.seriesID.
export const OUTSIDE='library:unassigned';
export const OUTSIDE_TITLE='未归入系列素材';
export const OUTSIDE_META='library-unassigned-settings';
export function outsideSeries(settings){
  return {id:OUTSIDE,title:OUTSIDE_TITLE,folderID:null,virtual:true,
    styleTags:settings?.styleTags,semanticTags:settings?.semanticTags,
    introduction:settings?.introduction||'',coverLayout:settings?.coverLayout??null,
    coverAssetIDs:settings?.coverAssetIDs??null};
}
export function catalogIndex(state,location){
  const index=libraryIndex(state),loose=index.members.get(null)||[];
  const series=outsideSeries(state.outsideSettings);
  index.groups.set(OUTSIDE,series);
  index.parent.set(OUTSIDE,null);
  if(loose.length||location===OUTSIDE)
    index.children.set(null,[...index.children.get(null)||[],series]);
  for(const asset of loose)index.parent.set(asset.id,OUTSIDE);
  // Normalize dangling references in the view only, keeping source records untouched.
  index.members.set(OUTSIDE,loose.map(a=>a.seriesID?{...a,seriesID:null}:a));
  index.members.delete(null);
  return index;
}
export const storedSeriesID=id=>id===OUTSIDE?null:id;
export function scopedAssets(index,id){
  return [...index.materials.values()].filter(a=>!id||index.path(index.parent.get(a.id)).includes(id))
    .map(a=>a.seriesID&&index.parent.get(a.id)===OUTSIDE?{...a,seriesID:null}:a);
}

export function resolveLibrarySelection(index,selected){
  const {groups,materials,parent,path}=index;
  const objects=[],single=[];
  for(const id of selected){
    if(groups.has(id))objects.push(groups.get(id));
    else if(materials.has(id))single.push(id);
  }
  const roots=objects.filter(g=>!path(parent.get(g.id)).some(id=>selected.has(id)));
  const included=new Set(single);
  const pending=roots.slice();
  while(pending.length){
    const g=pending.pop();
    for(const child of index.children.get(g.id)||[])pending.push(child);
    for(const a of index.members.get(g.id)||[])included.add(a.id);
  }
  return {objects,roots,single,included,mixed:!!(objects.length&&single.length)};
}

function validateName(index,item,ignore=new Set()){
  if(!item.title.trim())throw Error('请填写文件夹名称');
  if((index.children.get(item.folderID)||[]).some(x=>isFolder(x)&&x.id!==item.id&&!ignore.has(x.id)&&x.title===item.title))
    throw Error('该位置已存在同名文件夹');
}
export function folderCountLabel(folders,series){
  return [folders&&folders+' 个文件夹',(series||!folders)&&series+' 个系列'].filter(Boolean).join('，');
}
export const folderLayouts=[['auto','系列拼图（最多四个）'],['single','单个系列'],['plain','素色']];
export const folderLayout=value=>folderLayouts.some(([key])=>key===value)?value:'auto';

// Prefer direct children, then draw from deeper levels, once per series.
export function folderSamples({members,groups,parent,path}){
  const folders=new Map();
  for(const [id,assets] of members){
    if(!id||!parent.get(id))continue;
    const ancestors=path(parent.get(id)).reverse();
    ancestors.forEach((key,depth)=>{
      const rows=folders.get(key)||[];
      rows.push({series:groups.get(id),assets,depth});
      rows.sort((a,b)=>a.depth-b.depth);
      folders.set(key,rows.slice(0,4));
    });
  }
  return folders;
}

export function editFolder(index,{id,title,introduction='',folderID=null,coverLayout}){
  const existing=index.groups.get(id);
  if(id&&!isFolder(existing))throw Error('该文件夹已移除');
  if(folderID&&!isFolder(index.groups.get(folderID)))throw Error('上级文件夹已移除');
  const now=new Date().toISOString();
  const item={id:'library-folder:'+crypto.randomUUID(),kind:'libraryFolder',createdAt:now,folderID,
    ...existing,title:title.trim(),introduction:introduction.trim(),
    coverLayout:folderLayout(coverLayout??existing?.coverLayout),updatedAt:now};
  validateName(index,item);
  return item;
}
export function moveGroups(index,roots,destination){
  if(roots.some(g=>g.id===OUTSIDE))throw Error(`“${OUTSIDE_TITLE}”是固定分组，不能移动`);
  if(destination&&!isFolder(index.groups.get(destination)))throw Error('请选择目标文件夹');
  const ancestors=new Set(index.path(destination)),names=new Set();
  const changes=[];
  for(const g of roots){
    if(ancestors.has(g.id))throw Error('不能移入自身或下级文件夹');
    if(index.parent.get(g.id)===destination)continue;
    const item={...g,folderID:destination,updatedAt:new Date().toISOString()};
    if(isFolder(item)){
      validateName(index,item);
      if(names.has(item.title))throw Error('所选文件夹存在重名');
      names.add(item.title);
    }
    changes.push(item);
  }
  if(!changes.length)throw Error('已经在该位置');
  return changes;
}
export function removalPlan(index,objects){
  if(objects.some(g=>g.id===OUTSIDE))throw Error(`“${OUTSIDE_TITLE}”是固定分组，不能删除`);
  const ids=new Set(objects.map(g=>g.id)),groups=[],assets=[],trash=[];
  const date=new Date().toISOString();
  // A removed material can still be referenced by a project. Detach its
  // hidden copy too so that a backup never points to a missing series.
  const destinations=new Map();
  const detached=new Map();
  for(const a of index.assets)if(ids.has(a.seriesID)){
    if(!detached.has(a.seriesID))detached.set(a.seriesID,[]);
    detached.get(a.seriesID).push(a);
  }
  for(const g of objects){
    const lineage=index.path(index.parent.get(g.id));
    const to=lineage.filter(id=>!ids.has(id)).at(-1)||null;
    const childIDs=(index.children.get(g.id)||[]).filter(x=>ids.has(x.id)).map(x=>x.id),assetIDs=[];
    for(const x of index.children.get(g.id)||[]){
      if(ids.has(x.id))continue;
      const item={...x,folderID:to,updatedAt:date};
      if(isFolder(item)){
        validateName(index,item,ids);
        if(!destinations.has(to))destinations.set(to,new Set());
        if(destinations.get(to).has(x.title))throw Error('上移后文件夹重名，请先重命名');
        destinations.get(to).add(x.title);
      }
      groups.push(item);childIDs.push(x.id);
    }
    for(const a of detached.get(g.id)||[]){
      assets.push({...a,seriesID:null,updatedAt:date});assetIDs.push(a.id);
    }
    trash.push({id:crypto.randomUUID(),kind:isFolder(g)?'folder':'series',item:g,date,to,lineage,childIDs,assetIDs});
  }
  return {groups,assets,trash,remove:objects};
}

export function restoredGroups(state,entries){
  const idx=libraryIndex(state),restored=new Map(),assets=[];
  const entriesByID=new Map(entries.map(e=>[e.item.id,e]));
  const existingAssets=new Map((state.assets||[]).map(a=>[a.id,a]));

  for(const entry of entries.slice().sort((a,b)=>a.lineage.length-b.lineage.length)){
    const {item,lineage}=entry;
    if(idx.groups.has(item.id))throw Error('该项目已经恢复');
    const folderID=lineage.slice().reverse().find(id=>isFolder(restored.get(id)||idx.groups.get(id)))||null;
    restored.set(item.id,{...item,folderID});
  }
  for(const {item,childIDs,assetIDs,to} of entries){
    for(const id of childIDs){
      const g=idx.groups.get(id);
      if(g&&idx.parent.get(id)===to&&!entriesByID.has(id))restored.set(id,{...g,folderID:item.id});
    }
    for(const id of assetIDs){
      const a=existingAssets.get(id);
      if(a&&!a.seriesID)assets.push({...a,seriesID:item.id,updatedAt:new Date().toISOString()});
    }
  }
  const merged=new Map([...idx.groups,...restored]);
  const check=libraryIndex({folders:[...merged.values()].filter(isFolder),series:[]});
  for(const g of restored.values())if(isFolder(g)){
    if(check.parent.get(g.id)!==g.folderID)throw Error('恢复后会形成循环，请先移动相关文件夹');
    validateName(check,g);
  }
  return {groups:[...restored.values()],assets};
}

const storeOf=x=>isFolder(x)?'meta':'series';
export function writeHierarchy(tx,{groups=[],assets=[],trash=[],remove=[]},recover=false){
  for(const g of groups){
    if(recover&&!isFolder(g))tx.objectStore('meta').delete('tombstone:series:'+g.id);
    tx.objectStore(storeOf(g)).put(g);
  }
  for(const a of assets)tx.objectStore('assets').put(a);
  for(const t of trash)tx.objectStore('trash').put(t);
  for(const x of remove)tx.objectStore(storeOf(x)).delete(x.id);
}
export function publishHierarchy(state,{groups=[],assets=[],trash=[],remove=[]}){
  const removed=new Set(remove.map(x=>x.id));
  for(const [key,rows] of [['folders',groups.filter(isFolder)],['series',groups.filter(x=>!isFolder(x))],['assets',assets]]){
    if(!rows.length&&(!remove.length||key==='assets'))continue;
    const updated=new Map((state[key]||[]).map(x=>[x.id,x]));
    for(const x of rows)updated.set(x.id,x);
    for(const id of removed)updated.delete(id);
    state[key]=[...updated.values()];
  }
  if(trash.length)state.trash.push(...trash);
}
export async function saveHierarchy(db,state,changes){
  const names=new Set();
  for(const g of [...changes.groups||[],...changes.remove||[]])names.add(storeOf(g));
  if(changes.assets?.length)names.add('assets');
  if(changes.trash?.length)names.add('trash');
  await db.transaction([...names],tx=>writeHierarchy(tx,changes));
  publishHierarchy(state,changes);
}
