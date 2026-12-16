import {openDB} from 'idb';
import {projectedAttributes} from './matching-vector-ranker.js';

const DATABASE='shiye-image-vectors-v2';
const MODEL='siglip2-base-patch16-384-768-v1';
const DIMENSIONS=768;
let connection;
const database=()=>connection??=openDB(DATABASE,1,{upgrade(db){
  const vectors=db.createObjectStore('vectors',{keyPath:'key'});
  vectors.createIndex('account','account');
  db.createObjectStore('cursors',{keyPath:'account'});
}}).catch(error=>{connection=null;throw error;});
export async function closeImageVectorCache(){
  if(connection){const db=await connection;db.close();connection=null;}
}

const validVector=row=>row?.modelKey===MODEL&&Array.isArray(row.embedding)&&
  row.embedding.length===DIMENSIONS&&row.embedding.every(Number.isFinite);

export async function syncImageVectors(account,fetchPage,{pageSize=200}={}){
  const db=await database();
  let revision=(await db.get('cursors',account))?.revision||0,downloaded=0;
  for(;;){
    const rows=await fetchPage(revision,pageSize);
    if(!Array.isArray(rows))throw Error('图像索引增量格式无效');
    if(!rows.length)break;
    const tx=db.transaction(['vectors','cursors'],'readwrite');
    for(const row of rows){
      if(!validVector(row)||!Number.isSafeInteger(row.revision)||row.revision<=revision||
        typeof row.assetId!=='string')throw Error('图像索引内容无效');
      tx.objectStore('vectors').put({key:JSON.stringify([account,row.assetId]),account,
        assetId:row.assetId,blobId:row.blobId,imageHash:row.imageHash,modelKey:MODEL,
        revision:row.revision,embedding:new Float32Array(row.embedding),
        projected:projectedAttributes(row.embedding),
        labHistogram:new Float32Array(row.labHistogram||[]),
        texture:new Float32Array(row.texture||[])});
      revision=row.revision;
      downloaded++;
    }
    tx.objectStore('cursors').put({account,revision});
    await tx.done;
    if(rows.length<pageSize)break;
  }
  return downloaded;
}

export async function cachedImageVectors(account,assets){
  const db=await database(),allowed=new Map(assets.map(asset=>[asset.id,asset]));
  const rows=await db.getAllFromIndex('vectors','account',account);
  const valid=rows.filter(row=>{
    const asset=allowed.get(row.assetId);
    return asset&&!asset.hidden&&!asset.isProjectInternal&&!asset.isCreativePreset&&
      asset.blobId===row.blobId&&
      (asset.imageHash||`blob:${asset.blobId}`)===row.imageHash;
  });
  const stale=valid.filter(row=>!row.projected);
  if(stale.length){
    const tx=db.transaction('vectors','readwrite');
    for(const row of stale){row.projected=projectedAttributes(row.embedding);tx.store.put(row);}
    await tx.done;
  }
  return valid;
}

function cosine(a,b){
  if(a.length!==DIMENSIONS||b.length!==DIMENSIONS)return 0;
  let dot=0,aa=0,bb=0;
  for(let i=0;i<DIMENSIONS;i++){dot+=a[i]*b[i];aa+=a[i]*a[i];bb+=b[i]*b[i];}
  return aa&&bb?dot/Math.sqrt(aa*bb):0;
}
function histogramSimilarity(a,b){
  if(a.length!==24||b.length!==24)return 0;
  let overlap=0;
  for(let i=0;i<24;i++)overlap+=Math.min(a[i],b[i]);
  return Math.max(0,Math.min(1,overlap/3));
}
function textureSimilarity(a,b){
  if(a.length!==4||b.length!==4)return 0;
  let difference=0;
  for(let i=0;i<4;i++)difference+=Math.abs(a[i]-b[i]);
  return Math.max(0,1-difference/4);
}
export function rankImageSimilarity(sourceId,rows,{limit=24}={}){
  const source=rows.find(row=>row.assetId===sourceId);
  if(!source)return [];
  return rows.filter(row=>row.assetId!==sourceId).map(row=>({assetId:row.assetId,
    score:0.75*Math.max(0,cosine(source.embedding,row.embedding))+
      0.18*histogramSimilarity(source.labHistogram,row.labHistogram)+
      0.07*textureSimilarity(source.texture,row.texture)}))
    .sort((a,b)=>b.score-a.score||a.assetId.localeCompare(b.assetId)).slice(0,limit);
}

// Only attach the supplemental profile to a still-current cached embedding.
// Never advance the image synchronization cursor or write a catalog record.
export async function cacheMatchingProfiles(account,records,stillCurrent){
 if(!records.length||!stillCurrent())return;
 const db=await database();
 if(!stillCurrent())return;
 const tx=db.transaction('vectors','readwrite');
 for(const row of records){
  if(row.account!==account||!stillCurrent())continue;
  const key=JSON.stringify([account,row.assetId]);
  const current=await tx.store.get(key);
  if(current?.account!==account||current.assetId!==row.assetId||current.revision!==row.revision||
    current.blobId!==row.blobId||current.imageHash!==row.imageHash||current.modelKey!==row.modelKey)continue;
  tx.store.put({...current,profile:row.profile,profileVersion:row.profileVersion});
 }
 await tx.done;
}
