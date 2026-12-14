import {materialRoles,contentCategories,layoutFits} from './material-taxonomy.js';
import {cosineVector} from './matching-vector-ranker.js';

const axes={role:materialRoles,content:contentCategories,layout:layoutFits};
const keys={role:'role',content:'contentCategories',layout:'layoutFits'};
const mixes={role:.75,content:.5,layout:.5};

function labels(asset,group){
 const key=keys[group];
 if(group==='role'&&!['ai','user','migration'].includes(asset.categoryEvidence?.role?.source))return [];
 const tags=group==='role'?[asset.role]:asset[key]||[];
 return axes[group].map(([id],i)=>tags.includes(id)?i:-1).filter(i=>i>=0);
}

// Separate owner-scoped, same-model kNN supplement. Neither the current
// asset nor an identical image can be its own evidence.
export function neighborEvidence(vectors,assets,requests){
 const items=new Map(assets.map(a=>[a.id,a]));
 const refs=vectors.filter(v=>items.has(v.assetId)&&v.imageHash).map(row=>{
  const asset=items.get(row.assetId);
  return {row,labels:Object.fromEntries(Object.keys(axes).map(k=>[k,labels(asset,k)]))};
 });
 const wanted=new Set(requests);
 return refs.filter(({row})=>wanted.has(row.assetId)).map(({row})=>{
  const peers=refs.filter(({row:r})=>r.assetId!==row.assetId&&r.imageHash!==row.imageHash&&
   r.modelKey===row.modelKey&&r.account===row.account)
   .map(ref=>({ref,score:cosineVector(row.embedding,ref.row.embedding)}))
   .filter(x=>Number.isFinite(x.score)&&x.score>0)
   .sort((x,y)=>y.score-x.score||x.ref.row.assetId.localeCompare(y.ref.row.assetId));
  const groups={};
  for(const group of Object.keys(axes)){
   const closest=peers.filter(p=>p.ref.labels[group].length).slice(0,8);
   if(closest.length<4)continue;
   const mass=axes[group].map(()=>0);
   let total=0;
   for(const {ref,score} of closest){
    const w=Math.exp((score-closest[0].score)/.045),tags=ref.labels[group];
    total+=w;
    for(const i of tags)mass[i]+=w/tags.length;
   }
   groups[group]={mass:mass.map(x=>x/total),strength:mixes[group]*Math.min(1,Math.max(0,(closest[0].score-.4)/.2))};
  }
  return [row.assetId,groups];
 });
}
export function withNeighbors(row,peers){
 if(!row.profile||!peers)return row;
 const groups={...row.profile.groups};
 for(const [group,{mass,strength}] of Object.entries(peers)){
  groups[group]=groups[group].map((x,i)=>x*(1-strength)+mass[i]*strength);
 }
 return {...row,profile:{...row.profile,groups,modelGroups:row.profile.groups}};
}
