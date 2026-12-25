import {creationMaterial} from './creation-material.js';
import {attachSceneV2,sceneLayerEntries} from './scene-v2.js';
import {worldBox} from './scene-spatial.js';
import {inventoryCountIndex,stockCount} from './material-inventory.js';
import {preparedMatchingVector} from './matching-vector-ranker.js';
import {roleMass} from './matching-evidence.js';
import {scoreRecommendationCandidates} from './matching-materials.js';
import {passportLayouts} from './passport-layouts.js';

export const personalPrefix='page-arrangement-v1:';
const area=b=>b.w*b.h;
const clamp=(n,l,h)=>Math.min(h,Math.max(l,n));
const ratio=(a,b)=>Math.min(a,b)/Math.max(a,b);
const weight={m:1.6,b:1,s:1,w:.8,t:.72,a:.58};
const roleKind={m:['photo','sticker','card'],b:['paper','note','card'],s:['card','note','photo','ticket','paper'],
 w:['seal','text','ticket','postal'],t:['tape'],a:['sticker','seal','ornament','postal']};
const roleIndex={m:0,s:1,b:2,w:3,t:5,a:6};

export function saveArrangement(page,assets,title){
 const slots=[],writing=[],byID=new Map(assets.map(a=>[a.id,a]));
 const {width:W,height:H}=page.canvas;
 for(const {kind,value:n} of sceneLayerEntries(page)){
  if(n.isParked||n.hidden||n.cutHiddenByMask)continue;
  const {cx,cy,w,h,rotation}=worldBox(page,n.id);
  if(!(w>0&&h>0&&cx>=0&&cy>=0&&cx<=W&&cy<=H))continue;
  const rect=[cx/W,cy/H,w/W,h/H,rotation];
  if(kind==='text'||kind==='ink'){writing.push(rect);continue;}
  if(kind!=='material'&&kind!=='shape')continue;
  const asset=byID.get(n.assetID);
  const role=n.tapeStrip?'t':asset?.kind==='paper'?'b':asset?.kind==='seal'?'w':
    asset?.role==='focal'||w*h>W*H*.08?'m':w*h<W*H*.025?'a':'s';
  slots.push([...rect,role,asset?.shape==='die-cut'?'custom':'rect',asset?.kind||'']);
 }
 if(!slots.length)throw Error('请先在纸面上放入素材或图形');
 if(!slots.some(s=>s[5]==='m'))slots.reduce((a,b)=>a[2]*a[3]>b[2]*b[3]?a:b)[5]='m';
 return {id:personalPrefix+crypto.randomUUID(),title:title.trim().slice(0,36)||'我的排版',
  personal:true,vertical:W<H,slots,writing,createdAt:Date.now()};
}

