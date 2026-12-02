import {applyFreshClassification,classifyCloudAsset} from './cloud-asset-classification.js';

export const pendingAutoOrganizations=assets=>assets.filter(asset=>
  asset.autoOrganizationPendingAt&&!asset.autoOrganized&&
  Number(asset.autoOrganizationAttempts||0)<3&&!asset.reclassificationPendingAt&&
  !asset.isCreativePreset&&!asset.isProjectInternal);

const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const retryable=error=>{
  const status=Number(error?.status);
  return !status||status===408||status===409||status===429||status>=500;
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
      let result;
      for(let attempt=Number(record.autoOrganizationAttempts||0)+1;attempt<=3;attempt++){
        if(state.accountId!==accountID||!isCurrent())return;
        const current=state.assets.find(asset=>asset.id===record.id);
        if(!current||current.autoOrganized||!current.autoOrganizationPendingAt)return;
        // Persist the budget before each request so a tab close cannot reset
        // the three-attempt limit or mistake an interrupted job for success.
        current.autoOrganizationAttempts=attempt;
        await db.put('assets',current);
        try{
          await db.flushProjects();
          result=await classify(record.id,{db,skipFlush:true,skipRefresh:true});
          break;
        }catch(error){
          if(!retryable(error)){
            current.autoOrganizationAttempts=3;
            await db.put('assets',current);
            throw error;
          }
          if(attempt===3)throw error;
          await pause(500*attempt);
        }
      }
      if(state.accountId!==accountID||!isCurrent())return;
      const current=state.assets.find(asset=>asset.id===record.id);
      applyFreshClassification(current,record,result);
      if(typeof window!=='undefined'){
        window.dispatchEvent(new Event('shiye-library-refresh'));
        window.dispatchEvent(new Event('shiye-matching-refresh'));
      }
    },onError});
  if(state.accountId===accountID)await db.refreshCloud();
}
