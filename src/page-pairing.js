import {placementFit,placementScore} from './placement-score.js';
import {placementShape,renderPlacementShape} from './placement-shapes.js';
import {letteringStrength,describeAsset,describeSlot,briefMatcher} from './placement-brief.js';
import {creationMaterial} from './creation-material.js';
import {attachSceneV2,sceneLayerEntries} from './scene-v2.js';
import {worldBox} from './scene-spatial.js';
import {inventoryCountIndex,stockCount} from './material-inventory.js';
import {primitive} from './domain.js';
import {createTapeStrip} from './tape-strip.js';
import {cosineVector,preparedMatchingVector} from './matching-vector-ranker.js';
import {pageColorScorer} from './inventory-colors.js';
import {roleMass} from './matching-evidence.js';
import {scoreRecommendationCandidates} from './matching-materials.js';
import {passportLayouts} from './passport-layouts.js';

export const personalPrefix='page-arrangement-v1:';
const area=b=>b.w*b.h;
const clamp=(n,l,h)=>Math.min(h,Math.max(l,n));
const ratio=(a,b)=>Math.min(a,b)/Math.max(a,b);
const weight={m:1.6,b:1,s:1,w:.8,t:.72,a:.58};
// Hard eligibility comes before scoring and also applies to pinned sources.
// Personal templates with an original material retain that exact kind.
const kinds={
 photo:['photo'],ticket:['ticket'],main:['photo','card'],
 cutout:['sticker','ephemera','graphic','ornament'],
 banner:['photo','card','paper','ephemera'],strip:['tape','paper','ephemera'],
 backing:['paper','note'],support:['card','note','ticket','postal','paper','ephemera'],
 lettering:['graphic','text','sticker','seal','ephemera','card','note'],
 accent:['sticker','seal','ornament','postal','graphic']
};
const profileByRole={m:'main',b:'backing',s:'support',w:'lettering',t:'strip',a:'accent'};
const roleIndex={m:0,s:1,b:2,w:3,t:5,a:6};

export function saveArrangement(page,assets,title){
 const slots=[],writing=[],byID=new Map(assets.map(a=>[a.id,a]));
 const {width:W,height:H}=page.canvas;
 for(const {kind,value:n} of sceneLayerEntries(page)){
  if(n.isParked||n.hidden||n.cutHiddenByMask)continue;
  const {cx,cy,w,h,rotation}=worldBox(page,n.id);
  if(!(w>0&&h>0&&cx>=0&&cy>=0&&cx<=W&&cy<=H))continue;
  const rect=[cx/W,cy/H,w/W,h/H,rotation];
  if(kind==='shape'&&n.kind==='linedNote'){
   writing.push([...rect,n.shapeOptions?.rows??6]);continue;
  }
  if(kind==='text'||kind==='ink'){writing.push(rect);continue;}
  if(kind!=='material'&&kind!=='shape')continue;
  const asset=byID.get(n.assetID);
  const role=n.templateRole||(n.tapeStrip?'t':asset?.kind==='paper'?'b':asset?.kind==='seal'?'w':
    asset?.role==='focal'||w*h>W*H*.08?'m':w*h<W*H*.025?'a':'s');
  slots.push([...rect,role,n.kind==='ellipse'?'ellipse':asset?.shape==='die-cut'?'custom':'rect',asset?.kind||'']);
 }
 if(!slots.length)throw Error('请先在纸面上放入素材或图形');
 if(!slots.some(s=>s[5]==='m'))slots.reduce((a,b)=>a[2]*a[3]>b[2]*b[3]?a:b)[5]='m';
 return {id:personalPrefix+crypto.randomUUID(),title:title.trim().slice(0,36)||'我的排版',
  personal:true,aspect:W/H,vertical:W<H,slots,writing,createdAt:Date.now()};
}

