import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareWorkCoverImage} from '../src/work-cover-upload.js';

test('uploaded covers are stored as bounded display images instead of full originals',async()=>{
  const original=new Blob(['image'],{type:'image/png'});
  const output=new Blob(['optimized'],{type:'image/webp'});
  let closed=false,drawn=null,encoding=null;
  const canvas={width:0,height:0,getContext:()=>({drawImage:(...args)=>{drawn=args;}}),
    toBlob:(callback,type,quality)=>{encoding={type,quality};callback(output);}};
  const result=await prepareWorkCoverImage(original,{
    decode:async()=>({width:2400,height:1800,close:()=>{closed=true;}}),
    makeCanvas:()=>canvas
  });
  assert.equal(result,output);
  assert.deepEqual([canvas.width,canvas.height],[1200,900]);
  assert.deepEqual(drawn.slice(-2),[1200,900]);
  assert.equal(encoding.type,'image/webp');
  assert.equal(closed,true);
});
