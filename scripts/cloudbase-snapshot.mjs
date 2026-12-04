// Read-only snapshot before a CloudBase PostgreSQL schema migration.
// Credentials are supplied by the caller's environment, never stored here.
import {createCloudSnapshot,verifyCloudSnapshot} from './cloud-backup-core.mjs';

const env=process.env;
for(const key of ['SHIYE_CLOUDBASE_ENV_ID','SHIYE_CLOUDBASE_SERVICE_KEY','SHIYE_BACKUP_ROOT'])
  if(!env[key])throw Error(`Missing ${key}`);
const gateway=`https://${env.SHIYE_CLOUDBASE_ENV_ID}.api.tcloudbasegateway.com`;
const headers={Authorization:`Bearer ${env.SHIYE_CLOUDBASE_SERVICE_KEY}`};
const order={shiye_accounts:'user_id.asc',shiye_revisions:'user_id.asc',
  shiye_records:'user_id.asc,store.asc,id.asc',shiye_changes:'user_id.asc,revision.asc',
  shiye_commits:'user_id.asc'};

async function* readTable(name){
  if(!Object.hasOwn(order,name))throw Error('Unexpected backup table');
  for(let offset=0;;offset+=500){
    const params=new URLSearchParams({select:'*',order:order[name],limit:'500',offset:String(offset)});
    const response=await fetch(`${gateway}/v1/rdb/rest/${name}?${params}`,{
      headers,signal:AbortSignal.timeout(30000),redirect:'error'});
    if(!response.ok)throw Error(`${name} backup read: HTTP ${response.status}`);
    const rows=await response.json();
    if(!Array.isArray(rows))throw Error(`${name} backup response invalid`);
    for(const row of rows)yield row;
    if(rows.length<500)break;
  }
}
async function readObject({provider,path}){
  if(provider!=='cloudbase')throw Error('Backup requires a configured legacy COS reader');
  const name=path.split('/').map(encodeURIComponent).join('/');
  return fetch(`${gateway}/v1/storages/object/shiye-private/${name}`,{
    headers,signal:AbortSignal.timeout(120000),redirect:'error'});
}

const {directory,manifest}=await createCloudSnapshot({root:env.SHIYE_BACKUP_ROOT,
  maxMetadataRefreshes:5,
  readTable,readObject,onProgress:progress=>{
    if(progress.stage==='metadata'||progress.stage==='retry'||progress.count%100===0||progress.count===progress.total)
      console.log('Backup progress',progress.stage,progress.table||'',progress.count);
  }});
const verified=await verifyCloudSnapshot(directory);
console.log(JSON.stringify({directory,tables:verified.tables,objects:verified.objects,
  revisionConsistency:manifest.revisionConsistency,verified:verified.verified}));
