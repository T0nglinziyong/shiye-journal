import test from 'node:test';
import assert from 'node:assert/strict';
import {createCanvas} from 'canvas';
import {unzipSync,strFromU8} from 'fflate';
import {createEditablePptx} from '../src/pptx-export.js';

test('PowerPoint export keeps paper, material and text as separate editable objects',async()=>{
  const image=createCanvas(24,24),ctx=image.getContext('2d');
  ctx.fillStyle='#18bbd1';ctx.fillRect(0,0,24,24);
  const jpeg=image.toBuffer('image/jpeg'),png=image.toBuffer('image/png');
  const page={width:595,height:842,paperJpeg:jpeg,elements:[
    {kind:'image',data:png,format:'png',x:40,y:70,w:100,h:100},
    {kind:'text',text:'可编辑测试',x:110,y:190,w:210,h:70,fontSize:24,color:'#30463d'}]};
  const blob=await createEditablePptx([page,{...page,elements:[]}],{title:'手帐测试'});
  assert.equal(blob.type,'application/vnd.openxmlformats-officedocument.presentationml.presentation');
  const zip=unzipSync(new Uint8Array(await blob.arrayBuffer()));
  assert.ok(zip['ppt/slides/slide1.xml']);
  assert.ok(zip['ppt/slides/slide2.xml']);
  const first=strFromU8(zip['ppt/slides/slide1.xml']);
  assert.match(first,/可编辑测试/);
  assert.equal((first.match(/<p:pic>/g)||[]).length,2); // paper and material
  assert.ok((first.match(/<p:sp>/g)||[]).length>=1); // native text box
  assert.equal((strFromU8(zip['ppt/slides/slide2.xml']).match(/<p:pic>/g)||[]).length,1);
});
