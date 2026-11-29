import test from 'node:test';
import assert from 'node:assert/strict';
import {createDeepSeekImageFiles} from '../creative-agent/runtime/deepseek-image-files.mjs';
import {createDeepSeekCreativeModel} from '../creative-agent/runtime/deepseek.mjs';

const image='data:image/png;base64,'+Buffer.from('synthetic-image').toString('base64');
const part=kind=>({type:'image_url',_shiyeReuse:kind,image_url:{url:image,detail:'original'}});
const input=kind=>[{role:'user',content:[{type:'text',text:'创作参考'},part(kind)]}];

test('reference images upload once, then reuse the same file ID across turns and worker restarts',async()=>{
 const files=[],calls={list:0,upload:0};
 const fetcher=async(url,options)=>{
  assert.match(options.headers.Authorization,/^Bearer test-key$/);
  if(options.method==='POST'){
   calls.upload++;
   const upload=options.body.get('file');
   assert.equal(options.body.get('purpose'),'user_data');
   assert.equal(options.body.get('expires_after[seconds]'),null);
   const file={id:'file-api-'+calls.upload,filename:upload.name};files.unshift(file);
   return Response.json(file);
  }
  calls.list++;assert.match(String(url),/purpose=user_data/);
  return Response.json({data:files,last_id:files.at(-1)?.id||null,has_more:false});
 };
 const cache=createDeepSeekImageFiles({key:'test-key',fetcher});
 const [first,parallel]=await Promise.all([cache.prepare(input('reference')),cache.prepare(input('reference'))]);
 assert.equal(calls.upload,1);assert.equal(calls.list,1);
 assert.equal(first.messages[0].content[1].file_id,'file-api-1');
 assert.equal(parallel.messages[0].content[1].file_id,'file-api-1');
 assert.deepEqual(first.inlineMessages[0].content[1],{type:'image_url',image_url:{url:image,detail:'original'}});
 assert.equal((await cache.prepare(input('reference'))).messages[0].content[1].file_id,'file-api-1');
 const restarted=createDeepSeekImageFiles({key:'test-key',fetcher});
 assert.equal((await restarted.prepare(input('reference'))).messages[0].content[1].file_id,'file-api-1');
 assert.equal(calls.upload,1);assert.equal(calls.list,2);
});

test('tray image is reused until its 24-hour upload expires, then replaced',async()=>{
 let now=1_800_000_000_000,uploads=0,files=[];
 const fetcher=async(_url,options)=>{
  if(options.method==='POST'){
   uploads++;
   assert.equal(options.body.get('expires_after[anchor]'),'created_at');
   assert.equal(options.body.get('expires_after[seconds]'),'86400');
   const file={id:'file-api-'+uploads,filename:options.body.get('file').name,expires_at:Math.floor(now/1000)+86400};
   files.unshift(file);return Response.json(file);
  }
  return Response.json({data:files,last_id:files.at(-1)?.id||null,has_more:false});
 };
 const cache=createDeepSeekImageFiles({key:'test-key',fetcher,clock:()=>now});
 assert.equal((await cache.prepare(input('tray'))).messages[0].content[1].file_id,'file-api-1');
 now+=23*60*60*1000;
 assert.equal((await cache.prepare(input('tray'))).messages[0].content[1].file_id,'file-api-1');
 now+=56*60*1000;
 assert.equal((await cache.prepare(input('tray'))).messages[0].content[1].file_id,'file-api-2');
 assert.equal(uploads,2);
});

test('a permanent reference is reused when the same bytes later appear as a tray',async()=>{
 let uploads=0;const files=[];
 const fetcher=async(_url,options)=>{
  if(options.method==='POST'){
   uploads++;
   const file={id:'file-api-'+uploads,filename:options.body.get('file').name};
   files.unshift(file);return Response.json(file);
  }
  return Response.json({data:files,has_more:false});
 };
 const cache=createDeepSeekImageFiles({key:'test-key',fetcher});
 assert.equal((await cache.prepare(input('reference'))).messages[0].content[1].file_id,'file-api-1');
 assert.equal((await cache.prepare(input('tray'))).messages[0].content[1].file_id,'file-api-1');
 assert.equal(uploads,1);
});

test('upload failure falls back to original inline image without losing the creation request',async()=>{
 let uploads=0;
 const cache=createDeepSeekImageFiles({key:'test-key',fetcher:async(_url,options)=>{
  if(options.method==='POST'){uploads++;return new Response(null,{status:503});}
  return Response.json({data:[],has_more:false});
 }});
 const prepared=await cache.prepare(input('tray'));
 assert.equal(uploads,1);assert.deepEqual(prepared.messages,prepared.inlineMessages);
 assert.equal(prepared.messages[0].content[1].image_url.detail,'original');
});

test('a rejected file reference retries the same model call with the original inline image',async()=>{
 const payloads=[];let invalidated=false;
 const imageFiles={prepare:async messages=>({messages:[{role:'user',content:[{type:'file',file_id:'file-api-old'}]}],
   inlineMessages:messages,fileIds:['file-api-old']}),invalidate:ids=>{invalidated=ids[0]==='file-api-old';}};
 const model=createDeepSeekCreativeModel({key:'test-key',imageFiles,fetcher:async(_url,options)=>{
  const payload=JSON.parse(options.body);payloads.push(payload);
  return payloads.length===1?Response.json({error:{message:'file missing'}},{status:400}):
    Response.json({choices:[{message:{role:'assistant',content:'完成'},finish_reason:'stop'}]});
 }});
 const answer=await model({messages:[{role:'user',content:[{type:'image_url',image_url:{url:image,detail:'original'}}]}],
  tools:[],remainingMs:10000});
 assert.equal(answer.message.content,'完成');assert.equal(payloads.length,2);assert.equal(invalidated,true);
 assert.equal(payloads[0].messages[0].content[0].type,'file');
 assert.equal(payloads[1].messages[0].content[0].type,'image_url');
});
