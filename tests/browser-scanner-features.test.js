import test from 'node:test';
import assert from 'node:assert/strict';
import cvModule from '@techstark/opencv-js';
import {processVision} from '../src/opencv-worker.js';

test('a tap selects the intended smaller paper instead of the largest paper',async()=>{
  const cv=await cvModule,width=320,height=240,pixels=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const index=(y*width+x)*4,
      paper=x>=12&&x<177&&y>=25&&y<215||x>=212&&x<297&&y>=65&&y<170;
    pixels[index]=pixels[index+1]=pixels[index+2]=paper?242:42;
    pixels[index+3]=255;
  }
  const base={pixels,width,height},
    largest=await processVision(cv,'scanner-live-quad',base),
    chosen=await processVision(cv,'scanner-live-quad',{
      ...base,focusPoint:{x:250/width,y:118/height}});
  assert.ok(largest&&chosen);
  assert.ok(largest[0].x<.1,JSON.stringify(largest));
  assert.ok(chosen[0].x>.6,JSON.stringify(chosen));
});

test('a tapped page is found inside another rectangular contour',async()=>{
  const cv=await cvModule,width=360,height=280,pixels=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const index=(y*width+x)*4,
      insideDesk=x>=18&&x<342&&y>=14&&y<266,
      insidePage=x>=100&&x<255&&y>=45&&y<230,
      value=insidePage?238:insideDesk?58:18;
    pixels[index]=pixels[index+1]=pixels[index+2]=value;
    pixels[index+3]=255;
  }
  const chosen=await processVision(cv,'scanner-live-quad',{
    pixels,width,height,focusPoint:{x:180/width,y:130/height}});
  assert.ok(chosen, 'The nested page should still be detected');
  assert.ok(chosen[0].x>.2&&chosen[0].x<.35,JSON.stringify(chosen));
});

test('a pale page beats its dark inset even with calendar lines and binding gaps',async()=>{
  const cv=await cvModule,width=400,height=300;
  for(const calendar of [false,true]){
    const pixels=new Uint8ClampedArray(width*height*4);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const page=x>=42&&x<358&&y>=36&&y<264;
      const inset=x>100&&x<300&&y>83&&y<218;
      let value=page?232:201;
      if(inset&&(!calendar||x%28<2||y%22<2))value=42;
      if(calendar&&Math.abs(y-36)<9&&x%21<6&&x>54&&x<347)value=76;
      pixels.set([value,value,value,255],4*(y*width+x));
    }
    const q=await processVision(cv,'scanner-live-quad',{width,height,pixels});
    assert.ok(q&&q.every((p,i)=>Math.abs(p.x-([0,3].includes(i)?.105:.895))<.04&&
      Math.abs(p.y-(i<2?.12:.88))<.05),JSON.stringify(q));
  }
});

test('blank view does not manufacture a page',async()=>{
  assert.equal(await processVision(await cvModule,'scanner-live-quad',{
    width:320,height:240,pixels:new Uint8ClampedArray(320*240*4).fill(255)}),null);
});

test('perspective page with a light gradient, cast shadow and a dark inset',async()=>{
  const cv=await cvModule,width=480,height=360,pixels=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const inside=(x,y)=>x>75-.12*y&&x<395+.1*y&&y>30+.05*x&&y<330-.04*x;
    let value=inside(x,y)?235:inside(x-7,y-9)?120:165;
    if(x>118&&x<358&&y>85&&y<277)value=60;
    value-=Math.round(50*x/width);
    pixels.set([value,value,value,255],4*(y*width+x));
  }
  const q=await processVision(cv,'scanner-live-quad',{width,height,pixels});
  const expected=[[71,34],[400,50],[426,313],[36,329]];
  assert.ok(q&&q.every((p,i)=>Math.hypot(p.x*width-expected[i][0],p.y*height-expected[i][1])<18),JSON.stringify(q));
});

test('small inset alone does not lock the camera unless tapped',async()=>{
  const cv=await cvModule,width=320,height=240,pixels=new Uint8ClampedArray(width*height*4).fill(255);
  for(let y=70;y<170;y++)for(let x=120;x<200;x++)pixels.set([36,36,36,255],4*(y*width+x));
  const frame={width,height,pixels};
  assert.equal(await processVision(cv,'scanner-live-quad',frame),null);
  assert.ok(await processVision(cv,'scanner-live-quad',{...frame,focusPoint:{x:.5,y:.5}}));
});
