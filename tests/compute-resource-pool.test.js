import test from 'node:test';
import assert from 'node:assert/strict';
import {createResourcePool} from '../compute-server/resource-pool.mjs';
import {createJobLanePool} from '../compute-server/job-lane-pool.mjs';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function waitFor(predicate){
  for(let attempt=0;attempt<100;attempt++){
    if(predicate())return;
    await tick();
  }
  throw Error('Timed out waiting for tasks');
}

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
