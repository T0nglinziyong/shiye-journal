// Server-side response validation. Call before adding modelVersion or writing any field.
import {isMaterialKind,isMaterialKindDetail,isMaterialRole,isContentCategory,layoutFits,tagGroups} from '../../src/material-taxonomy.js';
const fail=k=>{throw Error('智能分类字段非法 '+k)};
const conf=c=>Number.isFinite(c)&&c>=0&&c<=1;
const obj=o=>o&&typeof o==='object'&&!Array.isArray(o);
const choice=(o,valid,k)=>{if(!obj(o)||!valid(o.id)||!conf(o.confidence))fail(k)};
const fits=new Set(layoutFits.map(([x])=>x));
export function guardClassification(r){
 if(!obj(r)||typeof r.digitalMaterial!=='boolean')fail('digitalMaterial');
 const fields=['title','titleConfidence','description','descriptionConfidence',
  'templateUseNotes','templateUseNotesConfidence','digitalMaterial','kind','kindDetail',
  'role','secondaryRoles','contentCategories','layoutFits',...tagGroups.map(([key])=>key)];
 if(Object.keys(r).length!==fields.length||fields.some(key=>!Object.hasOwn(r,key)))fail('fields');
 for(const [k,n] of [['title',80],['description',500],['templateUseNotes',100]]){
  if(typeof r[k]!=='string'||r[k].length>n||k==='title'&&!r[k].trim()||!conf(r[k+'Confidence']))fail(k);
 }
 choice(r.kind,isMaterialKind,'kind');
 choice(r.role,isMaterialRole,'role');
 if(r.kindDetail!==null){
  choice(r.kindDetail,id=>isMaterialKindDetail(id,r.kind.id),'kindDetail');
  if(r.kindDetail.confidence>r.kind.confidence||r.kindDetail.confidence<.6)fail('kindDetail');
 }
 for(const [k,valid,max] of [['secondaryRoles',id=>isMaterialRole(id)&&id!==r.role.id,2],
  ['contentCategories',isContentCategory,3],['layoutFits',id=>fits.has(id),4]]){
   if(!Array.isArray(r[k])||r[k].length>max)fail(k);
   for(const c of r[k])choice(c,valid,k);
   if(new Set(r[k].map(c=>c.id)).size!==r[k].length)fail(k);
 }
 if(r.contentCategories.length>1&&r.contentCategories.some(c=>c.id==='none'))fail('contentCategories');
 for(const [k] of tagGroups){
  if(!Array.isArray(r[k])||r[k].length>4||r[k].some(t=>!obj(t)||typeof t.value!=='string'||
   !t.value.trim()||t.value.length>80||!conf(t.confidence)))fail(k);
 }
 return r;
}
