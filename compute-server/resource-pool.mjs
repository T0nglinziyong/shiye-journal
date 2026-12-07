// A resource stays reserved only while its callback uses it. Jobs can do
// network and CPU work on separate lanes without occupying a GPU process.
export function createResourcePool(resources){
  if(!Array.isArray(resources)||!resources.length)throw Error('Resource pool requires slots');
  const available=[...resources],waiting=[],urgent=[];
  let urgentStreak=0;
  async function run(callback,{priority=false}={}){
    // At most two short jobs overtake an already waiting normal job. Once a
    // normal job runs, another short burst may start without starving it.
    const resource=available.length&&waiting.length===0&&urgent.length===0
      ?available.shift()
      :await new Promise(resolve=>(priority?urgent:waiting).push(resolve));
    try{return await callback(resource);}
    finally{
      const takeUrgent=urgent.length>0&&(!waiting.length||urgentStreak<2);
      const next=takeUrgent?urgent.shift():waiting.shift();
      if(takeUrgent)urgentStreak=waiting.length?urgentStreak+1:0;
      else if(next)urgentStreak=0;
      if(next)next(resource);
      else available.push(resource);
    }
  }
  return {run,get waiting(){return waiting.length+urgent.length;}};
}
