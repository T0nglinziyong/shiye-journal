import mqtt from 'mqtt';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtemp,readFile,rm,writeFile,rename,mkdir} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {boundedMap} from '../src/bounded-map.js';
import {SamDaemonClient} from './sam-daemon-client.mjs';
import {OrientationDaemonClient} from './orientation-daemon-client.mjs';
import {createJobBatchPool} from './job-batch-pool.mjs';
import {createCreativeWorker} from '../creative-agent/runtime/worker.mjs';

const env=process.env;
const required=['SHIYE_CLOUDBASE_ENV_ID','SHIYE_CLOUDBASE_SERVICE_KEY',
  'SHIYE_EMQX_GPU_USERNAME','SHIYE_EMQX_GPU_PASSWORD','SHIYE_GPU_WORKER_TOKEN'];
for(const key of required)if(!env[key])throw Error('Missing worker configuration: '+key);
const workerID='shiye-compute-01',topic='shiye-job';
// MQTT wakes the worker. An active client retries a lost publish; idle GPU
// operation never claims or scans the metered CloudBase database.
const gateway=`https://${env.SHIYE_CLOUDBASE_ENV_ID}.api.tcloudbasegateway.com`;
const root=path.dirname(fileURLToPath(import.meta.url));
const samRoot=env.SHIYE_SAM_ROOT||path.resolve(root,'../../sam2.1-local');
const samDaemon=new SamDaemonClient(samRoot);
void samDaemon.start().catch(error=>console.warn('SAM warmup unavailable:',error.message));
const configuredBatch=env.SHIYE_SAM_BATCH_SIZE===undefined?4:Number(env.SHIYE_SAM_BATCH_SIZE);
if(!Number.isInteger(configuredBatch)||configuredBatch<1||configuredBatch>8)
  throw Error('SHIYE_SAM_BATCH_SIZE must be an integer from 1 to 8');
const maxBatch=configuredBatch;
const orientationDaemon=env.SHIYE_ORIENTATION_PYTHON
  ?new OrientationDaemonClient(env.SHIYE_ORIENTATION_PYTHON):null;
