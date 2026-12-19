import {colorDistribution,unpackDistribution,lab,distance} from './inventory-colors.js';
import {decodeImageBlob} from './image-blob-decoder.js';

export const MAX_PALETTE_COLORS=6;

export function limitPalette(settings){
  if(!settings||settings.colors.length<=MAX_PALETTE_COLORS)return settings;
  const kept=settings.colors.slice(0,MAX_PALETTE_COLORS);
  const total=kept.reduce((sum,c)=>sum+c.w,0);
  return {colors:kept.map(c=>({...c,w:c.w/total})),choice:Math.min(settings.choice,kept.length-1),scheme:-1};
}

// One vote per visible pixel. The closest target gets it, even if neighbouring
// swatches overlap. Neutral paper can neither create nor cancel a blue match.
function similarity([l,a,b],[L,A,B]){
  const c=Math.hypot(a,b),C=Math.hypot(A,B),dl=Math.abs(l-L);
  if(C<.024)return c<.035&&dl<.18?Math.exp(-dl*dl/.016-c*c/.0016):0;
  if(c<Math.min(.032,C*.55)||dl>.42)return 0;
  const cosine=Math.min(1,(a*A+b*B)/(c*C));
  if(cosine<.84)return 0;
  return Math.exp(-((1-cosine)*8+dl*dl/.096+(c-C)**2/.052));
}

export function paletteScorer(colors){
  const targets=colors.map(c=>lab(c.rgb));
  return palette=>{
    const votes=new Float64Array(colors.length);
    let mass=0;
    for(const p of palette){
      let best=0,index=0;
      for(let i=0;i<targets.length;i++){
        const fit=similarity(p.lab,targets[i]);
        if(fit>best){best=fit;index=i;}
      }
      if(best<.16)continue;
      mass+=p.w;
      votes[index]+=p.w*best;
    }
    // Reject isolated specks. Compare the balance of the matched regions
    // separately from their total area so white labels don't dominate.
    if(mass<.035)return 0;
    const sum=votes.reduce((a,b)=>a+b,0);
    if(sum<.018)return 0;
    const overlap=colors.reduce((n,c,i)=>n+Math.min(c.w,votes[i]/sum),0);
    return overlap*(sum/mass)*Math.sqrt(mass);
  };
}

// Weighted farthest-point seeds followed by deterministic OKLab clustering.
// Flat artwork may have fewer than five distinct colours.
export function extractScheme(data){
  const points=unpackDistribution(colorDistribution(data))?.palette;
  if(!points?.length)return [];
  points.sort((a,b)=>b.w-a.w);
  const centers=[points[0].lab];
  while(centers.length<MAX_PALETTE_COLORS){
    let winner=null,best=0;
    for(const point of points){
      const d=Math.min(...centers.map(c=>distance(point.lab,c)));
      const score=d*Math.sqrt(point.w);
      if(d>.005&&score>best){winner=point;best=score;}
    }
    if(!winner||centers.length>=5&&best<.004)break;
    centers.push(winner.lab);
  }
  let bins;
  for(let pass=0;pass<8;pass++){
    bins=centers.map(()=>({rgb:[0,0,0],w:0}));
    for(const point of points){
      let nearest=0;
      for(let i=1;i<centers.length;i++)
        if(distance(point.lab,centers[i])<distance(point.lab,centers[nearest]))nearest=i;
      const bin=bins[nearest];bin.w+=point.w;
      point.rgb.forEach((v,i)=>{bin.rgb[i]+=v*point.w;});
    }
    bins.forEach((bin,i)=>{
      if(!bin.w)return;
      bin.rgb=bin.rgb.map(v=>Math.round(v/bin.w));
      centers[i]=lab(bin.rgb);
    });
  }
  const kept=bins.filter(b=>b.w>=.015).sort((a,b)=>b.w-a.w);
  const total=kept.reduce((n,b)=>n+b.w,0);
  return kept.map(b=>({...b,w:b.w/total}));
}

export async function referenceColors(file){
  const bitmap=await decodeImageBlob(file);
  try{
    const canvas=document.createElement('canvas'),scale=Math.min(1,256/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext('2d');
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    return extractScheme(ctx.getImageData(0,0,canvas.width,canvas.height).data);
  }finally{bitmap.close?.();}
}
