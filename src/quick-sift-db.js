import {cloudClient,prepareCloudClient} from './cloud-session.js';

export async function queryQuickSiftCandidates(words,{limit=120}={}){
  if(!Array.isArray(words)||words.length>6000||words.some(word=>!Number.isInteger(word)||word<0||word>=65536))
    throw Error('本机 SIFT 查询词无效');
  await prepareCloudClient();
  if(!words.length)return [];
  const {data,error}=await cloudClient().rpc('shiye_quick_material_candidates_v1',{
    p_words:words,p_limit:Math.max(1,Math.min(120,limit))});
  if(error)throw Object.assign(Error('素材特征查询失败：'+(error.message||'请稍后重试')),{cause:error});
  return Array.isArray(data)?data:[];
}
