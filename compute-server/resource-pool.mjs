// A resource stays reserved only while its callback uses it. Jobs can do
// network and CPU work on separate lanes without occupying a GPU process.
export function createResourcePool(resources){
  if(!Array.isArray(resources)||!resources.length)throw Error('Resource pool requires slots');
  const available=[...resources],waiting=[];
  async function run(callback){
    const resource=available.length?available.shift():await new Promise(resolve=>waiting.push(resolve));
    try{return await callback(resource);}
    finally{
      const next=waiting.shift();
      if(next)next(resource);
      else available.push(resource);
    }
  }
  return {run,get waiting(){return waiting.length;}};
}
