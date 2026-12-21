import {signals} from './work-signals.mjs';
import {openJournalDisk} from './journal-disk-cache.mjs';
import {createJournalCache,journalInputs,textureLimit,colourLimit} from './journal-feature-cache.mjs';
import {setTimeout as delay} from 'node:timers/promises';
import mqtt from 'mqtt';
import {spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtemp,readFile,rm,writeFile,rename,mkdir} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {boundedMap} from '../src/bounded-map.js';
import {ElasticSamDaemonClient,SamDaemonClient} from './sam-daemon-client.mjs';
import {OrientationDaemonClient} from './orientation-daemon-client.mjs';
import {Siglip2DaemonClient} from './siglip2-daemon-client.mjs';
import {JournalMatchDaemonClient} from './journal-match-daemon-client.mjs';
import {createJobLanePool} from './job-lane-pool.mjs';
import {createResourcePool} from './resource-pool.mjs';
import {createCreativeWorker} from '../creative-agent/runtime/worker.mjs';
import {oneCandidatePerPosition} from './journal-match-locations.mjs';

const env=process.env;
const required=['SHIYE_CLOUDBASE_ENV_ID','SHIYE_CLOUDBASE_SERVICE_KEY',
  'SHIYE_EMQX_GPU_USERNAME','SHIYE_EMQX_GPU_PASSWORD','SHIYE_GPU_WORKER_TOKEN'];
for(const key of required)if(!env[key])throw Error('Missing worker configuration: '+key);
const workerID='shiye-compute-01',topic='shiye-job';
// MQTT wakes the worker. The waiting client retries a lost publish; the worker
// never scans an idle database queue on its own.
const gateway=`https://${env.SHIYE_CLOUDBASE_ENV_ID}.api.tcloudbasegateway.com`;
const root=path.dirname(fileURLToPath(import.meta.url));
const samRoot=env.SHIYE_SAM_ROOT||path.resolve(root,'../../sam2.1-local');
const samDaemons=[new SamDaemonClient(samRoot),
  new ElasticSamDaemonClient(()=>new SamDaemonClient(samRoot))];
const gpuPool=createResourcePool(samDaemons,{
  prepare:slot=>slot===samDaemons[1]&&!slot.isReady?slot.warm():null
});
const embeddingPool=createResourcePool([null]);
// Keep four claimed jobs in flight so uploads, downloads and CPU matching
// continue while at most two jobs use the GPU. No additional model copies.
const jobSlots=Array.from({length:4},(_,index)=>index);
void samDaemons[0].start().catch(error=>console.warn('SAM warmup unavailable:',error.message));
const orientationDaemon=env.SHIYE_ORIENTATION_PYTHON
  ?new OrientationDaemonClient(env.SHIYE_ORIENTATION_PYTHON):null;
if(orientationDaemon)void orientationDaemon.start().catch(error=>console.warn('Direction warmup unavailable:',error.message));
const siglip2Daemon=env.SHIYE_SIGLIP2_MODEL_DIR
  ?new Siglip2DaemonClient(env.SHIYE_MATCH_PYTHON||path.join(samRoot,'.venv/bin/python')):null;
const journalMatchDaemon=new JournalMatchDaemonClient(
  env.SHIYE_MATCH_PYTHON||path.join(samRoot,'.venv/bin/python'));
void journalMatchDaemon.start().catch(error=>console.warn('Journal matcher warmup unavailable:',error.message));
const uuid=/^[a-f0-9-]{36}$/i;
const auth={'Authorization':'Bearer '+env.SHIYE_CLOUDBASE_SERVICE_KEY};

