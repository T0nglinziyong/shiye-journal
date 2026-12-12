// 只用于单条平铺、主体 Mask 连续的胶带。x 表示从左向右，y 表示从上向下。
// 使用前统一方向，后续一律把展开纹理当成横向；不要在渲染时再旋转一次。
function median(xs) {
  return xs.sort((a,b)=>a-b)[Math.floor(xs.length/2)];
}
function fit(points) {
  const n=points.length;
  const u0=points.reduce((a,p)=>a+p.u,0)/n, v0=points.reduce((a,p)=>a+p.v,0)/n;
  let cross=0, variance=0;
  for (const {u,v} of points) {
    cross+=(u-u0)*(v-v0);
    variance+=(u-u0)**2;
  }
  const slope=cross/variance;
  return {slope, intercept:v0-slope*u0};
}

export function estimateFlatTape(rgba, w, h, axis=w>=h?'x':'y') {
  if (rgba.length!==w*h*4 || !['x','y'].includes(axis)) throw Error('胶带图像或方向无效');
  const vertical=axis==='y', L=vertical?h:w, H=vertical?w:h;
  const points=[];
  for (let u=0; u<L; u++) {
    let lo=H, hi=-1, count=0;
    for (let v=0; v<H; v++) {
      const i=vertical?u*w+v:v*w+u;
      if (rgba[4*i+3]>100) { lo=Math.min(lo,v); hi=v; count++; }
    }
    if (count>=5 && count>=.75*(hi-lo+1))
      points.push({u,v:(lo+hi)/2,width:hi-lo+1});
  }
  if (points.length < Math.max(18,.45*L)) return null;
  const core=points.slice(Math.floor(points.length*.1), Math.floor(points.length*.9));
  const width=median(core.map(p=>p.width)), line=fit(core);
  const residual=p=>Math.abs(p.v-line.slope*p.u-line.intercept);
  const limit=Math.max(1.5,3*median(core.map(residual)));
  const clean=core.filter(p=>residual(p)<=limit && Math.abs(p.width-width)<width*.32);
  if (clean.length<core.length*.65 || points.length<width*1.5) return null;
  const {slope,intercept}=fit(clean), axisAngle=Math.atan(slope);
  const err=Math.sqrt(clean.reduce((s,p)=>s+(p.v-slope*p.u-intercept)**2,0)/clean.length);
  if (err>Math.max(1.5,width*.07) || Math.abs(axisAngle)>Math.PI/6) return null;
  // canvas y 向下。纵向胶带 x = slope*y + b，转为横向时需要 -π/2 + atan(slope)。
  return {axis,rotationRad:vertical?-Math.PI/2+axisAngle:-axisAngle,
          inliers:clean.length,rmsPx:err,thicknessPx:width*Math.cos(axisAngle)};
}

// source 传入原始已抠图的 Canvas。旋转结果要用有效 Mask 再裁一次，不要对预览重复重采样。
export function rotateForAnalysis(source, rotationRad, createCanvas=()=>document.createElement('canvas')) {
  const c=createCanvas(), a=Math.abs(Math.cos(rotationRad)), b=Math.abs(Math.sin(rotationRad));
  c.width=Math.ceil(source.width*a+source.height*b-1e-7)+4;
  c.height=Math.ceil(source.width*b+source.height*a-1e-7)+4;
  const ctx=c.getContext('2d');
  ctx.translate(c.width/2,c.height/2);
  ctx.rotate(rotationRad);
  ctx.drawImage(source,-source.width/2,-source.height/2);
  return c;
}

// 以下坐标全部相对于完成方向矫正、裁边的同一张有效纹理。
// detectionWidth 是送进检测器的有效宽度。textureWidth 是最后绘制的有效宽度。
// 物理尺寸单独推算，不能再把裁前的比例乘一次。
export function repeatUV(startPx, periodPx, detectionWidth) {
  if (![startPx,periodPx,detectionWidth].every(Number.isFinite) || startPx<0 ||
      periodPx<=0 || startPx+periodPx>detectionWidth) throw RangeError('无效的周期区间');
  return [startPx/detectionWidth,(startPx+periodPx)/detectionWidth];
}
export function textureWindow([u0,u1], textureWidth) {
  if (![u0,u1,textureWidth].every(Number.isFinite) || u0<0 || u1>1 || u1<=u0 || textureWidth<=0)
    throw RangeError('无效取样区间');
  return {sx:u0*textureWidth,sw:(u1-u0)*textureWidth};
}
export function periodMM(uv,effectiveLengthMM) {
  return textureWindow(uv,effectiveLengthMM).sw;
}
