export function createJobLanePool({slots,claim,process,notifyFailed,onError}){
  // Only an explicit recovery hint may scan to empty. A normal hint
  // represents one outstanding job, even when fair claims arrive out of order.
  const outstanding=new Set();
  const pendingHints=new Set(),claimingHints=new Set(),processingJobs=new Set(),activeLanes=new Set();
  const takeHint=()=>{
    const id=pendingHints.values().next().value;
    if(pendingHints.size)pendingHints.delete(id);
    return id||null;
  };
  const drain=()=>{
    while(pendingHints.size&&activeLanes.size<slots.length){
      const index=slots.findIndex((_,slot)=>!activeLanes.has(slot));
      if(index<0)break;
      activeLanes.add(index);
      void runLane(index,takeHint()).catch(onError);
    }
  };
  async function runLane(index,initialHint){
    let requested=initialHint;
    try{
      for(;;){
        if(requested)claimingHints.add(requested);
        let job;
        try{job=await claim(requested);}catch(error){onError(error);return;}
        if(job?.id)outstanding.delete(job.id);
        if(requested)claimingHints.delete(requested);
        for(const id of job?.failed_ids||[])await notifyFailed(id);
        if(!job?.id){
          outstanding.delete(requested);
          requested=takeHint();
          if(requested)continue;
          return;
        }
        // A fair database claim may choose an older job than the arriving
        // hint. Its later MQTT event must not cause an extra claim round trip.
        pendingHints.delete(job.id);
        processingJobs.add(job.id);
        try{await process(job,slots[index]);}
        finally{processingJobs.delete(job.id);}
        if(requested===null)continue;
        if(outstanding.has(requested))continue;
        if(!pendingHints.size)return;
        requested=takeHint();
      }
    }finally{
      if(requested){claimingHints.delete(requested);outstanding.delete(requested);}
      activeLanes.delete(index);
      drain();
    }
  }
  return {get busy(){return activeLanes.size>0||pendingHints.size>0;},hint(id){
    if(processingJobs.has(id)||claimingHints.has(id)||outstanding.has(id))return;
    if(id)outstanding.add(id);
    pendingHints.add(id);drain();
  }};
}
