import test from 'node:test';
import assert from 'node:assert/strict';
import cvImport from '@techstark/opencv-js';
import {createCanvas} from 'canvas';
import {prepareQuickPage,matchQuickTemplates,closeQuickPage} from '../src/quick-local-orb.js';

test('local matcher locates a masked source cutout without a service',async()=>{
  const cv=await cvImport,width=600,height=440,canvas=createCanvas(width,height),
    ctx=canvas.getContext('2d');
  ctx.fillStyle='#f7f5ee';ctx.fillRect(0,0,width,height);
  let seed=12451;
  for(let i=0;i<400;i++){
    seed=(seed*1664525+1013904223)>>>0;
    const x=145+seed%135,y=95+(seed>>>8)%145;
    ctx.fillStyle=`rgb(${50+seed%180},${35+(seed>>>4)%170},${40+(seed>>>10)%160})`;
    ctx.fillRect(x,y,3+(seed>>>16)%12,3+(seed>>>20)%12);
  }
  const data=ctx.getImageData(145,95,150,160);
  for(let y=0;y<160;y++)for(let x=0;x<150;x++)
    if(Math.hypot((x-75)/75,(y-80)/80)>.9)data.data[(y*150+x)*4+3]=0;
  try{
    const prepared=prepareQuickPage(cv,{pixels:ctx.getImageData(0,0,width,height).data,width,height});
    assert.ok(prepared.keypoints>0);
    const result=matchQuickTemplates(cv,{templates:[{assetId:'local',width:150,height:160,pixels:data.data}]});
    assert.equal(result.matches.length,1);
    const match=result.matches[0];
    assert.ok(Math.abs(match.polygon[0][0]-145)<5);
    assert.ok(Math.abs(match.polygon[0][1]-95)<5);
    assert.ok(match.score>.96);
  }finally{closeQuickPage();}
});
