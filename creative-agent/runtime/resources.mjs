import {creationResources} from '../../scripts/creation-resources.mjs';
import {compatibleCreativeResources} from '../../compute-server/resource-compat.mjs';
let installed;
export function installedCreationResources(){
 return installed||=(async()=>{
  const local=await creationResources();
  const siteURL=process.env.SHIYE_CREATIVE_RESOURCE_SITE_URL;
  if(!siteURL)return local;
  const response=await fetch(siteURL,{cache:'no-store',signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error('无法核对网站创作资源版本');
  const site=await response.json();
  if(!compatibleCreativeResources(local,site))throw Error('计算服务与网站创作资源不兼容');
  return {...local,version:site.version};
 })().catch(error=>{installed=null;throw error;});
}
export function requireResourceVersion(expected,actual){
 if(expected!==actual)throw Object.assign(Error('创作资源正在更新，请更新拾页后重试；原稿已保留'),{code:'CREATIVE_RESOURCE_VERSION'});
}
