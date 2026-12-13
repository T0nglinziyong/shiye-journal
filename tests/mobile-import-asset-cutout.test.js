import test from 'node:test';
import assert from 'node:assert/strict';
import {candidateMetadata,reviewedImportCandidates} from '../src/import-save.js';
import {assetEditorValue} from '../src/asset-editor.js';
import {initialMaterialClassification} from '../src/material-classification.js';
import {decodeImageBlob} from '../src/image-blob-decoder.js';
import {validatePhysicalDraft} from '../src/domain.js';

const material=(kind,quantity)=>candidateMetadata({
  id:'c',title:'胶带测试',kind,width:40,height:80,quantity,selected:true
},{seriesID:null},null);
test('newly imported materials remain pending until organization succeeds',()=>{
 const reviewed=reviewedImportCandidates([
  {title:'A',reviewStatus:'pendingReview'},
  {title:'B',reviewStatus:'pendingReview',reviewStatusSource:'user'},
  {title:'C',reviewStatus:'pendingReview'}
 ],new Set([0,1]));
 assert.deepEqual(reviewed.map(item=>item.reviewStatus),['pendingReview','pendingReview','pendingReview']);
 assert.deepEqual(reviewed.map(item=>item.selected),[true,true,false]);
 assert.equal(candidateMetadata(reviewed[0],{},null).reviewStatus,'pendingReview');
 assert.equal(candidateMetadata(reviewed[1],{},null).reviewStatusSource,'import');
});
test('candidate metadata never creates stock counts for tape or ordinary material',()=>{
 assert.equal(material('tape',1).supply,undefined);
 assert.equal(material('sticker',1).supply,undefined);
});
test('old quantity input is ignored when importing current material metadata',()=>{
 const a=candidateMetadata({kind:'tape',quantity:3,quantityManuallySet:true,
   width:40,height:80}, {},null);
 assert.equal(a.supply,undefined);
});
test('import quantity sets physical stock independently of legacy tape quantity',()=>{
 const one=candidateMetadata({kind:'sticker',width:40,height:80}, {},null);
 const four=candidateMetadata({kind:'sticker',width:40,height:80,importQuantity:4}, {},null);
 assert.equal(one.stockCount,1);
 assert.equal(four.stockCount,4);
 assert.equal(candidateMetadata({kind:"tape",importQuantity:.25},{},null).stockCount,.25);
 assert.equal(candidateMetadata({kind:"seal"},{},null).nonConsumable,true);
 assert.throws(()=>candidateMetadata({kind:"tape",importQuantity:.125},{},null),/两位小数/);
 assert.throws(()=>candidateMetadata({kind:'sticker',importQuantity:0},{},null),/导入数量/);
});
test('direct and explicitly electronic imports default to non-consumable',()=>{
 assert.equal(candidateMetadata({title:'完整照片',nonConsumable:true},{},null).nonConsumable,true);
 assert.equal(candidateMetadata({title:'电子贴纸'},{},null).nonConsumable,true);
 assert.equal(candidateMetadata({title:'普通纸张'},{},null).nonConsumable,false);
});
test('editing material metadata cannot change inventory or usage counts',()=>{
 const old={id:'audit',title:'贴纸',stockCount:3,...initialMaterialClassification({kind:'sticker'})};
 const values={title:'贴纸',kind:'sticker',role:old.role,width:'',height:'',tags:'',
   contentTags:'',styleTags:'',materialTags:'',seriesID:'',reviewStatus:'ready',
   stockCount:5,usageCount:7};
 const edited=assetEditorValue(old,values);
 assert.equal(edited.stockCount,3);
 assert.equal(edited.usageCountAdjustment,undefined);
 assert.equal(edited.inventoryAdjustments,undefined);
});
test('material editor removes stock metadata and no-op stays stable',()=>{
 const old={id:'a',title:'胶带',...initialMaterialClassification({kind:'tape'}),supply:{kind:'single',quantity:1}};
 const values={title:'胶带',kind:'tape',role:'support',texture:'',
   width:'40',height:'80',quantity:'999',tags:'',contentTags:'',
   styleTags:'',materialTags:'',seriesID:'',reviewStatus:'ready',
   usageStatus:'used',tapeRoll:false,repeatable:false};
 const edited=assetEditorValue(old,values);
 assert.equal(edited.supply,undefined);
 assert.equal(edited.usageStatus,'used','tape usage can be marked manually');
 assert.equal(assetEditorValue(edited,values),edited,'an unchanged save must not create another cloud write');
});
test('explicitly keeping pending review survives automatic classification',()=>{
 const old={id:'a',title:'待检查素材',...initialMaterialClassification({kind:'sticker'}),
   reviewStatus:'pendingReview',reviewStatusSource:'import'};
 const values={title:old.title,kind:'sticker',role:old.role,kindDetail:'',
   secondaryRoles:[],contentCategories:[],layoutFits:[],width:'',height:'',tags:'',
   contentTags:'',themeTags:'',styleTags:'',colorTags:'',materialTags:'',moodTags:'',
   seriesID:'',reviewStatus:'pendingReview',reviewStatusTouched:true,usageStatus:'unused'};
 const edited=assetEditorValue(old,values);
 assert.equal(edited.reviewStatus,'pendingReview');
 assert.equal(edited.reviewStatusSource,'user');
});
test('material editor preserves confirmed tape settings without rewriting them',()=>{
 const old={id:'vertical-tape',title:'竖向胶带',...initialMaterialClassification({kind:'tape'}),
   physicalWidthMM:20,physicalHeightMM:80,tapeAxis:'y',
   tapeRepeatMode:'repeatablePattern',tapeRepeatStartMM:12,tapeRepeatEndMM:42,
   tapeRepeatPeriodMM:30};
 const values={title:old.title,kind:'tape',role:'support',texture:'未确定',
   width:'20',height:'80',tags:'',contentTags:'',styleTags:'',materialTags:'',
   seriesID:'',reviewStatus:'ready',usageStatus:'unused',tapeAxis:'y',
   repeatable:true,repeatPeriod:'30'};
 const edited=assetEditorValue(old,values);
 assert.equal(edited.tapeAxis,'y');
 assert.equal(edited.tapeRepeatPeriodMM,30);
 assert.equal(edited.tapeRepeatStartMM,12);
 assert.equal(edited.tapeRepeatEndMM,42);
 assert.equal(assetEditorValue(edited,{...values,tapeAxis:'x',repeatable:false}),edited);
});
test('unlimited materials are not rejected by finite-count draft validation',()=>{
 const asset={id:'a',title:'可重复素材',kind:'tape',physicalWidthMM:20,
   physicalHeightMM:30,supply:{kind:'unlimited',quantity:999}};
 const items=Array.from({length:1001},()=>({id:crypto.randomUUID(),
   assetID:'a',generationBaseline:{}}));
 assert.deepEqual(validatePhysicalDraft({items},[asset]),[]);
});
test('a persisted valid PNG Blob can recover from WebKit createImageBitmap SyntaxError',async()=>{
 let calls=0,urls=[];
 class ImageMock{
   constructor(){this.width=this.naturalWidth=72;this.height=this.naturalHeight=88;}
   async decode(){calls++;}
 }
 const canvas={getContext:()=>({drawImage(){calls++}}),width:0,height:0};
 const fakeURL={createObjectURL:()=>{urls.push('created');return 'blob:test';},
   revokeObjectURL:url=>urls.push('revoked:'+url)};
 const image=await decodeImageBlob(new Blob(['valid-image-dummy'],{type:'image/png'}),{
   createBitmap:async()=>{throw new DOMException('The string did not match the expected pattern.','SyntaxError');},
   ImageElement:ImageMock,objectURL:fakeURL,canvasFactory:()=>canvas
 });
 assert.equal(image.width,72);
 assert.equal(image.height,88);
 assert.equal(calls,2);
 assert.deepEqual(urls,['created','revoked:blob:test']);
 image.close();
});
test('broken or empty remote Blob cannot silently overwrite an existing cutout',async()=>{
 await assert.rejects(()=>decodeImageBlob({data:'image'}),/原始字节/);
 await assert.rejects(()=>decodeImageBlob(new Blob([])),/原始字节/);
 let revoked=false;
 class ImageBroken{async decode(){throw Error('bad');}}
 await assert.rejects(()=>decodeImageBlob(new Blob(['garbage-garbage']),{
   createBitmap:async()=>{throw Error('bad')},
   ImageElement:ImageBroken,
   objectURL:{createObjectURL:()=> 'blob:bad',revokeObjectURL:()=>{revoked=true;}}
 }),/不可解码/);
 assert.equal(revoked,true);
});