function geometry(x,y,w,h,angle,extra={}){
 const a=angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
 return {...extra,x,y,w,h,angle,c,s,rx:(Math.abs(c)*w+Math.abs(s)*h)/2,ry:(Math.abs(s)*w+Math.abs(c)*h)/2};
}
export function projectArrangement(template,page){
 const {width:W,height:H}=page.canvas;
 // Fit the *whole* composition with a single scale, including the writing
 // areas. Personal v1 templates did not record their source aspect ratio.
 const aspect=template.aspect||(template.vertical?125/176:176/125);
 const turn=!template.personal&&template.vertical!==(W<H);
 const target=turn?1/aspect:aspect;
 const width=Math.min(W,H*target),height=width/target;
 function box([x,y,w,h,angle,role,shape,kind],i,lines=false){
  if(turn){
   [x,y]=template.vertical?[y,1-x]:[1-y,x];
   [w,h]=[h,w];
  }
  w*=width;h*=height;
  // Keep the ruled area aligned with its original long edge.
  if(turn&&lines)[w,h,angle]=[h,w,angle+(template.vertical?-90:90)];
  return geometry(W/2+(x-.5)*width,H/2+(y-.5)*height,w,h,angle,
   lines?{rows:role||0,i}:{role,shape,kind,i,profile:template.profiles?.[i]||
    (role==='m'&&shape==='custom'?'cutout':profileByRole[role])});
 }
 return {slots:template.slots.map((s,i)=>box(s,i)),writing:template.writing.map((s,i)=>box(s,i,true)),width,height};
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
 const visual=vector?.profile?.visual;
 const bounds=asset.systemAttributes?.visualBoundsRatio;
 const raw=!sample.materialMask&&!sample.vectorMask&&!sample.cropRect&&!sample.tapeStrip&&!sample.imprintPlacement;
 const [l,t,r,b]=raw&&bounds?.length===4?bounds:[0,0,1,1];
 const fw=clamp(r-l,.05,1),fh=clamp(b-t,.05,1);
 const cx=sample.width*((r+l)/2-.5)*(sample.isFlippedHorizontally?-1:1);
 const cy=sample.height*((b+t)/2-.5);
 const density=clamp((visual?.visibleFraction??asset.systemAttributes?.alphaCoverage??1)/(fw*fh),.1,1);
 const lettering=letteringStrength(asset);
 const subjects=(asset.contentCategories||[]).filter(c=>!['objects','abstract','written'].includes(c));
 const dieCut=asset.shape==='die-cut'||(density<.84&&asset.kind!=='paper');
 return {asset,node,sample,vector,match,subjects,labels:describeAsset(asset),roles:roleMass(asset,vector),fw,fh,cx,cy,density,lettering,dieCut,
   alpha:raw?visual?.alphaOccupancy:null};
}
function affinity(slot,row){
 const {asset,roles,lettering,dieCut}=row;
 const {profile,kind,role}=slot;
 if(kind)return asset.kind===kind?1:0;
 if(!kinds[profile]?.includes(asset.kind))return 0;
 if(profile==='cutout'&&!dieCut)return 0;
 if(profile==='lettering'&&lettering<.68)return 0;
 if(profile==='strip'&&asset.kind!=='tape'&&Math.max(row.fw*row.sample.width/(row.fh*row.sample.height),
    row.fh*row.sample.height/(row.fw*row.sample.width))<1.9)return 0;
 const strength=profile==='lettering'?lettering:1;
 return .83*strength+.17*Math.min(1,roles[roleIndex[role]]*2);
}
function option(slot,row,W,H,seed,relevance){
 const {sample,fw,fh}=row;
 const band=Math.max(slot.w/slot.h,slot.h/slot.w)>3.3;
 const role=affinity(slot,row);
 if(role<.3)return null;
 const tape=sample.tapeStrip;
 const rotate=(tape||['paper','tape','ornament'].includes(row.asset.kind)||row.lettering&&(slot.role==='w'||slot.role==='t'||band))&&
   (slot.h>slot.w)!==(sample.height>sample.width);
 // Rotation in the PPT can flip a symmetrical placeholder upside down.
 const tilt=slot.kind?slot.angle:slot.angle-180*Math.round(slot.angle/180);
 const angle=tilt+(rotate?90:0);
 const targetW=rotate?slot.h:slot.w,targetH=rotate?slot.w:slot.h;
 let {width:w,height:h}=sample;
 let length=0;
 if(tape&&!row.node){
  const scale=tape.bandWidthScene/tape.physicalWidthMM;
  length=Math.min(targetW,tape.textureMode==='sample'?tape.sourceLengthMM*scale:Infinity,
   (rotate?H:W)-h);
  if(length<2*scale)return null;
  w=length+h; // Tape paths have a half-band editing margin at each end.
 }
 const rw=(length||w*fw)/targetW,rh=h*fh/targetH;
 const size=Math.sqrt(rw*rh),aspect=ratio(rw,rh);
 // Compare both visible sides, aspect and area after projection. A very
 // narrow strip cannot qualify merely by compensating with extra length.
 if(!(ratio(size,1)>=.8&&ratio(rw,1)>=.72&&ratio(rh,1)>=.72&&aspect>=.72))return null;
 const fit=placementFit(rw,rh,Math.min(1,row.density/.7));
 const b=geometry(slot.x,slot.y,w,h,angle,{alpha:row.alpha,flip:sample.isFlippedHorizontally});
 if(b.rx>W/2+1e-7||b.ry>H/2+1e-7)return null;
 // A transparent border can move the ink far from the editing centre.
 b.x-=row.cx*b.c-row.cy*b.s;
 b.y-=row.cx*b.s+row.cy*b.c;
 // Break close focal ties in favour of a documented subject or subtype.
 const uncertain=slot.role==='m'&&row.vector&&!row.asset.contentCategories?.length&&!row.asset.kindDetail;
 const bonus=seed?((row.hash*seed)%101)/1050-(row.avoid ? .18:0):0;
 const similar=.7*role+.3*relevance.get(slot)(row);
 const match=row.match+bonus-(uncertain ? .07:0)+(slot.role==='w'&&row.lettering===1 ? .26:0);
 return {row,slot,b,length,size,match,similar,score:placementScore(match,similar,fit),fit};
}
function position(opt,placed,writing,W,H,spread){
 const {slot,b}=opt;
 let best=null;
 const parent=placed.find(p=>p.slot&&p.slot.role==='m'&&distance(p.slot,slot)<Math.max(p.slot.w,p.slot.h)*.65);
 const ox=parent?clamp(parent.b.x-parent.slot.x,-W*.08,W*.08):0;
 const oy=parent?clamp(parent.b.y-parent.slot.y,-H*.08,H*.08):0;
 const shifts=[[0,0],[-.05,0],[.05,0],[0,-.05],[0,.05],[-.09,0],[.09,0],[0,-.09],[0,.09]];
 if(['m','s'].includes(slot.role)&&placed.some(p=>p.fixed))shifts.push([-.16,0],[.16,0],[0,-.16],[0,.16]);
 for(const [dx,dy] of shifts){
  const next={...b,x:clamp(b.x+ox+dx*W,b.rx,W-b.rx),y:clamp(b.y+oy+dy*H,b.ry,H-b.ry)};
  let cost=distance(next,b)/Math.min(W,H)*.72;
  if(spread&&Math.abs(next.x-W/2)<next.rx){
   const print=slot.role==='w'||['text','seal'].includes(opt.row?.asset.kind);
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
   if(cover>.72&&(!backing||p.fixed))cost+=.55;
  }
  if(!best||cost<best.cost)best={...opt,b:next,cost};
  if(cost===0)break;
 }
 return best;
}
const byScore=(a,b)=>b.score-a.score;
const order=s=>s.role==='m'?0:s.role==='b'?1:s.role==='s'?2:3;

