import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateInkField,imprintAlpha,tintImprint} from '../src/postprocess/imprint.js';
import {estimateFlatTape,repeatUV,textureWindow,periodMM} from '../src/postprocess/flat-tape.js';
import {imprintContentBounds,materialProcessingSource,mergeMaterialProcessing} from '../src/material-postprocess.js';
function frame(w,h,f){
  const image=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) image.set(f(x,y),4*(y*w+x));
  return image;
}
const wood=()=>[180,151,106,255], ink=()=>[25,23,18,255];
test('印迹有效范围保留边距并排除画布的大块透明留白',()=>{
  const alpha=new Uint8ClampedArray(100*80);
  for(let y=52;y<70;y++)for(let x=72;x<91;x++)alpha[y*100+x]=220;
  assert.deepEqual(imprintContentBounds(alpha,100,80),
    {left:70,top:50,right:93,bottom:72});
});
test('处理提交合并最新标题并拒绝旧抠图版本',()=>{
  const old={id:'a',title:'旧名',blobId:'original',finalMaskBlobId:'mask-1',
    tapeProcessing:{confirmed:true},imprintProcessing:{confirmed:true,blobId:'old-imprint'}};
  const source=materialProcessingSource(old),renamed={...old,title:'新名'};
  const next=mergeMaterialProcessing(renamed,'imprint',{confirmed:true,blobId:'new-imprint'},source);
  assert.equal(next.title,'新名');
  assert.deepEqual(next.tapeProcessing,old.tapeProcessing);
  assert.equal(next.imprintProcessing.blobId,'new-imprint');
  assert.equal(old.imprintProcessing.blobId,'old-imprint');
  assert.throws(()=>mergeMaterialProcessing({...renamed,finalMaskBlobId:'mask-2'},'imprint',{},source),/重新打开/);
});
test('首次确认胶带时使用折行封面，保留后来选定的封面',()=>{
  const asset={id:'t',blobId:'tape'};
  const source=materialProcessingSource(asset);
  const first=mergeMaterialProcessing(asset,'tape',{tapeProcessing:{confirmed:true}},source);
  assert.equal(first.coverView,'stack');
  const chosen={...first,coverView:'original'};
  assert.equal(mergeMaterialProcessing(chosen,'tape',{tapeProcessing:{confirmed:true}},source).coverView,'original');
});
test('深色主线、细点、内部留白、半透明边缘、透明外区与原始内容',()=>{
  const w=100,h=110;
  const input=frame(w,h,(x,y)=>{
    if(x<8)return [0,0,0,0];
    if(x===42&&y===28)return ink();
    if(x>=50&&x<=53)return ink();
    if(x===54)return [96,84,68,255];
    return wood();
  });
  const old=input.slice(),model=estimateInkField(input,w,h),a=imprintAlpha(model);
  assert.ok(a[42+28*w]>245);
  assert.ok(a[51+28*w]>245);
  assert.ok(a[54+28*w]>20&&a[54+28*w]<240);
  assert.equal(a[55+28*w],0);
  assert.equal(a[0],0);
  const red=tintImprint(a,[180,20,20]),blue=tintImprint(a,[20,20,180]);
  assert.notDeepEqual(red,blue);
  assert.deepEqual(red.filter((v,i)=>i%4===3),blue.filter((v,i)=>i%4===3));
  assert.deepEqual(old,input);
});
test('没有对比度时不伪造印迹',()=>{
  assert.equal(estimateInkField(frame(60,60,wood),60,60),null);
  assert.equal(estimateInkField(frame(60,60,()=>[0,0,0,0]),60,60),null);
});
for (const vertical of [false,true]) for (const degrees of [-5,-1,0,1,3,5]) {
  test('估计'+(vertical?'纵向':'横向')+'倾角 '+degrees+'°',()=>{
    const rad=degrees*Math.PI/180,w=vertical?104:480,h=vertical?480:104;
    const image=frame(w,h,(x,y)=>{
      const u=vertical?y:x,v=vertical?x:y;
      const valid=Math.abs(v-52-(u-240)*Math.tan(rad))<=22;
      return valid?wood():[0,0,0,0];
    });
    const r=estimateFlatTape(image,w,h);
    assert.ok(r && Math.abs(r.rotationRad-(vertical?-Math.PI/2+rad:-rad))<.002);
  });
}
test('透明碎片或方块拒绝当作连续胶带',()=>{
  assert.equal(estimateFlatTape(frame(120,120,wood),120,120),null);
  assert.equal(estimateFlatTape(frame(300,45,(x,y)=>x%10===0?ink():[0,0,0,0]),300,45),null);
});
test('480px/120mm 的条带两端各去掉真实 48px，保留 384px/96mm',()=>{
  const uv=repeatUV(0,80,384);
  assert.deepEqual(textureWindow(uv,384),{sx:0,sw:80});
  assert.equal(periodMM(uv,96),20);
  assert.equal(periodMM(uv,120),25); // 另一情况：裁去的只是外部留白，实物本身长 120mm
  const high=textureWindow(repeatUV(20,80,384),1536);
  assert.equal(high.sx,80);
  assert.ok(Math.abs(high.sw-320)<1e-6);
  assert.throws(()=>repeatUV(200,80,230));
});
for(const [name,b,f,mode] of [
  ['深底浅图',[26,32,50],[245,250,255],'light'],
  ['浅底深图',[240,248,255],[26,30,60],'dark'],
  ['近等亮异色',[20,110,80],[220,31,80],'color']]){
  test(name,()=>{
    const data=frame(64,64,(x,y)=>x<8?[255,0,255,0]:[...(x>=29&&x<=34?f:b),255]);
    const model=estimateInkField(data,64,64);
    assert.equal(model.mode,mode);
    const a=imprintAlpha(model);
    assert.ok(a[31]>240 && a[18]===0 && a[0]===0);
  });
}
test('双取色允许图案占多数且排除异色干扰',()=>{
  const data=frame(64,64,x=>x<8?[200,200,200,255]:x<14?[10,20,250,255]:[200,0,0,255]);
  const model=estimateInkField(data,64,64,{mode:'sample',backgroundRGB:[200,200,200],inkRGB:[200,0,0]});
  const a=imprintAlpha(model);
  assert.ok(a[4]===0 && a[10]===0 && a[33]===255);
});
test('取色过近和无可用图案拒绝提取',()=>{
  const data=frame(64,64,wood);
  for(const inkRGB of [[181,150,105],[0,0,0]])
    assert.equal(estimateInkField(data,64,64,{mode:'sample',backgroundRGB:wood().slice(0,3),inkRGB}),null);
});
