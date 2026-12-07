import test from 'node:test';
import assert from 'node:assert/strict';
import {createCanvas} from 'canvas';
import {PDFDocument} from 'pdf-lib';
import {unzipSync} from 'fflate';
import {createGoodnotesNative,createGoodnotesBackup} from '../src/goodnotes-native.js';

const readVarint=(data,start)=>{let n=0,shift=0,at=start;for(;;){const b=data[at++];n+=(b&127)*2**shift;if(!(b&128))return [n,at];shift+=7;}};
const readRecords=data=>{const out=[];for(let at=0;at<data.length;){const [length,end]=readVarint(data,at);out.push(data.slice(end,end+length));at=end+length;}return out;};
const fields=data=>{const out=[];for(let at=0;at<data.length;){let tag;[tag,at]=readVarint(data,at);const wire=tag&7,field=tag>>3;let value;if(wire===0)[value,at]=readVarint(data,at);else if(wire===1){value=data.slice(at,at+8);at+=8;}else if(wire===5){value=data.slice(at,at+4);at+=4;}else if(wire===2){let length;[length,at]=readVarint(data,at);value=data.slice(at,at+length);at+=length;}else throw Error('unexpected protobuf wire');out.push([field,value]);}return out;};

test('native Goodnotes export keeps paper, image and editable text as distinct records',async()=>{
  const pdf=await PDFDocument.create();pdf.addPage([595,842]);const paperPdf=new Uint8Array(await pdf.save());
  const image=createCanvas(20,12),ctx=image.getContext('2d');ctx.fillStyle='#15bbd1';ctx.fillRect(0,0,20,12);
  const thumb=createCanvas(24,31),thumbCtx=thumb.getContext('2d');thumbCtx.fillStyle='white';thumbCtx.fillRect(0,0,24,31);
  const page={width:595,height:842,paperPdf,thumbnailJpeg:thumb.toBuffer('image/jpeg'),elements:[
    {kind:'image',x:30,y:40,w:100,h:60,data:image.toBuffer('image/png'),format:'png'},
    {kind:'text',x:60,y:160,w:200,h:45,text:'测试文字',fontSize:24,color:'#30463d'}]};
  const blob=createGoodnotesNative({title:'原生导出',pages:[page,{...page,elements:[]}]});
  const zip=unzipSync(new Uint8Array(await blob.arrayBuffer()));
  assert.deepEqual([...zip['schema.pb']],[8,24]);
  assert.equal(readRecords(zip['index.notes.pb']).length,2);
  assert.equal(readRecords(zip['index.attachments.pb']).length,3);
  const notes=Object.entries(zip).filter(([name])=>name.startsWith('notes/'));
  assert.equal(notes.length,2);
  const nonempty=notes.find(([,content])=>content.length)[1],records=readRecords(nonempty);
  assert.equal(records.length,4); // image metadata/content + text metadata/content
  assert.deepEqual([fields(records[1])[0][0],fields(records[3])[0][0]],[1,8]);
  const imageContent=fields(records[1])[0][1],textContent=fields(records[3])[0][1];
  assert.ok(fields(imageContent).some(([field])=>field===4));
  assert.ok(fields(textContent).some(([field,value])=>field===6&&new TextDecoder().decode(value).includes('\\u27979 \\u-29739 ')));
  assert.ok(zip['index.events.pb'].length>0);
  const backup=await createGoodnotesBackup(blob,'原生导出.goodnotes');
  assert.equal(backup.filename,'原生导出.goodnotes.zip');
  assert.equal(backup.blob.type,'application/zip');
  const contained=unzipSync(new Uint8Array(await backup.blob.arrayBuffer()));
  assert.deepEqual(Object.keys(contained),['原生导出.goodnotes']);
  assert.deepEqual(contained['原生导出.goodnotes'],new Uint8Array(await blob.arrayBuffer()));
});
