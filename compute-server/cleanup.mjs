import {signals} from './work-signals.mjs';
import {sweepComputeJobs} from './retention.mjs';
import {sweepCreativeArtifacts} from '../creative-agent/runtime/retention.mjs';

const env=process.env;
const apply=process.argv.slice(2).includes('--apply');
const scheduled=apply&&env.SHIYE_CLEANUP_ON_ACTIVITY==='1';
if(process.argv.slice(2).some(arg=>arg!=='--apply'))throw Error('Unknown cleanup option');
if(!env.SHIYE_CLOUDBASE_ENV_ID||!env.SHIYE_CLOUDBASE_SERVICE_KEY)
  throw Error('Compute cleanup credentials are missing');
const gateway=`https://${env.SHIYE_CLOUDBASE_ENV_ID}.api.tcloudbasegateway.com`;
const headers={Authorization:'Bearer '+env.SHIYE_CLOUDBASE_SERVICE_KEY,Accept:'application/json'};
const objectURL=name=>gateway+'/v1/storages/object/shiye-private/'+name.split('/').map(encodeURIComponent).join('/');
async function request(url,options={}){
  const response=await fetch(url,{headers,...options,cache:'no-store',redirect:'error',
    signal:AbortSignal.timeout(30000)});
  if(!response.ok&&!(options.method==='DELETE'&&response.status===404))
    throw Object.assign(Error('CloudBase cleanup request failed: HTTP '+response.status),{status:response.status});
  return response;
}
const table=()=>new URL(gateway+'/v1/rdb/rest/shiye_compute_jobs');
async function list(cutoff,limit){
  const url=table();
  url.searchParams.set('select','id,user_id,status,input_path,result_path,updated_at');
  url.searchParams.set('status','in.(completed,failed)');
  url.searchParams.set('updated_at','lt.'+cutoff);
  url.searchParams.set('order','updated_at.asc');
  url.searchParams.set('limit',String(limit));
  return (await request(url)).json();
}
async function readManifest(name){
  let response;
  try{response=await request(objectURL(name));}
  catch(error){
    // A previous attempt may have removed every object but failed to remove
    // the database row. The manifest is always the last object deleted.
    if(error.status===404)return {version:2,objects:[]};
    throw error;
  }
  const bytes=await response.arrayBuffer();
  if(bytes.byteLength>20_000_000)throw Error('Compute manifest is too large');
  return JSON.parse(Buffer.from(bytes).toString('utf8'));
}
async function removeObject(name){await request(objectURL(name),{method:'DELETE'});}
async function removeJob(id,cutoff){
  const url=table();url.searchParams.set('id','eq.'+id);
  url.searchParams.set('select','id');
  url.searchParams.set('status','in.(completed,failed)');
  url.searchParams.set('updated_at','lt.'+cutoff);
  const response=await request(url,{method:'DELETE',headers:{...headers,Prefer:'return=representation'}});
  const rows=await response.json().catch(()=>[]);
  return Array.isArray(rows)&&rows.length===1;
}
const computeDone=scheduled?await signals.pending('cleanup'):null;
if(!scheduled||computeDone){
  const totals={deleted:0,failed:0,scanned:0,more:false,cutoff:null};
  for(let page=0;page<100;page++){
    const summary=await sweepComputeJobs({list,readManifest,
      removeObject:apply?removeObject:async()=>{},
      removeJob:apply?removeJob:async()=>false});
    totals.deleted+=summary.deleted;totals.failed+=summary.failed;
    totals.scanned+=summary.scanned;totals.more=summary.more;totals.cutoff=summary.cutoff;
    if(!apply||!summary.more||!summary.deleted)break;
  }
  const summary=totals;
  console.log('Compute retention',JSON.stringify({...summary,mode:apply?'apply':'dry-run'}));
  if(summary.failed)process.exitCode=1;

  // Invalid manifests stay protected. Retry them with the next real batch.
  if(computeDone&&(!summary.more||!summary.deleted))await computeDone.finish();
}
const creativeDone=scheduled?await signals.pending('creative'):null;
if(!scheduled||creativeDone){
  const creative=await sweepCreativeArtifacts({apply,removeObject,rpc:async(name,args)=>{
    const response=await request(gateway+'/v1/rdb/rest/rpc/'+name,{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify(args)});return response.json();
  }});
  console.log('Creative retention',JSON.stringify(creative));
  // Keep the event through the 24-hour retention window, even if a newer
  // task arrives each day. PostgreSQL still checks eligibility for every file.
  if(creativeDone&&Date.now()-creativeDone.at>86400000&&creative.scanned<20000)await creativeDone.finish();
}