function geometry(x,y,w,h,angle,extra={}){
 const a=angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
 return {...extra,x,y,w,h,angle,c,s,rx:(Math.abs(c)*w+Math.abs(s)*h)/2,ry:(Math.abs(s)*w+Math.abs(c)*h)/2};
}
export function projectArrangement(template,page){
 const {width:W,height:H}=page.canvas;
 // Turn a top-bound spread to follow the spine of a left-bound notebook.
 const turn=template.vertical&&page.pageMode==='spread'&&!template.personal;
 function box([x,y,w,h,angle,role,shape,kind],i){
  if(turn)[x,y,w,h,angle]=[y,1-x,h,w,angle];
  return geometry(x*W,y*H,w*W,h*H,angle,{role,shape,kind,i});
 }
 return {slots:template.slots.map(box),writing:template.writing.map(box)};
}
function itemBox(page,n,alpha){
 const {cx,cy,w,h,rotation}=worldBox(page,n.id);
 return geometry(cx,cy,w,h,rotation,{alpha,flip:n.isFlippedHorizontally});
}
// Sample the smaller visible footprint in its own rotated frame. This also
// catches a tiny sticker disappearing underneath a much larger photograph.
function overlap(a,b){
 if(Math.abs(a.x-b.x)>=a.rx+b.rx||Math.abs(a.y-b.y)>=a.ry+b.ry)return 0;
 if(area(a)>area(b))[a,b]=[b,a];
 let mass=0,covered=0;
 for(let j=0;j<8;j++)for(let i=0;i<8;i++){
  const u=((i+.5)/8-.5)*a.w,v=((j+.5)/8-.5)*a.h;
  const dx=a.x-b.x+a.c*u-a.s*v,dy=a.y-b.y+a.s*u+a.c*v;
  const x=Math.floor(8*(.5+(dx*b.c+dy*b.s)/b.w)),y=Math.floor(8*(.5+(dy*b.c-dx*b.s)/b.h));
  const m=a.alpha?.[8*j+(a.flip?7-i:i)]??1;
  mass+=m;
  if(x>=0&&x<8&&y>=0&&y<8)covered+=m*(b.alpha?.[8*y+(b.flip?7-x:x)]??1);
 }
 return covered/(mass||1);
}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function available(row,index){
 const a=row.asset;
 return !a.isProjectInternal&&!a.hidden&&a.usageStatus!=='used'&&a.physicalWidthMM>0&&a.physicalHeightMM>0&&
  (a.nonConsumable||a.isCreativePreset||stockCount(a,index)>0);
}
function candidate(page,asset,vector,match,node){
 const sample=node||creationMaterial(asset,page,0,0,0);
 return {asset,node,sample,vector,match,roles:roleMass(asset,vector),
   alpha:!sample.materialMask&&!sample.vectorMask&&!sample.cropRect&&!sample.tapeStrip?vector?.profile?.visual?.alphaOccupancy:null};
}
function affinity(slot,row){
 const {asset:a,roles}=row;
 let score=.62*(roleKind[slot.role].includes(a.kind)?1:.16)+.38*roles[roleIndex[slot.role]];
 if(slot.shape==='custom'&&(a.shape==='die-cut'||a.kind==='sticker'))score+=.18;
 if(slot.kind)score=score*.55+(slot.kind===a.kind ? .45 : 0);
 return Math.min(1,score);
}
function option(slot,row,W,H,seed){
 const {width:w,height:h}=row.sample;
 const angle=slot.angle+(row.sample.tapeStrip&&slot.h>slot.w?90:0);
 const targetW=angle===slot.angle?slot.w:slot.h,targetH=angle===slot.angle?slot.h:slot.w;
 const aspect=ratio(w/h,targetW/targetH);
 const fit=.70*Math.sqrt(ratio(w,targetW)*ratio(h,targetH))+.30*aspect;
 // Long horizontal bands can serve as the focal piece in the source.
 const band=Math.max(slot.w/slot.h,slot.h/slot.w)>3.3;
 const role=band&&row.sample.tapeStrip?1:affinity(slot,row);
 const b=geometry(slot.x,slot.y,w,h,angle,{alpha:row.alpha,flip:row.sample.isFlippedHorizontally});
 if(b.rx>W/2||b.ry>H/2)return null;
 const bonus=seed?((row.hash*seed)%101)/650-(row.avoid ? .13 : 0):0;
 return {row,slot,b,score:.35*row.match+.29*role+.36*fit+bonus,fit};
}
function position(opt,placed,writing,W,H,spread){
 const {slot,b}=opt;
 let best=null;
 const parent=placed.find(p=>p.slot&&p.slot.role==='m'&&distance(p.slot,slot)<Math.max(p.slot.w,p.slot.h)*.65);
 const ox=parent?clamp(parent.b.x-parent.slot.x,-W*.08,W*.08):0;
 const oy=parent?clamp(parent.b.y-parent.slot.y,-H*.08,H*.08):0;
 for(const [dx,dy] of [[0,0],[-.065,0],[.065,0],[0,-.065],[0,.065]]){
  const next={...b,x:clamp(slot.x+ox+dx*W,b.rx,W-b.rx),y:clamp(slot.y+oy+dy*H,b.ry,H-b.ry)};
  let cost=distance(next,slot)/Math.min(W,H)*.72;
  if(spread&&Math.abs(next.x-W/2)<next.rx){
   const print=slot.role==='w'||['text','seal'].includes(opt.row.asset.kind);
   cost+=print ? .38 : slot.role==='t'||slot.role==='b'?0:.06;
  }
  for(const line of writing){
   if(slot.role==='b'&&overlap(slot,line)>.45)continue;
   cost+=.34*Math.max(0,overlap(next,line)-.65*overlap(slot,line));
  }
  for(const p of placed){
   const intended=p.slot?overlap(slot,p.slot):0;
   const backing=[slot.role,p.slot?.role].includes('b');
   const allowed=backing&&intended>.1?1:Math.min(.53,intended+.08);
   const cover=overlap(next,p.b);
   cost+=1.15*Math.max(0,cover-allowed);
   if(p.fixed&&cover>.72&&!backing)cost+=.55;
  }
  if(!best||cost<best.cost)best={...opt,b:next,cost};
 }
 return best;
}
const byScore=(a,b)=>b.score-a.score;
const order=s=>s.role==='m'?0:s.role==='b'?1:s.role==='s'?2:3;

