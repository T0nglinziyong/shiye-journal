// 输入为已选定的图案面，直通 RGBA。自动模式假设底色占多数。
// 缓存 field，调整底纹抑制只重算 Alpha，换印泥只重算颜色。
const clamp01 = x => Math.max(0, Math.min(1, x));
function quantile(samples, q) {
  if(ArrayBuffer.isView(samples))samples.sort();
  else samples.sort((a, b) => a - b);
  return samples[Math.floor(q * samples.length)];
}
const rgbOK=c=>c?.length===3 && Array.from(c).every(v=>Number.isFinite(v)&&v>=0&&v<=255);
const luma=c=>.26*c[0]+.66*c[1]+.08*c[2];
export function estimateInkField(rgba,w,h,{mode='auto',backgroundRGB,inkRGB}={}) {
  if (!Number.isInteger(w) || !Number.isInteger(h) || Math.min(w,h)<8 ||
      rgba.length!==w*h*4) throw RangeError('需要至少 8 × 8 的图案面 RGBA');
  if (!['auto','dark','light','color','sample'].includes(mode)) throw RangeError('未知模式');
  const n=w*h, A=new Uint8Array(n), Y=new Float32Array(n), valid=[];
  const hist=new Uint32Array(4096);
  let peak=0;
  for(let i=0;i<n;i++){
    const p=i*4;
    A[i]=rgba[p+3];
    if(A[i]<128) continue;
    const k=(rgba[p]>>4)*256+(rgba[p+1]>>4)*16+(rgba[p+2]>>4);
    if(++hist[k]>hist[peak]) peak=k;
    valid.push(i);
  }
  if(valid.length<48) return null;
  const rgb=i=>[rgba[4*i],rgba[4*i+1],rgba[4*i+2]];
  const field=new Float32Array(n);
  if(mode==='sample'){
    if(!rgbOK(backgroundRGB)||!rgbOK(inkRGB)) throw RangeError('请选择底色和图案色');
    const d=Array.from(inkRGB,(x,k)=>x-backgroundRGB[k]),norm=Math.hypot(...d);
    if(norm<24)return null;
    let fg=0,bg=0;
    for(let i=0;i<n;i++)if(A[i]){
      const v=rgb(i).map((x,k)=>x-backgroundRGB[k]);
      const t=(v[0]*d[0]+v[1]*d[1]+v[2]*d[2])/(norm*norm);
      const err=Math.hypot(...v.map((x,k)=>x-t*d[k]));
      field[i]=clamp01(t)*clamp01(1.5-err/Math.max(24,.4*norm));
      if(A[i]>=128){if(field[i]>.5)fg++;if(Math.hypot(...v)<.25*norm)bg++;}
    }
    return fg&&bg?{field,A,w,h,mode}:null;
  }
  const base=[peak>>8,(peak>>4)&15,peak&15].map(x=>16*x+8);
  if(mode==='auto'||mode==='color'){
    // Integer squared RGB distances allow exact percentile lookup in one pass.
    const counts=new Uint32Array(3*255*255+1);
    const distance=p=>(rgba[p]-base[0])**2+(rgba[p+1]-base[1])**2+(rgba[p+2]-base[2])**2;
    for(const i of valid)counts[distance(i*4)]++;
    let cut=0,rank=Math.floor(valid.length*.975);
    while(rank>=counts[cut])rank-=counts[cut++];
    if(cut<24**2)return null;
    const d=[0,0,0];
    let count=0;
    for(const i of valid){
      const p=i*4;
      if(distance(p)<cut)continue;
      count++;
      for(let k=0;k<3;k++)d[k]+=rgba[p+k]-base[k];
    }
    const delta=d.map(x=>x/count);
    if(mode==='color'||Math.abs(luma(delta))<.32*Math.hypot(...delta))
    {
      const model=estimateInkField(rgba,w,h,{mode:'sample',backgroundRGB:base,
        inkRGB:delta.map((x,k)=>Math.min(255,Math.max(0,base[k]+x)))});
      if(model)model.mode='color';
      return model;
    }
    mode=luma(delta)>0?'light':'dark';
  }
  for(let i=0;i<n;i++){
    const p=i*4,v=.26*rgba[p]+.66*rgba[p+1]+.08*rgba[p+2];
    Y[i]=mode==='light'?255-v:v;
  }
  const levels=new Float32Array(valid.length);
  for(let j=0;j<valid.length;j++)levels[j]=Y[valid[j]];
  const ink=quantile(levels,.025),typical=levels[Math.floor(.7*levels.length)];
  if(typical-ink<24)return null;
  const scale = Math.max(1, Math.max(w, h) / 180);
  const cell = Math.round(12 * scale), radius = Math.round(19 * scale);
  const stride = Math.round(2 * scale);
  const nx = Math.ceil(w / cell) + 1, ny = Math.ceil(h / cell) + 1;
  const grid = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const vs = [];
    for (let y = Math.max(0, j*cell-radius); y <= Math.min(h-1, j*cell+radius); y+=stride)
      for (let x = Math.max(0, i*cell-radius); x <= Math.min(w-1, i*cell+radius); x+=stride)
        if (A[y*w+x] >= 128) vs.push(Y[y*w+x]);
    grid[j*nx+i] = vs.length ? quantile(vs, .78) : typical;
  }

  for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
    const i = y*w+x;
    if (!A[i]) continue;
    const gx = x/cell, gy = y/cell, u = gx%1, v = gy%1;
    const k = Math.floor(gy)*nx + Math.floor(gx);
    const local = (1-v)*((1-u)*grid[k]+u*grid[k+1]) +
                  v*((1-u)*grid[k+nx]+u*grid[k+nx+1]);
    const bg = Math.max(local, .78 * typical);
    field[i] = (bg - Y[i]) / Math.max(15, bg - ink);
  }
  return {field, A, w, h, mode};
}

export function imprintAlpha({field, A, w, h}, threshold=.16) {
  if (!(threshold >= .03 && threshold <= .45)) throw RangeError('底纹抑制参数范围 0.03 至 0.45');
  const strong = Math.min(.67, threshold+.26);
  const n = w*h, out = new Uint8ClampedArray(n);
  for (let i=0; i<n; i++) {
    if (!A[i] || field[i] <= threshold) continue;
    let keep = false;
    const x=i%w, y=Math.floor(i/w);
    for (let dy=-2; dy<=2 && !keep; dy++) for (let dx=-2; dx<=2; dx++) {
      if (dx*dx+dy*dy>5 || x+dx<0 || x+dx>=w || y+dy<0 || y+dy>=h) continue;
      const k=i+dy*w+dx;
      if (A[k]>=128 && field[k]>=strong) { keep=true; break; }
    }
    if (keep) {
      const a=clamp01((field[i]-threshold)/(.91-threshold));
      out[i] = A[i]*a*(1+.42*(1-a));
    }
  }
  return out;
}

export function tintImprint(alpha, rgb=[40,35,32], opacity=1) {
  const out = new Uint8ClampedArray(4*alpha.length);
  for (let i=0; i<alpha.length; i++) {
    out.set(rgb, i*4);
    out[i*4+3]=alpha[i]*clamp01(opacity);
  }
  return out;
}
