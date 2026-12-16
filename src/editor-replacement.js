// Replacement preserves the selected layer's center, angle, flip and stacking
// order. Only the incoming material returns to its natural physical size.
import {roleMass} from './matching-evidence.js';
import {cosineVector,preparedMatchingVector} from './matching-vector-ranker.js';
import {inverseMatrix,multiplyMatrix,rigidMatrix,transformPoint} from './scene-spatial.js';

const ratio=(a,b)=>Math.min(a,b)/Math.max(a,b);
const clamp=x=>Math.max(0,Math.min(1,x));
function overlap(left=[],right=[]){
  if(!left.length||!right.length)return null;
  const a=new Set(left),b=new Set(right);
  return [...a].filter(x=>b.has(x)).length/Math.sqrt(a.size*b.size);
}
function similarity(a,b,left,right){
  const categories=overlap(a.contentCategories,b.contentCategories);
  const x=left?.profile?.groups.content,y=right?.profile?.groups.content;
  const predicted=x&&y?cosineVector(x,y):null;
  const manual=[a,b].some(asset=>asset.categoryEvidence?.contentCategories?.source==='user');
  const content=categories==null?predicted??.5:
    manual||predicted==null?categories:.7*categories+.3*predicted;
  const tags=overlap(a.contentTags,b.contentTags);
  const semantic=left&&right?clamp(cosineVector(left.embedding,right.embedding)):
    tags??overlap(a.tags,b.tags)??.5;
  const role=cosineVector(roleMass(a,left?.profile?left:null),roleMass(b,right?.profile?right:null));
  return .45*content+.35*semantic+.2*role;
}

const grid=row=>row?.profile?.visual?.alphaOccupancy;
const pose=item=>rigidMatrix(item.x,item.y,item.rotation);
function alphaAt(point,width,height,alpha){
  const x=Math.floor(8*(point.x/width+.5)),y=Math.floor(8*(point.y/height+.5));
  return x<0||y<0||x>=8||y>=8?0:alpha?.[8*y+x]??1;
}

// Sample each lower layer in the selected layer's coordinate frame once.
// Measure only newly covered area, relative to the affected material, so a
// small detail cannot disappear unnoticed under a much larger replacement.
function coverageRisk(layers,index,byID,oldGrid){
  const target=layers[index],inverse=inverseMatrix(pose(target));
  const lower=[];
  for(const item of layers.slice(0,index)){
    if(!(item.width>0&&item.height>0))continue;
    const transform=multiplyMatrix(inverse,pose(item));
    const alpha=item.cropRect||item.materialMask||item.vectorMask?null:grid(byID.get(item.assetID));
    let mass=0;
    const samples=[];
    for(let i=0;i<64;i++){
      const weight=alpha?.[i]??1;
      if(!weight)continue;
      mass+=weight;
      const x=((i%8+.5)/8-.5)*item.width*(item.isFlippedHorizontally?-1:1);
      const point=transformPoint(transform,x,((Math.floor(i/8)+.5)/8-.5)*item.height);
      if(target.isFlippedHorizontally)point.x=-point.x;
      const old=alphaAt(point,target.width,target.height,oldGrid);
      if(old<1)samples.push({point,old,weight});
    }
    if(samples.length)lower.push({mass,samples});
  }
  return (w,h,alpha)=>{
    let worst=0;
    for(const {mass,samples} of lower){
      let extra=0;
      for(const {point,old,weight} of samples)
        extra+=weight*Math.max(0,alphaAt(point,w,h,alpha)-old);
      worst=Math.max(worst,extra/mass);
    }
    return worst*(target.opacity??1);
  };
}

export function scoreReplacements(rows,{layers,scale},original,targetID,vectors,hasSurvivors){
  const index=layers.findIndex(item=>item.assetID===original.id&&(!targetID||item.id===targetID));
  if(index<0)return [];
  const target=layers[index],byID=new Map(vectors.map(v=>[v.assetId,v]));
  const source=preparedMatchingVector(byID.get(original.id)),oldGrid=grid(source);
  const measured=scale>0&&Number.isFinite(scale)&&target.width>0&&target.height>0;
  const risk=measured?coverageRisk(layers,index,byID,oldGrid):null;
  return rows.map(row=>{
    const {asset,vector}=row;
    const w=asset.physicalWidthMM*scale,h=asset.physicalHeightMM*scale;
    const alpha=grid(vector);
    const size=Math.sqrt(ratio(w,target.width)*ratio(h,target.height));
    const aspect=ratio(w/h,target.width/target.height);
    const shape=alpha&&oldGrid?1-alpha.reduce((s,x,i)=>s+Math.abs(x-oldGrid[i]),0)/64:null;
    const geometry=.65*size+.35*aspect;
    const fit=measured?(shape==null?geometry:.8*geometry+.2*shape)*(1-risk(w,h,alpha)):.5;
    const similar=similarity(original,asset,source,vector);
    // The shared ranker uses 0–20 overall and 0–10 per direction. Preserve
    // its preset penalty exactly once and keep the original in every mode.
    const blend=match=>.5*(hasSurvivors?match:.5)+.3*similar+.2*fit;
    const match=(row.score-row.penalty)/20;
    return {...row,score:20*blend(match)+row.penalty,replacement:{similar,fit},
      directionScores:Object.fromEntries(Object.entries(row.directionScores)
        .map(([key,value])=>[key,10*blend(value/10)]))};
  });
}
