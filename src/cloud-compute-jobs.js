import {cloudClient,cloudStorage,requireCloudUser} from './cloud-session.js';
import {cloudApiRequest} from './cloud-api-origin.js';
import {boundedMap} from './bounded-map.js';
import {decodeSamMaskAlpha,decodeSamMaskBits} from './sam-mask-bits.js';

// Enable in a build only after the owner-scoped result column is installed.
const inlineResults=import.meta.env?.VITE_SHIYE_INLINE_RESULTS==='true';
const bucket=()=>cloudStorage().from('shiye-private');
const uuid=/^[a-f0-9-]{36}$/i;
const unwrap=(result,label)=>{
  if(result?.error)throw Object.assign(Error(label+'失败：'+result.error.message),
    {status:result.status??result.error.status??503});
  return result?.data;
};
const file=(blob)=>blob instanceof Blob&&blob.size>0;
// One best-effort prepare per upload burst. No timer, task or database read.
let preparedAt=-Infinity;
export function prepareCompute(){
  const now=performance.now();
  if(now-preparedAt<120000)return;
  preparedAt=now;
  void cloudApiRequest('/api/job-prepare',{method:'POST'}).catch(()=>{});
}
// A resumed job must be checked immediately. Only defer the first read
// when this tab has just submitted it and can receive an early MQTT notice.
const freshJobs=new Map(),pendingWakes=new Set();
function trackNewJob(id,ms,userID,inline=false){
  if(freshJobs.size>=128)freshJobs.delete(freshJobs.keys().next().value);
  freshJobs.set(id,{userID,inline,until:performance.now()+ms,resultPath:userID+'/compute/'+id+'/result.json'});
}
function wakeComputeJob(jobId,label){
  pendingWakes.add(jobId);
  // The durable enqueue has already succeeded. Start the MQTT hint without
  // holding the photo workflow on another HTTP round trip; the waiter has a
  // bounded retry if this best-effort hint is lost.
  void cloudApiRequest('/api/job-submit',{method:'POST',body:JSON.stringify({jobId})})
    .then(response=>{if(!response.ok)throw Error('唤醒请求未被接收：HTTP '+response.status);})
    .catch(error=>console.warn(label+'实时唤醒暂不可用',error?.message))
    .finally(()=>pendingWakes.delete(jobId));
}

