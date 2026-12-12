import test from 'node:test';
import assert from 'node:assert/strict';
import {PNG} from 'pngjs';
import {createCloudMaterialClassifier,correctedPhotoTargetLocation,materialClassificationPrompt} from '../server/cloudbase/classification.mjs';
import {initialMaterialClassification} from '../src/material-classification.js';
import {sample} from '../server/cloudbase/prompt-v3.mjs';

test('classification prompt provides current taxonomy and concise output contract',()=>{
 const prompt=materialClassificationPrompt();
 assert.match(prompt,/第二张是本次需要编目的抠图素材/);
 assert.match(prompt,/整图中目标周围的纸张/);
 assert.match(prompt,/多个素材平铺在一张纸或背景板上拍摄/);
 assert.match(prompt,/素材直接拍摄，画面中没有纸张/);
 assert.match(prompt,/两种拍摄场景都适用同一套素材分类/);
 assert.match(prompt,/每组通常 1–5 项/);
 assert.match(prompt,/可移便签选 note/);
 assert.match(prompt,/纸张、卡片/);
 assert.match(prompt,/独立贴片选 sticker/);
 assert.match(prompt,/secondaryRoles/);
 assert.match(prompt,/paper\.background=背景纸/);
 assert.match(prompt,/point\.free=自由摆放/);
 assert.match(prompt,/descriptionConfidence/);
 assert.match(prompt,/templateUseNotesConfidence/);
 assert.match(prompt,/digitalMaterial/);
 assert.doesNotMatch(prompt,/"cutout":/);
 assert.doesNotMatch(prompt,/orientation\.deltaDegrees/);
 assert.doesNotMatch(prompt,/已知元数据/);
});

test('classification instructions are identical for different materials',()=>{
 assert.equal(materialClassificationPrompt({physicalWidthMM:30,sourceIdentifier:'first'}),
  materialClassificationPrompt({physicalWidthMM:55,sourceIdentifier:'second'}));
});