function solve(template,ctx){
 const {page,existing,pool,obstacles,seed,paired}=ctx;
 const {width:W,height:H}=page.canvas;
 const {slots,writing,width,height}=projectArrangement(template,page),remaining=new Set(slots);
 const frameFit=width*height/(W*H);
 const relevance=new Map();
 const whole=briefMatcher(template.description||template.title);
 for(const slot of slots){
  slot.description=template.slotDescriptions?.[slot.i]||describeSlot(slot);
  const local=briefMatcher(slot.description);
  relevance.set(slot,row=>.65*local(row)+.35*whole(row));
 }
 const placed=[...obstacles];
 let base=0;
 for(const row of existing){
  const fixed=row.fixed;
  let choice=null;
  for(const slot of remaining){
   const opt=option(slot,row,W,H,0,relevance);
   if(!opt)continue;
   const value=opt.score*(1-Math.min(1,fixed?distance(slot,row.box)/Math.min(W,H):0))+.035*weight[slot.role];
   if(!choice||choice.value<value)choice={slot,opt,value};
  }
  if(!choice||fixed&&distance(choice.slot,row.box)>.48*Math.min(W,H)){
   placed.push({b:row.box,fixed:true,row});continue;
  }
  const {slot,opt,value}=choice;
  const entry=fixed?{row,slot,b:row.box,fixed:true,cost:0}:position(opt,placed,writing,W,H,page.pageMode==='spread');
  if(!fixed&&entry.cost>.95){placed.push({row,b:row.box,fixed:true});continue;}
  remaining.delete(slot);
  placed.push(entry);
  base+=value*Math.max(0,1-entry.cost);
 }
 let beam=[{placed,score:0,used:new Set()}];
 const open=[...remaining].sort((a,b)=>order(a)-order(b)||area(b)-area(a));
 for(const slot of open){
  const options=pool.map(row=>option(slot,row,W,H,seed,relevance)).filter(Boolean)
   .sort(byScore);
  // A geometric shortlist alone can exclude every thematically related
  // piece. Rank in context before the more expensive collision search.
  const shortlists=new Map();
  const next=[];
  for(const partial of beam){
   next.push(partial);
   const first=partial.placed.find(p=>p.row)?.row;
   const anchor=existing[0]||first;
   if(!shortlists.has(anchor)){
    const shortlist=anchor?options.map(o=>{
     const match=o.match+paired(anchor,o.row);
     return {...o,match,score:placementScore(match,o.similar,o.fit)};
    }).sort(byScore):options;
    shortlists.set(anchor,shortlist.slice(0,12));
   }
   for(const option of shortlists.get(anchor)){
    const id=option.row.asset.id;
    if(partial.used.has(id))continue;
    const pick=position(option,partial.placed,writing,W,H,page.pageMode==='spread');
    const duplicate=partial.placed.some(p=>p.row&&ctx.duplicate(p.row,option.row));
    const fit=pick.fit*Math.max(0,1-pick.cost);
    const quality=placementScore(pick.match,pick.similar,fit);
    const gain=(quality-(duplicate ? .54:0)-(['m','s','w'].includes(slot.role) ? .19 : .29))*weight[slot.role];
    if(gain<=0)continue;
    next.push({...partial,placed:[...partial.placed,pick],score:partial.score+gain,used:new Set([...partial.used,id])});
   }
  }
  beam=next.sort(byScore).slice(0,5);
 }
 // Fill after the material search. Paper never takes a slot away from a
 // suitable real piece, and does not become a synthetic semantic anchor.
 const winner=beam[0];
 const mains=slots.filter(s=>s.role==='m');
 if(!mains.length)mains.push(...slots.filter(s=>s.role==='s').sort((a,b)=>area(b)-area(a)).slice(0,1));
 const missingMain=mains.filter(s=>!winner.placed.some(p=>p.slot===s)).length;
 const score=-.65*missingMain/Math.max(1,mains.length)+base/Math.max(1,existing.length)+winner.score/slots.reduce((sum,s)=>sum+weight[s.role],0)
  +.1*frameFit+(!template.personal&&template.vertical===(W<H) ? .07 : 0);
 const shapes=[];
 const anchor=winner.placed.find(p=>p.row)?.row.asset;
 for(const slot of slots){
  if(winner.placed.some(p=>p.slot===slot))continue;
  const style=placementShape(slot.role,anchor,slot.shape);
  if(!style)continue;
  // A rotated source strip can slightly overrun the page. Only the
  // generated paper may shrink, and its two sides share one scale.
  const scale=Math.min(1,W/(2*slot.rx),H/(2*slot.ry));
  const b=geometry(slot.x,slot.y,slot.w*scale,slot.h*scale,slot.angle);
  b.x=clamp(b.x,b.rx,W-b.rx);
  b.y=clamp(b.y,b.ry,H-b.ry);
  // Respect fixed content and previously edited graphics in fill mode.
  if(winner.placed.some(p=>p.fixed&&overlap(b,p.b)>.65))continue;
  shapes.push({slot,style,b});
 }
 return {template,score,shapes,writing,width,height,missingMain,added:winner.used.size,entries:winner.placed.filter(p=>p.row),missing:slots.length-winner.placed.filter(p=>p.slot&&p.row).length-shapes.length};
}