export async function submitSegmentationJob(correctedBlob,{model,pointsPerSide=24,cropNLayers=1,
  granularity='balanced',kind='material-recognition',box=null,sourceJobId=null,recreateInput=null,
  refineMaskBlob=null,encodePage=null,
  preprocessing={illumination:false,denoise:false,localContrast:false}}={}){
  if((!sourceJobId&&!file(correctedBlob))||
    (sourceJobId&&(!uuid.test(sourceJobId)||kind!=='material-segmentation'))||
    !['fastsam-sam2-small','sam2-tiny','sam2-small','sam2-large'].includes(model)||
    ![8,12,16,24,32].includes(Number(pointsPerSide))||![0,1,2].includes(Number(cropNLayers))||
    !['coarse','balanced','fine'].includes(granularity)||
    !['material-recognition','material-segmentation'].includes(kind)||
    !preprocessing||['illumination','denoise','localContrast'].some(key=>typeof preprocessing[key]!=='boolean')||
    (kind==='material-segmentation'&&(!Array.isArray(box)||box.length!==4||
      !box.every(Number.isInteger)||box[0]<0||box[1]<0||box[2]<=box[0]||box[3]<=box[1]))||
    (refineMaskBlob!==null&&(kind!=='material-segmentation'||!file(refineMaskBlob)||sourceJobId)))
    throw Error('分割模型或参数无效');
  const [user,uploadBlob]=await Promise.all([requireCloudUser(),
    kind==='material-recognition'&&model==='fastsam-sam2-small'&&encodePage?encodePage():correctedBlob]);
  const id=crypto.randomUUID(),inputPath=`${user.id}/compute/${id}/input.png`;
  prepareCompute();
  let copiedFrom;
  if(sourceJobId){
    // CloudBase checks SELECT on the source and INSERT on this new job path.
    // A corrected page already uploaded for automatic recognition need not
    // travel from the phone again when the user adjusts a box.
    try{unwrap(await bucket().copy(`${user.id}/compute/${sourceJobId}/input.png`,inputPath,{upsert:false}),'识别输入复制');copiedFrom=sourceJobId;}
    catch(error){
      // Old scratch inputs expire. An open import page can still make a new
      // manual correction from its local rectified bitmap.
      if(![400,404].includes(Number(error?.status))||typeof recreateInput!=='function')throw error;
      const recreated=await recreateInput();
      if(!file(recreated))throw Error('本地矫正图已不可用，请重新打开照片');
      unwrap(await bucket().upload(inputPath,recreated,{contentType:recreated.type||'image/png',upsert:false}),'识别输入重传');
    }
  }else unwrap(await bucket().upload(inputPath,uploadBlob,{contentType:uploadBlob.type||'image/png',upsert:false}),'识别输入上传');
  if(refineMaskBlob)unwrap(await bucket().upload(`${user.id}/compute/${id}/mask.png`,refineMaskBlob,
    {contentType:'image/png',upsert:false}),'细化蒙版上传');
  const inline=inlineResults&&kind==='material-recognition';
  const parameters={...(inline?{inlineResult:true}:{}),...(copiedFrom?{copiedFrom}:{}),pointsPerSide:Number(pointsPerSide),cropNLayers:Number(cropNLayers),granularity,
    ...(model==='fastsam-sam2-small'?{algorithm:'fastsam-sam2',
      ...(kind==='material-recognition'&&import.meta.env?.VITE_SHIYE_CLOUDBASE_FUNCTION_NAME==='shiye-api-preview'
        ?{electronicCutout:true}:{})}:{}),
    preprocessing:{illumination:preprocessing.illumination,denoise:preprocessing.denoise,
      localContrast:preprocessing.localContrast},
    ...(kind==='material-segmentation'?{box,...(refineMaskBlob?{refineMask:true}:{})}:{})};
  const result=await cloudClient().rpc('shiye_enqueue_compute_job_v1',{
    p_id:id,p_request_id:id,p_kind:kind,p_model:model==='fastsam-sam2-small'?'sam2-small':model,
    p_parameters:parameters,p_input_path:inputPath
  });
  unwrap(result,'识别任务提交');
  // The active client re-sends a lost MQTT hint while waiting for this job.
  trackNewJob(id,kind==='material-segmentation'?750:1700,user.id,inline);
  wakeComputeJob(id,'识别任务');
  return id;
}

export async function submitMaskRefinementJob(imageBlob,roughMask,width,height){
  if(!file(imageBlob)||imageBlob.type!=='image/png'||!Number.isInteger(width)||!Number.isInteger(height)||
    width<32||height<32||width*height>4_000_000||roughMask?.length!==width*height)
    throw Error('细化抠图输入无效');
  let left=width,top=height,right=0,bottom=0;
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const context=canvas.getContext('2d'),pixels=context.createImageData(width,height);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const value=roughMask[y*width+x],i=(y*width+x)*4;
    pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=value;pixels.data[i+3]=255;
    if(value>127){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x+1);bottom=Math.max(bottom,y+1);}
  }
  if(right<=left||bottom<=top)throw Error('请先涂抹出需要细化的素材');
  context.putImageData(pixels,0,0);
  const maskBlob=await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('细化蒙版生成失败')),'image/png'));
  const pad=Math.max(4,Math.ceil(Math.max(right-left,bottom-top)*.04));
  const box=[Math.max(0,left-pad),Math.max(0,top-pad),Math.min(width,right+pad),Math.min(height,bottom+pad)];
  return submitSegmentationJob(imageBlob,{model:'sam2-small',kind:'material-segmentation',box,refineMaskBlob:maskBlob});
}

async function readJob(jobId,inline){
  const columns='id,status,result_path,error_code'+(inline?',user_id,result_inline':'');
  const result=await cloudClient().from('shiye_compute_jobs').select(columns)
    .eq('id',jobId).single();
  if(inline&&result.error?.code==='42703')return readJob(jobId,false);
  return unwrap(result,'识别任务状态查询');
}