function solve(template,ctx){
 const {page,existing,pool,obstacles,seed,paired}=ctx;
 const {width:W,height:H}=page.canvas;
 const {slots,writing}=projectArrangement(template,page),remaining=new Set(slots);
 const placed=[...obstacles];
 let base=0;
 for(const row of existing){
  const fixed=row.fixed;
  let choice=null;
  for(const slot of remaining){
   const opt=option(slot,row,W,H,0);
   if(!opt&&!fixed)continue;
   const value=(opt?.score??0)+.18*weight[slot.role]-(fixed?distance(slot,row.box)/Math.min(W,H):0);
   if(!choice||choice.value<value)choice={slot,opt,value};
  }
  if(!choice||fixed&&distance(choice.slot,row.box)>.48*Math.min(W,H)){
   placed.push({b:row.box,fixed:true,row});continue;
  }
  const {slot,opt,value}=choice;
  remaining.delete(slot);
  const entry=fixed?{row,slot,b:row.box,fixed:true,cost:0}:position(opt,placed,writing,W,H,page.pageMode==='spread');
  if(!fixed&&entry.cost>.95){placed.push({row,b:row.box,fixed:true});continue;}
  placed.push(entry);
  base+=value-entry.cost;
 }
 let beam=[{placed,score:0,used:new Set()}];
 const open=[...remaining].sort((a,b)=>order(a)-order(b)||area(b)-area(a));
 for(const slot of open){
  const options=pool.map(row=>option(slot,row,W,H,seed)).filter(o=>o&&o.fit>.19&&
    (slot.role!=='w'||affinity(slot,o.row)>.35||o.row.asset.role==='information'))
   .sort(byScore).slice(0,8);
  const next=[];
  for(const partial of beam){
   next.push(partial);
   for(const option of options){
    const id=option.row.asset.id;
    if(partial.used.has(id))continue;
    const pick=position(option,partial.placed,writing,W,H,page.pageMode==='spread');
    // On an empty canvas the first proposed focal piece becomes the context
    // for the following slots, just as if it had been selected by hand.
    const first=!existing.length&&partial.placed.find(p=>p.row);
    const extra=first?.row?paired(first.row,option.row):0;
    const gain=(pick.score+extra-pick.cost-(slot.role==='m' ? .29 : .45))*weight[slot.role];
    if(gain<=0)continue;
    next.push({placed:[...partial.placed,pick],score:partial.score+gain,used:new Set([...partial.used,id])});
   }
  }
  beam=next.sort(byScore).slice(0,5);
 }
 const winner=beam[0];
 const score=base/Math.max(1,existing.length)+winner.score/slots.reduce((sum,s)=>sum+weight[s.role],0)
  +(!template.personal&&template.vertical===(page.pageMode==='single') ? .1 : 0);
 return {template,score,added:winner.used.size,entries:winner.placed.filter(p=>p.row),missing:slots.length-winner.placed.filter(p=>p.slot).length};
}

export function checkPairingStock(assets,records,ids){
 const index=inventoryCountIndex(records),byID=new Map(assets.map(a=>[a.id,a]));
 for(const id of ids){
  const asset=byID.get(id);
  if(!asset||!available({asset},index))throw Error('素材余量已变化，请重新试排');
 }
}