// A ruled area is one editable, borderless note. Keep text/ink reservations
// from private templates blank. Slide the note into adjoining free space.
function writingShape(line,page,items){
 const {width:W,height:H}=page.canvas;
 const {rows,w,h,angle}=line;
 let best=null;
 for(const scale of [1,.8,.62]){
  for(const [dx,dy] of [[0,0],[0,-.32],[0,.32],[-.18,0],[.18,0],[0,-.65],[0,.65]]){
   const x=line.x+dx*w*line.c-dy*h*line.s,y=line.y+dy*h*line.c+dx*w*line.s;
   const b=geometry(x,y,w*scale,h,angle);
   if(b.rx>W/2||b.ry>H/2)continue;
   b.x=clamp(x,b.rx,W-b.rx);b.y=clamp(y,b.ry,H-b.ry);
   const ink=geometry(b.x,b.y,b.w*.84,b.h*.58,angle);
   let cost=(1-scale)*.48+distance(b,line)/h*.19;
   for(const p of items){
    if(p.slot?.role==='b'&&!p.fixed)continue;
    cost+=overlap(ink,p.b)*Math.min(1,area(p.b)/area(ink));
   }
   if(!best||cost<best.cost)best={b,cost};
  }
 }
 if(!best||best.cost>.9)return null;
 const {b}=best;
 items.push({b});
 return {...primitive('linedNote',page),x:b.x,y:b.y,width:b.w,height:b.h,rotation:angle,
  stroke:'#887d6f',fill:null,lineWidth:Math.max(1.4,Math.max(b.w,b.h)*.013),
  shapeOptions:{rows,showInnerLines:true,showOuterBorder:false}};
}

