import {privateCache} from './private-cache.js';
import {sampleThumbnail,unpackDistribution,storedColors,registerColors} from './inventory-colors.js';

const pending=new Map();
const owner=account=>(import.meta.env?.VITE_SHIYE_CLOUDBASE_ENV_ID||'cloud')+':'+account;
const colorKey=a=>JSON.stringify([a.id,a.blobId,a.imageHash,a.staticPath]);
export function readColors(account,asset,load){
  const id='cover-colors-v3:'+asset.id,version=colorKey(asset);
  const key=JSON.stringify([account,version]);
  if(!pending.has(key))pending.set(key,(async()=>{
    const hit=await privateCache.get(owner(account),id).catch(()=>null);
    if(hit?.version===version)return unpackDistribution(hit.colors);
    const url=await load();
    if(!url||url.includes('#shiye-image='))return null;
    const colors=await sampleThumbnail(url);
    if(colors.bucket!=null)await privateCache.put(owner(account),id,{version,colors}).catch(()=>{});
    return unpackDistribution(colors);
  })().finally(()=>pending.delete(key)));
  return pending.get(key).then(colors=>{
    if(colorKey(asset)===version)registerColors(asset,colors);
    return colors;
  });
}

// Reuse covers already loaded for browsing or generated during import.
// Never start a second network request just to prepare a palette.
const queue=new Map();
let scheduled=false;
export function scheduleCoverColors(state,id,url){
  if(!state.accountId||!id||!url||state.route==='data')return;
  const account=state.accountId;
  queue.set(id,async()=>{
    if(state.accountId!==account)return;
    const asset=state.assets.find(a=>a.blobId===id&&!a.hidden&&!a.isCreativePreset&&!a.isProjectInternal);
    if(asset&&!storedColors(asset))await readColors(account,asset,()=>url);
  });
  if(scheduled)return;
  scheduled=true;
  const next=()=>{
    if(!queue.size){scheduled=false;return;}
    const run=async()=>{
      const [key,job]=queue.entries().next().value;
      queue.delete(key);
      try{await job();}catch{/* Expired object URLs are retried by the data page. */}
      next();
    };
    if(globalThis.requestIdleCallback)requestIdleCallback(run,{timeout:1500});
    else setTimeout(run,60);
  };
  next();
}
