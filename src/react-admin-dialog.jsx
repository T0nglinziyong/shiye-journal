import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {createStorageUsageController,formatStorageBytes as bytes} from './storage-usage-ui.js';
import {cloudApiRequest} from './cloud-api-origin.js';
const publicSite=import.meta.env?.VITE_SHIYE_SITE_MODE==='public';

function AdminFrame({title,onClose,children,wide=false}){
 const closeRef=useRef(onClose);closeRef.current=onClose;
 useEffect(()=>{const handler=event=>{if(event.key==='Escape')closeRef.current();};
   document.addEventListener('keydown',handler);
   return ()=>document.removeEventListener('keydown',handler);},[]);
 return createPortal(<div className="cloud-admin-backdrop" onMouseDown={event=>{
    if(event.target===event.currentTarget)onClose();}}>
   <section className="cloud-admin-panel" role="dialog" aria-modal="true" aria-label={title}
     style={{overflow:'auto',maxHeight:'90vh',width:wide?'min(1180px,calc(100vw - 32px))':undefined,
       maxWidth:wide?1180:750}}>
     <div className="cloud-admin-heading"><h2>{title}</h2><button type="button" className="btn mini" onClick={onClose}>关闭</button></div>
     {children}
   </section></div>,document.body);
}
export function StorageUsageDialog({onClose,inline=false}){
 const controller=useRef(createStorageUsageController()).current;
 const [report,setReport]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const load=async()=>{
   if(busy)return;
   setBusy(true);setError('');
   try{setReport(await controller.getUsage());}
   catch(cause){setError(cause.code==='MIGRATION_REQUIRED'?
     publicSite?'资料统计暂不可用，请稍后重试。':'账号容量统计尚未启用：管理员需执行 deploy/cloudbase/006-account-usage.sql。':
     cause.message||'CloudBase 存储统计暂不可用');}
   finally{setBusy(false);}
 };
 useEffect(()=>{void load();},[]);
 const db=report?.database;
 const cos=report?.cos;
 const filesComplete=cos?.inventoryComplete===true;
 const imageBytes=cos?.groups&&Number(cos.groups.original?.bytes||0)+Number(cos.groups.derivative?.bytes||0);
 const fileBytes=cos?.totalBytes!=null&&Number.isFinite(Number(cos.totalBytes))?Number(cos.totalBytes):null;
 if(publicSite){const content=<>
  <p className="cloud-usage-note">当前账号的素材和云端文件用量；文件总量是已用空间，不是套餐额度。</p>
  <div className="actions"><button type="button" className="btn" disabled={busy} onClick={()=>void load()}>{busy?'正在更新…':'刷新'}</button></div>
  {error?<p role="alert">{error}</p>:null}
  {db?<div className="cloud-usage-cards">
    <div><strong>{Number(db.assetCount||0).toLocaleString()}</strong><span>件素材</span></div>
    <div><strong>{imageBytes==null?'待统计':`${filesComplete?'':'≥ '}${bytes(imageBytes)}`}</strong><span>图片文件</span></div>
    <div><strong>{fileBytes==null?'待统计':`${filesComplete?'':'≥ '}${bytes(fileBytes)}`}</strong><span>云端文件合计</span></div>
    <div><strong>{Number(db.recordCount||0).toLocaleString()}</strong><span>条资料记录</span></div>
  </div>:null}
  {cos&&!filesComplete?<p className="cloud-usage-note">云端文件统计尚未完成，显示的是已查到的部分。</p>:null}
 </>;
 return inline?content:<AdminFrame title="我的资料概览" onClose={onClose}>{content}</AdminFrame>;}
 return <AdminFrame title="CloudBase 账号容量" onClose={onClose}>
  <p>仅统计当前登录账号的数据库元数据；JSON 逻辑字节不代表实际计费表空间。云存储用量请查看 CloudBase 套餐用量。</p>
  <div className="actions"><button type="button" className="btn" disabled={busy} onClick={()=>void load()}>{busy?'核对中…':'刷新统计'}</button></div>
  {error?<p role="alert">{error}</p>:null}
  {db?<section data-db><h3>CloudBase PostgreSQL · 当前账号</h3>
    <p>元数据记录：{Number(db.recordCount||0).toLocaleString()} 条</p>
    <p>素材：{Number(db.assetCount||0).toLocaleString()} · 作品：{Number(db.projectCount||0).toLocaleString()} · 图片引用：{Number(db.blobReferenceCount||0).toLocaleString()}</p>
    <p>JSON 逻辑字节：{bytes(db.metadataJSONBytes)}</p></section>:null}
  <p>此界面仅只读；不会清理图片、删除记录或修改待同步队列。</p>
 </AdminFrame>;
}
export function AdminStatisticsPage({onClose}){
 const [report,setReport]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [query,setQuery]=useState('');
 const load=async()=>{
   setBusy(true);setError('');
   try{
     const response=await cloudApiRequest('/api/admin-statistics',{method:'GET',cache:'no-store'});
     const data=await response.json();
     if(!response.ok)throw Error(data.error||'统计暂不可用');
     setReport(data);
   }catch(cause){setReport(null);setError(cause.message||'统计暂不可用');}
   finally{setBusy(false);}
 };
 useEffect(()=>{void load();},[]);
 const rows=(report?.accounts||[]).filter(row=>String(row.username||'').toLocaleLowerCase()
   .includes(query.trim().toLocaleLowerCase()));
 const count=value=>Number(value||0).toLocaleString();
 return <AdminFrame title="管理员统计" onClose={onClose} wide>
   <div className="admin-statistics-toolbar"><span>{report?`共 ${count(report.accountCount)} 个账号`:busy?'正在读取统计…':'统计暂不可用'}</span>
     <button type="button" className="btn" disabled={busy} onClick={()=>void load()}>{busy?'正在更新…':'刷新'}</button></div>
   {error?<p role="alert">{error}</p>:null}
   {report?<><div className="cloud-usage-cards admin-statistics-cards">
     <div><strong>{count(report.accountCount)}</strong><span>账号</span></div>
     <div><strong>{count(report.materialCount)}</strong><span>素材</span></div>
     <div><strong>{count(report.intakeQuantity)}</strong><span>入库数量</span></div>
     <div><strong>{count(report.outflowQuantity)}</strong><span>消耗数量</span></div>
   </div>
   <label className="admin-statistics-search">查找账号<input type="search" value={query}
     onChange={event=>setQuery(event.target.value)} placeholder="用户名"/></label>
   <div className="admin-statistics-table-wrap"><table className="admin-statistics-table">
     <thead><tr><th>账号</th><th>注册时间</th><th>素材种类</th><th>系列</th><th>作品</th><th>入库数量</th><th>消耗数量</th><th>最近录入</th></tr></thead>
     <tbody>{rows.map(row=><tr key={row.username}>
       <th scope="row">{row.username}</th><td>{row.createdAt?new Date(row.createdAt).toLocaleDateString('zh-CN'):'—'}</td>
       <td>{count(row.materialCount)}</td><td>{count(row.seriesCount)}</td><td>{count(row.projectCount)}</td>
       <td>{count(row.intakeQuantity)}</td><td>{count(row.outflowQuantity)}</td>
       <td>{row.lastMaterialAt?new Date(row.lastMaterialAt).toLocaleDateString('zh-CN'):'—'}</td>
     </tr>)}</tbody></table></div>
   </>:null}
 </AdminFrame>;
}
export function PlatformHealthDialog({onClose}){
 const [report,setReport]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{let alive=true;setBusy(true);
  void cloudApiRequest('/api/platform-health',{method:'GET'})
    .then(async response=>{const data=await response.json();if(!response.ok)throw Error(data.error||'云函数不可用');if(alive)setReport(data);})
    .catch(cause=>{if(alive)setError(cause.message);}).finally(()=>{if(alive)setBusy(false);});
  return ()=>{alive=false;};},[]);
 return <AdminFrame title="CloudBase 平台状态" onClose={onClose}>
   {busy?<p>正在核验登录、云函数和数据库能力…</p>:null}
   {error?<p role="alert">{error}。请检查 shiye-api 的服务端日志。</p>:null}
   {report?<><p>服务：{report.platform} · 版本：{report.build||'未登记'}</p>
      <p>图片存储：CloudBase 私有云存储（由浏览器登录会话授权）</p>
      <p>关键词索引：{report.capabilities?.keyword?'已启用':'待应用 SQL 迁移'}</p>
      <p>pgvector 语义检索：{report.capabilities?.vector?'后端已具备条件':'未启用（需 Embedding 模型与数据库索引）'}</p>
      <p>云端素材识别：{report.classification?.configured?'已配置':'未配置'}</p>
      <p>账号清空：{report.accountReset?'接口已部署；执行时仍须二次确认和数据库版本核对':'尚未部署'}</p>
      <p>日志：云函数脱敏结构化日志，查看 CloudBase 日志监控。</p></>:null}
 </AdminFrame>;
}
