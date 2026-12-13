import {automaticImprint} from './material-postprocess.js';

// One transient worker per first-use job. Serialize large rasters on mobile.
let idle=Promise.resolve();
export function prepareCreationImprint(image,kindDetail,source){
  const job=idle.then(()=>processImage(image,kindDetail,source));
  idle=job.catch(()=>{});
  return job;
}

async function processImage(image,kindDetail,source){
  if(typeof Worker==='undefined'||typeof createImageBitmap==='undefined'||
    typeof OffscreenCanvas==='undefined'||!OffscreenCanvas.prototype.convertToBlob)
    return automaticImprint(image,kindDetail,source);
  let worker,bitmap,timer,result;
  try{
    bitmap=await createImageBitmap(image);
    worker=new Worker(new URL('./automatic-imprint-worker.js',import.meta.url),{type:'module'});
    result=await new Promise((resolve,reject)=>{
      timer=setTimeout(()=>reject(Error('印迹处理超时')),30000);
      worker.onerror=worker.onmessageerror=()=>reject(Error('印迹处理线程不可用'));
      worker.onmessage=event=>resolve(event.data);
      worker.postMessage({image:bitmap,kindDetail,source},[bitmap]);
      bitmap=null;
    });
  }catch{
    // Older WebViews may expose OffscreenCanvas but reject worker transfers.
    result=null;
  }finally{
    clearTimeout(timer);worker?.terminate();bitmap?.close();
  }
  if(!result)return automaticImprint(image,kindDetail,source);
  if(result.error)throw Error(result.error);
  return result.request;
}