async function jsonRequest(url,body){
  const response=await fetch(gateway+url,{method:'POST',headers:{...auth,'content-type':'application/json',accept:'application/json'},
    body:JSON.stringify(body),signal:AbortSignal.timeout(30000),redirect:'error'});
  const payload=await response.json().catch(()=>null);
  if(!response.ok)throw Object.assign(Error('CloudBase request failed: HTTP '+response.status),{status:response.status});
  return payload;
}
const rpc=(name,args)=>jsonRequest('/v1/rdb/rest/rpc/'+name,args);
const objectURL=name=>gateway+'/v1/storages/object/shiye-private/'+name.split('/').map(encodeURIComponent).join('/');
async function download(name){
  const response=await fetch(objectURL(name),{headers:auth,signal:AbortSignal.timeout(60000),redirect:'error'});
  if(!response.ok)throw Object.assign(Error('CloudBase download failed: HTTP '+response.status),{status:response.status});
  const bytes=Buffer.from(await response.arrayBuffer());
  if(!bytes.length||bytes.length>50*1024*1024)throw Error('CloudBase input size invalid');
  return bytes;
}
async function upload(name,bytes,type){
  if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>50*1024*1024)throw Error('Output size invalid');
  const response=await fetch(objectURL(name),{method:'PUT',headers:{...auth,'content-type':type,'content-length':String(bytes.length)},
    body:bytes,signal:AbortSignal.timeout(90000),redirect:'error'});
  if(!response.ok)throw Object.assign(Error('CloudBase upload failed: HTTP '+response.status),{status:response.status});
}
async function notify(jobId,route='/api/worker-notify',failure=null){
  try{
    const response=await jsonRequest('/v1/functions/shiye-api',{
      version:1,route,method:'POST',
      authorization:'Bearer '+env.SHIYE_GPU_WORKER_TOKEN,body:{jobId,...(failure?{failure}:{})}
    });
    const result=typeof response?.result==='string'?JSON.parse(response.result):(response?.result||response);
    if(result?.status!==200)throw Error('Notice was not accepted');
  }catch(error){console.warn('Completion notice unavailable; client backoff will recover:',error.message);}
}
function runPipeline(input,output,job){
  const model=job.model?.replace(/^sam2-/,'');
  if(!['tiny','small','large'].includes(model))throw Error('Unsupported model');
  const p=job.parameters||{};
  if(![8,12,16,24,32].includes(p.pointsPerSide)||![0,1,2].includes(p.cropNLayers)||
    !['coarse','balanced','fine'].includes(p.granularity)||!p.preprocessing||
    ['illumination','denoise','localContrast'].some(key=>typeof p.preprocessing[key]!=='boolean'))
    throw Error('Invalid model parameters');
  const args=[path.join(root,'run-rectified.mjs'),input,'--output',output,
    '--sam-root',env.SHIYE_SAM_ROOT||path.resolve(root,'../../sam2.1-local'),
    '--model-size',model,'--points-per-side',String(p.pointsPerSide),
    '--crop-n-layers',String(p.cropNLayers),'--granularity',p.granularity,
    '--illumination',String(p.preprocessing.illumination),
    '--denoise',String(p.preprocessing.denoise),
    '--local-contrast',String(p.preprocessing.localContrast)];
  if(job.kind==='material-segmentation'){
    if(!Array.isArray(p.box)||p.box.length!==4||!p.box.every(Number.isInteger)||
      p.box[0]<0||p.box[1]<0||p.box[2]<=p.box[0]||p.box[3]<=p.box[1])
      throw Error('Invalid SAM box prompt');
    args.push('--box',...p.box.map(String));
  }else if(job.kind!=='material-recognition')throw Error('Unsupported job kind');
  return new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,args,{cwd:path.resolve(root,'..'),stdio:['ignore','pipe','pipe']});
    // Drain child output without logging image paths or provider diagnostics.
    for(const stream of [child.stdout,child.stderr])stream.resume();
    const timer=setTimeout(()=>{child.kill('SIGKILL');},15*60_000);
    child.on('error',error=>{clearTimeout(timer);reject(error);});
    child.on('close',code=>{clearTimeout(timer);code===0?resolve():reject(Error('Pipeline exit '+code));});
  });
}
async function runFastOrLegacy(input,output,job,refineMaskPath=null){
  const p=job.parameters||{};
  if(p.refineMask!==undefined&&p.refineMask!==true)throw Error('Invalid mask refinement option');
  if(Boolean(refineMaskPath)!==(p.refineMask===true))throw Error('Mask refinement input missing');
  const hybrid=p.algorithm==='fastsam-sam2';
  if(p.algorithm!==undefined&&!hybrid)throw Error('Unsupported segmentation algorithm');
  if(p.electronicCutout!==undefined&&typeof p.electronicCutout!=='boolean')
    throw Error('Invalid electronic cutout option');
  if(hybrid&&job.model!=='sam2-small')throw Error('Hybrid requires SAM 2.1 Small');
  if(!['tiny','small','large'].includes(job.model?.replace(/^sam2-/,''))||
    ![8,12,16,24,32].includes(p.pointsPerSide)||![0,1,2].includes(p.cropNLayers)||
    !['coarse','balanced','fine'].includes(p.granularity)||!p.preprocessing||
    ['illumination','denoise','localContrast'].some(key=>typeof p.preprocessing[key]!=='boolean'))
    throw Error('Invalid model parameters');
  if(!['material-recognition','material-segmentation'].includes(job.kind)||
    (p.refineMask===true&&job.kind!=='material-segmentation')||
    (job.kind==='material-segmentation'&&(!Array.isArray(p.box)||p.box.length!==4||
      !p.box.every(Number.isInteger)||p.box[0]<0||p.box[1]<0||p.box[2]<=p.box[0]||p.box[3]<=p.box[1])))
    throw Error('Invalid SAM task kind or box');
  const queuedAt=performance.now();
  return gpuPool.run(async samDaemon=>{
    const gpuWaitMs=Math.round(performance.now()-queuedAt);
    const coldStart=!samDaemon.isReady;
    try{
      const result=await samDaemon.run({input,output,model:hybrid?'fastsam-sam2-small':job.model.replace(/^sam2-/,''),
        pointsPerSide:p.pointsPerSide,cropNLayers:p.cropNLayers,granularity:p.granularity,
        preprocessing:p.preprocessing,electronicCutout:hybrid&&p.electronicCutout===true,
        ...(job.kind==='material-segmentation'?{box:p.box}:{}),
        ...(refineMaskPath?{scope:'material-refine',mask:refineMaskPath}:{})});
      result.timing={...result.timing,gpuWaitMs,coldStart,
        lane:samDaemon===samDaemons[0]?'resident':'burst',daemonMs:result.milliseconds};
      return result;
    }catch(error){
      if(hybrid||refineMaskPath)throw error;
      console.warn('Resident SAM unavailable; retrying standalone pipeline:',error.message);
      return runPipeline(input,output,job);
    }
  },{priority:job.kind==='material-segmentation'});
}
async function matchFinishedJournal(job,input,output,temp,snapshot,photoKey){
  if(!['sift-v1','sift-v2'].includes(job.model))throw Error('Unsupported journal matcher');
  const manualBoxes=job.parameters?.manualBoxes||[];
  if(!Array.isArray(manualBoxes)||manualBoxes.length>6||manualBoxes.some(box=>
    !Array.isArray(box)||box.length!==4||!box.every(Number.isInteger)||
    box[0]<0||box[1]<0||box[2]<=box[0]||box[3]<=box[1]))
    throw Error('Invalid manual match boxes');
  const manualOnly=job.parameters?.manualOnly===true;
  if((job.parameters?.manualOnly!==undefined&&typeof job.parameters.manualOnly!=='boolean')||
    (manualOnly&&!manualBoxes.length))throw Error('Invalid manual-only match mode');
  const matchStarted=performance.now(),timing={};
  // Only reuse an automatic result after this job's fresh visibility and
  // revision checks. A changed library creates a different snapshot object.
  const recent=photoKey&&journalCache?.recent(job.user_id,photoKey);
  if(recent&&await snapshot===recent.index){
    await writeFile(output,recent.json);
    console.log('Journal repeat match',job.id);
    return;
  }
  let segmentArgs=[];
  let segmentManifest=null;
  const fastOutput=path.join(temp,'fastsam-match');
  if(!manualOnly)try{
    const fast=await gpuPool.run(samDaemon=>samDaemon.run({input,output:fastOutput,
      model:'fastsam-match'}),{priority:true});
    segmentManifest=JSON.parse(await readFile(path.join(fastOutput,'result.json'),'utf8'));
    timing.fastSamMs=fast.milliseconds;
    timing.fastRegions=fast.objects;
  }catch(error){console.warn('FastSAM search regions unavailable:',job.id,error.message);}
  if(manualBoxes.length){
    const source=await readFile(input);
    if(source.toString('ascii',1,4)!=='PNG'||source.length<24)throw Error('Manual matching requires PNG input');
    const width=source.readUInt32BE(16),height=source.readUInt32BE(20);
    if(!width||!height||manualBoxes.some(box=>box[2]>width||box[3]>height))
      throw Error('Manual match box is outside the corrected page');
    segmentManifest||={version:2,width,height,objects:[]};
    if(segmentManifest.width!==width||segmentManifest.height!==height)throw Error('Segmentation page size mismatch');
    segmentManifest.objects=segmentManifest.objects.slice(0,250-manualBoxes.length);
    // The user's box is the search region. A prompted SAM pass can change its
    // extent and queues behind other GPU work without helping retrieval.
    const manualObjects=manualBoxes.map((box,index)=>({bbox_xyxy:box,
      area:(box[2]-box[0])*(box[3]-box[1]),manualIndex:index,manualBox:true}));
    segmentManifest.objects.unshift(...manualObjects);
    timing.manualBoxes=manualBoxes.length;
  }
  if(segmentManifest){
    const segmentPath=path.join(temp,'match-segments.json');
    await writeFile(segmentPath,JSON.stringify(segmentManifest));
    segmentArgs=['--segments',segmentPath];
  }
  const pageWordsPath=path.join(temp,'page-words.json');
  const pageCachePath=path.join(temp,'page-features.npz');
  await runJournalPython(['--page',input,...segmentArgs,...(manualOnly?['--manual-only']:[]),'--page-cache',pageCachePath,
    '--page-words','--output',pageWordsPath]);
  const pageWords=JSON.parse(await readFile(pageWordsPath,'utf8'));
  if(pageWords.timingMs)timing.prepareDetailMs=pageWords.timingMs;
  if(manualBoxes.length&&pageWords.manualRegions?.length!==manualBoxes.length)
    throw Error('手动画框无效，请贴近素材重新框选');
  timing.preparedMs=Math.round(performance.now()-matchStarted);
  // Preserve all proposed regions and their indices for geometry verification.
  const databaseStarted=performance.now();
  let local=null,index=null;
  if(snapshot){
    index=await Promise.race([snapshot,delay(450,null)]);
    if(index)try{
      local=await journalCache.match(index,pageWords,manualOnly);
    }catch{console.warn('Journal index refresh required; using database shortlist');}
  }
  timing.shortlist=local?'local':'rpc';
  if(local)Object.assign(timing,{featuresFetched:local.loaded,ssdHits:local.diskHits,memoryHits:local.memoryHits});
  const [candidates,manualCandidates]=local?.result||await Promise.all([
    manualOnly?[]:rpc('shiye_material_match_candidates_v2',{
      p_user_id:job.user_id,p_words:pageWords.words,p_regions:pageWords.regions,
      p_texture_limit:textureLimit,p_colour_limit:colourLimit}),
    pageWords.manualRegions?.length?rpc('shiye_material_match_manual_candidates_v1',{
      p_user_id:job.user_id,p_regions:pageWords.manualRegions}):[]]);
  if(pageWords.manualRegions?.some(region=>
    !manualCandidates.some(row=>row.region_index===region.manualIndex)))
    throw Error('素材库没有可检索的已索引素材，请先为素材建立索引');
  timing.databaseMs=Math.round(performance.now()-databaseStarted);
  const unique=new Map([...candidates,...manualCandidates].map(row=>[row.asset_id,{...row,
    matchSource:row.match_source==='segment'
      ?(row.region_index>=pageWords.segmentRegionCount?'colorTile':'segment')
      :row.match_source==='color'
      ?row.region_index>=pageWords.segmentRegionCount?'colorTile':'segment'
      :'database'}]));
  for(const row of manualCandidates){
    const item=unique.get(row.asset_id);
    item.manualIndices||=[];
    if(!item.manualIndices.includes(row.region_index))item.manualIndices.push(row.region_index);
  }
  const manifest=path.join(temp,'candidates.json');
  const geometryPath=path.join(temp,'geometry.json');
  const verify=async()=>{
    const candidates=[...unique.values()];
    await writeFile(manifest,JSON.stringify(candidates.map(row=>({assetId:row.asset_id,
      feature:row.feature,manualIndices:row.manualIndices||[],
      retrievalBox:Number.isInteger(row.region_index)&&
        row.region_index<pageWords.segmentRegionCount
        ?pageWords.regions[row.region_index]?.bbox:null}))));
    await runJournalPython(['--page',input,'--page-cache',pageCachePath,
      '--candidates',manifest,'--output',geometryPath],!manualOnly);
    return JSON.parse(await readFile(geometryPath,'utf8'));
  };
  let verified={matches:[],regions:[],manualMasks:[]},geometryComplete=false;
  try{verified=await verify();geometryComplete=true;}
  catch(error){
    if(manualBoxes.length)throw error;
    console.warn('Optional journal location check failed',job.id,error.message);
  }
  timing.verifiedMs=Math.round(performance.now()-matchStarted)-
    timing.preparedMs-timing.databaseMs;
  if(verified.timingMs)timing.verifyDetailMs=verified.timingMs;
  const selectedCandidates=[...unique.values()],geometry=verified.matches||[],segments=verified.regions||[];
  const located=new Map();
  for(const item of geometry){
    if(!located.has(item.assetId))located.set(item.assetId,[]);
    located.get(item.assetId).push(item);
  }
  const manualSuggestions=(verified.manualMasks||[]).map(region=>{
    const rows=manualCandidates.filter(row=>row.region_index===region.manualIndex)
      .sort((a,b)=>Number(b.score)-Number(a.score));
    if(!rows.length)return null;
    const overlapping=rows.map(row=>({row,location:(located.get(row.asset_id)||[])
      .filter(location=>!location.colorMismatch).find(location=>{
        const polygon=location.polygon;
        if(!polygon)return false;
        const xs=polygon.map(point=>point[0]),ys=polygon.map(point=>point[1]);
        const box=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
        const [a,b,c,d]=region.bbox;
        const shared=Math.max(0,Math.min(c,box[2])-Math.max(a,box[0]))*
          Math.max(0,Math.min(d,box[3])-Math.max(b,box[1]));
        const regionArea=(c-a)*(d-b),matchArea=(box[2]-box[0])*(box[3]-box[1]);
        return shared/Math.max(1,regionArea)>.35&&
          Math.min(regionArea,matchArea)/Math.max(1,Math.max(regionArea,matchArea))>.45;
      })})).filter(item=>item.location)
      .sort((a,b)=>Number(b.location.score)-Number(a.location.score));
    const best=overlapping[0]?.row||rows[0],bestLocation=overlapping[0]?.location;
    const [x0,y0,x1,y1]=region.bbox;
    return {assetId:best.asset_id,score:Number(best.score),matchSource:'segment',
      manualSuggestion:true,manualIndex:region.manualIndex,maskContours:region.maskContours,
      polygon:bestLocation?.polygon||
        [[x0,y0],[x1,y0],[x1,y1],[x0,y1]]};
  }).filter(Boolean);
  const result={version:1,width:pageWords.width,height:pageWords.height,
    pageColor:pageWords.pageColor,regions:segments,textBoxes:[],
    matches:oneCandidatePerPosition([...selectedCandidates.flatMap(row=>{
      const locations=located.get(row.asset_id)||[null];
      return locations.map(location=>({assetId:row.asset_id,score:Number(row.score),overlap:row.overlap,
        suggested:Boolean(location?.suggested),
        ...(location?.polygon?{polygon:location.polygon,inliers:location.inliers,
          geometryScore:location.score,inlierRatio:location.inlierRatio,
          sourceCoverage:location.sourceCoverage,
          reviewOnly:location.reviewOnly,
          colorDistance:location.colorDistance,
          colorMismatch:location.colorMismatch,
          ...(location.maskContours?{maskContours:location.maskContours}:{})}:{}),
        matchSource:row.matchSource}));
    }),...manualSuggestions])};
  const json=JSON.stringify(result);
  await writeFile(output,json);
  if(local&&geometryComplete&&photoKey&&segmentManifest&&result.matches.length<=1000)
    journalCache.remember(index,photoKey,json);
  console.log('Journal database match',job.id,'words',pageWords.words.length,
    'matches',selectedCandidates.length,'located',geometry.length,'regions',segments.length,
    'timingMs',{...timing,totalMs:Math.round(performance.now()-matchStarted)});
}
async function runJournalPython(args,gpuBatch=true){
  // One manually selected window has too little work to amortize CUDA
  // transfers; use the same resident process but its faster CPU matcher.
  if(gpuBatch&&env.SHIYE_MATCH_GPU_BATCH==='1'&&args.includes('--candidates')){
    try{return await journalMatchDaemon.run([...args,'--gpu-batch']);}
    catch(error){console.warn('GPU verification unavailable, retrying on CPU:',error.message);}
  }
  return journalMatchDaemon.run(args);
}
async function indexMissingMaterialFeatures(userId,temp,assetIds=null,includeEmbedding=true){
  let after='',indexed=0,embedded=0;
  for(;;){
    const args={p_user_id:userId,p_after:after,p_limit:60,p_asset_ids:assetIds};
    const [siftMissing,embeddingMissing]=await Promise.all([
      rpc('shiye_material_feature_missing_v1',args),
      includeEmbedding&&siglip2Daemon
        ?rpc('shiye_material_image_embedding_missing_v2',args):Promise.resolve([])]);
    const siftIds=new Set(siftMissing.map(row=>row.asset_id));
    const embeddingIds=new Set(embeddingMissing.map(row=>row.asset_id));
    const missing=[...new Map([...siftMissing,...embeddingMissing]
      .map(row=>[row.asset_id,row])).values()]
      .sort((left,right)=>left.asset_id.localeCompare(right.asset_id)).slice(0,60);
    if(!missing.length)break;
    after=missing.at(-1).asset_id;
    const entries=await boundedMap(missing,4,async(row,index)=>{
      if(!/^[A-Za-z0-9_-]{1,100}$/.test(row.asset_id)||
         !/^[A-Za-z0-9_-]{1,100}$/.test(row.blob_id)||
         typeof row.storage_path!=='string'||!row.storage_path.startsWith(userId+'/')||
         row.storage_path.includes('..'))return null;
      const file=path.join(temp,'index-'+indexed+'-'+index+'.img');
      try{await writeFile(file,await download(row.storage_path));}
      catch(error){console.warn('Feature source unavailable',row.asset_id,error.message);return null;}
      return {assetId:row.asset_id,blobId:row.blob_id,imageHash:row.image_hash,file};
    });
    const valid=entries.filter(Boolean);
    if(valid.length){
      const siftEntries=valid.filter(item=>siftIds.has(item.assetId));
      const imageEntries=valid.filter(item=>embeddingIds.has(item.assetId));
      const featuresPromise=(async()=>{
        if(!siftEntries.length)return [];
        const manifest=path.join(temp,'index-input-'+indexed+'.json');
        const output=path.join(temp,'index-output-'+indexed+'.json');
        await writeFile(manifest,JSON.stringify(siftEntries));
        await runJournalPython(['--index-manifest',manifest,'--output',output,
          '--skip-image-embedding']);
        return JSON.parse(await readFile(output,'utf8'));
      })();
      // Reserve both GPU lanes: a simultaneous SAM inference would otherwise
      // erase the measured SigLIP 2 memory margin on the 24 GiB host.
      const vectorsPromise=imageEntries.length&&siglip2Daemon
        ?embeddingPool.run(()=>gpuPool.run(()=>gpuPool.run(()=>siglip2Daemon.encode(imageEntries),{reserveOnly:true}),{reserveOnly:true}))
        :Promise.resolve([]);
      const [features,vectors]=await Promise.all([featuresPromise,vectorsPromise]);
      for(let offset=0;offset<features.length;offset+=8){
        indexed+=await rpc('shiye_upsert_material_features_v1',{
          p_user_id:userId,p_items:features.slice(offset,offset+8)});
      }
      if(features.length&&journalCache)await journalCache.indexed(userId,features)
        .catch(()=>console.warn('Journal cache will refresh on the next match'));
      const featureIds=new Set(features.map(item=>item.assetId));
      const eligible=vectors.filter(item=>!siftIds.has(item.assetId)||featureIds.has(item.assetId));
      for(let offset=0;offset<eligible.length;offset+=8){
        embedded+=await rpc('shiye_upsert_material_image_vectors_v2',{
          p_user_id:userId,p_items:eligible.slice(offset,offset+8)});
      }
      await boundedMap(valid,8,entry=>rm(entry.file,{force:true}));
    }
    if(missing.length<60)break;
  }
  if(embedded>0)await signals.mark('profiles').catch(()=>console.error('Profile signal failed'));
  return {indexed,embedded};
}
async function processJob(job){
  const prefix=`${job.user_id}/compute/${job.id}/`;
  if(!uuid.test(job.id)||!/^\d{10,22}$/.test(job.user_id)||
    job.input_path!==prefix+(job.kind==='material-feature-index'?'index':'input.png')||
    !Number.isInteger(job.attempts)||job.attempts<1||job.attempts>3)throw Error('Claimed job invalid');
  const temp=await mkdtemp(path.join(os.tmpdir(),'shiye-compute-'));
  const started=performance.now(),stages=job.matchTimings||{};let stage='download';
  if(Number.isFinite(Number(job.queued_ms)))stages.queueMs=Number(job.queued_ms);
  try{
    if(job.kind==='material-feature-index'){
      stage='index';
      if(job.model!=='sift-v2'||!Array.isArray(job.parameters?.assetIds)||
        job.parameters.assetIds.length<1||job.parameters.assetIds.length>20)throw Error('Invalid feature-index job');
      const {indexed,embedded}=await indexMissingMaterialFeatures(job.user_id,temp,
        job.parameters.assetIds,job.parameters.includeEmbedding!==false);
      stage='upload';
      await upload(prefix+'result.json',Buffer.from(JSON.stringify({version:1,indexed,embedded,
        imageEmbeddingEnabled:Boolean(siglip2Daemon)})),'application/json');
      stage='commit';
      const finished=await rpc('shiye_finish_compute_job_v1',{
        p_id:job.id,p_worker_id:workerID,p_attempt:job.attempts,p_result_path:prefix+'result.json'});
      if(finished?.status!=='completed')throw Error('Index completion not committed');
      rememberCompletion(job.id);
      await notify(job.id);
      console.log('Indexed material features',job.id,indexed,'image embeddings',embedded,
        'timing',JSON.stringify({queueMs:stages.queueMs,totalMs:Math.round(performance.now()-started)}));
      return;
    }
    const input=path.join(temp,'input.png'),output=path.join(temp,'output');
    // Check image revisions while the corrected image is still in transit.
    const snapshot=job.kind==='journal-material-match'&&journalCache?
      journalCache.prepare(job.user_id).catch(()=>null).finally(()=>{
        stages.indexSyncMs=Math.round(performance.now()-started);
      }):null;
    const {data:bytes,reused}=await readPhotoInput(job,download);
    Object.assign(stages,{inputReused:reused,inputBytes:bytes.length});
    const photoKey=snapshot&&!job.parameters?.manualBoxes?.length&&job.model==='sift-v2'?
      createHash('sha256').update(bytes).digest('hex'):null;
    await writeFile(input,bytes);
    stages.downloadMs=Math.round(performance.now()-started);
    if(job.kind==='journal-material-match'){
      stage='model';
      const manifestPath=path.join(temp,'match-result.json');
      await matchFinishedJournal(job,input,manifestPath,temp,snapshot,photoKey);
      const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
      if(manifest.version!==1||!Array.isArray(manifest.matches)||manifest.matches.length>1000)
        throw Error('Journal matcher output invalid');
      const verifiedAt=performance.now();
      stage='upload';
      await upload(prefix+'result.json',Buffer.from(JSON.stringify(manifest)),'application/json');
      stages.uploadMs=Math.round(performance.now()-verifiedAt);
      const commitAt=performance.now();
      stage='commit';
      const finished=await rpc('shiye_finish_compute_job_v1',{
        p_id:job.id,p_worker_id:workerID,p_attempt:job.attempts,p_result_path:prefix+'result.json'});
      if(finished?.status!=='completed')throw Error('Job completion not committed');
      stages.commitMs=Math.round(performance.now()-commitAt);
      const notifying=performance.now();
      rememberCompletion(job.id);
      await notify(job.id);
      stages.notifyMs=Math.round(performance.now()-notifying);
      console.log('Completed journal match',job.id,'candidates',manifest.matches.length,
        'timing',JSON.stringify({...stages,
          totalMs:Math.round(performance.now()-started)}));
      return;
    }
    let refineMaskPath=null;
    if(job.parameters?.refineMask===true){
      refineMaskPath=path.join(temp,'mask.png');
      await writeFile(refineMaskPath,await download(prefix+'mask.png'));
    }
    const orientationPreparation=orientationDaemon&&job.kind==='material-recognition'
      ?orientationDaemon.prepare(input).catch(error=>{
          console.warn('Direction prepass unavailable:',error.message);return null;
        }):null;
    stage='model';
    let modelResponse;
    try{modelResponse=await runFastOrLegacy(input,output,job,refineMaskPath);}
    catch(error){
      if(orientationPreparation&&await orientationPreparation)
        await orientationDaemon.discard(input).catch(()=>{});
      throw error;
    }
    stages.modelMs=Math.round(performance.now()-started-stages.downloadMs);
    const materials=path.join(output,'materials');
    const manifestPath=path.join(materials,'result.json');
    if(orientationDaemon&&job.kind==='material-recognition'){
      const orientationStarted=performance.now();
      await orientationPreparation;
      try{await orientationDaemon.run(input,manifestPath);}
      catch(error){console.warn('Direction inference unavailable; using geometric alignment:',error.message);}
      stages.orientationMs=Math.round(performance.now()-orientationStarted);
    }
    stage='result';
    const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
    if(![1,2].includes(manifest.version)||!manifest.objects.length||manifest.objects.length>250)
      throw Error('Model produced no usable masks or too many objects');
    stage='upload';
    if(manifest.version===1)await boundedMap(manifest.objects,4,async item=>{
      if(!/^material-\d{3}\.png$/.test(item.file))throw Error('Output file invalid');
      await upload(prefix+item.file,await readFile(path.join(materials,item.file)),'image/png');
    });
    await upload(prefix+'result.json',Buffer.from(JSON.stringify(manifest)),'application/json');
    stages.uploadMs=Math.round(performance.now()-started-stages.downloadMs-stages.modelMs-(stages.orientationMs||0));
    stage='commit';
    const commitAt=performance.now();
    const finished=await rpc('shiye_finish_compute_job_v1',{
      p_id:job.id,p_worker_id:workerID,p_attempt:job.attempts,p_result_path:prefix+'result.json'});
    if(finished?.status!=='completed')throw Error('Job completion not committed');
    stages.commitMs=Math.round(performance.now()-commitAt);
    const notifying=performance.now();
    rememberCompletion(job.id);
    await notify(job.id);
    stages.notifyMs=Math.round(performance.now()-notifying);
    console.log('Completed job',job.id,'objects',manifest.objects.length,'timing',JSON.stringify({
      ...stages,...(modelResponse?.timing?{modelDetail:modelResponse.timing}:{}),
      totalMs:Math.round(performance.now()-started)}));
  }catch(error){
    console.error('Job failed',job.id,error.message);
    const message=String(error?.message||'');
    const http=/CloudBase (?:request|download|upload) failed: HTTP (\d{3})/.exec(message);
    const exit=/Pipeline exit (\d+)/.exec(message);
    const reason=http?`CLOUDBASE_${stage.toUpperCase()}_HTTP_${http[1]}`:
      /no usable masks/.test(message)?'MODEL_NO_USABLE_MASKS':
      exit?`MODEL_PIPELINE_EXIT_${exit[1]}`:
      /Unsupported|Invalid /.test(message)?'INVALID_JOB_INPUT':
      /completion not committed/i.test(message)?'JOB_COMMIT_REJECTED':
      error?.name==='TimeoutError'?'WORKER_TIMEOUT':'WORKER_UNEXPECTED';
    try{
      const state=await rpc('shiye_finish_compute_job_v1',{
        p_id:job.id,p_worker_id:workerID,p_attempt:job.attempts,p_error_code:reason});
      if(['queued','failed'].includes(state?.status))await notify(job.id,'/api/worker-notify',
        {stage,code:reason,attempt:job.attempts});
      if(state?.status==='queued')setTimeout(()=>lanes.hint(job.id),job.attempts===1?31_000:91_000);
    }catch(finishError){console.error('Failed to update job',job.id,finishError.message);}
  }finally{await rm(temp,{recursive:true,force:true});}
}
const notices=new Map(),completedNotices=new Map();
// A late QoS 1 delivery or an already in-flight browser retry can arrive
// after commit. Never suppress a queued/failed attempt or another job.
function rememberCompletion(id){
  if(completedNotices.size>=512)completedNotices.delete(completedNotices.keys().next().value);
  completedNotices.set(id,Date.now()+120000);
}
const lanes=createJobLanePool({slots:jobSlots,
  // Notifications wake the pool; PostgreSQL chooses the next job fairly.
  // Claiming the hinted ID directly lets one account with many fast uploads
  // occupy every task lane while other accounts wait.
  claim:async()=>{
    const at=Date.now();
    const job=await rpc('shiye_claim_compute_job_v1',{p_worker_id:workerID,p_id:null});
    const notice=notices.get(job?.id);
    notices.delete(job?.id);
    if(job?.id){
      job.matchTimings={claimMs:Date.now()-at};
      if(notice){
        job.matchTimings.noticeToClaimMs=at-notice;
        if(job.created_at)job.matchTimings.wakeMs=notice-Date.parse(job.created_at);
      }
    }
    return job;
  },
  process:async job=>{
    try{await processJob(job);}
    finally{await signals.mark('cleanup').catch(()=>console.error('Cleanup signal failed'));}
  },
  notifyFailed:id=>uuid.test(id)?notify(id):Promise.resolve(),
  onError:error=>console.error('Compute lane stopped:',error.message)});
