import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {createHash} from 'node:crypto';
import {resolveV2} from '../../src/material-taxonomy-v3-mappings.js';
import {isMaterialKind,isMaterialKindDetail,isMaterialRole,isContentCategory,isLayoutFit,tagGroups} from '../../src/material-taxonomy.js';
export const digest=s=>createHash('sha256').update(s).digest('hex');
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const own=(obj,k)=>Object.hasOwn(obj,k);
export function validateV3(a){
 check(object(a)&&a.classificationVersion===3&&isMaterialKind(a.kind)&&
  (a.kindDetail==null||isMaterialKindDetail(a.kindDetail,a.kind)),'v3 分类不合法');
 check(isMaterialRole(a.role)&&Array.isArray(a.secondaryRoles)&&a.secondaryRoles.every(x=>x!==a.role&&isMaterialRole(x)),'画面作用无效');
 check(Array.isArray(a.contentCategories)&&a.contentCategories.every(isContentCategory)&&
   Array.isArray(a.layoutFits)&&a.layoutFits.every(isLayoutFit),'内容或版面枚举无效');
 for(const [field] of tagGroups)check(Array.isArray(a[field])&&a[field].every(t=>typeof t==='string'&&t.trim()&&t.length<=80),'标签无效 '+field);
 check(a.templateUseNotes===undefined||typeof a.templateUseNotes==='string'&&a.templateUseNotes.length<=300,'模板说明无效');
 return a;
}
export function convertAsset(a){
 check(object(a)&&typeof a.id==='string'&&a.id,'素材缺少 ID');
 if(a.classificationVersion===3)return {value:validateV3(a),status:'current'};
 check(a.classificationVersion===2,'仅支持字典版本 2 → 3，禁止按版本号猜测');
 const m=resolveV2(a.kind,a.kindDetail);
 const ev={...a.categoryEvidence};
 check(a.categoryEvidence==null||object(a.categoryEvidence),'分类证据结构异常');
 for(const k of ['kind','kindDetail']){
   const before=a[k]??null;
   if(before===m[k])continue;
   const prev=ev[k]??{};
   check(object(prev),'证据字段异常');
   const origin=prev.source==='user'?'user':'migration';
   ev[k]={source:origin,originalId:before,priorEvidence:prev};
 }
 const value=validateV3({...a,kind:m.kind,kindDetail:m.kindDetail,classificationVersion:3,categoryEvidence:ev});
 return {value,status:'changed',reason:m.reason,from:a.kindDetail??a.kind,to:m.kindDetail??m.kind,
   userLocked:['kind','kindDetail'].filter(k=>ev[k]?.source==='user')};
}
// Store row, not the nested asset. A non-asset trash entry is never traversed.
export function convertRow(row){
 check(object(row)&&typeof row.store==='string'&&object(row.record),'非法 store/record');
 const {record:r,store}=row;
 if(!['assets','trash'].includes(store)||store==='trash'&&r.kind!=='asset')return {value:r,status:'skip'};
 check(r.id&&(!own(row,'id')||row.id===r.id),'行 ID 与记录 ID 不一致');
 const z=convertAsset(store==='trash'?r.item:r);
 return {...z,value:store==='trash'?{...r,item:z.value}:z.value};
}
export function plan(data){
 check(Array.isArray(data),'输入为 JSON 数组');
 const seen=new Set(),review=[],errors=[],counts={changed:0,current:0,skip:0,blocked:0},byType={};
 const rows=data.map((x,index)=>{
  const wrapped=object(x)&&own(x,'store')&&own(x,'record');
  const row=wrapped?x:{store:'assets',record:x};
  const id=row.record?.id, user=row.user_id??'',store=row.store;
  try{
   const key=JSON.stringify([user,store,id]);
   const z=convertRow(row);
   if(z.status!=='skip'){check(!seen.has(key),'重复主键');seen.add(key)}
   counts[z.status]++;
   if(z.status==='changed'){
    const route=z.from+' → '+z.to; byType[route]=(byType[route]||0)+1;
    if(z.reason)review.push({user,store,id,index,from:z.from,to:z.to,reason:z.reason,userLocked:z.userLocked});
   }
   return wrapped?{...x,record:z.value}:z.value;
  }catch(e){counts.blocked++;errors.push({index,user,store,id,error:e.message});return x}
 });
 return {rows,report:{total:data.length,...counts,needsReview:review.length,byType,review,errors}};
}
export function parseSafe(raw){
 return JSON.parse(raw,(key,v,ctx)=>{
  if(typeof v==='number'){
   check(Number.isFinite(v)&&(!Number.isInteger(v)||Number.isSafeInteger(v)),'存在不安全数字，请用文本 ID 或数据库原位补丁');
   check(Number(ctx.source)===v,'非法数值');
  }
  return v;
 });
}
function cli(args){
 const [mode,input,out]=args;
 check(args.length===3&&['--dry-run','--convert','--restore'].includes(mode),'node migrate-v3.mjs --dry-run|--convert input.json 新目录 或 --restore 转换目录 恢复文件.json');
 const save=(path,s)=>writeFileSync(path,s,{flag:'wx',mode:0o600});
 if(mode==='--restore'){
  const read=f=>readFileSync(join(input,f),'utf8'),a=read('original.json'),b=read('converted.json'),m=JSON.parse(read('report.json'));
  check(digest(a)===m.originalSHA256&&digest(b)===m.convertedSHA256,'备份或输出已改变，停止恢复');
  save(out,a);return;
 }
 const raw=readFileSync(input,'utf8'),data=parseSafe(raw);
 const {rows,report}=plan(data);
 report.originalSHA256=digest(raw);
 mkdirSync(out,{mode:0o700});
 if(mode==='--convert'&&!report.blocked){
  const again=plan(rows);
  check(!again.report.blocked&&!again.report.changed&&isDeepStrictEqual(rows,again.rows),'二次迁移不稳定');
  const result=JSON.stringify(rows,null,2)+'\n';
  report.convertedSHA256=digest(result);
  save(join(out,'original.json'),raw);save(join(out,'converted.json'),result);
 }
 save(join(out,'report.json'),JSON.stringify(report,null,2));
 const {review,errors,...summary}=report;console.log(JSON.stringify(summary));
 if(report.blocked)process.exitCode=2;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{cli(process.argv.slice(2))}catch(e){console.error(e.message);process.exitCode=1}
}
