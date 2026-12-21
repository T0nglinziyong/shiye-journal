import test from 'node:test';
import assert from 'node:assert/strict';
import {createResourcePool} from '../compute-server/resource-pool.mjs';
import {createJobLanePool} from '../compute-server/job-lane-pool.mjs';
import {ElasticSamDaemonClient} from '../compute-server/sam-daemon-client.mjs';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function waitFor(predicate){
  for(let attempt=0;attempt<100;attempt++){
    if(predicate())return;
    await tick();
  }
  throw Error('Timed out waiting for tasks');
}

async function waitForTimer(predicate){
  const deadline=Date.now()+1000;
  while(!predicate()&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,5));
  if(!predicate())throw Error('Timed out waiting for SAM burst retirement');
}

test('second SAM lane starts on concurrent demand and retires after idle',async()=>{
  const events=[];
  const burst=new ElasticSamDaemonClient(()=>{
    events.push('start');
    return {isReady:true,run:async job=>job,stop:async()=>{events.push('stop');}};
  },{idleMs:30});
  let releasePrimary;
  const primary={run:()=>new Promise(resolve=>{releasePrimary=resolve;})};
  const gpu=createResourcePool([primary,burst]);
  assert.deepEqual(events,[]);
  const first=gpu.run(daemon=>daemon.run('first'));
  const second=gpu.run(daemon=>daemon.run('second'));
  assert.equal(await second,'second');
  assert.deepEqual(events,['start']);
  releasePrimary('first');
  assert.equal(await first,'first');
  assert.equal(await gpu.run(daemon=>daemon.run('third')),'third');
  assert.deepEqual(events,['start']);
  await waitForTimer(()=>events.includes('stop'));
  assert.equal(burst.isReady,false);
  await burst.run('fourth');
  assert.deepEqual(events,['start','stop','start']);
  await burst.stop();
  assert.deepEqual(events,['start','stop','start','stop']);
});

test('burst lane waits for an old model to exit before loading a replacement',async()=>{
  let finishStop;
  const events=[];
  const burst=new ElasticSamDaemonClient(()=>{
    events.push('start');
    return {isReady:true,run:async job=>job,stop:()=>{
      events.push('stop');
      return new Promise(resolve=>{finishStop=resolve;});
    }};
  },{idleMs:5});
  await burst.run('first');
  await waitForTimer(()=>Boolean(finishStop));
  const second=burst.run('second');
  await new Promise(resolve=>setTimeout(resolve,10));
  assert.deepEqual(events,['start','stop']);
  finishStop();
  assert.equal(await second,'second');
  assert.deepEqual(events,['start','stop','start']);
  const closing=burst.stop();
  finishStop();
  await closing;
});

test('four tasks overlap I/O, but only two enter GPU inference',async()=>{
  const gpu=createResourcePool(['sam-0','sam-1']);
  const entered=[],uploads=[],releaseInference=new Map(),releaseUpload=new Map();
  const errors=[];
  let activeGpu=0,maxGpu=0;
  const queue=['a','b','c','d'];
  const lanes=createJobLanePool({slots:[0,1,2,3],
    claim:async()=>queue.length?{id:queue.shift(),failed_ids:[]}:null,
    process:async job=>{
      await gpu.run(async slot=>{
        entered.push([job.id,slot]);
        maxGpu=Math.max(maxGpu,++activeGpu);
        await new Promise(resolve=>releaseInference.set(job.id,resolve));
        activeGpu--;
      });
      uploads.push(job.id);
      await new Promise(resolve=>releaseUpload.set(job.id,resolve));
    },notifyFailed:async()=>{},onError:error=>errors.push(error)});
  lanes.hint('a');lanes.hint('b');lanes.hint('c');lanes.hint('d');
  await waitFor(()=>entered.length===2&&gpu.waiting===2);
  assert.equal(maxGpu,2);
  releaseInference.get('a')();
  await waitFor(()=>entered.length===3&&uploads.includes('a'));
  assert.equal(entered[2][0],'c');
  // A remains in its upload phase while C starts inference.
  assert.equal(releaseUpload.has('a'),true);
  releaseInference.get('b')();
  await waitFor(()=>entered.length===4&&uploads.includes('b'));
  releaseInference.get('c')();releaseInference.get('d')();
  await waitFor(()=>uploads.length===4);
  for(const resolve of releaseUpload.values())resolve();
  await waitFor(()=>!lanes.busy);
  assert.equal(maxGpu,2);
  assert.deepEqual(errors,[]);
});

test('failed GPU work releases its slot to the next task',async()=>{
  const gpu=createResourcePool(['sam']);
  const first=gpu.run(async()=>{throw Error('failed');});
  const second=gpu.run(async slot=>slot);
  await assert.rejects(first,/failed/);
  assert.equal(await second,'sam');
  assert.equal(gpu.waiting,0);
});

test('short GPU work overtakes at most two waiting long jobs',async()=>{
  const gpu=createResourcePool(['sam']);
  let release;
  const first=gpu.run(()=>new Promise(resolve=>{release=resolve;}));
  const order=[];
  const jobs=[
    ...['long-1','long-2','long-3'].map(name=>gpu.run(()=>order.push(name))),
    ...['short-1','short-2','short-3'].map(name=>gpu.run(()=>order.push(name),{priority:true}))
  ];
  assert.equal(gpu.waiting,6);
  release();
  await Promise.all([first,...jobs]);
  assert.deepEqual(order,['short-1','short-2','long-1','short-3','long-2','long-3']);
  assert.equal(gpu.waiting,0);
});

test('serial work prefers resident SAM and queued work can beat burst startup',async()=>{
  let starts=0,finishWarmup,releasePrimary;
  const gpu=createResourcePool(['resident','burst'],{prepare:slot=>{
    if(slot==='resident')return null;
    starts++;
    return new Promise(resolve=>{finishWarmup=resolve;});
  }});
  for(let i=0;i<5;i++)assert.equal(await gpu.run(slot=>slot),'resident');
  assert.equal(starts,0);
  const first=gpu.run(()=>new Promise(resolve=>{releasePrimary=resolve;}));
  let runs=0;
  const second=gpu.run(slot=>{runs++;return slot;});
  assert.equal(starts,1);
  assert.equal(gpu.waiting,1);
  releasePrimary();
  await first;
  assert.equal(await second,'resident');
  finishWarmup();
  await tick();
  assert.equal(runs,1);
  assert.equal(gpu.waiting,0);
  assert.equal(await gpu.run(slot=>slot),'resident');
});

test('burst can take the queue first, exclusive reservation never boots a model',async()=>{
  let releasePrimary,starts=0;
  const gpu=createResourcePool(['resident','burst'],{prepare:slot=>{
    if(slot==='resident')return null;
    starts++;
    return Promise.resolve();
  }});
  await gpu.run(()=>gpu.run(slot=>assert.equal(slot,'burst'),{reserveOnly:true}),{reserveOnly:true});
  assert.equal(starts,0);
  const task=gpu.run(()=>new Promise(resolve=>{releasePrimary=resolve;}));
  assert.equal(await gpu.run(slot=>slot),'burst');
  assert.equal(starts,1);
  releasePrimary();
  await task;
});