const query=async(table,params)=>{
  const url=new URL(gateway+'/v1/rdb/rest/'+table);for(const [key,value] of Object.entries(params))url.searchParams.set(key,value);
  const response=await fetch(url,{headers:{...auth,accept:'application/json'},signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error('CloudBase creative query failed: HTTP '+response.status);return response.json();
};
const readPhotoInput=journalInputs();
const journalCache=env.SHIYE_JOURNAL_CACHE==='off'?null:createJournalCache(query,
  env.SHIYE_JOURNAL_DISK==='off'?null:openJournalDisk(env.SHIYE_JOURNAL_DISK||
    path.join(os.homedir(),'.cache','shiye-compute','journal-v1'),env.SHIYE_CLOUDBASE_ENV_ID));
const creative=env.SHIYE_CREATIVE_API_KEY?createCreativeWorker({key:env.SHIYE_CREATIVE_API_KEY,dns:env.SHIYE_CREATIVE_DNS||'system',samRoot,rpc,
  store:{download,upload},notify:async id=>{
    await signals.mark('creative').catch(()=>console.error('Creative cleanup signal failed'));
    await notify(id,'/api/creative-worker-notify');
  },
  lookupRecords:async(userID,store,ids)=>query('shiye_records',{select:'id,record',user_id:'eq.'+userID,store:'eq.'+store,id:'in.('+ids.join(',')+')',limit:String(ids.length)}),
  listCheckpoints:id=>query('shiye_creative_checkpoints',{select:'job_id,seq,object_path,object_hash',job_id:'eq.'+id,order:'seq.asc',limit:'512'}),
  lookup:async id=>(await query('shiye_creative_jobs',{select:'id,status,lease_until',id:'eq.'+id}))[0],
}):null;
const client=mqtt.connect('mqtts://g9eb1e1c.ala.cn-hangzhou.emqxsl.cn:8883',{
  clientId:workerID,username:env.SHIYE_EMQX_GPU_USERNAME,password:env.SHIYE_EMQX_GPU_PASSWORD,
  clean:false,reconnectPeriod:3000,connectTimeout:15000,protocolVersion:5,rejectUnauthorized:true,
  keepalive:30,properties:{sessionExpiryInterval:86400}
});
client.on('connect',()=>client.subscribe(topic,{qos:1},error=>{
  if(error)console.error('MQTT subscribe failed:',error.message);
  else console.log('拾页计算服务器 connected; waiting for MQTT jobs');
}));
let lastJobNoticeAt=Date.now();
client.on('message',(incoming,bytes)=>{
  if(incoming!==topic||bytes.length>4096)return;
  lastJobNoticeAt=Date.now();
  try{const event=JSON.parse(bytes.toString());
    if(!uuid.test(event.jobId))return;
    if(event.type==='job_queued'){
      if(completedNotices.get(event.jobId)>Date.now())return;
      if(!notices.has(event.jobId))notices.set(event.jobId,Date.now());
      if(notices.size>512)notices.delete(notices.keys().next().value);
      lanes.hint(event.jobId);
    }
    if(event.type==='creative_queued')creative?.hint(event.jobId);
    if(event.type==='creative_cancelled')void creative?.cancelHint(event.jobId).catch(error=>console.warn('Creative cancellation check unavailable:',error.message));}
  catch{/* Invalid notifications do not affect authoritative database state. */}
});
client.on('error',error=>console.error('MQTT connection unavailable:',error.message));
client.on('offline',()=>console.warn('MQTT connection offline; waiting for reconnect'));
let shuttingDown=false;
let draining=false;
const statusPath=env.SHIYE_RUNTIME_STATUS;
// A TCP connection can look alive while its broker subscription has gone
// stale. Re-confirm only the MQTT subscription after an idle period; never
// scan the CloudBase task table when there is no notification.
let mqttProbePending=false;
const mqttProbeTimer=setInterval(()=>{
  if(shuttingDown||draining||!client.connected||mqttProbePending||
    Date.now()-lastJobNoticeAt<120_000)return;
  mqttProbePending=true;
  const timeout=setTimeout(()=>{
    if(!mqttProbePending)return;
    mqttProbePending=false;
    console.warn('MQTT subscription check timed out; reconnecting');
    if(client.connected)client.reconnect();
  },10_000);
  client.subscribe(topic,{qos:1},error=>{
    clearTimeout(timeout);
    if(!mqttProbePending)return;
    mqttProbePending=false;
    if(error){console.warn('MQTT subscription check failed; reconnecting',error.message);
      if(client.connected)client.reconnect();}
  });
},60_000);
mqttProbeTimer.unref();
async function runtimeStatus(){
  if(!statusPath)return;
  await mkdir(path.dirname(statusPath),{recursive:true});
  const temp=statusPath+'.tmp';
  await writeFile(temp,JSON.stringify({pid:process.pid,root:path.resolve(root,'..'),updatedAt:Date.now(),draining,
    readySamLanes:samDaemons.filter(daemon=>daemon.isReady).length,
    waitingForGpu:gpuPool.waiting,
    busy:lanes.busy||Boolean(creative?.busy)}),{mode:0o600});
  await rename(temp,statusPath);
}
const statusTimer=setInterval(()=>void runtimeStatus().catch(()=>{}),2000);statusTimer.unref();
process.on('SIGUSR1',()=>{
  if(draining)return;draining=true;
  client.end(false,{},()=>void runtimeStatus());
});
async function shutdown(){
  if(shuttingDown)return;shuttingDown=true;
  clearInterval(mqttProbeTimer);
  clearInterval(statusTimer);
  const timeout=setTimeout(()=>process.exit(0),20000);timeout.unref();
  await new Promise(resolve=>client.end(false,{},resolve));
  await creative?.close();
  await siglip2Daemon?.stop();
  await journalMatchDaemon.stop();
  await Promise.all(samDaemons.map(daemon=>daemon.stop()));orientationDaemon?.stop();
  process.exit(0);
}
process.once('SIGTERM',()=>void shutdown());process.once('SIGINT',()=>void shutdown());