test('cloud classification reads account-owned images and commits a user-safe result',async()=>{
 const source=new PNG({width:24,height:16});source.data.fill(255);
 const samplePNG=PNG.sync.write(source);
 const userID='owner-1',asset={id:'asset-1',title:'我的布纹贴纸',blobId:'blob-1',
  nonConsumable:false,nonConsumableSource:'import-default',
  candidateFrameBlobId:'frame-1',physicalWidthMM:30,physicalHeightMM:40,
  ...initialMaterialClassification({kind:'sticker',role:'accent'}),
  categoryEvidence:{kind:{source:'user',confidence:1}},titleEvidence:{source:'user',confidence:1}};
 const seen=[],fetcher=async(url,options)=>{
  const address=new URL(String(url));seen.push(address.href);
  if(address.hostname==='api.deepseek.com'){
   const payload=JSON.parse(options.body);
   assert.deepEqual(payload.thinking,{type:'disabled'});
   assert.equal(payload.max_tokens,2000);
   assert.deepEqual(payload.messages[0].content.filter(part=>part.type==='image_url').map(part=>part.image_url.detail),['original']);
   assert.match(payload.messages[0].content[0].text,/paper\.background=背景纸/);
   return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({
    ...sample,title:'布片',titleConfidence:.99,description:'画面中有一张方形纸片，纸片上有浅色格纹。',descriptionConfidence:.91,
    templateUseNotes:'完整格纹主体，边缘无书写留白。',templateUseNotesConfidence:.9,
    digitalMaterial:true,kind:{id:'paper',confidence:.99},
    kindDetail:{id:'paper.basic',confidence:.96},role:{id:'accent',confidence:.95},
    contentTags:[{value:'布纹',confidence:.96}],materialTags:[{value:'布料',confidence:.4}]
   })}}]}),{headers:{'content-type':'application/json'}});
  }
  assert.equal(options.headers.Authorization,'Bearer test-token');
  if(address.pathname.endsWith('/shiye_revisions'))return Response.json([{revision:12,account_epoch:'epoch-1'}]);
  if(address.pathname.endsWith('/shiye_records')){
   assert.equal(address.searchParams.get('user_id'),'eq.'+userID);
   const id=address.searchParams.get('id')?.slice(3);
   return Response.json([{record:id==='asset-1'?asset:{id,storageProvider:'cloudbase',
     storagePath:userID+'/'+id}}]);
  }
  if(address.pathname.includes('/v1/storages/object/')){
   if(address.pathname.endsWith('-preview480.webp'))return new Response(null,{status:404});
   return new Response(samplePNG,{headers:{'content-type':'image/png'}});
  }
  throw Error('unexpected URL');
 };
 let committed;
 const classify=createCloudMaterialClassifier({envId:'test-env',env:{
  SHIYE_CLASSIFICATION_API_KEY:'server-only',SHIYE_CLASSIFICATION_MODEL:'deepseek-flash'},
  fetcher,commit:async(name,token,args)=>{assert.equal(name,'shiye_commit_v3_guarded');
    assert.equal(token,'test-token');committed=args.operations[0].item;
    return {revision:13};}});
 const result=await classify('test-token',userID,asset.id);
 assert.equal(classify.configured,true);assert.equal(result.revision,13);
 assert.equal(committed.kind,'sticker');assert.equal(committed.title,'我的布纹贴纸');
 assert.equal(committed.reviewStatus,'ready');
 assert.equal(committed.description,'一张方形纸片，纸片上有浅色格纹。');
 assert.equal(committed.descriptionEvidence.source,'ai');
 assert.equal(committed.nonConsumable,true);
 assert.equal(committed.templateUseNotes,'完整格纹主体，边缘无书写留白。');
 assert.deepEqual(committed.contentTags,['布纹']);assert.deepEqual(committed.materialTags,[]);
 assert.equal(Object.hasOwn(result,'orientation'),false);
 assert.equal(committed.processingRecord?.displayRotationDegrees,undefined);
 assert.ok(seen.some(url=>url.includes('/v1/storages/object/')));
 assert.ok(!seen.some(url=>url.includes('frame-1')));
 assert.equal(seen.filter(url=>url.startsWith('https://api.deepseek.com/')).length,1);
 assert.equal(seen.some(url=>url.includes('frame-1-preview480.webp')),false);
});
test('the same corrected photo precedes each full-resolution material and forms a stable prefix',async()=>{
 const userID='owner-1',photo=Buffer.from('corrected-photo'),cutouts={
  'cutout-first':Buffer.from('first-cutout'),'cutout-second':Buffer.from('second-cutout')},payloads=[];
 const assets=Object.fromEntries(['first','second'].map((id,index)=>[id,{id,title:'素材 '+id,
  blobId:'cutout-'+id,photoBlobId:'shared-photo',
  processingRecord:{backgroundCrop:{x:index*.5,y:.1,width:.2,height:.3}},
  ...initialMaterialClassification({kind:'sticker'})}]));
 const fetcher=async(url,options)=>{
  const address=new URL(String(url));
  if(address.hostname==='api.deepseek.com'){
   payloads.push(JSON.parse(options.body));
   return Response.json({choices:[{message:{content:JSON.stringify({...sample,kind:{id:'sticker',confidence:.9},kindDetail:null,role:{id:'accent',confidence:.9}})}}]});
  }
  if(address.pathname.endsWith('/shiye_revisions'))return Response.json([{revision:1,account_epoch:'epoch'}]);
  if(address.pathname.endsWith('/shiye_records')){
   const id=address.searchParams.get('id')?.slice(3);
   return Response.json([{record:assets[id]||{storageProvider:'cloudbase',storagePath:userID+'/'+id}}]);
  }
  if(address.pathname.includes('/v1/storages/object/')){
   const id=decodeURIComponent(address.pathname.split('/').at(-1));
   return new Response(id==='shared-photo'?photo:cutouts[id],
    {headers:{'content-type':'image/png'}});
  }
  throw Error('unexpected URL');
 };
 const classify=createCloudMaterialClassifier({envId:'test-env',
  env:{SHIYE_CLASSIFICATION_API_KEY:'server-only'},fetcher,commit:async()=>({revision:2})});
 await classify('token',userID,'first');
 await classify('token',userID,'second');
 assert.equal(payloads.length,2);
 const [first,second]=payloads.map(row=>row.messages[0].content);
 assert.deepEqual(first.slice(0,2),second.slice(0,2));
 assert.equal(first[1].image_url.url,'data:image/png;base64,'+photo.toString('base64'));
 assert.deepEqual(first.filter(part=>part.type==='image_url').map(part=>part.image_url.detail),
  ['original','original']);
 assert.match(first[2].text,/左 0%、上 10%、宽 20%、高 30%/);
 assert.match(second[2].text,/左 50%、上 10%、宽 20%、高 30%/);
 assert.equal(first[4].image_url.url,'data:image/png;base64,'+cutouts['cutout-first'].toString('base64'));
 assert.equal(second[4].image_url.url,'data:image/png;base64,'+cutouts['cutout-second'].toString('base64'));
 assert.match(first[3].text,/素材 first/);
});
test('invalid source bounds are not sent to the classifier',()=>{
 assert.equal(correctedPhotoTargetLocation({processingRecord:{backgroundCrop:{x:-.1,y:0,width:.4,height:.2}}}), '');
 assert.equal(correctedPhotoTargetLocation({processingRecord:{backgroundCrop:{x:0,y:0,width:1.5,height:.2}}}), '');
});
test('retry after a committed classification returns the saved result without another model call',async()=>{
 const asset={id:'asset-1',title:'已整理',autoOrganized:true};
 let modelCalls=0;
 const classify=createCloudMaterialClassifier({envId:'test-env',env:{SHIYE_CLASSIFICATION_API_KEY:'key'},
  fetcher:async url=>{
   const address=new URL(String(url));
   if(address.pathname.endsWith('/shiye_records'))return Response.json([{record:asset}]);
   if(address.pathname.endsWith('/shiye_revisions'))return Response.json([{revision:42,account_epoch:'epoch'}]);
   modelCalls++;throw Error('already organized asset must not fetch an image or model');
  },commit:async()=>{throw Error('already organized asset must not commit');}});
 assert.deepEqual(await classify('token','owner','asset-1'),{asset,revision:42});
 assert.equal(modelCalls,0);
});
test('cloud classification rejects a cross-account image path before download or model call',async()=>{
 const asset={id:'asset-2',blobId:'blob-2',title:'测试',...initialMaterialClassification({kind:'sticker'})};
 let downloaded=false,committed=false;
 const classify=createCloudMaterialClassifier({envId:'test-env',env:{SHIYE_CLASSIFICATION_API_KEY:'key'},
  fetcher:async url=>{
   const address=new URL(String(url));
   if(address.pathname.endsWith('/shiye_records'))return Response.json([{record:
     address.searchParams.get('id')==='eq.asset-2'?asset:{storageProvider:'cloudbase',storagePath:'other-user/private.png'}}]);
   downloaded=true;return new Response(null,{status:500});
  },commit:async()=>{committed=true;}});
 await assert.rejects(()=>classify('test-token','owner-1','asset-2'),/素材图片尚未同步/);
 assert.equal(downloaded,false);assert.equal(committed,false);
});
test('cloud project organization uses the server model without rewriting its stored document',async()=>{
 const project={id:'project-1',title:'新作品',candidateAssetIDs:['asset-1'],projectDocumentPath:'owner-1/document.json'};
 let committed=false,modelCalled=false;
 const classify=createCloudMaterialClassifier({envId:'test-env',env:{SHIYE_CLASSIFICATION_API_KEY:'server-only'},
  fetcher:async(url,options)=>{
   const address=new URL(String(url));
   if(address.hostname==='api.deepseek.com'){
    modelCalled=true;
    assert.equal(options.headers.Authorization,'Bearer server-only');
    return Response.json({choices:[{message:{content:JSON.stringify({title:'春日手帐',tags:['春日','植物']})}}]});
   }
   assert.equal(address.searchParams.get('user_id'),'eq.owner-1');
   return Response.json([{record:address.searchParams.get('store')==='eq.projects'?project:
     {id:'asset-1',title:'花朵贴纸',contentTags:['花朵']}}]);
  },commit:async()=>{committed=true;}});
 const result=await classify.project('test-token','owner-1','project-1');
 assert.deepEqual(result,{title:'春日手帐',tags:['春日','植物']});
 assert.equal(modelCalled,true);assert.equal(committed,false);
});

