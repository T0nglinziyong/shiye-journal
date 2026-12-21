// A resource stays reserved only while its callback uses it. Jobs can do
// network and CPU work on separate lanes without occupying a GPU process.
export function createResourcePool(resources,{prepare}={}){
  if(!Array.isArray(resources)||!resources.length)throw Error('Resource pool requires slots');
  const available=[...resources],waiting=[],urgent=[];
  let urgentStreak=0;
  function release(resource){
    const takeUrgent=urgent.length>0&&(!waiting.length||urgentStreak<2);
    const next=takeUrgent?urgent.shift():waiting.shift();
    if(takeUrgent)urgentStreak=waiting.length?urgentStreak+1:0;
    else if(next)urgentStreak=0;
    if(next)next(resource);
    else if(prepare&&resource===resources[0])available.unshift(resource);
    else available.push(resource);
  }
  async function run(callback,{priority=false,reserveOnly=false}={}){
    // A cold burst slot starts in the background. Queue the callback once so
    // that a freed resident slot can take it even before startup finishes.
    let resource,queued=true;
    if(available.length&&!waiting.length&&!urgent.length){
      const slot=available.shift();
      let loading;
      try{loading=!reserveOnly&&prepare?.(slot);}
      catch(error){release(slot);throw error;}
      if(!loading){resource=slot;queued=false;}
      else loading.then(()=>release(slot),()=>release(slot));
    }
    if(queued)resource=await new Promise(resolve=>(priority?urgent:waiting).push(resolve));
    try{return await callback(resource);}
    finally{release(resource);}
  }
  return {run,get waiting(){return waiting.length+urgent.length;}};
}
