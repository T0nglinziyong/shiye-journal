import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {Siglip2DaemonClient} from './siglip2-daemon-client.mjs';

async function waitFor(predicate){
  const deadline=Date.now()+2000;
  while(!predicate()){
    if(Date.now()>deadline)throw Error('Timed out waiting for model process');
    await delay(10);
  }
}

test('image encoder stays loaded during work and exits after idle',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'shiye-siglip-idle-'));
  const script=join(directory,'fake-encoder.cjs');
  await writeFile(script,`const readline=require('node:readline');
process.stdout.write(JSON.stringify({ready:true})+'\\n');
readline.createInterface({input:process.stdin}).on('line',line=>{
  const job=JSON.parse(line);
  setTimeout(()=>process.stdout.write(JSON.stringify({id:job.id,ok:true,items:job.entries})+'\\n'),70);
});\n`);
  const client=new Siglip2DaemonClient(process.execPath,{idleMs:30,scriptPath:script});
  try{
    const active=client.encode([{assetId:'one'}]);
    await waitFor(()=>client.child!==null&&client.active===1);
    const firstPid=client.child.pid;
    await delay(40);
    assert.equal(client.child.pid,firstPid);
    assert.deepEqual(await active,[{assetId:'one'}]);
    await waitFor(()=>client.child===null);
    assert.deepEqual(await client.encode([{assetId:'two'}]),[{assetId:'two'}]);
    assert.notEqual(client.child.pid,firstPid);
  }finally{
    await client.stop();
    await rm(directory,{recursive:true,force:true});
  }
});
