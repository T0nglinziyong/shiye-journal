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
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,256/Math.max(img.naturalWidth,img.naturalHeight));
  canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
  canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=canvas.getContext('2d');
  ctx.drawImage(img,0,0,canvas.width,canvas.height);
  return colorDistribution(ctx.getImageData(0,0,canvas.width,canvas.height).data);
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
// Sparse 24 hue x 7 lightness x 3 saturation histogram, plus 7 neutrals.
// Store the actual alpha-weighted mean RGB and summed alpha in each occupied
// cell. Integer mass preserves even small accents without rounded percentages.
export function colorDistribution(data){
  const bins=new Map();
  for(let i=0;i<data.length;i+=4){
    const a=data[i+3];if(!a)continue;
    const r=data[i],g=data[i+1],b=data[i+2];
    const hi=Math.max(r,g,b),lo=Math.min(r,g,b),delta=hi-lo,sum=hi+lo;
    const light=Math.min(6,Math.floor(sum*7/510));
    let key=light;
    if(delta>=12){
      const hue=hi===r?(g-b)/delta:hi===g?2+(b-r)/delta:4+(r-g)/delta;
      const sat=Math.min(2,Math.floor(3*delta/Math.min(sum,510-sum)));
      key+=7*(1+sat+3*(Math.round((hue+6)*4)%24));
    }
    let bin=bins.get(key);
    if(!bin){bin=[0,0,0,0];bins.set(key,bin);}
    bin[0]+=r*a;bin[1]+=g*a;bin[2]+=b*a;bin[3]+=a;
  }
  const cells=[];
  for(const [r,g,b,mass] of bins.values()){
    cells.push((Math.round(r/mass)<<16)|(Math.round(g/mass)<<8)|Math.round(b/mass),mass);
  }
  return {version:2,bucket:dominantBucket(data,true),cells};
}

export function unpackDistribution(record){
  const cells=record?.cells;
  if(record?.version!==2||!Array.isArray(cells)||!cells.length||cells.length%2||
    cells.length>1022||!swatches[record.bucket])return null;
  const palette=[];
  let total=0;
  for(let i=0;i<cells.length;i+=2){
    const code=cells[i],w=cells[i+1];
    if(!Number.isInteger(code)||code<0||code>0xffffff||!Number.isFinite(w)||w<=0)return null;
    const rgb=[code>>16,(code>>8)&255,code&255];
    palette.push({rgb,lab:lab(rgb),w});total+=w;
  }
  for(const p of palette)p.w/=total;
  return {bucket:record.bucket,palette};
}

// Every cluster votes in proportion to its visible area. A smooth OKLab
// neighbourhood lets nearby shades contribute without a hard bin boundary.
export function colorAffinity(palette,target){
  return palette.reduce((sum,p)=>sum+p.w*Math.exp(-distance(p.lab,target)/.022),0);
}

// Old recommendation zones provide an immediate estimate until a detailed
// histogram is available. Never persist those medians as measured pixels.
export function storedColors(asset,row){
  const saved=asset.systemAttributes?.colorDistribution;
  if(saved?.imageHash&&saved.imageHash===asset.imageHash){
    const result=unpackDistribution(saved);
    if(result)return result;
  }
  const profile=row&&row.assetId===asset.id&&row.blobId===asset.blobId&&
    row.imageHash===(asset.imageHash||'blob:'+asset.blobId)?row.profile:null;
  const pairs=profile?.colors;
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
  return {bucket:dominantBucket(pixels,true),palette};
}
