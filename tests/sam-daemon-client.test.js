import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SamDaemonClient} from '../compute-server/sam-daemon-client.mjs';

test('SAM request correlation ID cannot be replaced by a job ID',async()=>{
  const client=new SamDaemonClient('/unused');
  client.ready=Promise.resolve();
  let sent;
  client.child={stdin:{write(line,callback){
    sent=JSON.parse(line);
    callback();
    queueMicrotask(()=>{
      const pending=client.pending.get(sent.id);
      clearTimeout(pending.timer);
      client.pending.delete(sent.id);
      pending.resolve({id:sent.id,ok:true});
    });
  }}};
  const result=await client.run({id:'page-one',model:'fastsam-sam2-small'});
  assert.notEqual(sent.id,'page-one');
  assert.equal(result.id,sent.id);
});

test('single-item SAM batch retains the page ID in its result',async()=>{
  const client=new SamDaemonClient('/unused');
  client.run=async job=>{
    assert.equal(job.id,undefined);
    return {id:'request-correlation-id',ok:true,objects:4};
  };
  assert.deepEqual(await client.runBatch([{id:'page-one',model:'fastsam-sam2-small'}]),
    [{id:'page-one',ok:true,objects:4}]);
});
