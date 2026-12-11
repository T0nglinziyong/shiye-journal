import {applyFreshClassification,classifyCloudAsset} from './cloud-asset-classification.js';

export const pendingAutoOrganizations=assets=>assets.filter(asset=>
  asset.autoOrganizationPendingAt&&!asset.autoOrganized&&
  Number(asset.autoOrganizationAttempts||0)<3&&!asset.reclassificationPendingAt&&
  !asset.isCreativePreset&&!asset.isProjectInternal);

export const autoOrganizationStatus=asset=>{
  if(!asset?.autoOrganizationPendingAt||asset.autoOrganized)return null;
  return Number(asset.autoOrganizationAttempts||0)>=3?'failed':'queued';
};

const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const retryable=error=>{
  const status=Number(error?.status);
  return !status||status===408||status===409||status===429||status>=500;
};
const retryDelay=(error,attempt)=>{
  // A timeout may have reached the model and committed despite a lost reply.
  // Give that operation time to settle before the idempotent server check.
  const status=Number(error?.status);
  return (!status||status===408||status===504?3000:600)*attempt;
};

async function waitForUpload(db){
  for(let attempt=1;attempt<=3;attempt++){
    try{return await db.flushProjects();}
    catch(error){if(attempt===3||!retryable(error))throw error;
      await pause(350*attempt);}
  }
}

export async function runAutoOrganization(records,{db,state,assetOrganization,
  onError=()=>{},classify=classifyCloudAsset}={}){
  if(!records.length)return;
  const accountID=state.accountId;
  await assetOrganization.run(records,{waitForSave:()=>waitForUpload(db),
    organize:async(record,isCurrent)=>{
      if(state.accountId!==accountID||!isCurrent())return;
      const current=state.assets.find(asset=>asset.id===record.id);
      if(!current||current.autoOrganized||!current.autoOrganizationPendingAt)return;
      // Upload/compute can briefly lag the durable import. Retry only
      // transient failures; persist the budget so reloading cannot create an
      // unbounded series of paid model requests.
      let result;
      while(state.accountId===accountID&&isCurrent()){
        current.autoOrganizationAttempts=Number(current.autoOrganizationAttempts||0)+1;
        await db.put('assets',current);
        try{
          await db.flushProjects();
          result=await classify(record.id,{db,skipFlush:true,skipRefresh:true});
          break;
        }catch(error){
          const canRetry=retryable(error)&&current.autoOrganizationAttempts<3;
          current.autoOrganizationFailedAt=new Date().toISOString();
          current.autoOrganizationLastError=/^[A-Z][A-Z0-9_]{1,80}$/.test(error?.code||'')?
            error.code:'CLASSIFICATION_REQUEST_FAILED';
          if(!canRetry)current.autoOrganizationAttempts=3;
          await db.put('assets',current);
          if(typeof window!=='undefined')window.dispatchEvent(new Event('shiye-library-refresh'));
          if(!canRetry)throw error;
          await pause(retryDelay(error,current.autoOrganizationAttempts));
        }
      }
      if(!result)return;
      if(state.accountId!==accountID||!isCurrent())return;
      applyFreshClassification(current,record,result);
      if(typeof window!=='undefined'){
        window.dispatchEvent(new Event('shiye-library-refresh'));
        window.dispatchEvent(new Event('shiye-matching-refresh'));
      }
    },onError});
  if(state.accountId===accountID)await db.refreshCloud();
}
