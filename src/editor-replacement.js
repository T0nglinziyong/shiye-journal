// Replacement preserves the selected layer's center, angle, flip and stacking
// order. Only the incoming material returns to its natural physical size.
import {placementScore,placementFit} from './placement-score.js';
import {decorativeRole,placementShape} from './placement-shapes.js';
import {recommendationWeights} from './matching-materials.js';
import {roleMass} from './matching-evidence.js';
import {cosineVector,preparedMatchingVector} from './matching-vector-ranker.js';
import {inverseMatrix,multiplyMatrix,rigidMatrix,transformPoint} from './scene-spatial.js';


const clamp=x=>Math.max(0,Math.min(1,x));
function overlap(left=[],right=[]){
  if(!left.length||!right.length)return null;
  const a=new Set(left),b=new Set(right);
  return [...a].filter(x=>b.has(x)).length/Math.sqrt(a.size*b.size);
}
function similarity(a,b,left,right){
  const categories=overlap(a.contentCategories,b.contentCategories);
  const x=left?.profile?.groups?.content,y=right?.profile?.groups?.content;
  const predicted=x&&y?cosineVector(x,y):null;
  const manual=[a,b].some(asset=>asset.categoryEvidence?.contentCategories?.source==='user');
  const content=categories==null?predicted??.5:
    manual||predicted==null?categories:.7*categories+.3*predicted;
  const tags=overlap(a.contentTags,b.contentTags);
  const semantic=left&&right?clamp(cosineVector(left.embedding,right.embedding)):
    tags??overlap(a.tags,b.tags)??.5;
  const role=cosineVector(roleMass(a,left?.profile?left:null),roleMass(b,right?.profile?right:null));
  // Shared incidental tags (e.g. "objects") are weak evidence for a
  // portrait. Prefer the first subject. With no label, use raw visual
  // predictions, which do not include the library's category overrides.
  const mainA=a.contentCategories?.[0],mainB=b.contentCategories?.[0];
  const rawA=left?.profile?.modelGroups?.content,rawB=right?.profile?.modelGroups?.content;
  const primary=mainA&&mainB?Number(mainA===mainB):
    rawA&&rawB?clamp(cosineVector(rawA,rawB)):content;
  const visual=left&&right?clamp((semantic-.5)/.4):semantic;
  const context=.45*content+.35*semantic+.2*role;
  return .35*primary+.29*Number(a.kind===b.kind)+.2*visual+.16*context;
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
  const role=decorativeRole(original);
  if(role&&measured){
    const style=placementShape(role,original);
    const directions=Object.keys(recommendationWeights);
    const asset={id:'shape:'+style.kind,title:style.title,physicalWidthMM:target.width/scale,physicalHeightMM:target.height/scale};
    rows=[...rows,{asset,style,score:10,penalty:0,reasons:['可编辑图形'],
      directionReasons:Object.fromEntries(directions.map(k=>[k,['可编辑图形']])),
      directionScores:Object.fromEntries(directions.map(k=>[k,5]))}];
  }
  return rows.map(row=>{
    const {asset,vector}=row;
    const w=asset.physicalWidthMM*scale,h=asset.physicalHeightMM*scale;
    const alpha=row.style?.kind==='ellipse'?Array.from({length:64},(_,i)=>
      Number((i%8-3.5)**2+(Math.floor(i/8)-3.5)**2<=16)):grid(vector);
    const shape=alpha&&oldGrid?1-alpha.reduce((s,x,i)=>s+Math.abs(x-oldGrid[i]),0)/64:1;
    // The original frame stays fixed. Add a smooth area penalty outside
    // the 80–125% linear range so a semantic match cannot shrink to a speck.
    const relative=measured?(w/target.width)*(h/target.height):1;
    const areaFit=Math.min(1,relative/.64,1/(relative*.64));
    const fit=measured?placementFit(w/target.width,h/target.height,shape,risk(w,h,alpha))*areaFit:1;
    const similar=row.style ? .44:similarity(original,asset,source,vector);
    // The shared ranker uses 0–20 overall and 0–10 per direction. Preserve
    // its preset penalty exactly once and keep the original in every mode.
    // Unknown labels are not contrary evidence. Keep cross-category choices
    // available while preferring a documented subject in common.
    const disjoint=!row.style&&overlap(original.contentCategories,asset.contentCategories)===0;
    const blend=match=>placementScore(hasSurvivors?match:similar,similar,fit)*(disjoint ? .75:1);
    const match=(row.score-row.penalty)/20;
    return {...row,score:20*blend(match)+row.penalty,replacement:{similar,fit},
      directionScores:Object.fromEntries(Object.entries(row.directionScores)
        .map(([key,value])=>[key,10*blend(value/10)]))};
  });
}
