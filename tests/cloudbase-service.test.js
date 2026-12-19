import test from 'node:test';
import assert from 'node:assert/strict';
import {createCloudBaseService,sanitizeTelemetry} from '../server/cloudbase/service.mjs';
import {ServiceError} from '../server/cloudbase/errors.mjs';
import {createCloudFunctionTransport} from '../src/cloud-function-transport.js';
import {createCOSStore} from '../src/cos-store.js';
const auth='Bearer valid-token-for-cloudbase-tests';
const hash='a'.repeat(64),owner='cloudbase-user-123',reset='11111111-1111-4111-8111-111111111111';
const envelope=(body,route='/api/cos',method='POST')=>({version:1,route,method,authorization:auth,body});
function setup(options={}){
 const logs=[],signed=[],verified=[];
 const handle=createCloudBaseService({logger:line=>logs.push(JSON.parse(line)),
  verifyUser:async token=>{verified.push(token);return {userID:owner,isAdmin:false,resetId:null};},
  cosReady:true,sign:async request=>{signed.push(request);return 'https://bucket.example/'+request.path+'?signature=secret';},
  rpc:async name=>name==='shiye_account_maintenance_capabilities_v1'
    ?{version:1,reset:true,gc:true}:{schemaVersion:1,keyword:true,vector:false},...options});
 return {handle,logs,signed,verified};
}

