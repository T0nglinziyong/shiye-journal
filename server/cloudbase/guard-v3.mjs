// Server-side response validation. Call before adding modelVersion or writing any field.
import {isMaterialKind,isMaterialKindDetail,isMaterialRole,isContentCategory,layoutFits,tagGroups} from '../../src/material-taxonomy.js';
const fail=k=>{throw Error('智能分类字段非法 '+k)};
const obj=o=>o&&typeof o==='object'&&!Array.isArray(o);
const choice=(value,valid,k)=>{if(typeof value!=='string'||!valid(value))fail(k)};
const fits=new Set(layoutFits.map(([x])=>x));
export function guardClassification(r){
 if(!obj(r)||typeof r.digitalMaterial!=='boolean')fail('digitalMaterial');
 const fields=['title','description','templateUseNotes','digitalMaterial','kind','kindDetail',
  'role','secondaryRoles','contentCategories','layoutFits',...tagGroups.map(([key])=>key)];
 if(Object.keys(r).length!==fields.length||fields.some(key=>!Object.hasOwn(r,key)))fail('fields');
 for(const [k,n] of [['title',80],['description',500],['templateUseNotes',100]]){
  if(typeof r[k]!=='string'||r[k].length>n||k==='title'&&!r[k].trim())fail(k);
 }
 choice(r.kind,isMaterialKind,'kind');
 choice(r.role,isMaterialRole,'role');
 if(r.kindDetail!==null){
  choice(r.kindDetail,id=>isMaterialKindDetail(id,r.kind),'kindDetail');
 }
 for(const [k,valid,max] of [['secondaryRoles',id=>isMaterialRole(id)&&id!==r.role,2],
  ['contentCategories',isContentCategory,3],['layoutFits',id=>fits.has(id),4]]){
   if(!Array.isArray(r[k])||r[k].length>max)fail(k);
   for(const c of r[k])choice(c,valid,k);
   if(new Set(r[k]).size!==r[k].length)fail(k);
 }
 if(r.contentCategories.length>1&&r.contentCategories.some(c=>c.id==='none'))fail('contentCategories');
 for(const [k] of tagGroups){
  if(!Array.isArray(r[k])||r[k].length>8||r[k].some(t=>typeof t!=='string'||
   !t.trim()||t.length>80))fail(k);
 }
 return r;
}