test('changed source image discards the model answer before any commit',async()=>{
 const userID='owner-1',asset={id:'asset-1',title:'测试',blobId:'blob-1',imageHash:'old',
  ...initialMaterialClassification({kind:'other'})};
 let assetReads=0,commits=0;
 const classify=createCloudMaterialClassifier({envId:'test-env',
  env:{SHIYE_CLASSIFICATION_API_KEY:'server-only'},
  fetcher:async(url)=>{
   const address=new URL(String(url));
   if(address.hostname==='api.deepseek.com')return Response.json({choices:[{message:{content:JSON.stringify(sample)}}]});
   if(address.pathname.endsWith('/shiye_revisions'))return Response.json([{revision:1,account_epoch:'epoch'}]);
   if(address.pathname.endsWith('/shiye_records')){
    const id=address.searchParams.get('id')?.slice(3);
    if(id==='asset-1')return Response.json([{record:{...asset,imageHash:++assetReads===1?'old':'new'}}]);
    return Response.json([{record:{storageProvider:'cloudbase',storagePath:userID+'/'+id}}]);
   }
   return new Response(new Uint8Array([1,2,3]),{headers:{'content-type':'image/png'}});
  },commit:async()=>{commits++;return {revision:2}}});
 await assert.rejects(()=>classify('token',userID,'asset-1'),error=>error.code==='CLASSIFICATION_STALE_IMAGE');
 assert.equal(commits,0);
});

test('invalid model structure keeps the original record pending',async()=>{
 const userID='owner-1',asset={id:'asset-1',title:'测试',blobId:'blob-1',
  ...initialMaterialClassification({kind:'other'})};
 let commits=0;
 const classify=createCloudMaterialClassifier({envId:'test-env',
  env:{SHIYE_CLASSIFICATION_API_KEY:'server-only'},
  fetcher:async(url)=>{
   const address=new URL(String(url));
   if(address.hostname==='api.deepseek.com')return Response.json({choices:[{message:{content:JSON.stringify({...sample,kindDetail:{id:'paper.basic',confidence:.9}})}}]});
   if(address.pathname.endsWith('/shiye_records')){
    const id=address.searchParams.get('id')?.slice(3);
    return Response.json([{record:id==='asset-1'?asset:{storageProvider:'cloudbase',storagePath:userID+'/'+id}}]);
   }
   return new Response(new Uint8Array([1,2,3]),{headers:{'content-type':'image/png'}});
  },commit:async()=>{commits++;return {revision:2}}});
 await assert.rejects(()=>classify('token',userID,'asset-1'),error=>error.code==='CLASSIFICATION_MODEL_INVALID');
 assert.equal(commits,0);
});
