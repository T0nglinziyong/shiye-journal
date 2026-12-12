import {classificationQueue} from './classification-queue.js';

// Session-only activity, separate from the user's review status and cloud data.
export function createAssetOrganization() {
  const jobs=new Map(),listeners=new Set(),assetListeners=new Map();
  const notify=id=>{for(const fn of listeners)fn();
    if(id)for(const fn of assetListeners.get(id)||[])fn();
    else for(const group of assetListeners.values())for(const fn of group)fn();};
  return {
    status:id=>jobs.get(id)?.status,
    subscribe(fn,id){
      if(!id){listeners.add(fn);return()=>listeners.delete(fn);}
      const group=assetListeners.get(id)||new Set();group.add(fn);assetListeners.set(id,group);
      return()=>{group.delete(fn);if(!group.size)assetListeners.delete(id);};
    },
    clear(){for(const job of jobs.values())job.controller.abort();jobs.clear();notify();},
    async run(records,{waitForSave=async()=>{},organize,onError=()=>{},priority='background',queue=classificationQueue}={}) {
      const token=Symbol('batch');
      const set=(id,status)=>{const current=jobs.get(id);if(current?.token!==token)return;if(status)jobs.set(id,{...current,status});else jobs.delete(id);notify(id);};
      for(const record of records){jobs.get(record.id)?.controller.abort();jobs.set(record.id,{token,status:'queued',controller:new AbortController()});}
      notify();
      try{await waitForSave();}catch(error){if(!records.some(record=>jobs.get(record.id)?.token===token))return;for(const record of records)set(record.id,'failed');onError(error);return;}
      const schedule=record=>{
        const controller=jobs.get(record.id)?.controller;
        if(!controller)return Promise.resolve();
        return queue.schedule(async signal=>{
          if(jobs.get(record.id)?.token!==token)return;
          set(record.id,'running');
          try{await organize(record,()=>jobs.get(record.id)?.token===token&&!signal.aborted,signal);set(record.id,null);}
          catch(error){if(signal.aborted)return;set(record.id,'failed');onError(error,record);}
        },{priority,signal:controller.signal}).catch(error=>{if(error?.name!=='AbortError')throw error;});
      };
      if(priority!=='background'){
        await Promise.all(records.map(schedule));
        return;
      }
      const groups=new Map();
      for(const record of records){
        const photo=record.photoBlobId||Symbol();
        const group=groups.get(photo)||[];
        group.push(record);
        groups.set(photo,group);
      }
      await Promise.all([...groups.values()].map(async group=>{
        if(group.length>1&&group[0].photoBlobId){
          await schedule(group[0]);
          await Promise.all(group.slice(1).map(schedule));
        }else await Promise.all(group.map(schedule));
      }));
    }
  };
}
