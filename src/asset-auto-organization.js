import {applyFreshClassification,classifyCloudAsset} from './cloud-asset-classification.js';

export const pendingAutoOrganizations=assets=>assets.filter(asset=>
  asset.autoOrganizationPendingAt&&!asset.autoOrganized&&!asset.reclassificationPendingAt&&
  !asset.isCreativePreset&&!asset.isProjectInternal);

export async function runAutoOrganization(records,{db,state,assetOrganization,
  onError=()=>{},classify=classifyCloudAsset}={}){
  if(!records.length)return;
  const accountID=state.accountId;
  await assetOrganization.run(records,{waitForSave:()=>db.flushProjects(),
    organize:async(record,isCurrent)=>{
      if(state.accountId!==accountID||!isCurrent())return;
      const result=await classify(record.id,{db,skipFlush:true,skipRefresh:true});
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
