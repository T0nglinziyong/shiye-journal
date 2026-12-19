import {randomUUID,timingSafeEqual} from 'node:crypto';
import {createTicketHandler} from '../cos-tickets.mjs';
import {ServiceError,object} from './errors.mjs';

const routes=new Map([['/api/cos','POST'],['/api/platform-health','GET'],
  ['/api/test-access','GET'],
  ['/api/storage-usage','GET'],['/api/admin-statistics','GET'],['/api/search','POST'],['/api/search-index','POST'],
  ['/api/realtime-notify','POST'],['/api/realtime-session','GET'],
  ['/api/job-prepare','POST'],['/api/job-submit','POST'],['/api/worker-notify','POST'],
  ['/api/creative-submit','POST'],['/api/creative-cancel','POST'],['/api/creative-worker-notify','POST'],
  ['/api/telemetry','POST'],['/api/account-reset','POST'],['/api/account-gc','POST']]);
routes.set('/api/classify-asset','POST');
routes.set('/api/classify-project','POST');
const eventCodes=new Set(['sync-failed','cos-ticket-failed','cos-put-failed',
  'image-decode-failed','app-start','api-failed']);
const safeBuild=value=>/^[a-f0-9]{7,40}$/.test(value||'')?value:null;

export function sanitizeTelemetry(input){
  if(!object(input)||!Array.isArray(input.events)||input.events.length>20)
    throw new ServiceError(400,'INVALID_TELEMETRY','诊断事件格式无效');
  return input.events.map(value=>{
    if(!object(value)||!eventCodes.has(value.event))throw new ServiceError(400,'INVALID_TELEMETRY','诊断事件类型未登记');
    return {event:value.event,status:Number.isInteger(value.status)&&value.status>=100&&value.status<=599?value.status:null,
      durationMs:Number.isFinite(value.durationMs)?Math.max(0,Math.min(600000,Math.round(value.durationMs))):null,
      count:Number.isInteger(value.count)?Math.max(0,Math.min(100000,value.count)):null,
      build:safeBuild(value.build)};
  });
}
export function createCloudBaseService({verifyUser,verifySession,cosReady=false,sign,rpc,searchService,
  inventory,garbageCollect,classifyAsset,realtimePublish,realtimeCredentials,jobLookup,creativeJobLookup,workerToken,
  testAllowedUsers=[],realtimeReady=false,build=null,logger=console.log,clock=Date.now,windows=new Map()}={}){
  if(typeof verifyUser!=='function')throw TypeError('CloudBase 身份验证器未配置');
  // Instance-local limits absorb bursts. Paid embedding limits are additionally
  // enforced in PostgreSQL by createSearchService; these are not a global quota.
  function accept(identity,route){
    const now=clock(),key=identity.userID+':'+route,limit=route==='/api/telemetry'?4:
      route==='/api/realtime-notify'?10:route==='/api/job-submit'?30:
      ['/api/classify-asset','/api/classify-project'].includes(route)?30:120;
    let window=windows.get(key);
    if(!window||window.until<=now){window={until:now+60000,count:0};windows.set(key,window);}
    if(++window.count>limit)throw new ServiceError(429,'RATE_LIMITED','请求过于频繁，请稍后重试');
    if(windows.size>2048)for(const [id,item] of windows){if(item.until<=now)windows.delete(id);if(windows.size<=1024)break;}
    if(windows.size>4096)windows.delete(windows.keys().next().value);
  }
  const log=record=>{try{logger(JSON.stringify(record));}catch{/* Logs do not own the request. */}};
  const validJobBody=body=>/^[a-f0-9-]{36}$/i.test(body?.jobId||'')&&
    Object.keys(body).every(key=>key==='jobId');
  async function wakeLegacyJob(body,requestId){
    if(!validJobBody(body))throw new ServiceError(400,'INVALID_JOB','任务编号无效');
    // Older main builds cannot refresh an expired CloudBase session. A job ID
    // is an unguessable wake capability only: this path reveals no job data,
    // and it cannot create, edit, complete, or cancel a task.
    accept({userID:'legacy-wake:'+body.jobId},'/api/job-submit');
    const job=await jobLookup(body.jobId);
    if(job?.status==='queued'){
      const notice=await realtimePublish('shiye-job',{type:'job_queued',jobId:body.jobId,eventId:requestId});
      if(notice?.subscribersMatched===false)
        throw new ServiceError(503,'WORKER_UNAVAILABLE','计算服务器暂未接入，任务已保存并将重试');
    }
    return {accepted:true};
  }
  return async function handle(event){
    const timing={};
    const timed=async(name,run)=>{
      const start=clock();
      try{return await run();}finally{timing[name]=clock()-start;}
    };
    const requestId=randomUUID(),started=clock();let status=500,code='INTERNAL',route='unknown';
    try{
      if(!object(event)||event.version!==1||!object(event.body??{})||
        Buffer.byteLength(JSON.stringify(event),'utf8')>280000)
        throw new ServiceError(400,'INVALID_ENVELOPE','请求格式或大小不符合当前协议');
      if(!routes.has(event.route))throw new ServiceError(404,'UNKNOWN_ROUTE','此 CloudBase 接口未部署');
      route=event.route;
      if(event.method!==routes.get(route))throw new ServiceError(405,'METHOD_NOT_ALLOWED','请求方法不允许');
      const token=/^Bearer ([A-Za-z0-9._~-]{20,8192})$/.exec(event.authorization||'')?.[1];
      if(!token){
        if(route==='/api/job-submit'){
          // Already queued jobs can be woken by their unguessable ID alone.
          // This never returns job data or changes its durable state.
          const body=await wakeLegacyJob(event.body,requestId);
          status=200;code='OK';return {version:1,status,body,requestId};
        }
        throw new ServiceError(401,'AUTH_REQUIRED','请先登录');
      }
      // Only a real upload prepares a session. No account, task or material
      // queries here. A later submit always performs the full owner checks.
      if(route==='/api/job-prepare'){
        if(event.body!=null)throw new ServiceError(400,'INVALID_JOB','预备请求无需参数');
        const session=await timed('sessionMs',()=>verifySession(token));
        if(!session?.userID)throw new ServiceError(401,'AUTH_REQUIRED','请先登录');
        accept(session,route);
        status=200;code='OK';return {version:1,status,body:{ready:true},requestId};
      }
      if(route==='/api/worker-notify'||route==='/api/creative-worker-notify'){
        const creative=route==='/api/creative-worker-notify';
        const actual=Buffer.from(token),expected=Buffer.from(workerToken||'');
        if(!expected.length||actual.length!==expected.length||!timingSafeEqual(actual,expected))
          throw new ServiceError(403,'WORKER_AUTH','计算服务器未获授权');
        const id=event.body?.jobId;
        if(!/^[a-f0-9-]{36}$/i.test(id||'')||Object.keys(event.body).some(key=>
          !['jobId','failure'].includes(key)))
          throw new ServiceError(400,'INVALID_JOB','任务编号无效');
        const failure=event.body.failure;
        if(failure!==undefined&&(!object(failure)||
          Object.keys(failure).some(key=>!['stage','code','attempt'].includes(key))||
          !['download','model','result','upload','commit','index','creative'].includes(failure.stage)||
          !/^[A-Z][A-Z0-9_]{2,79}$/.test(failure.code||'')||
          !Number.isInteger(failure.attempt)||failure.attempt<1||failure.attempt>3))
          throw new ServiceError(400,'INVALID_FAILURE','任务失败诊断无效');
        const job=await timed('lookupMs',()=>(creative?creativeJobLookup:jobLookup)(id));
        if(!job||!(creative?['queued','running','completed','failed','cancelled']:
          failure?['queued','failed']:['completed','failed']).includes(job.status))
          throw new ServiceError(409,'JOB_NOT_FINISHED','任务尚未完成');
        const reason=job.error_code||failure?.code||'UNKNOWN';
        if(failure||job.status==='failed')log({type:'shiye_task_failure',requestId,jobId:id,
          task:creative?'creative':job.kind||'compute',jobStatus:job.status,
          stage:failure?.stage||null,attempt:failure?.attempt||job.attempts||null,
          reason:/^[A-Z][A-Z0-9_]{2,79}$/.test(reason)?reason:'UNKNOWN'});
        if(job.status==='queued'){
          status=200;code='OK';return {version:1,status,body:{accepted:true},requestId};
        }
        const topic='shiye/users/'+encodeURIComponent(job.user_id)+'/sync';
        await timed('publishMs',()=>realtimePublish(topic,{type:creative?'creative_changed':'job_'+job.status,jobId:id,eventId:requestId,
          emittedAt:new Date(clock()).toISOString()}));
        status=200;code='OK';return {version:1,status,body:{accepted:true},requestId};
      }
      let identity;
      try{identity=route==='/api/job-submit'?await timed('authMs',()=>verifyUser(token)):await verifyUser(token);}catch(error){
        if(route==='/api/job-submit'&&error instanceof ServiceError&&error.status===401){
          const body=await wakeLegacyJob(event.body,requestId);
          status=200;code='OK';return {version:1,status,body,requestId};
        }
        throw error;
      }
      if(!identity?.userID){
        if(route==='/api/job-submit'){
          const body=await wakeLegacyJob(event.body,requestId);
          status=200;code='OK';return {version:1,status,body,requestId};
        }
        throw new ServiceError(401,'AUTH_REQUIRED','登录失效或账号未获授权');
      }
      accept(identity,route);
      let body;
      if(route==='/api/test-access'){
        if(!testAllowedUsers.includes(identity.userID))
          throw new ServiceError(403,'TEST_ACCESS_DENIED','此账号未获测试站访问权限');
        status=200;code='OK';body={allowed:true};
      }else if(route==='/api/cos'){
        const tickets=createTicketHandler({ready:cosReady,origins:[],authenticate:async()=>identity,sign});
        const outcome=await tickets({method:'POST',authorization:event.authorization,body:event.body});
        status=outcome.status;body=outcome.body;code=status===200?'OK':'COS_TICKET_REJECTED';
      }else if(route==='/api/platform-health'){
        let capabilities={schema:false,keyword:false,vector:false};
        let maintenance=false;
        try{const declared=await rpc('shiye_platform_capabilities_v1',token,{});
          capabilities={schema:declared?.schemaVersion===1,keyword:declared?.keyword===true,
            vector:declared?.vector===true&&searchService?.vectorEnabled===true};
        }catch(error){if(error.code!=='MIGRATION_REQUIRED')throw error;}
        try{const declared=await rpc('shiye_account_maintenance_capabilities_v1',token,{});
          maintenance=declared?.version===1&&declared?.reset===true&&declared?.gc===true;
        }catch(error){if(error.code!=='MIGRATION_REQUIRED')throw error;}
        status=200;code='OK';body={platform:'cloudbase',apiVersion:1,build:safeBuild(build),
          authentication:'verified',cos:{configured:cosReady},capabilities,
          realtime:{configured:realtimeReady,transport:'emqx-http'},
          classification:{configured:classifyAsset?.configured===true},
          images:'cloudbase-private-storage',logging:'structured-redacted',accountReset:maintenance};
      }else if(route==='/api/realtime-notify'){
        const input=event.body;
        if(input.type!=='sync_changed'||!['journal','materials','works','settings','all'].includes(input.scope)||
          (input.revision!==undefined&&(!Number.isSafeInteger(input.revision)||input.revision<0))||
          Object.keys(input).some(key=>!['type','scope','revision'].includes(key)))
          throw new ServiceError(400,'INVALID_REALTIME_EVENT','实时通知格式无效');
        if(!realtimeReady||typeof realtimePublish!=='function')
          throw new ServiceError(503,'REALTIME_UNAVAILABLE','实时通知尚未配置');
        // Identity is verified above; clients never select another account or topic.
        const topic='shiye/users/'+encodeURIComponent(identity.userID)+'/sync';
        const payload={type:'sync_changed',scope:input.scope,eventId:requestId,emittedAt:new Date(clock()).toISOString(),
          ...(input.revision===undefined?{}:{revision:input.revision})};
        body=await realtimePublish(topic,payload);status=200;code='OK';
      }else if(route==='/api/realtime-session'){
        if(typeof realtimeCredentials!=='function')
          throw new ServiceError(503,'REALTIME_UNAVAILABLE','实时订阅尚未配置');
        // CloudBase identity selects the topic. With a shared broker subscriber
        // the broker cannot enforce per-user reads; notifications carry no data.
        const credential=realtimeCredentials(identity.userID);
        if(!credential)throw new ServiceError(503,'REALTIME_ACCOUNT_UNAVAILABLE','此账号的实时订阅尚未开通');
        status=200;code='OK';body={
          endpoint:'wss://g9eb1e1c.ala.cn-hangzhou.emqxsl.cn:8084/mqtt',
          topic:'shiye/users/'+encodeURIComponent(identity.userID)+'/sync',
          username:credential.username,password:credential.password
        };
      }else if(route==='/api/creative-submit'||route==='/api/creative-cancel'){
        const id=event.body?.jobId;
        if(!/^[a-f0-9-]{36}$/i.test(id||'')||Object.keys(event.body).some(key=>key!=='jobId'))
          throw new ServiceError(400,'INVALID_JOB','任务编号无效');
        const job=await creativeJobLookup(id,token,identity.userID);
        if(!job)throw new ServiceError(404,'JOB_NOT_FOUND','任务不存在');
        if(route==='/api/creative-cancel'){
          const cancelled=await rpc('shiye_cancel_creative_job_v1',token,{p_id:id});
          body={id,status:cancelled.status};
          // Cancellation is committed before sending best-effort wakeups.
          try{await realtimePublish('shiye-job',{type:'creative_cancelled',jobId:id,eventId:requestId});}catch{}
          try{await realtimePublish('shiye/users/'+encodeURIComponent(identity.userID)+'/sync',{type:'creative_changed',jobId:id,eventId:requestId});}catch{}
        }else{
          if(['queued','running'].includes(job.status))await realtimePublish('shiye-job',{type:'creative_queued',jobId:id,eventId:requestId});
          body={id,status:job.status};
        }
        status=200;code='OK';
      }else if(route==='/api/job-submit'){
        const id=event.body?.jobId;
        if(!/^[a-f0-9-]{36}$/i.test(id||'')||Object.keys(event.body).some(key=>key!=='jobId'))
          throw new ServiceError(400,'INVALID_JOB','任务编号无效');
        const job=await timed('lookupMs',()=>jobLookup(id,token,identity.userID));
        if(!job)throw new ServiceError(404,'JOB_NOT_FOUND','任务不存在');
        if(job.status==='queued'||job.status==='running'){
          const notice=await timed('publishMs',()=>realtimePublish('shiye-job',{type:'job_queued',jobId:id,eventId:requestId}));
          if(notice?.subscribersMatched===false)
            throw new ServiceError(503,'WORKER_UNAVAILABLE','计算服务器暂未接入，任务已保存并将重试');
        }
        status=200;code='OK';body={id,status:job.status};
      }else if(route==='/api/storage-usage'){

        const database=await rpc('shiye_account_storage_v1',token,{});
        const cos=inventory?await inventory(identity):{inventoryComplete:false,reason:'未配置 COS 枚举'};
        status=200;code='OK';body={scope:'current-account',database,cos};
      }else if(route==='/api/admin-statistics'){
        if(identity.username!=='lzy')
          throw new ServiceError(403,'ADMIN_REQUIRED','仅管理员可查看账号统计');
        const report=await rpc('shiye_admin_statistics_v1',token,{});
        if(!report||typeof report!=='object'||Array.isArray(report)||!Array.isArray(report.accounts))
          throw new ServiceError(503,'STATISTICS_UNAVAILABLE','账号统计暂不可用');
        status=200;code='OK';body={scope:'all-accounts',...report};
      }else if(route==='/api/search'){
        body=await searchService.search(token,event.body);status=200;code='OK';
      }else if(route==='/api/search-index'){
        body=await searchService.index(token,event.body);status=200;code='OK';
      }else if(route==='/api/classify-asset'){
        if(Object.keys(event.body).some(key=>!['assetId','reclassify'].includes(key))||
          !event.body.assetId||event.body.reclassify!==undefined&&typeof event.body.reclassify!=='boolean'||
          typeof classifyAsset!=='function')
          throw new ServiceError(400,'INVALID_CLASSIFICATION_REQUEST','素材分类请求格式无效');
        body=await classifyAsset(token,identity.userID,event.body.assetId,{reclassify:event.body.reclassify===true});
        status=200;code='OK';
        if(realtimeReady)try{await realtimePublish('shiye/users/'+encodeURIComponent(identity.userID)+'/sync',
          {type:'sync_changed',scope:'materials',revision:body.revision,eventId:requestId});}catch{/* CloudBase write is authoritative. */}
      }else if(route==='/api/classify-project'){
        if(Object.keys(event.body).some(key=>key!=='projectId')||!event.body.projectId||
          typeof classifyAsset?.project!=='function')
          throw new ServiceError(400,'INVALID_CLASSIFICATION_REQUEST','作品整理请求格式无效');
        body=await classifyAsset.project(token,identity.userID,event.body.projectId);
        status=200;code='OK';
      }else if(route==='/api/account-reset'){
        const input=event.body;
        if(input.confirmation!=='清空账号'||
          !/^[a-f0-9-]{36}$/i.test(input.operation_id||'')||
          !/^[a-f0-9-]{36}$/i.test(input.expected_epoch||'')||
          !Number.isSafeInteger(input.expected_revision)||input.expected_revision<0)
          throw new ServiceError(400,'RESET_CONFIRMATION','账号清空确认或版本无效');
        if(typeof garbageCollect!=='function')
          throw new ServiceError(503,'GC_UNAVAILABLE','云存储回收尚未配置，账号资料未清空');
        body=await rpc('shiye_reset_account_v1',token,input);
        status=202;code='OK';
      }else if(route==='/api/account-gc'){
        if(typeof garbageCollect!=='function')
          throw new ServiceError(503,'GC_UNAVAILABLE','云存储回收尚未配置');
        body=await garbageCollect(token,identity.userID);
        status=200;code='OK';
      }else{
        const events=sanitizeTelemetry(event.body);
        for(const sample of events)log({type:'shiye_client_metric',requestId,...sample});
        status=200;code='OK';body={accepted:events.length};
      }
      if(!object(body))throw new ServiceError(502,'INVALID_RESPONSE','CloudBase 服务返回格式无效');
      return {version:1,status,body,requestId};
    }catch(error){
      const known=error instanceof ServiceError;
      status=known?error.status:503;code=known?error.code:'SERVICE_UNAVAILABLE';
      return {version:1,status,body:{error:known?error.message:'CloudBase 服务暂时不可用，请凭请求编号检查服务端配置',code},requestId};
    }finally{
      // Never log event, authorization, raw error messages, query text, object
      // keys or signed URLs. The request ID is enough to correlate diagnostics.
      const jobId=['/api/job-submit','/api/creative-submit','/api/worker-notify',
        '/api/creative-worker-notify'].includes(route)&&/^[a-f0-9-]{36}$/i.test(event?.body?.jobId||'')
        ?event.body.jobId:null;
      log({type:'shiye_api',requestId,route,status,code,jobId,...timing,
        durationMs:Math.max(0,Math.min(600000,clock()-started)),build:safeBuild(build)});
    }
  };
}
