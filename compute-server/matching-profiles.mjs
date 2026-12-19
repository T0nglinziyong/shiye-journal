// CPU-only projection of already indexed images. No private assets or geometry on disk.
import {stat} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
import {describeProfile,groupLengths,profileSchema} from '../src/matching-profile.js';
import {matchingProfileVersion} from '../src/matching-profile-sync.js';

const bytes=readFileSync(new URL('../src/matching-text-directions.json',import.meta.url));
if(createHash('sha256').update(bytes).digest('hex')!=='12e83f76a7d29f3d18311800edbce3ec1602ab2080cbea4858aac68184595ca2')
  throw Error('Unexpected text encoder artifact');
const model=JSON.parse(bytes);
function vector(x){
  if(!Array.isArray(x)||x.length!==768||!x.every(Number.isFinite))throw Error('Invalid vector');
  return x;
}
function unit(x){
  const norm=Math.hypot(...vector(x));
  if(!norm||!Number.isFinite(norm))throw Error('Invalid norm');
  return x.map(t=>t/norm);
}
const axes=Object.keys(groupLengths).map(key=>[
  key,({role:.75,content:.8,layout:.25})[key]??.15,model.groups[key].vectors.map(unit)
]);
export function project(row,center){
  const image=unit(JSON.parse(row.embedding));
  if(Math.hypot(...vector(center))>1.00001)throw Error('Invalid calibration');
  const groups={},evidence={};
  for(const [key,lambda,directions] of axes){
    const x=image.map((v,i)=>v-lambda*center[i]);
    const logits=directions.map(w=>{
      let dot=0;
      for(let i=0;i<x.length;i++)dot+=w[i]*x[i];
      return 55*dot;
    });
    const best=Math.max(...logits),mass=logits.map(v=>Math.exp(v-best));
    const total=mass.reduce((a,b)=>a+b,0),p=mass.map(x=>x/total);
    groups[key]=p.map(v=>Number(v.toFixed(8)));
    const entropy=-p.reduce((s,x)=>s+(x?x*Math.log(x):0),0);
    evidence[key]=Number(Math.max(0,1-entropy/Math.log(p.length)).toFixed(7));
  }
  const {visual,labHistogram,textureStats}=row;
  const profile={schema:profileSchema,modelKey:model.modelKey,encoderRevision:model.revision,
    visual,labHistogram,textureStats,groups,evidence};
  if(!describeProfile(profile))throw Error('Incomplete physical features');
  return profile;
}

export async function reconcile(rpc,scope,{check=false}={}){
  const counts={pending:0,written:0,invalid:0,stale:0};
  let after='';
  for(;;){
    const batch=await rpc('shiye_matching_pending_v1',{p_scope:scope,p_after:after});
    if(batch.version!==matchingProfileVersion||!Array.isArray(batch.items)||batch.items.length>20)
      throw Error('Invalid server response');
    if(!batch.items.length)break;
    vector(batch.center);
    const items=[];
    for(const row of batch.items){
      if(!row.assetId||typeof row.assetId!=='string'||!/^\d+$/.test(row.revision))throw Error('Invalid cursor');
      counts.pending++;
      try{
        const {groups,evidence}=project(row,batch.center);
        items.push({assetId:row.assetId,revision:row.revision,groups,evidence});
      }catch{counts.invalid++;}
    }
    const next=batch.items.at(-1).assetId;
    if(after===next)throw Error('Repeated cursor');
    after=next;
    if(!check&&items.length){
      const n=await rpc('shiye_matching_commit_v1',{p_scope:scope,p_version:matchingProfileVersion,p_items:items});
      if(!Number.isInteger(n)||n<0||n>items.length)throw Error('Invalid receipt');
      counts.written+=n;
      counts.stale+=items.length-n;
    }
    if(batch.items.length<20)break;
  }
  return counts;
}
async function main(){
  const {SHIYE_CLOUDBASE_ENV_ID:id,SHIYE_CLOUDBASE_SERVICE_KEY:key,SHIYE_MATCHING_SCOPE:scope='personal'}=process.env;
  const mode=process.argv[2]||'--check';
  if(!/^[a-z0-9-]+$/.test(id||'')||!key||!/^[a-z0-9_-]{1,48}$/.test(scope)||
    !['--check','--once','--watch'].includes(mode)||process.argv.length>3)throw Error('Invalid configuration');
  const rpc=async(name,body)=>{
    const response=await fetch('https://'+id+'.api.tcloudbasegateway.com/v1/rdb/rest/rpc/'+name,{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),
      headers:{Authorization:'Bearer '+key,'content-type':'application/json',accept:'application/json'},
      body:JSON.stringify(body)});
    if(!response.ok)throw Error('RPC HTTP '+response.status);
    return response.json();
  };
  // The compute worker signals successful index writes in the shared user
  // runtime directory. No database heartbeat while the library is idle.
  const marker=process.env.XDG_RUNTIME_DIR+'/shiye-vectors-updated';
  const stamp=()=>stat(marker).then(s=>s.mtimeMs,()=>0);
  let failures=0,first=true;
  do{
    const before=await stamp();
    try{
      const counts=await reconcile(rpc,scope,{check:mode==='--check'});
      if(mode!=='--watch'||counts.pending||failures||first)console.log(mode,JSON.stringify(counts));
      first=false;
      failures=0;
      if(mode!=='--watch'&&counts.invalid)process.exitCode=2;
    }catch(error){
      console.error(/^RPC HTTP \d+$/.test(error.message)?error.message:'Matching profile sync failed');
      if(mode!=='--watch'){process.exitCode=1;return;}
      failures++;
    }
    if(mode!=='--watch')return;
    if(failures){await sleep(Math.min(1800000*2**(failures-1),21600000));continue;}
    const deadline=Date.now()+21600000;
    while(Date.now()<deadline&&await stamp()===before)await sleep(15000);
  }while(true);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  main().catch(()=>{console.error('Check worker environment and mode');process.exitCode=1;});
