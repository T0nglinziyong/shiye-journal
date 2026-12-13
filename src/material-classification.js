import {MATERIAL_TAXONOMY_VERSION,materialKindDetails,isMaterialKind,isMaterialKindDetail,
  isMaterialRole,isContentCategory,isLayoutFit,tagGroups} from './material-taxonomy.js';

export const CATEGORY_FIELDS=Object.freeze(['kind','kindDetail','role','secondaryRoles','contentCategories','layoutFits']);
export const TAG_FIELDS=Object.freeze(tagGroups.map(([id])=>id));
export const materialReviewStatus=asset=>asset?.autoOrganized&&
  asset.reviewStatusSource!=='user'&&!asset.reclassificationPendingAt
  ?'ready':asset?.reviewStatus||'pendingReview';
const unique=values=>[...new Set(values)];
const validTags=value=>Array.isArray(value)&&value.every(tag=>typeof tag==='string'&&tag.trim().length>0&&tag.length<=80);
const boundedTags=value=>unique(value.map(tag=>tag.trim()));
export function directMaterialDescription(value){
  let description=value.trim().replace(/(?:位于)?画面中央/g,'居中')
    .replace(/画面左侧/g,'左侧').replace(/画面右侧/g,'右侧')
    .replace(/画面上方/g,'上方').replace(/画面下方/g,'下方');
  description=description.replace(/^(?:(?:在)?(?:这张|这幅)?(?:画面|图片|图像|照片|图)(?:中|里|上)?|(?:这件)?素材(?:中|上)?)\s*(?:可以看到|可见|展示了|呈现了|描绘了|有|是)?[，,:：\s]*/u,'');
  description=description.replace(/^(?:可以看到|可见|这是一?[张幅个件]?|有|是|展示了|呈现了|描绘了|整体来看|总体来看)[，,:：\s]*/u,'');
  return description.replace(/(^|[。；;])\s*(?:此外|同时|并且|另外|而且|其中)[，,\s]*/gu,'$1').trim();
}
export function defaultKindDetail(kind){return null;}
export function validateMaterialClassification(record){
  if(!record||record.classificationVersion!==MATERIAL_TAXONOMY_VERSION||
    !isMaterialKind(record.kind)||(record.kindDetail!=null&&!isMaterialKindDetail(record.kindDetail,record.kind))||
    !isMaterialRole(record.role)||!Array.isArray(record.secondaryRoles)||
    record.secondaryRoles.some(role=>!isMaterialRole(role)||role===record.role)||
    !Array.isArray(record.contentCategories)||record.contentCategories.some(id=>!isContentCategory(id))||
    !Array.isArray(record.layoutFits)||record.layoutFits.some(id=>!isLayoutFit(id))||
    TAG_FIELDS.some(key=>!validTags(record[key]))||
    (record.templateUseNotes!==undefined&&
      (typeof record.templateUseNotes!=='string'||record.templateUseNotes.length>300)))
    throw Error('素材分类或标签不符合当前字典');
  return record;
}
export function initialMaterialClassification({kind='other',role='focal',tags=[]}={}){
  const type=isMaterialKind(kind)?kind:'other',main=isMaterialRole(role)?role:'focal';
  return {classificationVersion:MATERIAL_TAXONOMY_VERSION,kind:type,...(type==='seal'?{nonConsumable:true}:{}),kindDetail:defaultKindDetail(type),
    role:main,secondaryRoles:[],contentCategories:[],layoutFits:[],
    ...Object.fromEntries(TAG_FIELDS.map(key=>[key,key==='tags'?boundedTags(tags):[]])),
    categoryEvidence:{kind:{source:'default'},kindDetail:{source:'default'},role:{source:'default'}},
    tagEvidence:{},tagGroupEvidence:{}};
}
export function userMaterialClassification(old,changes,{confirm=false}={}){
  const next={...old,...changes,classificationVersion:MATERIAL_TAXONOMY_VERSION};
  if(changes.kind&&changes.kind!==old.kind&&!Object.hasOwn(changes,'kindDetail'))next.kindDetail=defaultKindDetail(changes.kind);
  for(const key of ['secondaryRoles','contentCategories','layoutFits'])next[key]=unique(next[key]||[]);
  for(const key of TAG_FIELDS)next[key]=boundedTags(next[key]||[]);
  validateMaterialClassification(next);
  const categoryEvidence={...old.categoryEvidence},tagEvidence={...old.tagEvidence},
    tagGroupEvidence={...old.tagGroupEvidence};
  for(const key of CATEGORY_FIELDS)if(Object.hasOwn(changes,key)&&JSON.stringify(next[key])!==JSON.stringify(old[key]))
    categoryEvidence[key]={source:'user',confidence:1};
  if(changes.kind&&changes.kind!==old.kind&&!Object.hasOwn(changes,'kindDetail')&&old.kindDetail!=null)
    categoryEvidence.kindDetail={source:'user',confidence:1};
  for(const key of TAG_FIELDS)if(Object.hasOwn(changes,key)&&JSON.stringify(next[key])!==JSON.stringify(old[key])){
    tagEvidence[key]=Object.fromEntries(next[key].map(value=>[value,{source:'user',confidence:1}]));
    tagGroupEvidence[key]={source:'user'};
  }
  if(confirm){
    for(const key of CATEGORY_FIELDS)categoryEvidence[key]={source:'user',confidence:1};
    for(const key of TAG_FIELDS){
      tagEvidence[key]=Object.fromEntries(next[key].map(value=>[value,{source:'user',confidence:1}]));
      tagGroupEvidence[key]={source:'user'};
    }
  }
  if(old.kind!=='seal'&&next.kind==='seal'){
    next.nonConsumable=true;next.nonConsumableSource='category-default';
  }
  return {...next,categoryEvidence,tagEvidence,tagGroupEvidence};
}
const candidate=(value,isValid)=>typeof value==='string'&&isValid(value);
export function applyAIClassification(old,result){
  validateMaterialClassification(old);
  if(!result||typeof result!=='object'||typeof result.modelVersion!=='string'||!result.modelVersion)
    throw Error('AI 素材分类结果缺少模型版本');
  const next={...old},categoryEvidence={...old.categoryEvidence},tagEvidence={...old.tagEvidence},
    tagGroupEvidence={...old.tagGroupEvidence};
  const set=(key,value,valid)=>{
    if(!candidate(value,valid))return;
    next[key]=value;categoryEvidence[key]={source:'ai',modelVersion:result.modelVersion};
  };
  set('kind',result.kind,isMaterialKind);
  if(next.kind!==old.kind&&next.kindDetail!=null&&!isMaterialKindDetail(next.kindDetail,next.kind)){
    next.kindDetail=null;
    categoryEvidence.kindDetail={source:'ai',modelVersion:result.modelVersion};
  }
  if(result.kindDetail===null&&result.kind===next.kind){
    next.kindDetail=null;
    categoryEvidence.kindDetail={source:'ai',modelVersion:result.modelVersion};
  }else if(result.kind===next.kind){
    set('kindDetail',result.kindDetail,id=>isMaterialKindDetail(id,next.kind));
  }
  set('role',result.role,isMaterialRole);
  for(const [key,valid] of [['secondaryRoles',isMaterialRole],['contentCategories',isContentCategory],['layoutFits',isLayoutFit]]){
    if(!Array.isArray(result[key]))continue;
    const values=result[key].filter(item=>candidate(item,valid));
    next[key]=unique(values.filter(id=>key!=='secondaryRoles'||id!==next.role));
    categoryEvidence[key]={source:'ai',modelVersion:result.modelVersion};
  }
  for(const key of TAG_FIELDS){
    if(!Array.isArray(result[key]))continue;
    const incoming=result[key].filter(item=>typeof item==='string'&&item.trim()&&item.length<=80);
    next[key]=boundedTags(incoming);
    tagEvidence[key]=Object.fromEntries(next[key].map(value=>[value,{source:'ai',modelVersion:result.modelVersion}]));
    tagGroupEvidence[key]={source:'ai',modelVersion:result.modelVersion};
  }
  if(typeof result.title==='string'&&result.title.trim()&&result.title.length<=80){
    next.title=result.title.trim();next.titleEvidence={source:'ai',modelVersion:result.modelVersion};
  }
  const description=typeof result.description==='string'?directMaterialDescription(result.description):'';
  if(description&&result.description.length<=500){
    next.description=description;
    next.descriptionEvidence={source:'ai',modelVersion:result.modelVersion};
  }
  if(typeof result.templateUseNotes==='string'&&result.templateUseNotes.length<=300){
    next.templateUseNotes=result.templateUseNotes.trim();
    next.templateUseNotesEvidence={source:'ai',modelVersion:result.modelVersion};
  }
  next.categoryEvidence=categoryEvidence;next.tagEvidence=tagEvidence;
  next.tagGroupEvidence=tagGroupEvidence;
  next.autoOrganized=true;
  next.reviewStatus='ready';
  next.reviewStatusSource='ai';
  if(old.reclassificationPendingAt)delete next.reclassificationPendingAt;
  if(old.autoOrganizationPendingAt)delete next.autoOrganizationPendingAt;
  if(old.autoOrganizationAttempts)delete next.autoOrganizationAttempts;
  if(old.autoOrganizationFailedAt)delete next.autoOrganizationFailedAt;
  if(old.autoOrganizationLastError)delete next.autoOrganizationLastError;
  if(old.kind!=='seal'&&next.kind==='seal'){
    next.nonConsumable=true;next.nonConsumableSource='category-default';
  }
  return validateMaterialClassification(next);
}
