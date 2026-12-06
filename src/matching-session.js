import {creativeJobProgress} from './background-creation-session.js';
import {creativeCompleteProgress} from './creative-progress.js';
import {generationProfile,creationMethod} from './creation-methods.js';
import {projectForReconstruction} from './image-workflow.js';
import {normalizeMatchingDirection} from './matching-directions.js';
import {localDeviceRecords} from './local-device-records.js';
import {usableProjectSnapshot} from './project-outbox-recovery.js';
import {selectJournalReferenceCases,loadJournalReferenceCases} from './journal-reference-catalog.js';
import {creativeRunParameters,createCreativeRunGuard,prepareCreativeRunInputs,creativeProgressText,hasCreativeSceneChange,createCreativeCheckpoint} from './ai-creation-session.js';
import {createMatchingCoverCache} from './matching-cover-cache.js';
import {prepareProjectScene} from './scene-v2.js';
import {isBlankEditableProject} from './editor-exit-policy.js';
import {generatedProjectTitle,shouldApplyGeneratedTitle} from './creative-project-title.js';
const ID='matching-session-v1';
const KEYS=['matchCreationMode','basket','coreIDs','excludedAssetIDs','matchCore','matchRatio','matchMode','matchPlacements','matchCanvasProject','matchStyle','matchStyles','matchPurposes','matchIntent','matchContentPolicy','matchPurpose','recommendFilter'];
export function creativeCompletionText(startedAt,completedAt=new Date().toISOString(),usage=null){
 const start=Date.parse(startedAt),finish=Date.parse(completedAt);
 const seconds=Number.isFinite(start)&&Number.isFinite(finish)?Math.max(1,Math.round((finish-start)/1000)):1;
 return creativeCompleteProgress(usage,usage?.totalMs??usage?.elapsedMs??seconds*1000);
}
export function matchingSnapshot(state,variants){return {id:ID,context:Object.fromEntries(KEYS.map(k=>[k,structuredClone(state[k])])),variants:structuredClone(variants)};}
export function restoreMatchingSession(record,state){
 if(!record)return [];
 for(const key of KEYS)if(record.context?.[key]!==undefined)state[key]=record.context[key];
 normalizeMatchingDirection(state);
 return (Array.isArray(record.variants)?record.variants:[])
  .filter(v=>v&&typeof v.id==='string')
  .flatMap(v=>{try{prepareProjectScene(v.project);}catch{return [];}return usableProjectSnapshot(v.project)?[v]:[];})
  .map(v=>v.status==='running'&&!v.project?.creativeTask?.id?{...v,status:'interrupted',progress:'页面曾关闭，生成已中断；已保留收到的完整步骤。'}:v);
}
export function variantDraftProject(variant,existing,newID){
 if(existing)return existing;
 const p=prepareProjectScene(structuredClone(variant.project));p.id=newID;p.isDraft=false;p.createdAt=p.updatedAt=new Date().toISOString();return p;
}
export function variantResultProject(variant,project=variant.project){
 const resultID=project.creativeCompletedJobs?.[variant.cloudJobID||variant.project.creativeTask?.id];
 return resultID&&project.drafts?.some(d=>d.id===resultID)?{...project,activeDraftID:resultID}:project;
}
export function createMatchingSession(c){
 let variants=[],queue=Promise.resolve(),controller=null,opening=false,lastSnapshot,ready=false;
 const listeners=new Set();let notifyFrame=0;
 const notify=()=>{
   if(notifyFrame)return;
   const schedule=globalThis.requestAnimationFrame||((fn)=>setTimeout(fn,16));
   notifyFrame=schedule(()=>{notifyFrame=0;for(const listener of listeners)listener();});
 };
 const device=c.deviceRecords||localDeviceRecords,account=()=>c.state.accountId||'browser';
 const covers=createMatchingCoverCache(c);
 const defaults=matchingSnapshot(c.state,[]).context;
 const save=()=>{if(!ready)return queue;const task=queue.then(async()=>{const record=matchingSnapshot(c.state,variants),snapshot=JSON.stringify(record);if(snapshot===lastSnapshot)return;await device.put(account(),record);lastSnapshot=snapshot;});queue=task.then(()=>{},()=>{});return task;};
 const archiveCompleted=async(variantID)=>{await queue;for(const v of variants.filter(v=>v.id===variantID&&v.status==='completed'&&!v.linkedProjectID)){if(v.linkedProjectID&&c.state.projects.some(p=>p.id===v.linkedProjectID))continue;const p=variantDraftProject(v,null,v.linkedProjectID||c.uid());await (p.isSnapshot?c.db.transaction(['projects'],tx=>tx.objectStore('projects').put(p)):c.db.stageProject(p));v.linkedProjectID=p.id;c.state.projects.push(p);
      try{await device.put(account(),matchingSnapshot(c.state,variants));}
      catch(error){console.warn('完成的作品已存入云端，本机搭配索引暂未保存',error);}}};
 const update=()=>{if(c.state.route==='matching')notify();};
 const discardFailedBlank=async v=>{
   if(v.status!=='failed'||!v.linkedProjectID||!isBlankEditableProject(v.project)||!c.discardBlankProject)return;
   if(await c.discardBlankProject(v.linkedProjectID)){v.linkedProjectID=null;await save();update();}
 };
 const progressFor=(v,owner)=>event=>{
   if(account()!==owner)return;
   v.progress=event.message;
   if(event.job){v.progressJob={status:event.job.status,progress:event.job.progress,error_code:event.job.error_code};v.progressReceivedAt=Date.now();}
   const first=event.jobID&&v.cloudJobID!==event.jobID;
   if(event.jobID){v.cloudJobID=event.jobID;v.linkedProjectID=v.project.id;}
   update();return first?save():undefined;
 };
 const resumeVariant=v=>{
   const owner=account();
   void c.backgroundCreation.resume(v.project,progressFor(v,owner)).then(async result=>{
     if(account()!==owner||!result)return;
     v.project=result.project;v.title=result.project.title;v.linkedProjectID=result.project.id;v.status='completed';v.completedAt=result.completedAt||new Date().toISOString();v.progress=creativeCompletionText(v.createdAt,v.completedAt,result.usage);await save();update();
   }).catch(async error=>{if(account()!==owner)return;v.status='failed';v.progress=error.message;await save();await discardFailedBlank(v);update();});
 };

 return {
  subscribe(listener){listeners.add(listener);return ()=>listeners.delete(listener);},
  variants:()=>variants,
  coverURL:variant=>covers.rasterize(variantResultProject(variant)),
  previewURL:variant=>c.backgroundCreation?.previewURL(variant.project.id)||null,
  async restore(){c.state.matchView={};c.state.creativePreviewVariantID=null;covers.clear();const record=await device.get(account(),ID);for(const key of KEYS)if(defaults[key]!==undefined)c.state[key]=structuredClone(defaults[key]);variants=restoreMatchingSession(record,c.state);lastSnapshot=JSON.stringify(matchingSnapshot(c.state,variants));ready=true;
    for(const v of variants){
      const saved=c.state.projects.find(p=>p.id===(v.linkedProjectID||v.project.id));
      if(saved?.creativeTask&&(!v.cloudJobID||v.cloudJobID===saved.creativeTask.id)){
        v.project.creativeTask=structuredClone(saved.creativeTask);v.linkedProjectID=saved.id;v.cloudJobID=saved.creativeTask.id;
        if(!saved.creativeCompletedJobs?.[v.cloudJobID]){v.status='running';v.progress='正在恢复后台任务';}
      }
      if(v.status==='running'&&v.project?.creativeTask?.id&&c.backgroundCreation)resumeVariant(v);
      else if(v.status==='failed')await discardFailedBlank(v);
    }
  },
  progress(v){if(v.status!=='running'||!v.progressJob)return v.progress;const job=v.progressJob;return creativeJobProgress({...job,progress:{...job.progress,elapsedMs:(job.progress?.elapsedMs||0)+Math.max(0,Date.now()-(v.progressReceivedAt||Date.now()))}});},
  closePreview(){c.state.creativePreviewVariantID=null;update();},
  cacheStats:covers.stats,
  persist:save,
  async importProject(p,{alreadyStored=false}={}){
   const verification=p.creationVerification;
   const reviewProgress=p.isSnapshot?'画面图片已导入快照；点击查看，图片不可逐层编辑。':verification?.preview==='mismatch'?'可编辑结构已导入，外部预览或清单有差异；请在拾页核对实际画面和正文。':verification?.preview==='unverified'?'可编辑结构已导入并通过当前规则校验；预览与正文尚待在拾页内复核。':'可编辑结果已导入，返回时会自动保存到手帐。';
   const v={id:c.uid(),title:p.title,createdAt:new Date().toISOString(),status:'completed',progress:reviewProgress,project:structuredClone(p),linkedProjectID:p.id};
   const task=queue.then(async()=>{
    const next=[v,...variants],record=matchingSnapshot(c.state,next);
    if(!alreadyStored)await (p.isSnapshot?c.db.transaction(['projects'],tx=>tx.objectStore('projects').put(p)):c.db.stageProject(p));
    // A device-only matching index must not mask the success of a committed
    // cloud project. Show and retain the real work even if local storage fills.
    try{await device.put(account(),record);lastSnapshot=JSON.stringify(record);}
    catch(error){console.warn('完成作品已保存，搭配页本地索引待恢复',error);}
    variants=next;c.state.projects.push(p);update();return v;
   });
   queue=task.then(()=>{},()=>{});
   return task;
  },
  async reflectProject(p){const v=variants.find(item=>item.linkedProjectID===p?.id);if(!v)return;
    v.project=structuredClone(p);v.title=p.title;
    try{await save();}catch(error){console.warn('云端作品已保存，本机搭配记录待重试',error);}
    update();
  },
  async restoreDeleted(id){
    const v=variants.find(row=>row.id===id);
    if(!v||v.status!=='completed'||!v.linkedProjectID||c.state.projects.some(p=>p.id===v.linkedProjectID))return false;
    const recovered=variantDraftProject(v,null,v.linkedProjectID);
    const trashEntries=(c.state.trash||[]).filter(row=>row.kind==='project'&&row.item?.id===recovered.id);
    await c.db.transaction(['projects','meta','trash'],tx=>{
      tx.objectStore('meta').delete('tombstone:projects:'+recovered.id);
      for(const row of trashEntries)tx.objectStore('trash').delete(row.id);
      tx.objectStore('projects').put(recovered);
    });
    c.state.trash=c.state.trash.filter(row=>!trashEntries.includes(row));
    c.state.projects.push(recovered);
    await save();update();return true;
  },
  stop(){controller?.abort(Error('已停止创作，成功步骤已保留'));const v=variants.find(v=>v.status==='running'&&v.project?.creativeTask?.id);if(v&&c.backgroundCreation)void c.backgroundCreation.cancel(v.project.creativeTask.id).catch(error=>c.toast(error.message));},
  async reset(clearContext=()=>{}){const before=matchingSnapshot(c.state,variants),saved=variants;clearContext();variants=[];try{await save();covers.clear();}catch(error){variants=saved;restoreMatchingSession(before,c.state);throw error;}controller?.abort(Error('已重新搭配'));},
  async open(id){const v=variants.find(x=>x.id===id);if(!v||opening)return;if(v.status==='running'){c.state.creativePreviewVariantID=v.id;update();return;}if(v.status==='failed'&&isBlankEditableProject(v.project)){c.toast('这次创作尚未生成画面；请重新创作');return;}opening=true;try{await queue;await c.flushSave();let existing=c.state.projects.find(p=>p.id===v.linkedProjectID);if(existing?.projectDocumentPath){existing=await c.db.completeProject(existing);c.state.projects=c.state.projects.map(p=>p.id===existing.id?existing:p);}if(v.linkedProjectID&&!existing){c.toast('这份作品已被删除，必须主动选择恢复后才能打开');return;}if(v.project.isSnapshot){c.state.previewProjectID=existing?.id||v.project.id;c.route('projectPreview');return;}const p=variantDraftProject(v,existing,c.uid());if(!existing)await c.db.stageProject(p);v.linkedProjectID=p.id;
    await device.put(account(),matchingSnapshot(c.state,variants));
    if(!existing)c.state.projects.push(p);p.activeDraftID=variantResultProject(v,p).activeDraftID;c.state.activeProject=p;c.state.activeDraft=p.activeDraftID;c.state.offlineEditingReturnID=p.id;c.state.selected=null;c.state.undo=[];c.state.redo=[];c.state.tool='select';c.state.zoom=1;c.route('editor');}finally{opening=false;}},
  async rebuild(id){
   const snapshot=c.state.projects.find(p=>p.id===id)||variants.find(v=>v.id===id)?.project;
   if(!snapshot?.imageCreation)throw Error('此画面缺少原始素材任务，不能自动重建');
   return this.generate({snapshot});
  },
  async generate({snapshot:referenceSnapshot=null}={}){
   if(controller){c.toast('已有方案正在创作，请先停止或等待完成');return;}
   const mode=referenceSnapshot?'hybrid':creationMethod(c.state.matchCreationMode),cfg={...structuredClone(c.state.aiSettings),...generationProfile(mode)};
   if(mode==='hybrid'&&!cfg.key)throw Error('请先在设置 → AI 与创作中保存 API 密钥；导出给网页 GPT 不需要 Key');
   if(mode==='hybrid'&&!c.supportsVision(cfg))throw Error('混合模式的重建需要可看图模型；可改为导出给网页版 GPT');
   const assetsSnapshot=structuredClone(c.state.assets),p=referenceSnapshot?projectForReconstruction(referenceSnapshot,assetsSnapshot):c.createProject(),ids=[...p.candidateAssetIDs],findAsset=id=>assetsSnapshot.find(a=>a.id===id);
   p.creationMode=mode;let referenceImage=null;

   const v={id:c.uid(),title:'方案 '+(variants.length+1),createdAt:new Date().toISOString(),status:'running',progress:'正在准备素材预览…',project:p};variants.unshift(v);const run=new AbortController();controller=run;let recorder,checkpointFailed=false;
   const accountID=c.state.accountId;
   const ensureAccount=createCreativeRunGuard({accountID,ids,assets:assetsSnapshot,getAccount:()=>c.state.accountId,getAsset:id=>c.state.assets.find(a=>a.id===id),signal:run.signal});
   const checkpoints=createCreativeCheckpoint({getProject:()=>p,targetDraftID:p.activeDraftID,expectedDraft:p.drafts[0],newDraftID:c.uid,persist:async()=>save()});
   update();
   try {
    await save();ensureAccount();
    if(mode==='edit'){
      const result=await c.backgroundCreation.generate({project:p,draft:p.drafts[0],assets:assetsSnapshot,ids,prompt:p.intent||'',onProgress:progressFor(v,account()),signal:run.signal});
      ensureAccount();v.project=result.project;v.title=result.project.title;v.linkedProjectID=result.project.id;v.status='completed';v.completedAt=result.completedAt||new Date().toISOString();v.progress=creativeCompletionText(v.createdAt,v.completedAt,result.usage);await save();update();return;
    }
    if(mode!=='edit'){
     let snapshot=referenceSnapshot;
     if(!snapshot){
      const blob=await c.generatePageImage({settings:{...cfg,includeThumbnails:true},project:p,draft:p.drafts[0],assets:assetsSnapshot,ids,theme:p.intent||'',createImage:c.modelImage,signal:run.signal,onProgress:message=>{v.progress=message;notify();}});
      ensureAccount();snapshot=await c.saveGeneratedImageSnapshot(blob,p);
     }
     ensureAccount();v.project=snapshot;v.linkedProjectID=snapshot.id;v.sourceSnapshotID=snapshot.id;await save();
     if(mode==='draw'){v.status='completed';v.progress='成品图片已保存为快照；可能重绘素材，不能逐层编辑。';return;}
     referenceImage=await c.modelImage({id:snapshot.id,blobId:snapshot.snapshotBlobId},null,1536,false);ensureAccount();
     if(!referenceImage)throw Error('原图已保留，但重建参考图读取失败');
     p.sourceSnapshotID=snapshot.id;p.reconstruction={version:1,status:'candidate',sourceSnapshotID:snapshot.id,review:'pending',limitations:['GPT 按参考图重新构造，不能保证逐像素一致；请核对未还原细节。']};
     v.project=p;v.linkedProjectID=null;
     v.progress='原始成图已保存，正在按真实素材重建可编辑候选…';await save();notify();
    }
    recorder=await c.createAIRecorder({db:c.db,model:cfg.model,key:cfg.key,accountId:c.state.accountId||'browser'});const vision=c.supportsVision(cfg);
    const {images}=await prepareCreativeRunInputs({assets:assetsSnapshot,ids,settings:{...cfg,supportsVision:vision},createImage:c.modelImage,guard:ensureAccount});
    let steps='';const output=await c.runCreativeAgent({...creativeRunParameters({project:p,draft:p.drafts[0],assets:assetsSnapshot,ids,settings:{...cfg,deliveryMode:'tools',generationMode:'agent'},prompt:p.intent||''}),referenceImage,images,request:recorder.request,signal:run.signal,
     onResponse:recorder.response,
     onScene:vision?async d=>{ensureAccount();return (await c.rasterize(d,.7)).toDataURL('image/jpeg',.8);}:undefined,
     onFinalScene:async d=>{ensureAccount();return (await c.rasterize(d,Math.min(1.6,2000/Math.max(d.canvas.width,d.canvas.height)))).toDataURL('image/jpeg',.88);},
     onInspection:vision?async data=>{ensureAccount();const parts=[];for(const m of data?.materials||[]){const a=findAsset(m.assetID);if(a){const url=await c.modelImage(a,m.cropRect);if(url)parts.push({type:'text',text:m.key+' 的局部预览'},{type:'image_url',image_url:{url}});}}return parts;}:undefined,
     onProgress:progress=>{v.progress=steps+creativeProgressText(progress);notify();},
     onTurn:async({turn,results,draft})=>{
      ensureAccount();
      steps+='第 '+turn+' 轮\n'+results.map(r=>(r.ok?'✓':'×')+' '+r.detail).join('\n')+'\n';v.progress=steps;
      try{if(hasCreativeSceneChange(results))await checkpoints.commit(draft);else await save();}catch(error){checkpointFailed=true;throw error;}
      update();
      // Diagnostics are optional. A failed log must not discard a successful
      // scene or trigger a replay of already committed material operations.
      try{await recorder.turn(turn,results,draft);}catch{v.progress+='\n诊断记录未保存；本轮画面已可靠暂存。';update();}
     }
    });
    ensureAccount();
    if(mode==='hybrid'&&!output.draft?.layers?.length)throw Error('重建未产生可编辑图层；原始成图已保留，未保存空候选');
    await checkpoints.commit(output.draft);p.aiGenerated=true;p.deliveryMode='tools';
    if(shouldApplyGeneratedTitle(p))p.title=generatedProjectTitle(output.draft)||p.title;
    v.title=p.title;
    if(mode==='hybrid'){v.project=p;v.linkedProjectID=null;v.progress+='\n已生成可编辑候选；原始成图独立保留，细节仍需核对。';}
    {v.status='completed';await archiveCompleted(v.id);v.progress+='\n结构已完成，已自动保存到草稿。'+(output.draft.agentRun?.visualReview==='model-reviewed'?'GPT 已看过最终画面；这不是人工审美验收。':'最终视觉尚未完成复核。')+'点击方案继续编辑。';}
    v.status='completed';
   }catch(error){v.status=run.signal.aborted?'stopped':'failed';v.progress+='\n'+String(error.message||'创作失败').replace(/sk-[A-Za-z0-9_-]+/g,'[REDACTED]')+(checkpointFailed?'。本轮暂存失败，画面仍在当前页面；暂勿关闭。':'。已暂存的完整步骤仍保留。');
     if(v.status==='failed')try{await discardFailedBlank(v);}catch(cleanupError){console.warn('空白失败方案清理待重试',cleanupError?.message);}}
   finally {
    if(c.state.accountId===accountID)await recorder?.finish(v.status).catch(()=>{});
    if(controller===run)controller=null;
    if(c.state.accountId===accountID){await save();update();}
   }
  }
 };
}
