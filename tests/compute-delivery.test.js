import test from 'node:test';
import assert from 'node:assert/strict';
import {finishPage,notifyCompletion,maxInlineBytes} from '../compute-server/compute-delivery.mjs';

const id='11111111-1111-4111-8111-111111111111',user_id='10000000001';
const done={id,user_id,status:'completed'};
const workerID='shiye-compute-01';
const job={id,user_id,attempts:2,parameters:{inlineResult:true},kind:'material-recognition'};
const manifest={version:2,objects:[{maskBits:'Dw=='}]};
function fixture(options={}){
  const events=[],stages={};
  const run=()=>finishPage({job,workerID,manifest,stages,stage:()=>{},
    upload:async(path,data)=>events.push(['put',path,data.length]),
    rpc:async(name,args)=>{events.push([name,args]);return done;},...options});
  return {run,events,stages};
}

test('inline completion sends one leased commit without a storage write',async()=>{
  for(const [kind,body] of [['material-recognition',manifest],['journal-material-match',{version:1,matches:[]}]]){
    const {run,events,stages}=fixture({job:{...job,kind},manifest:body});
    assert.deepEqual(await run(),done);
    assert.deepEqual(events,[['shiye_finish_inline_v1',{p_id:id,p_worker_id:workerID,p_attempt:2,p_result:JSON.stringify(body)}]]);
    assert.equal(stages.inlineResult,true);
    assert.equal(stages.uploadMs,0);
  }
});
test('64 KiB limit is measured in UTF-8, legacy and disabled calls use private storage',async()=>{
  const exact={...manifest,text:''};exact.text='a'.repeat(maxInlineBytes-Buffer.byteLength(JSON.stringify(exact)));
  const full=fixture({manifest:exact});await full.run();assert.equal(full.stages.inlineResult,true);
  for(const options of [{manifest:{...exact,text:exact.text.slice(1)+'蓝'}},{inline:false},
    {manifest:{version:2,objects:[],width:1024,height:724}},{manifest:{version:1,objects:[]}},{job:{...job,parameters:{}}},{job:{...job,kind:'material-segmentation'}}]){
    const {run,events,stages}=fixture(options);await run();
    assert.deepEqual(events.map(x=>x[0]),['put','shiye_finish_compute_job_v1']);
    assert.equal(events[0][1],user_id+'/compute/'+id+'/result.json');
    assert.equal(events[1][1].p_result_path,events[0][1]);
    assert.equal(stages.inlineResult,false);
  }
});
test('absent inline RPC falls back once, ambiguous commit or wrong owner never triggers upload',async()=>{
  const {run,events}=fixture({rpc:async name=>{
    if(name==='shiye_finish_inline_v1')throw Object.assign(Error(),{status:404});return done;
  }});
  await run();assert.equal(events.length,1);
  for(const rpc of [async()=>{throw Object.assign(Error('timeout'),{status:504});},
    async()=>({...done,user_id:'10000000002'}),async()=>({...done,id:'another'})]){
    const f=fixture({rpc});await assert.rejects(f.run);assert.equal(f.events.length,0);
  }
});
test('QoS 1 notification contains only a hint for the committed account',async()=>{
  let msg;
  const client={connected:true,publish:(...args)=>{msg=args;args[3](null,{cmd:'publish'});}};
  assert.equal(await notifyCompletion({done,enabled:true,client,fallback:assert.fail}),'mqtt');
  const [topic,body,opts]=msg;
  assert.equal(topic,'shiye/users/'+user_id+'/sync');
  assert.deepEqual(opts,{qos:1,retain:false,properties:{messageExpiryInterval:15}});
  const data=JSON.parse(body);
  assert.deepEqual(data,{type:'job_completed',jobId:id,eventId:data.eventId});
  assert.match(data.eventId,/^[a-f0-9-]{36}$/);
});
test('disabled, offline, unauthorized, unacknowledged and malformed topics fall back to cloud',async()=>{
  let sent=0;
  const ok={connected:true,publish(){sent++;}};
  for(const options of [{enabled:false},{client:{connected:false}},{done:{...done,user_id:'other/+'}},
    {client:{connected:true,publish(){throw Error();}}},
    ...[cb=>cb(Error()),cb=>cb(null,{reasonCode:135}),()=>{}].map(reply=>({
      client:{connected:true,publish:(topic,body,opts,cb)=>reply(cb)}}))]){
    const notices=[];
    assert.equal(await notifyCompletion({done,enabled:true,client:ok,timeoutMs:5,...options,
      fallback:jobId=>notices.push(jobId)}),'function');
    assert.deepEqual(notices,[id]);
  }
  assert.equal(sent,0);
  await assert.rejects(()=>notifyCompletion({done:{...done,status:'running'},enabled:true,client:ok}),/identity/);
});