async function waitForComputeResult(jobId,{signal,onStatus=()=>{},decode,initialPollMs=2000,firstHintMs=1500}={}){
  if(!uuid.test(jobId||''))throw Error('任务编号无效');
  let wake=()=>{},timer,lastHintRetry=Date.now(),hintRetries=0,
    hintUnavailable=false,hintAuthRequired=false;
  const pause=ms=>new Promise((resolve,reject)=>{
    let done=false;
    const finish=error=>{if(done)return;done=true;clearTimeout(timer);wake=()=>{};
      signal?.removeEventListener('abort',abort);error?reject(error):resolve();};
    const abort=()=>finish(signal.reason||Error('识别已取消'));
    wake=()=>finish();timer=setTimeout(wake,ms);
    signal?.addEventListener('abort',abort,{once:true});
    if(signal?.aborted)abort();
  });
  // A completion notice can arrive while the status read is in flight.
  // Don't sleep for another poll interval after receiving that notice.
  const fresh=freshJobs.get(jobId);
  freshJobs.delete(jobId);
  const inline=inlineResults&&(fresh?.inline??true)&&
    (decode===loadSegmentationResult||decode===loadJournalMaterialResult);
  let notice=0,closed=false,prefetch;
  const changed=event=>{
    if(event.detail?.jobId!==jobId)return;
    notice++;
    // A hint can start the private download, but only the authenticated
    // completed row may authorize consuming it. Never take a path from MQTT.
    if(!inline&&event.detail.completed===true&&fresh&&!prefetch&&!signal?.aborted&&
      (decode===loadSegmentationResult||decode===loadJournalMaterialResult)){
      const path=fresh.resultPath;
      prefetch=Promise.resolve().then(()=>bucket().download(path))
        .then(result=>result?.error?null:{path,blob:result?.data}).catch(()=>null);
    }
    wake();
  };
  const focused=()=>wake();
  const visible=()=>{if(document.visibilityState==='visible')wake();};
  window.addEventListener('shiye-compute-job-notice',changed);
  window.addEventListener('online',focused);
  window.addEventListener('focus',focused);
  document.addEventListener('visibilitychange',visible);
  try{
    const deadline=Date.now()+30*60_000;
    // A just-enqueued job is already known to be queued. A completion event
    // interrupts this grace period, including while an HTTP hint is in flight.
    const firstReadMs=(fresh?.until||0)-performance.now();
    if(firstReadMs>0)await pause(firstReadMs);
    let retryPending=false;
    const retry=async()=>{
      retryPending=true;
      try{
        const response=await cloudApiRequest('/api/job-submit',{
          method:'POST',body:JSON.stringify({jobId})});
        if(!response.ok)throw Object.assign(Error('唤醒请求未被接收：HTTP '+response.status),
          {status:response.status});
        hintUnavailable=false;hintAuthRequired=false;
      }catch(error){
        if(closed||signal?.aborted)return;
        hintUnavailable=true;
        hintAuthRequired=Number(error?.status)===401;
        onStatus(hintAuthRequired?'wake-auth-required':'wake-failed');
        console.warn('识别唤醒重试暂不可用',error?.message);
      }finally{retryPending=false;}
    };
    while(Date.now()<deadline){
      if(signal?.aborted)throw signal.reason||Error('识别已取消');
      const beforeRead=notice;
      let job;
      try{job=await readJob(jobId,inline);}
      catch(error){
        // A lost connection must not discard the durable CloudBase job.
        if(navigator.onLine===false||[0,408,429,500,502,503,504].includes(Number(error?.status))){
          onStatus('waiting-for-network');await pause(30000);continue;
        }
        throw error;
      }
      signal?.throwIfAborted();
      if(job.id!==jobId)throw Error('计算结果任务编号不匹配');
      if(job.status==='completed'&&job.result_inline!=null){
        // This row was selected through owner-only RLS. Check the active local
        // identity as well, including account changes while waiting for MQTT.
        const current=(await cloudClient().auth?.getSession?.())?.data?.session?.user?.id||
          (await requireCloudUser()).id;
        if(!inline||!current||job.user_id!==current||(fresh&&fresh.userID!==current)||job.result_path!=null||
          typeof job.result_inline!=='string'||new TextEncoder().encode(job.result_inline).length>65536)
          throw Error('任务结果与当前账号不匹配或格式无效');
        onStatus(job.status);
        const result=JSON.parse(job.result_inline);
        signal?.throwIfAborted();
        if(decode===loadJournalMaterialResult)return validateJournalMaterialResult(result);
        if(result?.version!==2)throw Error('识别结果格式无效');
        return decodeSegmentationManifest(result);
      }
      onStatus(job.status==='queued'&&hintAuthRequired?'wake-auth-required':
        job.status==='queued'&&hintUnavailable?'wake-failed':job.status);
      if(job.status==='completed')return decode(job,prefetch);
      if(job.status==='failed')throw Error('模型识别失败：'+(job.error_code||'请稍后重试'));
      // Re-send a queued job's hint promptly. For an interrupted worker, start
      // re-sending near the 15-minute lease expiry so the client can recover
      // without an idle database scan on the GPU host.
      const hintAge=Date.now()-lastHintRetry;
      if(!retryPending&&(job.status==='queued'||job.status==='running'&&Date.now()>=deadline-16*60_000)&&
        hintAge>=(hintRetries===0?firstHintMs:10000)&&(!pendingWakes.has(jobId)||hintAge>=4500)){
        lastHintRetry=Date.now();
        hintRetries++;
        void retry();
      }
      // Long backoff is only a lost-notice safety net, not the source of truth.
      // MQTT is the primary wake-up path. During an active photo workflow a
      // missed completion notice should add at most about five seconds, not
      // another 15-second wait after the model has already finished.
      const elapsed=30*60_000-(deadline-Date.now());
      if(notice!==beforeRead)continue;
      const checkQueued=job.status==='queued'&&!hintRetries;
      await pause(checkQueued?Math.min(firstHintMs,initialPollMs):elapsed<15000?initialPollMs:job.status==='queued'?8000:5000);
    }
    throw Error('识别任务等待超时；结果仍保存在云端，可重新打开后检查');
  }finally{
    closed=true;clearTimeout(timer);
    window.removeEventListener('shiye-compute-job-notice',changed);
    window.removeEventListener('online',focused);
    window.removeEventListener('focus',focused);
    document.removeEventListener('visibilitychange',visible);
  }
}

