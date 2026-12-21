import test from 'node:test';
import assert from 'node:assert/strict';
import {hasLosslessFrame,losslessPageBlob,correctedPageSize} from '../src/sam-input.js';

const chunk=(name,bytes)=>{
  const size=Buffer.alloc(4);size.writeUInt32LE(bytes.length);
  return Buffer.concat([Buffer.from(name),size,Buffer.from(bytes),Buffer.alloc(bytes.length%2)]);
};
const webp=(...chunks)=>new Blob(['RIFF',new Uint8Array(4),'WEBP',...chunks],{type:'image/webp'});
const lossless=chunk('VP8L',[47,0,0,0,0]);
const extended=webp(chunk('VP8X',Buffer.alloc(10)),chunk('ICCP','abc'),lossless);
test('accept actual VP8L chunks only, including extended WebP with padded metadata',async()=>{
  for(const blob of [extended,webp(lossless)])assert.equal(hasLosslessFrame(await blob.arrayBuffer()),true);
  for(const blob of [webp(chunk('VP8 ','VP8L')),webp(chunk('ICCP',lossless)),webp(chunk('VP8L',[0,1,2,3,4])),new Blob(['png'])])
    assert.equal(hasLosslessFrame(await blob.arrayBuffer()),false);
});
test('automatic page transport requires a smaller verified pixel-identical image',async()=>{
  const before={document:globalThis.document,createImageBitmap:globalThis.createImageBitmap};
  const png=new Blob([Buffer.alloc(160000)],{type:'image/png'});
  let encoded=extended,change=0,closed=0;
  const canvas=value=>({width:1024,height:1,toBlob:fn=>fn(encoded),getContext:()=>({
    drawImage(){},getImageData:()=>({data:new Uint8ClampedArray(4096).fill(value)})
  })});
  globalThis.document={createElement:()=>canvas(change)};
  globalThis.createImageBitmap=async()=>({width:1024,height:1,close(){closed++;}});
  try{
    assert.equal(await losslessPageBlob(canvas(0),png),extended);
    change=1;assert.equal(await losslessPageBlob(canvas(0),png),png);
    assert.equal(closed,2);
    change=0;
    assert.equal(await losslessPageBlob({...canvas(0),width:2048},png),png);
    for(encoded of [null,webp(chunk('VP8 ','VP8L')),webp(lossless,Buffer.alloc(200000))])
      assert.equal(await losslessPageBlob(canvas(0),png),png);
    assert.equal(closed,2);
  }finally{Object.assign(globalThis,before);}
});

test('manual matching reads corrected dimensions from PNG, VP8L or extended lossless WebP',async()=>{
  const png=Buffer.from('89504e470d0a1a0a0000000d4948445200000708000004f9','hex');
  const data=Buffer.alloc(5);data[0]=47;data.writeUInt32LE((1800-1)|((1273-1)<<14),1);
  const frame=chunk('VP8L',data);
  for(const input of [new Blob([png]),webp(frame),webp(chunk('VP8X',Buffer.alloc(10)),chunk('ICCP','abc'),frame)])
    assert.deepEqual(correctedPageSize(await input.arrayBuffer()),{width:1800,height:1273});
  for(const input of [webp(chunk('VP8 ',data)),webp(frame).slice(0,23),new Blob([png.subarray(0,16)])]){
    const bytes=await input.arrayBuffer();assert.throws(()=>correctedPageSize(bytes),/尺寸/);
  }
});
test('matching preserves smaller corrections and the full 1800 px long edge',async()=>{
  const before={document:globalThis.document,createImageBitmap:globalThis.createImageBitmap};
  const png=new Blob([Buffer.alloc(150000)],{type:'image/png'});
  try{
    for(const width of [1024,1178,1800,1801]){
      const canvas={width,height:1,toBlob:fn=>fn(extended),getContext:()=>({
        drawImage(){},getImageData:()=>({data:new Uint8ClampedArray(width*4)})})};
      globalThis.document={createElement:()=>canvas};
      globalThis.createImageBitmap=async()=>({width,height:1,close(){}});
      assert.equal(await losslessPageBlob(canvas,png,{matching:true}),width<=1800?extended:png);
    }
  }finally{Object.assign(globalThis,before);}
});