test('authenticated tickets retain existing COS object paths and safe PUT headers',async()=>{
 const {handle,signed,verified}=setup();
 const result=await handle(envelope({objects:[{path:owner+'/'+hash,method:'PUT',type:'image/png'}]}));
 assert.equal(result.status,200);assert.equal(verified.length,1);assert.equal(signed.length,1);
 assert.equal(signed[0].headers['x-cos-forbid-overwrite'],'true');
 assert.equal(signed[0].headers['content-type'],'image/png');
 assert.equal(result.body.expiresIn,60);assert.equal(result.version,1);
});
test('foreign paths, traversal, delete operations and unapproved image variants are rejected',async()=>{
 const {handle,signed}=setup();
 for(const item of [{path:'another-user/'+hash,method:'GET'},
  {path:owner+'/../'+hash,method:'GET'},{path:owner+'/'+hash,method:'DELETE'},
  {path:owner+'/'+hash,method:'GET',variant:'preview100000'},
  {path:owner+'/'+hash,method:'PUT',type:'text/html'}]){
  assert.equal((await handle(envelope({objects:[item]}))).status,403);
 }
 assert.equal(signed.length,0);
});
test('old clients cannot upload into a previous reset generation',async()=>{
 const {handle,signed}=setup({verifyUser:async()=>({userID:owner,resetId:reset})});
 assert.equal((await handle(envelope({objects:[{path:owner+'/'+hash,method:'PUT',type:'image/png'}]}))).status,403);
 assert.equal((await handle(envelope({objects:[{path:owner+'/reset-'+reset+'/'+hash,method:'PUT',type:'image/png'}]}))).status,200);
 assert.equal(signed.length,1);
});
test('auth failures, disabled COS and unknown routes never call the signer',async()=>{
 for(const options of [{verifyUser:async()=>null},{cosReady:false}]){
  const {handle,signed}=setup(options);assert.ok((await handle(envelope({objects:[{path:owner+'/'+hash,method:'GET'}]}))).status>=400);
  assert.equal(signed.length,0);
 }
 const {handle,signed}=setup();
 assert.equal((await handle({...envelope({}),authorization:''})).status,401);
 assert.equal((await handle(envelope({},'/api/not-registered'))).status,404);
 assert.equal((await handle({...envelope({}),version:2})).status,400);
 assert.equal(signed.length,0);
});
test('health distinguishes a missing optional SQL migration from functioning image service',async()=>{
 const {handle}=setup({rpc:async()=>{throw new ServiceError(503,'MIGRATION_REQUIRED','Not applied');}});
 const response=await handle(envelope(null,'/api/platform-health','GET'));
 assert.equal(response.status,200);assert.equal(response.body.cos.configured,true);
 assert.equal(response.body.capabilities.keyword,false);assert.equal(response.body.capabilities.vector,false);
 assert.equal(response.body.accountReset,false);
});
test('statistics require the verified lzy login and return only aggregate account data',async()=>{
 let calls=0;
 const report={accountCount:1,materialCount:12,intakeQuantity:20,outflowQuantity:3,
  accounts:[{username:'lzy',materialCount:12,seriesCount:2,projectCount:1,
    intakeQuantity:20,outflowQuantity:3}]};
 const rpc=async name=>{calls++;assert.equal(name,'shiye_admin_statistics_v1');return report;};
 const ordinary=setup({rpc});
 const denied=await ordinary.handle(envelope(null,'/api/admin-statistics','GET'));
 assert.equal(denied.status,403);assert.equal(calls,0);
 const formerAdmin=setup({verifyUser:async()=>({userID:owner,username:'administrator',isAdmin:true}),rpc});
 assert.equal((await formerAdmin.handle(envelope(null,'/api/admin-statistics','GET'))).status,403);
 assert.equal(calls,0);
 const admin=setup({verifyUser:async()=>({userID:owner,username:'lzy',isAdmin:false}),rpc});
 const allowed=await admin.handle(envelope(null,'/api/admin-statistics','GET'));
 assert.equal(allowed.status,200);assert.equal(allowed.body.scope,'all-accounts');
 assert.deepEqual(allowed.body.accounts,report.accounts);assert.equal(calls,1);
});
test('service and client metrics log only whitelisted non-content fields',async()=>{
 const {handle,logs}=setup();
 await handle(envelope({objects:[{path:owner+'/'+hash,method:'GET'}]}));
 const data={events:[{event:'sync-failed',status:413,count:3,query:'private diary',token:auth,message:'api-key-secret',url:'https://signed.example'}]};
 const result=await handle(envelope(data,'/api/telemetry'));
 assert.equal(result.body.accepted,1);
 const serialized=JSON.stringify(logs);
 for(const secret of [owner,hash,auth,'private diary','api-key-secret','signed.example','signature=secret'])assert.ok(!serialized.includes(secret),secret);
 assert.ok(logs.some(event=>event.type==='shiye_client_metric'&&event.status===413));
 assert.throws(()=>sanitizeTelemetry({events:[{event:'upload-entire-diary'}]}),{status:400});
});
test('server-side raw error messages cannot leak credentials through API or logs',async()=>{
 const secret='do-not-log-this-server-credential';
 const {handle,logs}=setup({verifyUser:async()=>{throw Error(secret);}});
 const result=await handle(envelope({}));
 assert.equal(result.status,503);assert.ok(!JSON.stringify([result,logs]).includes(secret));
});
test('fresh signup without an account row is distinguishable from an expired session',async()=>{
 const id='11111111-1111-4111-8111-111111111111';
 for(const [code,status] of [['ACCOUNT_NOT_READY',403]]){
  const {handle,logs}=setup({verifyUser:async()=>{throw new ServiceError(status,code,'认证尚未就绪');}});
  const response=await handle(envelope({jobId:id},'/api/job-submit'));
  assert.equal(response.status,status);assert.equal(response.body.code,code);
  assert.ok(logs.some(row=>row.type==='shiye_api'&&row.jobId===id&&row.code===code));
 }
});
test('old main builds can wake a queued job after session expiry without reading job data',async()=>{
 const id='11111111-1111-4111-8111-111111111111',published=[];
 const {handle,logs}=setup({verifyUser:async()=>{throw new ServiceError(401,'SESSION_INVALID','expired');},
  jobLookup:async jobId=>jobId===id?{status:'queued',user_id:owner}:null,
  realtimePublish:async(topic,payload)=>{published.push({topic,payload});return {accepted:true};}});
 const result=await handle(envelope({jobId:id},'/api/job-submit'));
 assert.equal(result.status,200);assert.deepEqual(result.body,{accepted:true});
 assert.equal(published.length,1);assert.equal(published[0].topic,'shiye-job');
 assert.equal(published[0].payload.jobId,id);
 assert.ok(!JSON.stringify([result,logs]).includes(owner));
 const unknown=await handle(envelope({jobId:'22222222-2222-4222-8222-222222222222'},'/api/job-submit'));
 assert.equal(unknown.status,200);assert.deepEqual(unknown.body,result.body);
 assert.equal(published.length,1);
 assert.equal((await handle(envelope({},'/api/realtime-session','GET'))).status,401);
 assert.deepEqual((await handle({...envelope({jobId:id},'/api/job-submit'),authorization:''})).body,{accepted:true});
 assert.equal((await handle({...envelope({jobId:id},'/api/creative-submit'),authorization:''})).status,401);
});
test('a queued job stays saved and reports an absent compute subscriber for retry',async()=>{
 const id='11111111-1111-4111-8111-111111111111';
 const options={jobLookup:async()=>({id,user_id:owner,status:'queued'}),
  realtimePublish:async()=>({accepted:true,subscribersMatched:false})};
 const {handle}=setup(options);
 const response=await handle(envelope({jobId:id},'/api/job-submit'));
 assert.equal(response.status,503);
 assert.equal(response.body.code,'WORKER_UNAVAILABLE');
 const legacy=setup({...options,
  verifyUser:async()=>{throw new ServiceError(401,'SESSION_INVALID','expired');}});
 assert.equal((await legacy.handle(envelope({jobId:id},'/api/job-submit'))).status,503);
});
test('three concurrent photos can each retry their wake hint without sharing a 15/minute cap',async()=>{
 const id='11111111-1111-4111-8111-111111111111';
 const {handle}=setup({jobLookup:async()=>({id,user_id:owner,status:'queued'}),
  realtimePublish:async()=>({accepted:true,subscribersMatched:true})});
 for(let attempt=0;attempt<21;attempt++)
  assert.equal((await handle(envelope({jobId:id},'/api/job-submit'))).status,200);
});
test('inactive accounts cannot use the legacy wake path',async()=>{
 const id='11111111-1111-4111-8111-111111111111';let lookedUp=false;
 const {handle}=setup({verifyUser:async()=>{throw new ServiceError(403,'ACCOUNT_INACTIVE','inactive');},
  jobLookup:async()=>{lookedUp=true;return {status:'queued'};}});
 const result=await handle(envelope({jobId:id},'/api/job-submit'));
 assert.equal(result.status,403);assert.equal(lookedUp,false);
});
test('expired access token refreshes once before a queued-job wakeup',async()=>{
 let token='a'.repeat(40),refreshes=0,calls=0;
 const transport=createCloudFunctionTransport({getSession:async()=>({data:{session:{access_token:token}}}),
  refreshSession:async()=>{refreshes++;token='b'.repeat(40);return {data:{session:{access_token:token}}};},
  invoke:async({data})=>{calls++;return {result:{version:1,status:data.authorization==='Bearer '+token&&
    token.startsWith('b')?200:401,body:{accepted:true}}};}});
 const response=await transport('/api/job-submit',{method:'POST',body:JSON.stringify({jobId:'1'})});
 assert.equal(response.status,200);assert.equal(refreshes,1);assert.equal(calls,2);
});
test('missing cached session refreshes before the wakeup request',async()=>{
 let refreshes=0,calls=0;
 const transport=createCloudFunctionTransport({getSession:async()=>({data:{session:null}}),
  refreshSession:async()=>{refreshes++;return {data:{session:{access_token:'b'.repeat(40)}}};},
  invoke:async({data})=>{calls++;assert.equal(data.authorization,'Bearer '+'b'.repeat(40));
    return {result:{version:1,status:200,body:{accepted:true}}};}});
 const response=await transport('/api/job-submit',{method:'POST',body:JSON.stringify({jobId:'1'})});
 assert.equal(response.status,200);assert.equal(refreshes,1);assert.equal(calls,1);
});
test('cross-invocation burst windows are shared and bounded',async()=>{
 const windows=new Map();
 const a=setup({windows}),b=setup({windows});
 for(let index=0;index<4;index++)assert.equal((await (index%2?a:b).handle(envelope({events:[]},'/api/telemetry'))).status,200);
 assert.equal((await a.handle(envelope({events:[]},'/api/telemetry'))).status,429);
});
test('existing COS store uploads and downloads bytes directly through the new CloudBase ticket route',async()=>{
 const {handle,signed}=setup();let functionCalls=0;const files=new Map();
 const client={auth:{getSession:async()=>({data:{session:{access_token:auth.slice(7)}}})}};
 const transport=createCloudFunctionTransport({getSession:client.auth.getSession,
  invoke:async({data,name})=>{assert.equal(name,'shiye-api');functionCalls++;return {result:await handle(data)};},
  network:async(url,init={})=>{
   assert.ok(url.startsWith('https://bucket.example/'));const path=new URL(url).pathname.slice(1);
   if(init.method==='PUT'){
    assert.ok(init.body instanceof Blob);assert.equal(init.headers['x-cos-forbid-overwrite'],'true');
    files.set(path,init.body);return new Response('',{status:200});
   }
   return new Response(files.get(path)||'missing',{status:files.has(path)?200:404});
  }});
 const cos=createCOSStore({client:()=>client,enabled:true,fetcher:transport,uploadRequest:null,ticketBatchDelayMs:0});
 const original=new Blob(['opaque PNG bytes'],{type:'image/png'}),path=owner+'/'+hash;
 await cos.upload(path,original);
 assert.equal(await (await cos.download(path)).text(),await original.text());
 assert.equal(files.size,1);assert.equal(functionCalls,2);assert.equal(signed.length,2);
});

test('upload preparation verifies only the session and never reads or wakes a job',async()=>{
  let calls=0;
  const {handle,verified}=setup({verifySession:async()=>{calls++;return {userID:owner};},
    jobLookup:assert.fail,rpc:assert.fail,realtimePublish:assert.fail});
  assert.equal((await handle(envelope(null,'/api/job-prepare'))).status,200);
  assert.equal((await handle(envelope({jobId:reset},'/api/job-prepare'))).status,400);
  assert.equal((await handle({...envelope(null,'/api/job-prepare'),authorization:''})).status,401);
  assert.equal(calls,1);
  assert.deepEqual(verified,[]);
});