export function waitForSegmentationJob(jobId,options={}){
  return waitForComputeResult(jobId,{...options,decode:loadSegmentationResult});
}

export async function submitJournalMaterialMatch(pageBlob,{sourceJobId=null,manualBoxes=[],manualOnly=false,
  encodePage,expectedUserID}={}){
  if((!sourceJobId&&(!file(pageBlob)||pageBlob.type!=='image/png'||pageBlob.size>20_000_000))||
    (sourceJobId&&!uuid.test(sourceJobId)))
    throw Error('请上传有效的手账照片');
  if(!Array.isArray(manualBoxes)||manualBoxes.length>6||manualBoxes.some(box=>
    !Array.isArray(box)||box.length!==4||!box.every(Number.isInteger)||
    box[0]<0||box[1]<0||box[2]<=box[0]||box[3]<=box[1]))
    throw Error('手动匹配框无效');
  if(typeof manualOnly!=='boolean'||manualOnly&&!manualBoxes.length)
    throw Error('手动匹配模式无效');
  prepareCompute();
  const transport=async()=>{
    if(!encodePage||!file(pageBlob))return pageBlob;
    const encoded=await encodePage();
    return file(encoded)&&encoded.type==='image/webp'&&encoded.size<pageBlob.size?encoded:pageBlob;
  };
  const [user,upload]=await Promise.all([requireCloudUser(),sourceJobId?null:transport()]);
  if(expectedUserID&&user.id!==expectedUserID)throw Error('匹配账号已切换，请重新选择照片');
  const id=crypto.randomUUID(),inputPath=`${user.id}/compute/${id}/input.png`;
  let copiedFrom;
  if(sourceJobId){
    try{unwrap(await bucket().copy(`${user.id}/compute/${sourceJobId}/input.png`,inputPath,{upsert:false}),
      '校正图复用');copiedFrom=sourceJobId;}
    catch(error){
      if(![400,404].includes(Number(error?.status))||!file(pageBlob))throw error;
      const recovered=await transport();
      unwrap(await bucket().upload(inputPath,recovered,{contentType:recovered.type,upsert:false}),
        '校正图恢复上传');
    }
  }else unwrap(await bucket().upload(inputPath,upload,{contentType:upload.type,upsert:false}),
    '手账照片上传');
  unwrap(await cloudClient().rpc('shiye_enqueue_compute_job_v1',{
    p_id:id,p_request_id:id,p_kind:'journal-material-match',p_model:'sift-v2',
    p_parameters:{...(inlineResults?{inlineResult:true}:{}),...(copiedFrom?{copiedFrom}:{}),...(manualBoxes.length?{manualBoxes,...(manualOnly?{manualOnly:true}:{})}:{})},
    p_input_path:inputPath}),'匹配任务提交');
  trackNewJob(id,manualOnly?700:1750,user.id,inlineResults);
  wakeComputeJob(id,'匹配任务');
  return id;
}

