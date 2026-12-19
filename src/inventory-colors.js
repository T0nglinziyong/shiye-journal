// Each thumbnail contributes one vote. Transparent margins have no weight.
export const swatches=['红','橙','黄','黄绿','绿','青绿','青','天蓝','蓝','紫','洋红','粉','黑','灰','白']
  .map((name,i)=>({name,id:'color-'+i,paint:['#ca7065','#db985b','#e0be58','#a3b562','#6aa672','#62aa8e',
    '#54a5a9','#6b9dca','#7887c1','#a486c5','#bd7eaf','#d78096','#373e38','#a5aaa2','#fff'][i]}));
export function dominantBucket(data,weighted=false){
  const votes=Array(15).fill(0);
  for(let i=0;i<data.length;i+=4){
    const alpha=data[i+3]/255;
    if(!weighted&&alpha<.2)continue;
    const r=data[i],g=data[i+1],b=data[i+2],hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo;
    const hue=hi===r?(g-b)/d:hi===g?2+(b-r)/d:4+(r-g)/d;
    const index=hi<48?12:d<21?(lo>218?14:13):Math.round((hue+6)*2)%12;
    votes[index]+=alpha;
  }
  const max=Math.max(...votes);
  return max?votes.indexOf(max):null;
}
export async function sampleThumbnail(url){
  const img=new Image();img.src=url;await img.decode();
  const canvas=document.createElement('canvas');canvas.width=canvas.height=32;
  const ctx=canvas.getContext('2d');
  ctx.drawImage(img,0,0,32,32);
  const pixels=ctx.getImageData(0,0,32,32).data;
  return {bucket:dominantBucket(pixels),palette:extractPalette(pixels)};
}

// Linear sRGB to OKLab. Squared Cartesian distance is used for nearest colours.
const linear=Array.from({length:256},(_,i)=>i<=10?i/3294.6:((i/255+.055)/1.055)**2.4);
export function lab([red,green,blue]){
  const r=linear[red],g=linear[green],b=linear[blue];
  const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b);
  const m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b);
  const s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
  return [.2104542553*l+.793617785*m-.0040720468*s,
    1.9779984951*l-2.428592205*m+.4505937099*s,
    .0259040371*l+.7827717662*m-.808675766*s];
}
export const distance=(p,q)=>(p[0]-q[0])**2+(p[1]-q[1])**2+(p[2]-q[2])**2;
export const hex=rgb=>'#'+rgb.map(n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();
export function wheelRGB(hue,light,saturation){
  const channel=n=>{
    const k=(n+hue/30)%12;
    return Math.round(255*(light-saturation*Math.min(light,1-light)*Math.max(-1,Math.min(k-3,9-k,1))));
  };
  return [channel(0),channel(8),channel(4)];
}
// Bound the working set before alpha-weighted clustering. Avoid seeding a
// cluster from a single antialiased pixel at the edge of a large sticker.
export function extractPalette(data){
  const bins=new Map();
  for(let i=0;i<data.length;i+=4){
    const w=data[i+3]/255;if(w<.2)continue;
    const key=(data[i]>>4)*256+(data[i+1]>>4)*16+(data[i+2]>>4);
    let bin=bins.get(key);
    if(!bin){bin={rgb:[0,0,0],w:0};bins.set(key,bin);}
    bin.w+=w;
    for(let j=0;j<3;j++)bin.rgb[j]+=data[i+j]*w;
  }
  const points=[...bins.values()].sort((a,b)=>b.w-a.w);
  if(!points.length)return [];
  for(const p of points){p.rgb=p.rgb.map(v=>Math.round(v/p.w));p.lab=lab(p.rgb);}
  let centers=[points[0].lab];
  while(centers.length<5){
    let best,score=0;
    for(const p of points){
      const d=Math.min(...centers.map(c=>distance(c,p.lab)));
      if(d>.0036&&d*p.w>score){best=p.lab;score=d*p.w;}
    }
    if(!best)break;
    centers.push(best);
  }
  let groups;
  for(let pass=0;pass<5;pass++){
    groups=centers.map(()=>({rgb:[0,0,0],w:0}));
    for(const p of points){
      let nearest=0,min=Infinity;
      for(let i=0;i<centers.length;i++){
        const d=distance(centers[i],p.lab);if(d<min){nearest=i;min=d;}
      }
      const g=groups[nearest];g.w+=p.w;
      for(let j=0;j<3;j++)g.rgb[j]+=p.rgb[j]*p.w;
    }
    groups=groups.filter(g=>g.w>0);
    for(const g of groups){g.rgb=g.rgb.map(v=>Math.round(v/g.w));g.lab=lab(g.rgb);}
    centers=groups.map(g=>g.lab);
  }
  const total=groups.reduce((n,g)=>n+g.w,0);
  return groups.sort((a,b)=>b.w-a.w).map(g=>({...g,w:g.w/total}));
}

// Every cluster votes in proportion to its visible area. A smooth OKLab
// neighbourhood lets nearby shades contribute without a hard bin boundary.
export function colorAffinity(palette,target){
  return palette.reduce((sum,p)=>sum+p.w*Math.exp(-distance(p.lab,target)/.022),0);
}

// New imports store pixel clusters. Existing recommendation profiles store
// area-weighted zone colours in the same [hex, fraction] format.
export function storedColors(asset,row){
  const saved=asset.systemAttributes?.colorDistribution;
  const current=saved?.imageHash&&saved.imageHash===asset.imageHash;
  const profile=row&&row.assetId===asset.id&&row.blobId===asset.blobId&&
    row.imageHash===(asset.imageHash||'blob:'+asset.blobId)?row.profile:null;
  const pairs=current?saved.colors:profile?.colors;
  if(!Array.isArray(pairs)||!pairs.length)return null;
  const palette=[],pixels=[];
  for(const pair of pairs){
    if(!Array.isArray(pair))return null;
    const [code,w]=pair;
    if(!/^#[a-f0-9]{6}$/i.test(code)||!Number.isFinite(w)||w<=0||w>1)return null;
    const rgb=code.slice(1).match(/../g).map(v=>parseInt(v,16));
    palette.push({rgb,lab:lab(rgb),w});
    pixels.push(...rgb,w*255);
  }
  return {bucket:current?saved.bucket:dominantBucket(pixels,true),palette};
}
