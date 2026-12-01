// MQTT only wakes the scheduler. Database claims remain the source of truth.
// The first job starts at once; jobs arriving during inference form the next batch.
export function createJobBatchPool({maxBatch=4,claim,lookupOwners,processBatch,notifyFailed,onError}){
  if(!Number.isInteger(maxBatch)||maxBatch<1||maxBatch>16)throw RangeError('Invalid batch size');
  const pending=new Map(),inFlight=new Set(),served=new Map();
  let running=false,sequence=0;
  const fail=error=>{try{onError(error);}catch{/* Keep the scheduler alive. */}};
  async function nextHints(){
    const entries=[...pending.values()];
    if(!entries.length)return [];
    let owners;
    try{owners=await lookupOwners(entries.map(entry=>entry.id));}
    catch(error){fail(error);owners=new Map();}
    const queues=new Map();
    for(const entry of entries){
      if(!pending.has(entry.id))continue;
      const user=owners.get(entry.id)||entry.id;
      if(!queues.has(user))queues.set(user,[]);
      queues.get(user).push(entry);
    }
    // A new user's first request precedes another user's fourth request.
    // Cap the priority at two so old users retain a fair share afterwards.
    const users=[...queues.keys()].sort((a,b)=>
      (served.get(a)||0)-(served.get(b)||0)||queues.get(a)[0].sequence-queues.get(b)[0].sequence);
    const selected=[];
    while(selected.length<maxBatch&&queues.size){
      for(const user of users){
        const queue=queues.get(user);
        if(!queue)continue;
        const entry=queue.shift();
        selected.push(entry.id);
        pending.delete(entry.id);
        inFlight.add(entry.id);
        if(!queue.length)queues.delete(user);
        if(selected.length===maxBatch)break;
      }
    }
    return selected;
  }
  async function loop(first){
    try{
      let ids=[first];
      while(ids.length){
        try{
          const jobs=[];
          for(const id of ids){
            try{
              const response=await claim(id);
              for(const failed of response?.failed_ids||[])
                try{await notifyFailed(failed);}catch(error){fail(error);}
              if(response?.id)jobs.push(response);
              if(response?.id&&response.user_id)
                served.set(response.user_id,Math.min(2,(served.get(response.user_id)||0)+1));
            }catch(error){fail(error);}
          }
          if(jobs.length)await processBatch(jobs);
        }catch(error){fail(error);}
        finally{
          for(const id of ids)inFlight.delete(id);
        }
        ids=await nextHints();
      }
    }finally{
      running=false;
      // A hint can arrive while the last batch is finishing.
      if(pending.size)void start();
    }
  }
  function start(){
    if(running||!pending.size)return;
    running=true;
    const first=pending.keys().next().value;
    pending.delete(first);
    inFlight.add(first);
    void loop(first).catch(fail);
  }
  return {get busy(){return running||pending.size>0;},hint(id){
    if(!id||inFlight.has(id)||pending.has(id))return;
    pending.set(id,{id,sequence:sequence++});
    start();
  }};
}