if(orientationDaemon)void orientationDaemon.start().catch(error=>console.warn('Direction warmup unavailable:',error.message));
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
async function notify(jobId,route='/api/worker-notify'){
  try{
    const response=await jsonRequest('/v1/functions/shiye-api',{
      version:1,route,method:'POST',
      authorization:'Bearer '+env.SHIYE_GPU_WORKER_TOKEN,body:{jobId}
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
async function runFastOrLegacy(input,output,job,samDaemon){
  const p=job.parameters||{};
  const hybrid=p.algorithm==='fastsam-sam2';
  if(p.algorithm!==undefined&&!hybrid)throw Error('Unsupported segmentation algorithm');
  if(hybrid&&job.model!=='sam2-small')throw Error('Hybrid requires SAM 2.1 Small');
  if(!['tiny','small','large'].includes(job.model?.replace(/^sam2-/,''))||
    ![8,12,16,24,32].includes(p.pointsPerSide)||![0,1,2].includes(p.cropNLayers)||
    !['coarse','balanced','fine'].includes(p.granularity)||!p.preprocessing||
    ['illumination','denoise','localContrast'].some(key=>typeof p.preprocessing[key]!=='boolean'))
    throw Error('Invalid model parameters');
  if(!['material-recognition','material-segmentation'].includes(job.kind)||
    (job.kind==='material-segmentation'&&(!Array.isArray(p.box)||p.box.length!==4||
      !p.box.every(Number.isInteger)||p.box[0]<0||p.box[1]<0||p.box[2]<=p.box[0]||p.box[3]<=p.box[1])))
    throw Error('Invalid SAM task kind or box');
  try{
    return await samDaemon.run({input,output,model:hybrid?'fastsam-sam2-small':job.model.replace(/^sam2-/,''),
      pointsPerSide:p.pointsPerSide,cropNLayers:p.cropNLayers,granularity:p.granularity,
      preprocessing:p.preprocessing,
      ...(job.kind==='material-segmentation'?{box:p.box}:{})});
  }catch(error){
    if(hybrid)throw error;
    console.warn('Resident SAM unavailable; retrying standalone pipeline:',error.message);
    return runPipeline(input,output,job);
  }
}
const canBatch=job=>job.kind==='material-recognition'&&job.model==='sam2-small'&&
  job.parameters?.algorithm==='fastsam-sam2';
const batchPayload=(job,input,output)=>({id:job.id,input,output,model:'fastsam-sam2-small',
  pointsPerSide:job.parameters.pointsPerSide,cropNLayers:job.parameters.cropNLayers,
  granularity:job.parameters.granularity,preprocessing:job.parameters.preprocessing});
async function matchFinishedJournal(job,input,output,temp){
  if(!['sift-v1','sift-v2'].includes(job.model))throw Error('Unsupported journal matcher');
  const segmentationJobId=job.parameters?.segmentationJobId;
  const materialsOnly=job.parameters?.materialsOnly===true;
  const textBoxesPromise=!materialsOnly&&orientationDaemon?orientationDaemon.analyze(input).catch(error=>{
    console.warn('Journal text detection unavailable:',error.message);return [];
  }):Promise.resolve([]);
  let segmentArgs=[];
  if(segmentationJobId){
    if(!uuid.test(segmentationJobId))throw Error('Invalid segmentation source');
    const manifestPath=path.join(temp,'source-segments.json');
    try{
      await writeFile(manifestPath,await download(`${job.user_id}/compute/${segmentationJobId}/result.json`));
      segmentArgs=['--segments',manifestPath];
    }catch(error){console.warn('Segmentation scratch expired; texture-only match',job.id,error.message);}
  }
  // Index preparation runs independently on import/edit or when this page
  // opens. Matching itself performs one database retrieval for ranked assets.
  const matchStarted=performance.now();
  const pageWordsPath=path.join(temp,'page-words.json');
  const pageCachePath=path.join(temp,'page-features.npz');
  await runJournalPython(['--page',input,...segmentArgs,'--page-cache',pageCachePath,
    '--page-words','--output',pageWordsPath]);
  const pageWords=JSON.parse(await readFile(pageWordsPath,'utf8'));
  const preparedMs=Math.round(performance.now()-matchStarted);
  const [textureCandidates,colorCandidates]=await Promise.all([
    rpc('shiye_material_feature_candidates_v1',{
      p_user_id:job.user_id,p_words:pageWords.words,p_limit:30}),
    pageWords.regions?.length?rpc('shiye_material_region_candidates_v1',{
      p_user_id:job.user_id,p_regions:pageWords.regions,p_limit:5}):Promise.resolve([])]);
  const retrievedMs=Math.round(performance.now()-matchStarted)-preparedMs;
  const unique=new Map(textureCandidates.map(row=>[row.asset_id,{...row,matchSource:'database'}]));
  let colorAdded=0;
  // Preserve the top paper-colour candidate from each coarse tile. Without
  // this, several near-white SAM regions can fill the global colour cap first.
  const tileFirst=new Map();
  for(const row of colorCandidates)
    if(row.region_index>=pageWords.segmentRegionCount&&!tileFirst.has(row.region_index))
      tileFirst.set(row.region_index,row);
  for(const row of tileFirst.values())
    if(!unique.has(row.asset_id)&&colorAdded<12){
      unique.set(row.asset_id,{...row,overlap:0,matchSource:'colorTile'});
      colorAdded++;
    }
  for(const row of [...colorCandidates].sort((a,b)=>Number(b.score)-Number(a.score)))
    if(!unique.has(row.asset_id)&&colorAdded<40){
      unique.set(row.asset_id,{...row,overlap:0,matchSource:'segment'});
      colorAdded++;
    }
  const candidates=[...unique.values()];
  const manifest=path.join(temp,'candidates.json');
  await writeFile(manifest,JSON.stringify(candidates.map(row=>({assetId:row.asset_id,feature:row.feature}))));
  const geometryPath=path.join(temp,'geometry.json');
  let geometry=[],segments=[];
  try{
    await runJournalPython(['--page',input,'--page-cache',pageCachePath,
      '--candidates',manifest,'--output',geometryPath]);
    const verified=JSON.parse(await readFile(geometryPath,'utf8'));
    geometry=verified.matches||[];
    segments=verified.regions||[];
  }catch(error){console.warn('Optional journal location check failed',job.id,error.message);}
  const located=new Map(geometry.map(item=>[item.assetId,item]));
  const textBoxes=await textBoxesPromise;
  const result={version:1,width:pageWords.width,height:pageWords.height,
    pageColor:pageWords.pageColor,regions:segments,textBoxes,
    matches:candidates.map(row=>{
      const location=located.get(row.asset_id);
      return {assetId:row.asset_id,score:Number(row.score),overlap:row.overlap,
        suggested:Boolean(location?.suggested),
        ...(location?.polygon?{polygon:location.polygon,inliers:location.inliers,
          geometryScore:location.score,inlierRatio:location.inlierRatio,
          sourceCoverage:location.sourceCoverage}:{}),
        matchSource:row.matchSource};
    })};
  await writeFile(output,JSON.stringify(result));
  console.log('Journal database match',job.id,'words',pageWords.words.length,
    'matches',candidates.length,'located',geometry.length,'regions',segments.length,
    'timingMs',{prepared:preparedMs,retrieved:retrievedMs,
      verified:Math.round(performance.now()-matchStarted)-preparedMs-retrievedMs});
}
function runJournalPython(args){
  const python=env.SHIYE_MATCH_PYTHON||path.join(samRoot,'.venv/bin/python');
  return new Promise((resolve,reject)=>{
    const child=spawn(python,[path.join(root,'match-journal-materials.py'),...args],{stdio:['ignore','pipe','pipe']});
    let stderr='';child.stdout.resume();child.stderr.on('data',chunk=>{stderr=(stderr+chunk.toString()).slice(-1000);});
    const timer=setTimeout(()=>child.kill('SIGKILL'),10*60_000);
    child.on('error',error=>{clearTimeout(timer);reject(error);});
    child.on('close',code=>{clearTimeout(timer);code===0?resolve():reject(Error('Journal matcher failed: '+stderr.slice(-300)));});
  });
}
async function indexMissingMaterialFeatures(userId,temp,assetIds=null){
  let after='',indexed=0;
  for(;;){
    const missing=await rpc('shiye_material_feature_missing_v1',{
      p_user_id:userId,p_after:after,p_limit:60,p_asset_ids:assetIds});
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
      const manifest=path.join(temp,'index-input-'+indexed+'.json');
      const output=path.join(temp,'index-output-'+indexed+'.json');
      await writeFile(manifest,JSON.stringify(valid));
      await runJournalPython(['--index-manifest',manifest,'--output',output]);
      const features=JSON.parse(await readFile(output,'utf8'));
      for(let offset=0;offset<features.length;offset+=8){
        indexed+=await rpc('shiye_upsert_material_features_v1',{
          p_user_id:userId,p_items:features.slice(offset,offset+8)});
      }
      await boundedMap(valid,8,entry=>rm(entry.file,{force:true}));
    }
    if(missing.length<60)break;
  }
  return indexed;
}
async function processJob(job,samDaemon,prepared=null){
  const prefix=`${job.user_id}/compute/${job.id}/`;
  let temp=prepared?.temp;
  const started=prepared?.started??performance.now(),stages={};
  try{
    if(!uuid.test(job.id)||!/^\d{10,22}$/.test(job.user_id)||
      job.input_path!==prefix+(job.kind==='material-feature-index'?'index':'input.png')||
      !Number.isInteger(job.attempts)||job.attempts<1||job.attempts>3)
      throw Error('Claimed job invalid');
    if(!temp)temp=await mkdtemp(path.join(os.tmpdir(),'shiye-compute-'));
    if(job.kind==='material-feature-index'){
      if(job.model!=='sift-v2'||!Array.isArray(job.parameters?.assetIds)||
        job.parameters.assetIds.length<1||job.parameters.assetIds.length>20)throw Error('Invalid feature-index job');
      const indexed=await indexMissingMaterialFeatures(job.user_id,temp,job.parameters.assetIds);
      await upload(prefix+'result.json',Buffer.from(JSON.stringify({version:1,indexed})),'application/json');
      const finished=await rpc('shiye_finish_compute_job_v1',{
        p_id:job.id,p_worker_id:workerID,p_attempt:job.attempts,p_result_path:prefix+'result.json'});
      if(finished?.status!=='completed')throw Error('Index completion not committed');
      await notify(job.id);
      console.log('Indexed material features',job.id,indexed);
      return;
    }
    const input=path.join(temp,'input.png'),output=path.join(temp,'output');
    if(prepared?.error)throw prepared.error;
    if(!prepared)await writeFile(input,await download(job.input_path));
    stages.downloadMs=prepared?.downloadMs??Math.round(performance.now()-started);
    if(job.kind==='journal-material-match'){
      const manifestPath=path.join(temp,'match-result.json');
      await matchFinishedJournal(job,input,manifestPath,temp);
      const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
      if(manifest.version!==1||!Array.isArray(manifest.matches)||manifest.matches.length>1000)
        throw Error('Journal matcher output invalid');
      await upload(prefix+'result.json',Buffer.from(JSON.stringify(manifest)),'application/json');
      const finished=await rpc('shiye_finish_compute_job_v1',{
        p_id:job.id,p_worker_id:workerID,p_attempt:job.attempts,p_result_path:prefix+'result.json'});
      if(finished?.status!=='completed')throw Error('Job completion not committed');
      await notify(job.id);
      console.log('Completed journal match',job.id,'candidates',manifest.matches.length);
      return;
    }
    const orientationPreparation=orientationDaemon&&job.kind==='material-recognition'
      ?orientationDaemon.prepare(input).catch(error=>{
          console.warn('Direction prepass unavailable:',error.message);return null;
        }):null;
    if(!prepared)await runFastOrLegacy(input,output,job,samDaemon);
    stages.modelMs=prepared?.modelMs??Math.round(performance.now()-started-stages.downloadMs);
    const materials=path.join(output,'materials');
    const manifestPath=path.join(materials,'result.json');
    if(orientationDaemon&&job.kind==='material-recognition'){
      const orientationStarted=performance.now();
      const locations=await orientationPreparation;
      try{await orientationDaemon.run(input,manifestPath,locations);}
      catch(error){console.warn('Direction inference unavailable; using geometric alignment:',error.message);}
      stages.orientationMs=Math.round(performance.now()-orientationStarted);
    }
    const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
    if(![1,2].includes(manifest.version)||!manifest.objects.length||manifest.objects.length>250)
      throw Error('Model produced no usable masks or too many objects');
    if(manifest.version===1)await boundedMap(manifest.objects,4,async item=>{
      if(!/^material-\d{3}\.png$/.test(item.file))throw Error('Output file invalid');
      await upload(prefix+item.file,await readFile(path.join(materials,item.file)),'image/png');
    });
    await upload(prefix+'result.json',Buffer.from(JSON.stringify(manifest)),'application/json');
    stages.uploadMs=Math.round(performance.now()-started-stages.downloadMs-stages.modelMs-(stages.orientationMs||0));
    const finished=await rpc('shiye_finish_compute_job_v1',{
      p_id:job.id,p_worker_id:workerID,p_attempt:job.attempts,p_result_path:prefix+'result.json'});
    if(finished?.status!=='completed')throw Error('Job completion not committed');
    await notify(job.id);
    console.log('Completed job',job.id,'objects',manifest.objects.length,'timing',JSON.stringify({
      ...stages,totalMs:Math.round(performance.now()-started)}));
  }catch(error){
    console.error('Job failed',job.id,error.message);
    try{
      const state=await rpc('shiye_finish_compute_job_v1',{
        p_id:job.id,p_worker_id:workerID,p_attempt:job.attempts,p_error_code:'COMPUTE_FAILED'});
      if(state?.status==='failed')await notify(job.id);
      else if(state?.status==='queued')setTimeout(()=>lanes.hint(job.id),job.attempts===1?31_000:91_000);
    }catch(finishError){console.error('Failed to update job',job.id,finishError.message);}
  }finally{if(temp)await rm(temp,{recursive:true,force:true}).catch(error=>
    console.warn('Compute scratch cleanup failed:',error.message));}
}
let effectiveBatch=maxBatch,successfulBatches=0;
async function inferBatch(entries){
  if(entries.length===1){
    const entry=entries[0];
    try{
      const start=performance.now();
      await runFastOrLegacy(path.join(entry.prepared.temp,'input.png'),
        path.join(entry.prepared.temp,'output'),entry.job,samDaemon);
      entry.prepared.modelMs=Math.round(performance.now()-start);
    }catch(error){entry.prepared.error=error;}
    return;
  }
  try{
    const start=performance.now();
    const results=await samDaemon.runBatch(entries.map(({job,prepared})=>
      batchPayload(job,path.join(prepared.temp,'input.png'),path.join(prepared.temp,'output'))));
    const modelMs=Math.round(performance.now()-start);
    console.log('SAM batch finished',entries.length,'modelMs',modelMs);
    for(let index=0;index<entries.length;index++){
      entries[index].prepared.modelMs=modelMs;
      if(!results[index].ok)
        entries[index].prepared.error=Error(results[index].error||'Batch inference failed');
    }
    if(++successfulBatches>=12&&effectiveBatch<maxBatch){effectiveBatch++;successfulBatches=0;}
  }catch(error){
    successfulBatches=0;
    effectiveBatch=Math.min(effectiveBatch,Math.max(2,Math.ceil(entries.length/2)));
    console.warn('SAM batch failed; splitting:',error.message,'nextLimit',effectiveBatch);
    const middle=Math.ceil(entries.length/2);
    await inferBatch(entries.slice(0,middle));
    await inferBatch(entries.slice(middle));
  }
}
async function processBatch(jobs){
  for(let offset=0;offset<jobs.length;){
    if(!canBatch(jobs[offset])){
      await processJob(jobs[offset++],samDaemon);
      continue;
    }
    const group=[];
    while(offset<jobs.length&&group.length<effectiveBatch&&canBatch(jobs[offset]))
      group.push(jobs[offset++]);
    if(group.length===1){await processJob(group[0],samDaemon);continue;}
    const prepared=await Promise.all(group.map(async job=>{
      let temp;
      const started=performance.now();
      try{
        temp=await mkdtemp(path.join(os.tmpdir(),'shiye-compute-'));
        await writeFile(path.join(temp,'input.png'),await download(job.input_path));
        return {temp,started,downloadMs:Math.round(performance.now()-started)};
      }catch(error){return {temp,started,error};}
    }));
    const ready=group.map((job,index)=>({job,prepared:prepared[index]}))
      .filter(entry=>!entry.prepared.error);
    if(ready.length)await inferBatch(ready);
    await Promise.all(group.map((job,index)=>processJob(job,samDaemon,prepared[index])));
  }
}
async function lookupBatchOwners(ids){
  const owners=new Map();
  for(let offset=0;offset<ids.length;offset+=40){
    const batch=ids.slice(offset,offset+40).filter(id=>uuid.test(id));
    if(!batch.length)continue;
    const url=new URL(gateway+'/v1/rdb/rest/shiye_compute_jobs');
    url.searchParams.set('select','id,user_id');
    url.searchParams.set('id','in.('+batch.join(',')+')');
    url.searchParams.set('limit',String(batch.length));
    const response=await fetch(url,{headers:{...auth,accept:'application/json'},
      signal:AbortSignal.timeout(15000),cache:'no-store'});
    if(!response.ok)throw Error('Compute queue owner lookup failed: HTTP '+response.status);
    for(const row of await response.json())
      if(batch.includes(row.id)&&typeof row.user_id==='string')owners.set(row.id,row.user_id);
  }
  return owners;
}
const lanes=createJobBatchPool({maxBatch,
  claim:requested=>rpc('shiye_claim_compute_job_v1',{p_worker_id:workerID,p_id:requested}),
  lookupOwners:lookupBatchOwners,processBatch,
  notifyFailed:id=>uuid.test(id)?notify(id):Promise.resolve(),
  onError:error=>console.error('Compute lane stopped:',error.message)});
const query=async(table,params)=>{
  const url=new URL(gateway+'/v1/rdb/rest/'+table);for(const [key,value] of Object.entries(params))url.searchParams.set(key,value);
  const response=await fetch(url,{headers:{...auth,accept:'application/json'},signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error('CloudBase creative query failed: HTTP '+response.status);return response.json();
};
async function recoverComputeJobs(){
  // One recovery scan on MQTT connection, never an idle polling loop. The
  // cursor remains stable while earlier rows are completed by this worker.
  let after='';
  for(;;){
    const rows=await query('shiye_compute_jobs',{select:'id,status,lease_until',
      status:'in.(queued,running)',...(after?{id:'gt.'+after}:{}),
      order:'id.asc',limit:'100'});
    for(const row of rows){
      if(!uuid.test(row.id))continue;
      const delay=Math.max(0,(Date.parse(row.lease_until)||0)-Date.now());
      if(delay) setTimeout(()=>lanes.hint(row.id),delay+500);
      else lanes.hint(row.id);
    }
    if(rows.length<100)return;
    after=rows.at(-1).id;
  }
}
const creative=env.SHIYE_CREATIVE_API_KEY?createCreativeWorker({key:env.SHIYE_CREATIVE_API_KEY,dns:env.SHIYE_CREATIVE_DNS||'system',samRoot,rpc,
  store:{download,upload},notify:id=>notify(id,'/api/creative-worker-notify'),
  lookupRecords:async(userID,store,ids)=>query('shiye_records',{select:'id,record',user_id:'eq.'+userID,store:'eq.'+store,id:'in.('+ids.join(',')+')',limit:String(ids.length)}),
  listCheckpoints:id=>query('shiye_creative_checkpoints',{select:'job_id,seq,object_path,object_hash',job_id:'eq.'+id,order:'seq.asc',limit:'512'}),
  lookup:async id=>(await query('shiye_creative_jobs',{select:'id,status,lease_until',id:'eq.'+id}))[0],
  listActive:async()=>{
    const result=[];
    for(let offset=0;;offset+=100){const rows=await query('shiye_creative_jobs',{select:'id',status:'in.(queued,running)',order:'created_at.asc,id.asc',limit:'100',offset:String(offset)});result.push(...rows);if(rows.length<100)return result;}
  }
}):null;
const client=mqtt.connect('mqtts://g9eb1e1c.ala.cn-hangzhou.emqxsl.cn:8883',{
  clientId:workerID,username:env.SHIYE_EMQX_GPU_USERNAME,password:env.SHIYE_EMQX_GPU_PASSWORD,
  clean:false,reconnectPeriod:3000,connectTimeout:15000,protocolVersion:5,rejectUnauthorized:true,
  keepalive:30,properties:{sessionExpiryInterval:86400}
});
client.on('connect',()=>client.subscribe(topic,{qos:1},error=>{
  if(error)console.error('MQTT subscribe failed:',error.message);
  else{console.log('拾页计算服务器 connected; waiting for MQTT jobs');
    void recoverComputeJobs().catch(error=>console.warn('Compute recovery unavailable:',error.message));
    void creative?.recover().catch(error=>console.warn('Creative recovery unavailable:',error.message));}
}));
client.on('message',(incoming,bytes)=>{
  if(incoming!==topic||bytes.length>4096)return;
  try{const event=JSON.parse(bytes.toString());
    if(!uuid.test(event.jobId))return;
    if(event.type==='job_queued')lanes.hint(event.jobId);
    if(event.type==='creative_queued')creative?.hint(event.jobId);
    if(event.type==='creative_cancelled')void creative?.cancelHint(event.jobId).catch(error=>console.warn('Creative cancellation check unavailable:',error.message));}
  catch{/* Invalid notifications do not affect authoritative database state. */}
});
client.on('error',error=>console.error('MQTT connection unavailable:',error.message));
let shuttingDown=false;
let draining=false;
const statusPath=env.SHIYE_RUNTIME_STATUS;
async function runtimeStatus(){
  if(!statusPath)return;
  await mkdir(path.dirname(statusPath),{recursive:true});
  const temp=statusPath+'.tmp';
  await writeFile(temp,JSON.stringify({pid:process.pid,root:path.resolve(root,'..'),updatedAt:Date.now(),draining,busy:lanes.busy||Boolean(creative?.busy)}),{mode:0o600});
  await rename(temp,statusPath);
}
const statusTimer=setInterval(()=>void runtimeStatus().catch(()=>{}),2000);statusTimer.unref();
process.on('SIGUSR1',()=>{
  if(draining)return;draining=true;
  client.end(false,{},()=>void runtimeStatus());
});
async function shutdown(){
  if(shuttingDown)return;shuttingDown=true;
  clearInterval(statusTimer);
  const timeout=setTimeout(()=>process.exit(0),20000);timeout.unref();
  await new Promise(resolve=>client.end(false,{},resolve));
  await creative?.close();
  samDaemon.stop();orientationDaemon?.stop();
  process.exit(0);
}
process.once('SIGTERM',()=>void shutdown());process.once('SIGINT',()=>void shutdown());
