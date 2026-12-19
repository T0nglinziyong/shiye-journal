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
// Presentation only. Keep the stored v2 bucket and recommendation vectors stable.
export const insightSwatches=Object.entries({
  黑:'222326',深灰:'55575b',灰:'919293',浅灰:'c9caca',白:'fcfcfc',
  米白:'f6efdf',奶黄:'f8e1ab',米色:'ddc8a5',灰棕:'aa9989',驼色:'c49868',
  棕:'935e39',深棕:'553829',赭石:'b05c37',酒红:'842f42',红:'d93538',
  珊瑚红:'ed7868',橙:'eb882f',杏色:'f3be91',金黄:'dba833',黄:'f7df4a',
  黄绿:'a8bf50',橄榄绿:'808449',浅绿:'b9db9d',绿:'46a357',墨绿:'27583d',
  薄荷绿:'97d9b9',青绿:'35a88b',青:'42b8c5',深青:'256d75',浅蓝:'b0d9ef',
  蓝灰:'8198ac',天蓝:'59a8e2',蓝:'3964cc',藏蓝:'283862',蓝紫:'6c58c7',
  紫:'9048b2',浅紫:'ceb9e6',灰紫:'98849c',洋红:'cb439a',玫红:'df4173',
  豆沙粉:'c7888c',粉:'f197b7',浅粉:'f6d2d9'
}).map(([name,code])=>({id:'shade-'+code,name,paint:'#'+code,
  lab:lab(code.match(/../g).map(v=>parseInt(v,16)))}));

const shadeCache=new WeakMap();
export function dominantShade(palette){
  if(!palette?.length)return null;
  if(shadeCache.has(palette))return shadeCache.get(palette);
  const votes=new Float64Array(insightSwatches.length);
  for(const {lab:point,w} of palette){
    let nearest=0,best=Infinity;
    for(let i=0;i<insightSwatches.length;i++){
      const d=distance(point,insightSwatches[i].lab);
      if(d<best){best=d;nearest=i;}
    }
    votes[nearest]+=w;
  }
  const winner=votes.indexOf(Math.max(...votes));
  shadeCache.set(palette,winner);
  return winner;
}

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

// Older assets get a disposable local measurement. Keep it off synced records
// and invalidate the ranking when the image or its measurement changes.
const measured=new WeakMap();
let revision=0;
export function registerColors(asset,colors){
  if(!colors)return;
  const {imageHash,blobId,staticPath}=asset;
  const before=measured.get(asset);
  if(before&&before.imageHash===imageHash&&before.blobId===blobId&&before.staticPath===staticPath)return;
  measured.set(asset,{imageHash,blobId,staticPath,colors,revision:++revision});
}
function currentMeasurement(asset){
  const entry=measured.get(asset);
  return entry&&entry.imageHash===asset.imageHash&&entry.blobId===asset.blobId&&entry.staticPath===asset.staticPath?entry:null;
}
export const colorRevision=asset=>currentMeasurement(asset)?.revision||0;

// Trilinear interpolation shares mass between adjacent OKLab cells.
// Compare sparse distributions instead of testing all pairs of pixels.
const featureCache=new WeakMap();
function features(asset){
  const record=asset.systemAttributes?.colorDistribution;
  const imported=record?.imageHash&&record.imageHash===asset.imageHash;
  const source=imported?record:currentMeasurement(asset);
  if(!source)return null;
  if(featureCache.has(source))return featureCache.get(source);
  const colors=imported?unpackDistribution(record):source.colors;
  if(!colors)return null;
  const bins=new Map();
  for(const {lab:[l,a,b],w} of colors.palette){
    const x=l*5,y=a*8,z=b*8;
    const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);
    for(let u=i;u<=i+1;u++)for(let v=j;v<=j+1;v++)for(let t=k;t<=k+1;t++){
      const mass=w*(1-Math.abs(x-u))*(1-Math.abs(y-v))*(1-Math.abs(z-t));
      if(mass>0){
        const key=u*256+v*16+t;
        bins.set(key,(bins.get(key)||0)+mass);
      }
    }
  }
  featureCache.set(source,bins);
  return bins;
}

export function pageColorScorer(selected,coreIDs){
  const page=new Map();
  let total=0,available=0;
  for(const anchor of selected){
    const weight=coreIDs.includes(anchor.id)?3:1;
    total+=weight;
    const bins=features(anchor);
    if(!bins)continue;
    available+=weight;
    for(const [key,mass] of bins)page.set(key,(page.get(key)||0)+weight*mass);
  }
  if(!available)return null;
  for(const [key,mass] of page)page.set(key,mass/available);
  return (asset,prior)=>{
    const bins=features(asset);
    if(!bins)return prior;
    // Bhattacharyya coefficient in [0,1]. When some anchors have no data,
    // fall back proportionally to the existing semantic and visual score.
    let overlap=0;
    for(const [key,mass] of bins)overlap+=Math.sqrt(mass*(page.get(key)||0));
    const weight=.5*available/total;
    return prior*(1-weight)+10*Math.min(1,overlap)*weight;
  };
}
