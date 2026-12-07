// Cross-runtime smoke: a compact indexed descriptor made by the server's
// OpenCV SIFT format must locate the material in the browser worker.
import assert from 'node:assert/strict';
import {createCanvas} from 'canvas';
import {zlibSync} from 'fflate';
import * as cv from '@banou/opencv-wasm';
import {browserHarness} from './browser-harness.mjs';

await cv.initOpenCV();
const canvas=createCanvas(640,480),context=canvas.getContext('2d');
context.fillStyle='#f8f6f1';context.fillRect(0,0,640,480);
const [left,top,width,height]=[190,120,250,190];
context.fillStyle='#d9c398';context.fillRect(left,top,width,height);
for(let i=0;i<30;i++){
  context.fillStyle=`hsl(${(i*41)%360} 55% 40%)`;
  context.beginPath();context.arc(left+15+(i*59)%220,top+15+(i*73)%160,4+i%8,0,Math.PI*2);context.fill();
}
context.fillStyle='#201c18';context.font='bold 36px serif';context.fillText('SHIYE 2026',left+18,top+95);
context.font='bold 24px serif';context.fillText('SIFT MATCH',left+22,top+142);
const crop=createCanvas(width,height),cropContext=crop.getContext('2d');
cropContext.drawImage(canvas,left,top,width,height,0,0,width,height);
const pixels=cropContext.getImageData(0,0,width,height).data,gray=new Uint8Array(width*height);
for(let i=0;i<gray.length;i++)gray[i]=Math.round(.299*pixels[i*4]+.587*pixels[i*4+1]+.114*pixels[i*4+2]);
const image=cv.matFromArray(height,width,cv.CV_8UC1,gray),mask=new cv.Mat(),
  keys=new cv.KeyPointVector(),descriptors=new cv.Mat(),detector=cv.SIFT.create(500,3,.015);
detector.detectAndCompute(image,mask,keys,descriptors);
const count=descriptors.rows;assert.ok(count>=20);
const raw=new Uint8Array(count*70),view=new DataView(raw.buffer);
for(let i=0;i<count;i++){
  const key=keys.get(i),point=key.pt;
  view.setUint16(i*4,Math.min(65535,Math.round(point.x*16)),true);
  view.setUint16(i*4+2,Math.min(65535,Math.round(point.y*16)),true);
  raw[count*4+i]=Math.min(255,Math.round(key.size*4));
  raw[count*5+i]=Math.round(key.angle*255/360)&255;
  for(let k=0;k<64;k++){
    const a=Math.min(15,Math.round(descriptors.data32F[i*128+2*k]/16)),
      b=Math.min(15,Math.round(descriptors.data32F[i*128+2*k+1]/16));
    raw[count*6+i*64+k]=(a<<4)|b;
  }
}
for(const item of [image,mask,keys,descriptors,detector])item.delete();
const feature={version:3,width,height,count,sift:Buffer.from(zlibSync(raw)).toString('base64')};
const page=canvas.toBuffer('image/png').toString('base64');
const browser=await browserHarness('quick-use-sift-browser',process.env.SHIYE_TEST_URL||'http://127.0.0.1:5173/tests/fixtures/quick-sift.html');
try{
  await browser.wait('body');
  const result=await browser.evaluate(`(async()=>{
    const png=Uint8Array.from(atob(${JSON.stringify(page)}),char=>char.charCodeAt(0));
    const bitmap=await createImageBitmap(new Blob([png],{type:'image/png'}));
    const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
    const context=canvas.getContext('2d');context.drawImage(bitmap,0,0);
    const {quickSiftTask}=await import('/src/quick-sift-runtime.js');
    const prepared=await quickSiftTask('prepare',{pixels:context.getImageData(0,0,canvas.width,canvas.height).data,
      width:canvas.width,height:canvas.height});
    const matched=await quickSiftTask('match',{candidates:[{asset_id:'synthetic',feature:${JSON.stringify(feature)}}]});
    await quickSiftTask('close');
    return {keypoints:prepared.keypoints,match:matched.matches[0]};
  })()`);
  assert.ok(result.keypoints>=20);
  assert.equal(result.match?.assetId,'synthetic');
  assert.ok(result.match.inliers>=9);
  assert.ok(Math.abs(result.match.polygon[0][0]-left)<8&&Math.abs(result.match.polygon[0][1]-top)<8);
  console.log({keypoints:result.keypoints,inliers:result.match.inliers});
}finally{await browser.close();}