export function buildPairing({page,assets,vectors=[],records=[],coreIDs=[],excluded=[],pins=[],mode='arrange',seed=0,avoid=[],styles=[],purposes=[],intent=''}){
 const byID=new Map(assets.map(a=>[a.id,a])),byVector=new Map(vectors.map(v=>[v.assetId,v]));
 const existing=[],obstacles=[],basket=new Set(),locked=new Set(pins),replaced=new Set();
 const snapshot=attachSceneV2(structuredClone(page));
 const linked=new Set(),all=sceneLayerEntries(snapshot,{hidden:true});
 for(const {value:n} of all){
  for(const link of [n.layoutConstraint?.place,n.layoutConstraint?.size]){
   if(link?.reference?.startsWith('node:'))linked.add(link.reference.slice(5));
  }
 }
 for(const {value:n,kind,parents} of all){
  if(kind==='material')basket.add(n.assetID);
  if(n.hidden||n.isParked||n.cutHiddenByMask||parents.some(p=>p.hidden))continue;
  const a=byID.get(n.assetID);
  const fixed=parents.length||n.locked||n.isLocked||n.splitParentId||n.cropRect||n.materialMask||n.vectorMask||
    n.layoutConstraint||linked.has(n.id)||locked.has(n.id)||mode==='fill';
  if(kind!=='material'||!a){obstacles.push({b:itemBox(snapshot,n),fixed:true});continue;}
  if(!fixed&&mode==='replace'){replaced.add(n.id);continue;}
  const vector=preparedMatchingVector(byVector.get(a.id));
  const row=candidate(snapshot,a,vector,.85,n);
  row.fixed=!!fixed;row.box=itemBox(snapshot,n,row.alpha);
  existing.push(row);

 }
 existing.sort((a,b)=>Number(coreIDs.includes(b.asset.id))-Number(coreIDs.includes(a.asset.id))||area(b.box)-area(a.box));
 const counts=inventoryCountIndex(records),pageSize={width:page.canvas.width*page.physicalPageHeightMM/page.canvas.height,height:page.physicalPageHeightMM};
 const selected=[...new Set(existing.map(row=>row.asset.id))];
 const rows=scoreRecommendationCandidates({assets,vectors,basket:selected,coreIDs,styles,purposes,intent,pageSize,excluded:[...excluded,...basket]})
  .filter(row=>available(row,counts)).sort(byScore);
 // Bound work independently of the full library and preserve size diversity.
 const pool=[],buckets=new Map();
 for(const r of rows){
  const a=r.asset,key=a.kind+':'+Math.round(Math.log2(a.physicalWidthMM))+':'+Math.round(Math.log2(a.physicalHeightMM));
  if((buckets.get(key)||0)>=5)continue;
  let row;
  try{row=candidate(snapshot,a,r.vector,r.score/20);}catch{continue;}
  row.avoid=avoid.includes(a.id);
  row.hash=[...a.id].reduce((h,c)=>(h*31+c.charCodeAt(0))%1009,17);
  pool.push(row);buckets.set(key,(buckets.get(key)||0)+1);
  if(pool.length===160)break;
 }
 const pairCache=new Map();
 const poolAssets=pool.map(r=>r.asset),poolVectors=pool.map(r=>r.vector).filter(Boolean);
 function paired(first,other){
  if(!pairCache.has(first)){
   const result=scoreRecommendationCandidates({assets:poolAssets,basket:[first.asset.id],coreIDs:[first.asset.id],
    styles,purposes,intent,pageSize,vectors:poolVectors});
   pairCache.set(first,new Map(result.map(r=>[r.asset.id,r.score/20])));
  }
  return .35*((pairCache.get(first).get(other.asset.id)??other.match)-other.match);
 }
 const context={page:snapshot,pool,existing,obstacles,seed,paired};
 return {
  choices(templates=passportLayouts){return templates.map(t=>solve(t,context)).sort(byScore);},
  realize(plan){
   const next=attachSceneV2(structuredClone(snapshot));
   if(mode==='replace'&&!plan.added)throw Error('没有合适的新素材，原画布已保留');
   next.layers=next.layers.filter(n=>!replaced.has(n.id));
   const before=[],after=[],newIDs=[];
   for(const {row,b,slot,fixed} of [...plan.entries].sort((a,b)=>(a.slot?.i??0)-(b.slot?.i??0))){
    if(fixed)continue;
    const n=row.node?next.layers.find(n=>n.id===row.node.id):structuredClone(row.sample);
    Object.assign(n,{x:b.x,y:b.y,rotation:b.angle});
    if(!row.node){
     newIDs.push(n.assetID);
     Object.assign(n.generationBaseline,{x:n.x,y:n.y,rotation:n.rotation});
     (slot.role==='b'?before:after).push(n);
    }
   }
   const levels=next.layers.map(n=>n.zIndex||0);
   before.forEach((n,i)=>n.zIndex=Math.min(0,...levels)-before.length+i);
   after.forEach((n,i)=>n.zIndex=Math.max(0,...levels)+i+1);
   for(const n of [...before,...after])n.generationBaseline.zIndex=n.zIndex;
   next.layers=[...before,...next.layers,...after];
   return {page:next,newIDs,removed:replaced.size};
  }
 };
}
