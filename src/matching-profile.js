// Model-only estimates, separate from catalog classifications and the original image index.
import {matchingVectorModel} from './matching-vector-ranker.js';

export const profileSchema='shiye.match/2';
export const groupLengths=Object.freeze({role:10,content:13,layout:24,color:21,shape:6,style:6,texture:5,mood:6,theme:30});
const valid=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(x=>Number.isFinite(x)&&x>=0&&x<=1);
const clip=x=>Math.min(1,Math.max(0,x));
const sum=a=>a.reduce((s,x)=>s+x,0);
const normalized=a=>a.map(x=>x/sum(a));
export function validProfile(profile){
 if(profile?.schema!==profileSchema||profile.modelKey!==matchingVectorModel||profile.encoderRevision!=='f775b65a79762255128c981547af89addcfe0f88')return false;
 if(!valid(profile.labHistogram,24)||!valid(profile.textureStats,4))return false;
 const {groups,visual}=profile;
 if(!Object.entries(groupLengths).every(([k,n])=>valid(groups?.[k],n)&&Math.abs(sum(groups[k])-1)<.001))return false;
 return valid(visual?.alphaOccupancy,64)&&visual.visibleFraction>0&&visual.visibleFraction<=1&&
  Array.isArray(visual.labZones)&&visual.labZones.length===9&&visual.labZones.some(Boolean)&&
  visual.labZones.every(z=>z===null||Array.isArray(z)&&z.length===3&&z.every(x=>Number.isInteger(x)&&x>=0&&x<=255))&&
  Number.isFinite(visual.gradientStrength)&&visual.gradientStrength>=0;
}
// OpenCV 8-bit Lab -> D65 XYZ -> sRGB. A zone median is a representative colour,
// not a pixel-level cluster. Estimate its area by integrating the 8x8 alpha grid.
function toHex([l,a,b]){
 const y=(100*l/255+16)/116;
 const inv=t=>t>6/29?t**3:3*(6/29)**2*(t-4/29);
 const x=.95047*inv(y+(a-128)/500),v=inv(y),z=1.08883*inv(y-(b-128)/200);
 const rgb=[3.2404542*x-1.5371385*v-.4985314*z,-.969266*x+1.8760108*v+.041556*z,.0556434*x-.2040259*v+1.0572252*z];
 return '#'+rgb.map(c=>Math.round(255*clip(c<=.0031308?12.92*c:1.055*c**(1/2.4)-.055)).toString(16).padStart(2,'0')).join('');
}
const span=(i,j)=>Math.max(0,Math.min((i+1)*8,(j+1)*3)-Math.max(i*8,j*3));
export function describeSurface(visual){
 const zones=[],palette=new Map();
 const {labZones,alphaOccupancy}=visual;
 for(const [i,lab] of labZones.entries()){
  if(!lab)continue;
  const weight=alphaOccupancy.reduce((s,alpha,j)=>s+alpha*span(i%3,j%8)*span(i/3|0,j/8|0),0);
  if(!weight)continue;
  zones.push({lab,weight});
  const color=toHex(lab);
  palette.set(color,(palette.get(color)||0)+weight);
 }
 const total=sum(zones.map(x=>x.weight));
 const colors=[...palette].map(([c,n])=>[c,n/total]).sort((a,b)=>b[1]-a[1]);
 return {colors,zones:zones.map(({lab,weight})=>({lab,weight:weight/total}))};
}
function evidence(p){
 const entropy=-sum(p.map(x=>x>0?x*Math.log(x):0));
 return clip(1-entropy/Math.log(p.length));
}
export function describeProfile(profile){
 if(!validProfile(profile))return null;
 const {groups:g,visual}=profile;
 const surface=describeSurface(visual);
 if(!surface.colors.length)return null;
 const [round,angular,organic,linear,compact,open]=g.shape;
 return {...profile,...surface,conf:evidence(g.content),roleConf:evidence(g.role),
  shape:normalized([compact+round,organic+open,angular,linear])};
}

export function joinProfile(row,record,account){
 if(!account||row.account!==account||record?.user_id!==account||record.asset_id!==row.assetId||
   record.image_hash!==row.imageHash||record.blob_id!==row.blobId||record.model_key!==row.modelKey||
   String(record.vector_revision)!==String(row.revision))return row;
 const profile=describeProfile(record.profile);
 return profile?{...row,profile,profileVersion:record.profile_version}:row;
}
