import test from 'node:test';
import assert from 'node:assert/strict';
import {createJobBatchPool} from '../compute-server/job-batch-pool.mjs';

const until=async predicate=>{
  for(let i=0;i<100;i++){
    if(predicate())return;
    await new Promise(resolve=>setTimeout(resolve,2));
  }
  throw Error('Compute batch did not progress');
};

test('first job starts immediately; the next batch gives another user a place',async()=>{
  const started=[],claims=[],errors=[];
  let release;
  const pool=createJobBatchPool({maxBatch:3,
    claim:async id=>{claims.push(id);return {id,user_id:id.startsWith('b')?'bob':'alice',failed_ids:[]};},
    lookupOwners:async ids=>new Map(ids.map(id=>[id,id.startsWith('b')?'bob':'alice'])),
    processBatch:async jobs=>{
      started.push(jobs.map(job=>job.id));
      if(started.length===1)await new Promise(resolve=>release=resolve);
    },
    notifyFailed:async()=>{},onError:error=>errors.push(error)});
  pool.hint('a1');await until(()=>started.length===1);
  assert.deepEqual(started,[['a1']]);
  pool.hint('a2');pool.hint('a2');pool.hint('a3');pool.hint('b1');pool.hint('a4');
  assert.deepEqual(claims,['a1']);
  release();await until(()=>started.length===3);
  assert.deepEqual(started,[['a1'],['b1','a2','a3'],['a4']]);
  assert.deepEqual(claims,['a1','b1','a2','a3','a4']);
  assert.deepEqual(errors,[]);
});

test('failed or duplicate notifications do not hold the batch queue',async()=>{
  const started=[],failed=[];
  let staleClaims=0;
  const pool=createJobBatchPool({maxBatch:4,
    claim:async id=>id==='stale'&&++staleClaims===1?{failed_ids:[]}: {id,failed_ids:['expired']},
    lookupOwners:async()=>new Map(),
    processBatch:async jobs=>started.push(jobs.map(job=>job.id)),
    notifyFailed:async id=>failed.push(id),onError:error=>{throw error;}});
  pool.hint('stale');pool.hint('fresh');
  await until(()=>started.length===1);
  assert.deepEqual(started,[['fresh']]);
  assert.deepEqual(failed,['expired']);
  pool.hint('stale');
  await until(()=>started.length===2);
  assert.deepEqual(started[1],['stale']);
});