function ruleSignature(n){
 const keys=Object.keys(n).filter(k=>k!=='templateRule').sort();
 return JSON.stringify(keys.map(k=>n[k]));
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
 const previousRules=new Set();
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
  if(kind==='shape'&&n.templateRule&&!fixed&&n.templateRule===ruleSignature(n)){
   previousRules.add(n.id);continue;
  }
  if(kind!=='material'||!a){obstacles.push({b:itemBox(snapshot,n),fixed:true,ruled:n.kind==='linedNote'});continue;}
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
  if((buckets.get(key)||0)>=12)continue;
  let row;
  try{row=candidate(snapshot,a,r.vector,r.score/20);}catch{continue;}
  row.avoid=avoid.includes(a.id);
  row.hash=[...a.id].reduce((h,c)=>(h*31+c.charCodeAt(0))%1009,17);
  pool.push(row);buckets.set(key,(buckets.get(key)||0)+1);
  if(pool.length===420)break;
 }
 const pairCache=new Map();
 const poolAssets=pool.map(r=>r.asset),poolVectors=pool.map(r=>r.vector).filter(Boolean);
 function paired(first,other){
  if(!pairCache.has(first)){
   const result=existing.length?[]:scoreRecommendationCandidates({assets:poolAssets,basket:[first.asset.id],coreIDs:[first.asset.id],
    styles,purposes,intent,pageSize,vectors:poolVectors});
   pairCache.set(first,{scores:new Map(),match:new Map(result.map(r=>[r.asset.id,r.score/20])),
     color:pageColorScorer([first.asset],[])});
  }
  const {match,color,scores}=pairCache.get(first);
  if(scores.has(other))return scores.get(other);
  const a=first.asset,b=other.asset;
  const theme=a.themeTags?.some(t=>b.themeTags?.includes(t));
  const subject=first.subjects.some(c=>other.subjects.includes(c));
  const samePrimary=subject&&a.contentCategories?.[0]===b.contentCategories?.[0];
  const unrelated=!theme&&!subject&&first.subjects.length&&other.subjects.length;
  const colorFit=(color?.(b,5)??5)/10-.5;
  const visual=similarity(first,other);
  // The first subject guides both content and palette. Near-copies get
  // their own penalty, so a shared theme need not repeat the same motif.
  const score=.55*((match.get(b.id)??other.match)-other.match)+.22*colorFit+
    (theme||samePrimary ? .18:subject ? .09:unrelated?-.18:0)+(visual?clamp(visual-.63,-.18,.16)*.32:0);
  scores.set(other,score);
  return score;
 }
 const similarities=new Map();
 function similarity(a,b){
  if(a.asset.imageHash&&a.asset.imageHash===b.asset.imageHash)return 1;
  if(!a.vector||!b.vector)return 0;
  if(!similarities.has(a))similarities.set(a,new Map());
  const cache=similarities.get(a);
  if(!cache.has(b))cache.set(b,cosineVector(a.vector.embedding,b.vector.embedding));
  return cache.get(b);
 }
 function duplicate(a,b){
  const visual=similarity(a,b);
  if(visual>.89)return true;
  const x=a.asset,y=b.asset;
  if(visual<.74||x.kind!==y.kind)return false;
  if(x.title&&x.title===y.title)return true;
  // A series may contain genuinely different subjects. Require an
  // almost identical size and shared subject before suppressing a motif.
  const sameSize=ratio(a.sample.width,b.sample.width)>.95&&ratio(a.sample.height,b.sample.height)>.95;
  const related=x.seriesID&&x.seriesID===y.seriesID&&a.subjects.some(c=>b.subjects.includes(c));
  return sameSize&&(related||visual>.83&&Math.abs(a.density-b.density)<.06);
 }
 const context={page:snapshot,pool,existing,obstacles,seed,paired,duplicate};
 return {
  choices(templates=passportLayouts){return templates.map(t=>solve(t,context)).sort(byScore);},
  realize(plan){
   const next=attachSceneV2(structuredClone(snapshot));
   if(mode==='replace'&&!plan.added&&!plan.shapes?.length)throw Error('没有合适的新素材，原画布已保留');
   next.layers=next.layers.filter(n=>!replaced.has(n.id)&&!previousRules.has(n.id));
   const before=[],after=[],newIDs=[];
   for(const {row,b,slot,fixed,length} of [...plan.entries].sort((a,b)=>(a.slot?.i??0)-(b.slot?.i??0))){
    if(fixed)continue;
    const n=row.node?next.layers.find(n=>n.id===row.node.id):
     length?createTapeStrip(row.asset,next,[[-length/2,0],[length/2,0]],0):structuredClone(row.sample);
    Object.assign(n,{x:b.x,y:b.y,rotation:b.angle});
    if(!row.node){
     newIDs.push(n.assetID);
     Object.assign(n.generationBaseline,{x:n.x,y:n.y,rotation:n.rotation});
     (slot.role==='b'?before:after).push(n);
    }
   }
   const paper=[];
   for(const {style,b,slot} of plan.shapes){
    const n=renderPlacementShape(next,style,{x:b.x,y:b.y,width:b.w,height:b.h,rotation:b.angle});
    n.templateRole=slot.role;
    // Paper sits behind foreground pieces, even if the latter already
    // existed on the canvas. Only small accents and labels sit on top.
    (slot.role==='b'?before:['m','s','t'].includes(slot.role)?paper:after).push(n);
   }
   before.push(...paper);
   const items=[...plan.entries,...plan.shapes,...obstacles];
   let rules=0;
   for(const line of plan.writing){
    if(!line.rows||obstacles.some(p=>p.ruled&&overlap(line,p.b)>.5))continue;
    const shape=writingShape(line,next,items);
    if(shape){before.push(shape);rules++;}
   }
   const levels=next.layers.map(n=>n.zIndex||0);
   before.forEach((n,i)=>n.zIndex=Math.min(0,...levels)-before.length+i);
   after.forEach((n,i)=>n.zIndex=Math.max(0,...levels)+i+1);
   for(const n of [...before,...after])if(n.generationBaseline)n.generationBaseline.zIndex=n.zIndex;
   for(const n of [...before,...after])if(n.kind==='linedNote'||n.templateRole)n.templateRule=ruleSignature(n);
   next.layers=[...before,...next.layers,...after];
   return {page:next,newIDs,rules,shapeCount:plan.shapes.length,removed:replaced.size};
  }
 };
}
