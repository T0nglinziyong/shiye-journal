// Run after the 019 migration and a verified CloudBase backup. Missing rows
// are queried afresh on every run, so interruption never loses the cursor.
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Siglip2DaemonClient} from './siglip2-daemon-client.mjs';

const env=process.env;
for(const key of ['SHIYE_CLOUDBASE_ENV_ID','SHIYE_CLOUDBASE_SERVICE_KEY',
  'SHIYE_SIGLIP2_MODEL_DIR','SHIYE_MATCH_PYTHON'])if(!env[key])throw Error('Missing '+key);
const root=path.dirname(fileURLToPath(import.meta.url));
const gateway=`https://${env.SHIYE_CLOUDBASE_ENV_ID}.api.tcloudbasegateway.com`;
const auth={Authorization:'Bearer '+env.SHIYE_CLOUDBASE_SERVICE_KEY};
const maxItems=Number(process.argv.find(arg=>arg.startsWith('--limit='))?.slice(8)||Infinity);
if(!(maxItems>0))throw Error('Invalid --limit');

async function rpc(name,body){
  const response=await fetch(`${gateway}/v1/rdb/rest/rpc/${name}`,{
    method:'POST',headers:{...auth,'content-type':'application/json',accept:'application/json'},
    body:JSON.stringify(body),signal:AbortSignal.timeout(30000),redirect:'error'});
  if(!response.ok)throw Error(`${name}: HTTP ${response.status}`);
  return response.json();
}
async function download(storagePath){
  const name=storagePath.split('/').map(encodeURIComponent).join('/');
  const response=await fetch(`${gateway}/v1/storages/object/shiye-private/${name}`,{
    headers:auth,signal:AbortSignal.timeout(60000),redirect:'error'});
  if(!response.ok)throw Error(`Private source: HTTP ${response.status}`);
  const bytes=Buffer.from(await response.arrayBuffer());
  if(!bytes.length||bytes.length>50*1024*1024)throw Error('Private source size invalid');
  return bytes;
}
async function extract(entries,temp,batchNo){
  const manifest=path.join(temp,`manifest-${batchNo}.json`);
  const output=path.join(temp,`features-${batchNo}.json`);
  await writeFile(manifest,JSON.stringify(entries));
  await new Promise((resolve,reject)=>{
    const child=spawn(env.SHIYE_MATCH_PYTHON,[path.join(root,'match-journal-materials.py'),
      '--index-manifest',manifest,'--output',output,'--skip-image-embedding'],
    {stdio:['ignore','ignore','pipe']});
    let stderr='';child.stderr.on('data',chunk=>{stderr=(stderr+chunk).slice(-500);});
    const timer=setTimeout(()=>child.kill('SIGKILL'),300000);
    child.on('error',error=>{clearTimeout(timer);reject(error);});
    child.on('close',code=>{clearTimeout(timer);code===0?resolve():reject(Error(stderr));});
  });
  const owners=new Map();
  for(const entry of entries){
    const key=JSON.stringify([entry.assetId,entry.blobId,entry.imageHash]);
    if(!owners.has(key))owners.set(key,[]);
    owners.get(key).push(entry.userId);
  }
  return JSON.parse(await readFile(output,'utf8')).map(feature=>{
    const key=JSON.stringify([feature.assetId,feature.blobId,feature.imageHash]);
    const userId=owners.get(key)?.shift();
    if(!userId)throw Error('Backfill feature owner mismatch');
    return {...feature,userId};
  });
}

const daemon=new Siglip2DaemonClient(env.SHIYE_MATCH_PYTHON);
let afterUser='',afterAsset='',scanned=0,indexed=0,skipped=0,batchNo=0;
try{
  while(scanned<maxItems){
    const rows=await rpc('shiye_material_image_backfill_v2',{
      p_after_user:afterUser,p_after_asset:afterAsset,p_limit:Math.min(20,maxItems-scanned)});
    if(!rows.length)break;
    const last=rows.at(-1);
    afterUser=last.user_id;afterAsset=last.asset_id;
    scanned+=rows.length;
    const temp=await mkdtemp(path.join(os.tmpdir(),'shiye-siglip2-backfill-'));
    try{
      const entries=[];
      for(const row of rows){
        if(!/^\d{10,22}$/.test(row.user_id)||
          !/^[A-Za-z0-9_-]{1,100}$/.test(row.asset_id)||
          !/^[A-Za-z0-9_-]{1,100}$/.test(row.blob_id)||
          typeof row.storage_path!=='string'||
          !row.storage_path.startsWith(row.user_id+'/')||row.storage_path.includes('..')){
          skipped++;continue;
        }
        try{
          const file=path.join(temp,`${entries.length}.img`);
          await writeFile(file,await download(row.storage_path));
          entries.push({assetId:row.asset_id,blobId:row.blob_id,
            imageHash:row.image_hash,file,userId:row.user_id,
            needsFeature:row.feature_missing===true});
        }catch{skipped++;}
      }
      if(!entries.length)continue;
      const featureEntries=entries.filter(item=>item.needsFeature);
      const features=featureEntries.length?await extract(featureEntries,temp,batchNo++):[];
      const featureIds=new Set(features.map(item=>JSON.stringify([item.userId,item.assetId])));
      const encodable=entries.filter(item=>!item.needsFeature||
        featureIds.has(JSON.stringify([item.userId,item.assetId])));
      skipped+=entries.length-encodable.length;
      if(!encodable.length)continue;
      const vectors=await daemon.encode(encodable);
      for(const userId of new Set(encodable.map(item=>item.userId))){
        const userFeatures=features.filter(item=>item.userId===userId);
        const userVectors=vectors.filter(item=>item.userId===userId);
        for(let offset=0;offset<userFeatures.length;offset+=8){
          await rpc('shiye_upsert_material_features_v1',{
            p_user_id:userId,p_items:userFeatures.slice(offset,offset+8).map(({userId,...item})=>item)});
        }
        for(let offset=0;offset<userVectors.length;offset+=8){
          indexed+=await rpc('shiye_upsert_material_image_vectors_v2',{
            p_user_id:userId,p_items:userVectors.slice(offset,offset+8).map(({userId,...item})=>item)});
        }
      }
    }finally{await rm(temp,{recursive:true,force:true});}
    console.log(JSON.stringify({scanned,indexed,skipped}));
  }
  console.log('SigLIP 2 backfill finished',JSON.stringify({scanned,indexed,skipped}));
}finally{daemon.stop();}
