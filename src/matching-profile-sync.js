import {joinProfile} from './matching-profile.js';

export const matchingProfileVersion='siglip2-121-v1';
// Request missing descriptors only. Never cache a response under a different image revision.
export async function loadMatchingProfiles(account,vectors,client,stillCurrent){
 const missing=vectors.filter(row=>row.account===account&&
   (!row.profile||row.profileVersion!==matchingProfileVersion));
 const result=[];
 for(let i=0;i<missing.length;i+=40){
  if(!stillCurrent())return [];
  const batch=missing.slice(i,i+40);
  const {data,error}=await client.from('shiye_matching_profiles_v1')
    .select('user_id,asset_id,image_hash,blob_id,vector_revision,model_key,profile_version,profile')
    .eq('user_id',account).in('asset_id',batch.map(x=>x.assetId)).order('asset_id').range(0,39);
  if(error)throw Error('推荐特征同步暂时不可用');
  if(!stillCurrent())return [];
  const records=new Map((data||[]).map(r=>[r.asset_id,r]));
  for(const row of batch){
   const record=records.get(row.assetId);
   if(record?.profile_version!==matchingProfileVersion)continue;
   const joined=joinProfile(row,record,account);
   if(joined!==row)result.push(joined);
  }
 }
 return result;
}

export async function refineMatchingProfiles(account,vectors,assets,records){
 if(!records.length||typeof Worker==='undefined')return records;
 const {withNeighbors}=await import('./matching-neighbors.js');
 let worker;
 try{
  worker=new Worker(new URL('./matching-neighbors.worker.js',import.meta.url),{type:'module'});
  const evidence=await new Promise((resolve,reject)=>{
   worker.onmessage=event=>resolve(new Map(event.data));
   worker.onerror=reject;
   worker.onmessageerror=reject;
   worker.postMessage({
    assets:assets.filter(a=>!a.hidden&&!a.isProjectInternal&&!a.isCreativePreset)
     .map(({id,role,categoryEvidence,contentCategories,layoutFits})=>({id,role,categoryEvidence,contentCategories,layoutFits})),
    vectors:vectors.filter(r=>r.account===account).map(({assetId,imageHash,embedding,modelKey})=>({assetId,imageHash,embedding,modelKey})),
    requests:records.map(r=>r.assetId)
   });
  });
  return records.map(row=>withNeighbors(row,evidence.get(row.assetId)));
 }catch{
  return records;
 }finally{
  worker?.terminate();
 }
}
