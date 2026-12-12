import {randomUUID} from 'node:crypto';
import {ServiceError} from './errors.mjs';
import {cloudBaseGateway} from './postgres.mjs';
import {materialKinds,materialKindDetails,materialRoles,contentCategories,layoutFits,tagGroups} from '../../src/material-taxonomy.js';
import {applyAIClassification} from '../../src/material-classification.js';

const idPattern=/^[A-Za-z0-9_-]{1,100}$/;
const parse=async response=>{
  if(!response.ok)throw new ServiceError(response.status===404?409:503,'CLASSIFICATION_SOURCE_UNAVAILABLE','素材尚未同步到云端，请稍后重试');
  const text=await response.text();
  if(text.length>350000)throw new ServiceError(502,'CLASSIFICATION_SOURCE_INVALID','素材元数据过大');
  try{return JSON.parse(text);}catch{throw new ServiceError(502,'CLASSIFICATION_SOURCE_INVALID','素材元数据无效');}
};
const choices=rows=>rows.map(([id,label])=>`${id}=${label}`).join('、');
const dataURL=(bytes,type)=>`data:${type};base64,${bytes.toString('base64')}`;
export function materialClassificationPrompt(){
  return `你是手帐素材编目员。若提供两张图片，第一张是校正后的整张来源照片，只用于理解素材的拍摄背景、实体边界与相邻物品；第二张是本次需要编目的抠图素材，所有输出只针对第二张，不能把照片中其他物品归入这件素材。若只有一张图片，该图就是本次素材。素材可能已抠图并校正展示方向，直接导入时也可能是一张完整照片。按这件素材本身编目，区分纸张、卡片等实体类型与其上印画的内容。依据图中可见的形状、图文、颜色和留白作答；不确定时降低置信度。只返回一个 JSON 对象。\n`+
    `类型判断：便签有可书写的留白、横线、格子或填写区；纸张以颜色、纹理或重复花纹为主；卡片已有独立标题、信息或版式；照片呈现摄影场景；文字只有独立文字或字形；贴纸是沿主体轮廓裁切的独立装饰。胶带呈条带或卷状；邮票是可贴附的邮资凭证，印章包含实体印章、印记和邮戳；票据按可见特征判断；其他独立实物选 other。\n`+
    `素材类型 kind（单选）：${choices(materialKinds)}。具体类型 kindDetail（选所属 kind 下的 ID，不确定填 null）：${choices(materialKindDetails)}。\n`+
    `画面作用 role（主作用单选，其他适用项放 secondaryRoles）：${choices(materialRoles)}。\n`+
    `内容类别 contentCategories（可多选）：${choices(contentCategories)}。版面适配 layoutFits（可多选）：${choices(layoutFits)}。\n`+
    `标签分组：${choices(tagGroups)}。各组只写图像支持的具体词，通常 1–5 个；无证据时留空。内容写可见对象，主题写题材，风格写表现方式，颜色写主要色彩，材质只写能辨认的材质，氛围写观感。\n`+
    `title 是简短中文名称；description 用一两句描述主体、颜色、图案和布局。templateUseNotes 在 100 字内说明会影响模板替换的可见特征，如完整轮廓、印字区域、可书写留白或连续图案；没有明确特征时填空字符串。\n`+
    `digitalMaterial 只在画面或素材原名称明确表明这是可重复使用的电子/数字素材时填 true；不能仅凭上传文件是图片或画面看起来像数字绘制就判定。\n`+
    `输出字段：title、titleConfidence、description、descriptionConfidence、templateUseNotes、templateUseNotesConfidence、digitalMaterial、kind、kindDetail、role、secondaryRoles、contentCategories、layoutFits、contentTags、themeTags、styleTags、colorTags、materialTags、moodTags、tags。digitalMaterial 是布尔值；kind、kindDetail、role 和多选数组中的每项写 {"id":"上述 ID","confidence":0到1}；kindDetail 可为 null。各标签数组中的每项写 {"value":"词","confidence":0到1}。无适用项填 []；所有置信度为 0 到 1。`;
}
export function createCloudMaterialClassifier({envId,env=process.env,fetcher=fetch,commit}={}){
  const gateway=cloudBaseGateway(envId);
  const modelKey=env.SHIYE_CLASSIFICATION_API_KEY;
  const model=env.SHIYE_CLASSIFICATION_MODEL||'deepseek-flash';
  const version=env.SHIYE_CLASSIFICATION_MODEL_VERSION||model;
  const ready=()=>!!modelKey&&/^[-A-Za-z0-9_.]{1,120}$/.test(model)&&
    /^[-A-Za-z0-9_.]{1,120}$/.test(version);
  const record=async(token,userID,store,id)=>{
    const url=new URL(gateway+'/v1/rdb/rest/shiye_records');
    url.searchParams.set('select','record');url.searchParams.set('user_id','eq.'+userID);
    url.searchParams.set('store','eq.'+store);url.searchParams.set('id','eq.'+id);
    const rows=await parse(await fetcher(url,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},
      signal:AbortSignal.timeout(12000),cache:'no-store',redirect:'error'}));
    return Array.isArray(rows)?rows[0]?.record:null;
  };
  const revision=async(token,userID)=>{
    const url=new URL(gateway+'/v1/rdb/rest/shiye_revisions');
    url.searchParams.set('select','revision,account_epoch');url.searchParams.set('user_id','eq.'+userID);
    const rows=await parse(await fetcher(url,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},
      signal:AbortSignal.timeout(12000),cache:'no-store',redirect:'error'}));
    return Array.isArray(rows)?rows[0]:null;
  };
  const image=async(token,userID,blobID,{preview=false,maxBytes=7_000_000}={})=>{
    if(!idPattern.test(blobID||''))return null;
    const meta=await record(token,userID,'blobs',blobID);
    const path=meta?.storagePath;
    if(meta?.storageProvider!=='cloudbase'||typeof path!=='string'||!path.startsWith(userID+'/')||
      path.includes('..')||path.includes('?')||path.includes('#'))return null;
    const request=async key=>fetcher(gateway+'/v1/storages/object/shiye-private/'+
      key.split('/').map(encodeURIComponent).join('/'),{headers:{Authorization:'Bearer '+token},
      signal:AbortSignal.timeout(15000),cache:'no-store',redirect:'error'});
    let response=await request(preview?path+'-preview480.webp':path);
    if(preview&&response.status===404)response=await request(path);
    if(!response.ok)throw new ServiceError(409,'CLASSIFICATION_IMAGE_PENDING','素材图片尚未同步，请稍后重试');
    const type=(response.headers.get('content-type')||'').split(';')[0].toLowerCase();
    if(!['image/jpeg','image/png','image/webp'].includes(type))throw new ServiceError(400,'CLASSIFICATION_IMAGE_TYPE','素材图片格式不支持分析');
    const bytes=Buffer.from(await response.arrayBuffer());
    if(!bytes.length||bytes.length>maxBytes)throw new ServiceError(413,'CLASSIFICATION_IMAGE_SIZE','素材图片过大，暂不能云端分析');
    return dataURL(bytes,type);
  };
  const classify=async(token,userID,assetID,{reclassify=false}={})=>{
    const started=performance.now();
    if(!ready())throw new ServiceError(503,'CLASSIFICATION_NOT_CONFIGURED','云端素材分类模型尚未配置');
    if(!idPattern.test(assetID||''))throw new ServiceError(400,'INVALID_ASSET_ID','素材编号无效');
    const original=await record(token,userID,'assets',assetID);
    if(!original||original.id!==assetID||original.isProjectInternal)
      throw new ServiceError(404,'ASSET_NOT_FOUND','素材不存在或尚未同步');
    // A client may retry after losing the response to an already committed
    // classification. Return that result without paying for the model again.
    if(original.autoOrganized&&!reclassify){
      const head=await revision(token,userID);
      return {asset:original,revision:head?.revision};
    }
    const cutout=await image(token,userID,original.blobId);
    if(!cutout)throw new ServiceError(409,'CLASSIFICATION_IMAGE_PENDING','素材图片尚未同步，请稍后重试');
    const prompt=materialClassificationPrompt();
    const contents=[{type:'text',text:prompt}];
    if(original.photoBlobId){
      try{
        const photo=await image(token,userID,original.photoBlobId,{maxBytes:20_000_000});
        if(photo)contents.push({type:'image_url',image_url:{url:photo,detail:'original'}});
      }catch(error){
        if(!['CLASSIFICATION_SOURCE_UNAVAILABLE','CLASSIFICATION_IMAGE_PENDING',
          'CLASSIFICATION_IMAGE_SIZE','CLASSIFICATION_IMAGE_TYPE'].includes(error?.code))throw error;
      }
    }
    contents.push({type:'text',text:'本次素材原名称：'+String(original.title||'').slice(0,120)},
      {type:'image_url',image_url:{url:cutout,detail:'original'}});
    const imagesReady=performance.now();
    const response=await fetcher('https://api.deepseek.com/chat/completions',{method:'POST',redirect:'error',
      headers:{Authorization:'Bearer '+modelKey,'Content-Type':'application/json'},
      body:JSON.stringify({model,thinking:{type:'disabled'},temperature:0,max_tokens:1400,response_format:{type:'json_object'},
        messages:[{role:'user',content:contents}]}),signal:AbortSignal.timeout(35000)});
    if(!response.ok)throw new ServiceError(503,'CLASSIFICATION_MODEL_UNAVAILABLE','云端素材分析暂不可用');
    const answer=await parse(response);
    let result;
    try{result=JSON.parse(answer.choices?.[0]?.message?.content||'');}
    catch{throw new ServiceError(502,'CLASSIFICATION_MODEL_INVALID','云端模型未返回有效分类');}
    if(!result?.kind||!result?.role||typeof result.kind.confidence!=='number'||
      typeof result.role.confidence!=='number')
      throw new ServiceError(502,'CLASSIFICATION_MODEL_INVALID','云端模型分类字段不完整');
    const modelReady=performance.now();
    result.modelVersion=version;
    for(let attempt=0;attempt<2;attempt++){
      const head=await revision(token,userID),latest=await record(token,userID,'assets',assetID);
      if(!head||!latest||latest.id!==assetID)throw new ServiceError(409,'CLASSIFICATION_STALE','素材资料已变化');
      let updated;
      try{updated=applyAIClassification(latest,result,{minConfidence:.6,allowMigrationOverride:reclassify});}
      catch{throw new ServiceError(502,'CLASSIFICATION_MODEL_INVALID','云端模型分类不符合预设字典');}
      if(result.digitalMaterial===true&&latest.nonConsumableSource==='import-default'){
        updated.nonConsumable=true;
        updated.nonConsumableSource='import-default';
      }
      updated.updatedAt=new Date().toISOString();
      try{
        const receipt=await commit('shiye_commit_v3_guarded',token,{
          operations:[{store:'assets',action:'put',item:updated}],base_revision:head.revision,
          expected_epoch:head.account_epoch,operation_id:randomUUID(),sync_protocol_version:3});
        console.info(JSON.stringify({type:'shiye_classification_timing',sourceMs:Math.round(imagesReady-started),
          modelMs:Math.round(modelReady-imagesReady),commitMs:Math.round(performance.now()-modelReady),
          promptTokens:Number(answer.usage?.prompt_tokens)||0,
          cacheHitTokens:Number(answer.usage?.prompt_cache_hit_tokens)||0,
          cacheMissTokens:Number(answer.usage?.prompt_cache_miss_tokens)||0,
          completionTokens:Number(answer.usage?.completion_tokens)||0}));
        return {asset:updated,revision:receipt.revision};
      }catch(error){if(error.code!=='STALE_INPUT'||attempt===1)throw error;}
    }
  };
  classify.configured=ready();
  classify.project=async(token,userID,projectID)=>{
    if(!ready())throw new ServiceError(503,'CLASSIFICATION_NOT_CONFIGURED','云端整理模型尚未配置');
    if(!idPattern.test(projectID||''))throw new ServiceError(400,'INVALID_PROJECT_ID','作品编号无效');
    const original=await record(token,userID,'projects',projectID);
    if(!original||original.id!==projectID)throw new ServiceError(404,'PROJECT_NOT_FOUND','作品不存在或尚未同步');
    if(original.autoOrganized)return {title:original.title,tags:original.styleTags||[]};
    const assetIDs=[...new Set((original.candidateAssetIDs||[]).filter(id=>idPattern.test(id)))].slice(0,12);
    const materials=await Promise.all(assetIDs.map(id=>record(token,userID,'assets',id)));
    const picture=original.isSnapshot?await image(token,userID,original.snapshotBlobId,{preview:true}):null;
    const prompt='为手帐作品生成简短中文标题和最多五个检索风格标签。仅依据提供的作品和素材信息。只返回 JSON：'+
      '{"title":"春日拼贴","tags":["春日","柔和","植物"]}。作品原标题：'+
      String(original.title||'').slice(0,120)+'。素材：'+
      materials.filter(Boolean).map(item=>String(item.title||'').slice(0,80)+'（'+
        [...(item.contentTags||[]),...(item.themeTags||[]),...(item.styleTags||[])].slice(0,6).join('、')+'）').join('；');
    const content=[{type:'text',text:prompt}];
    if(picture)content.push({type:'image_url',image_url:{url:picture,detail:'original'}});
    const response=await fetcher('https://api.deepseek.com/chat/completions',{method:'POST',redirect:'error',
      headers:{Authorization:'Bearer '+modelKey,'Content-Type':'application/json'},
      body:JSON.stringify({model,temperature:0,max_tokens:450,response_format:{type:'json_object'},
        messages:[{role:'user',content}]}),signal:AbortSignal.timeout(35000)});
    if(!response.ok)throw new ServiceError(503,'CLASSIFICATION_MODEL_UNAVAILABLE','云端作品分析暂不可用');
    const answer=await parse(response);let result;
    try{result=JSON.parse(answer.choices?.[0]?.message?.content||'');}
    catch{throw new ServiceError(502,'CLASSIFICATION_MODEL_INVALID','云端模型未返回有效作品整理结果');}
    if(typeof result.title!=='string'||!Array.isArray(result.tags)||
      result.tags.some(tag=>typeof tag!=='string'))
      throw new ServiceError(502,'CLASSIFICATION_MODEL_INVALID','云端模型作品整理字段无效');
    return {title:result.title.trim().slice(0,80),
      tags:[...new Set(result.tags.map(tag=>tag.trim()).filter(tag=>tag&&tag.length<=40))].slice(0,5)};
  };
  return classify;
}
