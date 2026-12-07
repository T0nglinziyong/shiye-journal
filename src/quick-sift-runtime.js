let worker=null,sequence=0;
const pending=new Map();
function ensureWorker(){
  if(worker)return worker;
  worker=new Worker(new URL('./quick-sift-worker.js',import.meta.url),{type:'module'});
  worker.onmessage=({data})=>{
    const job=pending.get(data.id);if(!job)return;
    clearTimeout(job.timer);pending.delete(data.id);
    data.error?job.reject(Error(data.error)):job.resolve(data.result);
  };
  worker.onerror=event=>{
    const error=Error('本机 SIFT 引擎运行失败：'+(event.message||'请重试'));
    for(const job of pending.values()){clearTimeout(job.timer);job.reject(error);}
    pending.clear();worker.terminate();worker=null;
  };
  return worker;
}
export function quickSiftTask(operation,parameters={}){
  const active=ensureWorker(),id=++sequence;
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{
      pending.delete(id);reject(Error('本机 SIFT 匹配超时'));active.terminate();if(worker===active)worker=null;
    },120000);
    pending.set(id,{resolve,reject,timer});
    active.postMessage({id,operation,parameters},parameters.pixels?[parameters.pixels.buffer]:[]);
  });
}