// Import/edit commits the actual image first. Index jobs contain only IDs;
// CloudBase resolves current Blob metadata, so no material bytes cross the
// browser a second time.
export async function enqueueMaterialFeatureIndex(assetIds,{includeEmbedding=true}={}){
  const ids=[...new Set(assetIds)].filter(id=>/^[A-Za-z0-9_-]{1,100}$/.test(id));
  if(!ids.length)return [];
  const user=await requireCloudUser(),jobs=[];
  for(let offset=0;offset<ids.length;offset+=20){
    const id=crypto.randomUUID(),batch=ids.slice(offset,offset+20);
    unwrap(await cloudClient().rpc('shiye_enqueue_compute_job_v1',{
      p_id:id,p_request_id:id,p_kind:'material-feature-index',p_model:'sift-v2',
      p_parameters:{assetIds:batch,includeEmbedding},p_input_path:`${user.id}/compute/${id}/index`
    }),'素材特征任务提交');
    jobs.push(id);
    wakeComputeJob(id,'素材特征任务');
  }
  return jobs;
}

export async function prepareMaterialFeatureIndex({onProgress=()=>{}}={}){
  await requireCloudUser();
  const missing=unwrap(await cloudClient().rpc('shiye_material_feature_missing_ids_v1'),
    '素材特征状态查询')||[];
  const ids=missing.map(row=>row.asset_id).filter(id=>/^[A-Za-z0-9_-]{1,100}$/.test(id));
  if(!ids.length)return 0;
  onProgress(`正在为 ${ids.length} 件素材建立可复用特征索引…`);
  let finished=0;
  // Reuse the existing durable job path. Imported material bytes stay in
  // CloudBase; the phone only waits for indexed asset IDs.
  const total=Math.ceil(ids.length/20);
  for(let offset=0;offset<ids.length;offset+=80){
    const jobs=await enqueueMaterialFeatureIndex(ids.slice(offset,offset+80),{includeEmbedding:false});
    await Promise.all(jobs.map(async jobId=>{
      await waitForComputeResult(jobId,{decode:async job=>{
        const user=await requireCloudUser(),expected=`${user.id}/compute/${job.id}/result.json`;
        if(job.result_path!==expected)throw Error('素材索引结果路径无效');
        return true;
      }});
      finished++;
      onProgress(`素材特征索引 ${finished}/${total} 批已完成`);
    }));
  }
  return ids.length;
}

export async function prepareMaterialImageEmbeddings({onProgress=()=>{}}={}){
  const owner=(await requireCloudUser()).id;
  const missing=[];
  let after='';
  for(;;){
    if((await requireCloudUser()).id!==owner)throw Error('账号已切换，请重试');
    const batch=unwrap(await cloudClient().rpc('shiye_material_image_embedding_missing_ids_v2',
      {p_after:after,p_limit:500}),'图像相似索引状态查询')||[];
    missing.push(...batch);
    if(batch.length<500)break;
    after=batch.at(-1).asset_id;
  }
  const ids=missing.map(row=>row.asset_id).filter(id=>/^[A-Za-z0-9_-]{1,100}$/.test(id));
  if(!ids.length)return 0;
  const total=Math.ceil(ids.length/20);
  onProgress(`正在为素材库建立图像相似索引（0/${total} 批）…`);
  let finished=0;
  for(let offset=0;offset<ids.length;offset+=80){
    const jobs=await enqueueMaterialFeatureIndex(ids.slice(offset,offset+80));
    await Promise.all(jobs.map(async jobId=>{
      await waitForComputeResult(jobId,{decode:async job=>{
        const user=await requireCloudUser();
        if(job.result_path!==`${user.id}/compute/${job.id}/result.json`)
          throw Error('图像索引结果路径无效');
        const result=JSON.parse(await unwrap(await bucket().download(job.result_path),
          '图像索引结果下载').text());
        if(result.version!==1||result.imageEmbeddingEnabled!==true)
          throw Error('计算服务器尚未配置图像向量模型');
        return result;
      }});
      onProgress(`正在为素材库建立图像相似索引（${++finished}/${total} 批）…`);
    }));
  }
  return ids.length;
}

