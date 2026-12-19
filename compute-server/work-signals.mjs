// One local marker per kind of work. No job IDs, account data or network I/O.
// Acknowledge the exact generation observed before work started so a concurrent
// update or a restart cannot discard a pending batch.
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {homedir} from 'node:os';

export function workSignals(root=join(process.env.STATE_DIRECTORY||join(homedir(),'.local','state','shiye-compute'),'pending')){
  const store=async(name,value)=>{
    await mkdir(root,{recursive:true,mode:0o700});
    const temp=join(root,randomUUID());
    await writeFile(temp,value,{mode:0o600});
    await rename(temp,join(root,name));
  };
  const read=name=>readFile(join(root,name),'utf8').catch(error=>{
    if(error.code==='ENOENT')return '';
    throw error;
  });
  return {
    mark:(kind,at=Date.now())=>store(kind,at+':'+randomUUID()),
    async pending(kind){
      const value=await read(kind);
      if(!value||value===await read(kind+'.done'))return null;
      return {at:Number(value.split(':')[0]),finish:()=>store(kind+'.done',value)};
    }
  };
}
export const signals=workSignals();