export async function waitForJournalMaterialMatch(jobId,{signal,onStatus=()=>{},manualOnly=false}={}){
  // Reuse the durable job wait/retry mechanism, with a different result decoder.
  return waitForComputeResult(jobId,{signal,onStatus,decode:loadJournalMaterialResult,
    initialPollMs:manualOnly?1100:1650});
}

async function resultBlob(path,label,prefetch){
  const cached=await prefetch;
  if(cached?.path===path&&file(cached.blob))return cached.blob;
  return unwrap(await bucket().download(path),label);
}
async function loadJournalMaterialResult(job,prefetch){
  const user=await requireCloudUser(),prefix=`${user.id}/compute/${job.id}/`;
  if(job.result_path!==prefix+'result.json')throw Error('匹配结果路径与当前账号不匹配');
  const blob=await resultBlob(job.result_path,'匹配结果下载',prefetch);
  const result=JSON.parse(await blob.text());
  validateJournalMaterialResult(result);
  return result;
}

export function validateJournalMaterialResult(result){
  if(result.version!==1||!Number.isInteger(result.width)||!Number.isInteger(result.height)||
    result.pageColor!==undefined&&(!Array.isArray(result.pageColor)||result.pageColor.length!==3||
      !result.pageColor.every(value=>Number.isInteger(value)&&value>=0&&value<=255))||
    !Array.isArray(result.matches)||result.matches.length>1000||
    result.matches.some(item=>typeof item.assetId!=='string'||!Number.isFinite(item.score)||
      item.geometryScore!==undefined&&!Number.isFinite(item.geometryScore)||
      item.colorDistance!==undefined&&(!Number.isFinite(item.colorDistance)||item.colorDistance<0)||
      item.colorMismatch!==undefined&&typeof item.colorMismatch!=='boolean'||
      item.manualSuggestion!==undefined&&typeof item.manualSuggestion!=='boolean'||
      item.manualIndex!==undefined&&(!Number.isInteger(item.manualIndex)||item.manualIndex<0||item.manualIndex>=6)||
      item.maskContours!==undefined&&(!Array.isArray(item.maskContours)||item.maskContours.length>12||
        item.maskContours.some(ring=>!Array.isArray(ring)||ring.length<3||ring.length>512||
          ring.some(point=>!Array.isArray(point)||point.length!==2||
            !point.every(Number.isFinite)||point[0]<0||point[1]<0||
            point[0]>result.width||point[1]>result.height)))||
      item.inlierRatio!==undefined&&(!Number.isFinite(item.inlierRatio)||item.inlierRatio<0||item.inlierRatio>1)||
      item.sourceCoverage!==undefined&&(!Number.isFinite(item.sourceCoverage)||item.sourceCoverage<0||item.sourceCoverage>1)||
      item.matchSource!==undefined&&!['database','segment','colorTile'].includes(item.matchSource)||
      item.polygon!==undefined&&(!Array.isArray(item.polygon)||item.polygon.length!==4||
        item.polygon.some(point=>!Array.isArray(point)||point.length!==2||
          !point.every(Number.isFinite))))||
    result.regions!==undefined&&(!Array.isArray(result.regions)||result.regions.length>250||
      result.regions.some(region=>!Array.isArray(region.bbox)||region.bbox.length!==4||
        !region.bbox.every(Number.isFinite)||
        region.regularShape!==undefined&&region.regularShape!==null&&region.regularShape!=='circle'||
        region.rgbMedian!==undefined&&(!Array.isArray(region.rgbMedian)||region.rgbMedian.length!==3||
          !region.rgbMedian.every(value=>Number.isInteger(value)&&value>=0&&value<=255))||
        !Array.isArray(region.candidates)||
        region.candidates.length>5||region.candidates.some(candidate=>
          typeof candidate.assetId!=='string'||!Number.isFinite(candidate.score))))||
    result.textBoxes!==undefined&&(!Array.isArray(result.textBoxes)||result.textBoxes.length>300||
      result.textBoxes.some(item=>!Array.isArray(item.bbox)||item.bbox.length!==4||
        !item.bbox.every(Number.isFinite)||typeof item.text!=='string'||item.text.length>180||
        !Number.isFinite(item.confidence)||item.confidence<0||item.confidence>1||
        !Array.isArray(item.vectorPaths)||item.vectorPaths.length>320||
        item.vectorPaths.some(path=>!Array.isArray(path)||path.length>1000||
          path.some(point=>!Array.isArray(point)||point.length!==2||
            !point.every(value=>Number.isFinite(value)&&value>=0&&value<=1)))))||
    result.unverified!==undefined&&(!Array.isArray(result.unverified)||result.unverified.length>20||
      result.unverified.some(item=>typeof item.assetId!=='string'||!Number.isInteger(item.overlap))))
    throw Error('匹配结果格式无效');
  return result;
}

async function loadSegmentationResult(job,prefetch){
  const user=await requireCloudUser();
  const prefix=`${user.id}/compute/${job.id}/`;
  if(!job.result_path?.startsWith(prefix)||job.result_path!==prefix+'result.json')
    throw Error('识别结果路径与当前账号不匹配');
  const blob=await resultBlob(job.result_path,'识别结果下载',prefetch);
  return decodeSegmentationManifest(JSON.parse(await blob.text()),prefix);
}

async function decodeSegmentationManifest(manifest,prefix){
  if(![1,2].includes(manifest.version)||!Array.isArray(manifest.objects)||manifest.objects.length>250||
    !Number.isInteger(manifest.width)||!Number.isInteger(manifest.height))
    throw Error('识别结果格式无效');
  const decodePacked=object=>{
    const [x0,y0,x1,y1]=object.bbox_xyxy||[];
    if(![x0,y0,x1,y1].every(Number.isInteger)||x0<0||y0<0||x1>manifest.width||y1>manifest.height||x1<=x0||y1<=y0)
      throw Error('识别结果区域无效');
    const width=x1-x0,height=y1-y0,
      alpha=object.maskAlphaZlib
        ?decodeSamMaskAlpha(object.maskAlphaZlib,width,height)
        :decodeSamMaskBits(object.maskBits,width,height);
    return {x:x0/manifest.width,y:y0/manifest.height,w:width/manifest.width,h:height/manifest.height,
      pixels:object.area,segmentationMethod:manifest.model,segmentationFailed:false,
      segmentationFrameWidth:manifest.width,segmentationFrameHeight:manifest.height,
      mask:{width,height,alpha,topologyPreserved:true}};
  };
  let subregionCount=0;
  const decodePackedTree=(object,depth=0)=>{
    const region=decodePacked(object);
    if(object.contourBox!==undefined){
      const box=object.contourBox;
      if(!Array.isArray(box)||box.length!==6||!box.every(Number.isFinite)||
        box.slice(0,4).some(n=>n<-.5||n>1.5)||box[2]<0||box[3]<0||
        Math.abs(box[4])>45||box[5]<0||box[5]>1)throw Error('素材轮廓方向无效');
      const [centerX,centerY,width,height,rotation,rectangularity]=box;
      const orientedBox={centerX,centerY,width,height,rotation,rectangularity,
        autoDeskew:rectangularity>=.77,source:'final-mask'};
      if(object.rawDeskew!==undefined&&(!Number.isFinite(object.rawDeskew)||Math.abs(object.rawDeskew)>45))
        throw Error('素材原始轮廓方向无效');
      region.serverContour=true;
      region.rawDeskew=object.rawDeskew??0;
      region.smartContour={orientedBox,apertureCount:object.apertureCount||0};
      if(object.contourDelta!==undefined){
        const raw=region.mask,alpha=decodeSamMaskAlpha(object.contourDelta,raw.width,raw.height);
        let pixels=0;
        for(let i=0;i<alpha.length;i++){
          alpha[i]^=raw.alpha[i];
          if(alpha[i]>=128)pixels++;
        }
        if(!pixels||pixels!==object.contourArea)throw Error('素材优化轮廓无效');
        region.smartContour.mask={...raw,alpha};
        region.smartContour.pixels=pixels;
      }
    }
    if(object.deferSplitSources===true)region.deferSplitSources=true;
    if(typeof object.autoFine==='boolean')region.autoFine=object.autoFine;
    if(object.subregions!==undefined){
      if(depth>=8||!Array.isArray(object.subregions)||
        (subregionCount+=object.subregions.length)>1000)
        throw Error('原始子区域数据无效');
      if(object.subregions.length)region.splitSources=object.subregions.map(child=>decodePackedTree(child,depth+1));
    }
    return region;
  };
  const regions=await boundedMap(manifest.objects,4,async object=>{
    const [x0,y0,x1,y1]=object.bbox_xyxy||[];
    if(![x0,y0,x1,y1].every(Number.isInteger)||x0<0||y0<0||x1>manifest.width||y1>manifest.height||x1<=x0||y1<=y0)
      throw Error('识别结果区域无效');
    if(manifest.version===2){
      const region=decodePackedTree(object);
      if(object.orientation!==undefined){
        const proposal=object.orientation;
        if(!proposal||!['ocr','rightwayup'].includes(proposal.source)||
          !Number.isFinite(proposal.degrees)||Math.abs(proposal.degrees)>360||
          !Number.isFinite(proposal.confidence)||proposal.confidence<0||proposal.confidence>1)
          throw Error('识别方向数据无效');
        region.orientationProposal=proposal;
      }
      return region;
    }
    if(!/^material-\d{3}\.png$/.test(object.file||''))throw Error('识别结果区域无效');
    const maskBlob=unwrap(await bucket().download(prefix+object.file),'分割 Mask 下载');
    const bitmap=await createImageBitmap(maskBlob);
    if(bitmap.width!==x1-x0||bitmap.height!==y1-y0){bitmap.close?.();throw Error('识别结果尺寸无效');}
    const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(bitmap,0,0);bitmap.close?.();
    const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    const alpha=new Uint8Array(canvas.width*canvas.height);
    for(let i=0;i<alpha.length;i++)alpha[i]=rgba[i*4+3];
    return {x:x0/manifest.width,y:y0/manifest.height,w:canvas.width/manifest.width,h:canvas.height/manifest.height,
      pixels:object.area,segmentationMethod:manifest.model,segmentationFailed:false,
      segmentationFrameWidth:manifest.width,segmentationFrameHeight:manifest.height,
      mask:{width:canvas.width,height:canvas.height,alpha,topologyPreserved:true}};
  });
  // Older clients enforce a cap of 100 on paperPanels. A separate optional
  // field lets them keep coarse results for larger sheets during rollout.
  if(manifest.version===2&&(manifest.paperPanels!==undefined||manifest.densePaperPanels!==undefined)){
    const dense=manifest.densePaperPanels!==undefined;
    const panels=dense?manifest.densePaperPanels:manifest.paperPanels;
    if((dense&&manifest.paperPanels!==undefined)||!Array.isArray(panels)||
       panels.length<(dense?101:2)||panels.length>(dense?250:100))
      throw Error('纸张细分结果无效');
    regions.paperPanels=panels.map(item=>decodePackedTree(item));
  }
  // The first 250 cells remain decodable by clients predating the extension.
  if(manifest.version===2&&manifest.extendedFinePanels!==undefined){
    const extra=manifest.extendedFinePanels;
    if(manifest.densePaperPanels?.length!==250||!Array.isArray(extra)||!extra.length||extra.length>750)
      throw Error('纸张扩展细分结果无效');
    let remaining=4*manifest.width*manifest.height;
    for(const item of extra){
      const [x,y,r,b]=item?.bbox_xyxy||[];
      if(![x,y,r,b].every(Number.isInteger)||item.subregions!==undefined||
         (remaining-=(r-x)*(b-y))<0)throw Error('纸张扩展细分区域无效');
      regions.paperPanels.push(decodePackedTree(item));
    }
  }
  if(manifest.version===2&&manifest.backgrounds!==undefined){
    if(!Array.isArray(manifest.backgrounds)||manifest.backgrounds.length>12)throw Error('整件素材数据无效');
    regions.backgrounds=manifest.backgrounds.map(object=>{
      const [x0,y0,x1,y1]=object.bbox_xyxy||[];
      if(![x0,y0,x1,y1].every(Number.isInteger)||x0<0||y0<0||x1>manifest.width||y1>manifest.height||x1<=x0||y1<=y0)
        throw Error('整件素材区域无效');
      const width=x1-x0,height=y1-y0;
      return {x:x0/manifest.width,y:y0/manifest.height,w:width/manifest.width,h:height/manifest.height,
        pixels:object.area,segmentationFrameWidth:manifest.width,segmentationFrameHeight:manifest.height,
        carrierModel:object.carrierModel==='sam2-auto'?'sam2-auto':'fastsam',
        mask:{width,height,alpha:object.maskAlphaZlib
          ?decodeSamMaskAlpha(object.maskAlphaZlib,width,height)
          :decodeSamMaskBits(object.maskBits,width,height),topologyPreserved:true}};
    });
  }
  return regions;
}
