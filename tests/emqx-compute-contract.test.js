import test from 'node:test';
import assert from 'node:assert/strict';
import {createCloudBaseService} from '../server/cloudbase/service.mjs';
import {realtimeUserCredential} from '../server/cloudbase/app.mjs';

const id='946571b4-9484-4aee-a5de-1f0f190a132e';
const user='2111845279800434690',other='2112467532841558018';
const bearer='Bearer '+'x'.repeat(40);
const event=(route,method,body={},authorization=bearer)=>({version:1,route,method,body,authorization});

test('MQTT credentials are selected only by verified CloudBase identity',async()=>{
  const accounts={[user]:{username:'shiye-user-'+user,password:'a'.repeat(32)},
    [other]:{username:'shiye-user-'+other,password:'b'.repeat(32)}};
  assert.deepEqual(realtimeUserCredential(user,{SHIYE_EMQX_USER_CREDENTIALS_B64:
    Buffer.from(JSON.stringify(accounts)).toString('base64')}),accounts[user]);
  const published=[];
  const handler=createCloudBaseService({verifyUser:async()=>({userID:user}),
    realtimeCredentials:id=>realtimeUserCredential(id,{SHIYE_EMQX_USER_CREDENTIALS:JSON.stringify(accounts)}),
    realtimePublish:async(topic,payload)=>{published.push({topic,payload});return {accepted:true};},
    realtimeReady:true});
  const response=await handler(event('/api/realtime-session','GET',{userID:other}));
  assert.equal(response.status,200);
  assert.equal(response.body.username,'shiye-user-'+user);
  assert.equal(response.body.topic,'shiye/users/'+user+'/sync');
  assert.equal(response.body.password,'a'.repeat(32));
  const notice=await handler(event('/api/realtime-notify','POST',{type:'sync_changed',scope:'all',userID:other}));
  assert.equal(notice.status,400);
  assert.equal(published.length,0);
});

test('new users may use the shared subscribe-only broker identity',async()=>{
  const password='z'.repeat(32);
  assert.deepEqual(realtimeUserCredential('new-user',{
    SHIYE_EMQX_WEB_SUBSCRIBER_PASSWORD:password}),
  {username:'shiye-web-subscriber',password});
  assert.equal(realtimeUserCredential('bad/owner',{SHIYE_EMQX_WEB_SUBSCRIBER_PASSWORD:password}),null);
});

test('preview access uses authenticated identity and a server-owned allowlist',async()=>{
  const handler=createCloudBaseService({verifyUser:async()=>({userID:user}),
    testAllowedUsers:[other]});
  assert.equal((await handler(event('/api/test-access','GET'))).status,403);
  const allowed=createCloudBaseService({verifyUser:async()=>({userID:user}),
    testAllowedUsers:[user]});
  assert.equal((await allowed(event('/api/test-access','GET',{userID:other}))).status,200);
});

test('a user cannot wake a job owned by another account',async()=>{
  const calls=[];
  const handler=createCloudBaseService({verifyUser:async()=>({userID:user}),
    jobLookup:async(jobId,token,owner)=>{calls.push({jobId,token,owner});return null;},
    realtimePublish:async()=>{throw Error('must not publish');}});
  const response=await handler(event('/api/job-submit','POST',{jobId:id}));
  assert.equal(response.status,404);
  assert.deepEqual(calls,[{jobId:id,token:'x'.repeat(40),owner:user}]);
});

test('worker completion notice uses the database owner and requires worker token',async()=>{
  const published=[];
  const handler=createCloudBaseService({verifyUser:async()=>{throw Error('worker path must not use user auth');},
    workerToken:'w'.repeat(40),jobLookup:async()=>({user_id:other,status:'completed'}),
    realtimePublish:async(topic,payload)=>{published.push({topic,payload});return {accepted:true};}});
  const denied=await handler(event('/api/worker-notify','POST',{jobId:id},bearer));
  assert.equal(denied.status,403);
  const accepted=await handler(event('/api/worker-notify','POST',{jobId:id},'Bearer '+'w'.repeat(40)));
  assert.equal(accepted.status,200);
  assert.equal(published[0].topic,'shiye/users/'+other+'/sync');
  assert.equal(published[0].payload.jobId,id);
});

test('worker retries and final failures leave job-scoped reasons in CloudBase logs',async()=>{
  const logs=[],published=[];
  let state='queued';
  const handler=createCloudBaseService({verifyUser:async()=>({userID:user}),
    workerToken:'w'.repeat(40),logger:line=>logs.push(JSON.parse(line)),
    jobLookup:async()=>({id,user_id:user,kind:'material-recognition',status:state,
      attempts:2,error_code:'MODEL_NO_USABLE_MASKS'}),
    realtimePublish:async(topic,payload)=>published.push({topic,payload})});
  const request=event('/api/worker-notify','POST',{jobId:id,
    failure:{stage:'result',code:'MODEL_NO_USABLE_MASKS',attempt:2}},'Bearer '+'w'.repeat(40));
  assert.equal((await handler(request)).status,200);
  assert.equal(published.length,0);
  state='failed';
  assert.equal((await handler(request)).status,200);
  assert.equal(published.length,1);
  assert.deepEqual(logs.filter(row=>row.type==='shiye_task_failure').map(row=>
    [row.jobId,row.reason,row.stage,row.jobStatus]),
  [[id,'MODEL_NO_USABLE_MASKS','result','queued'],[id,'MODEL_NO_USABLE_MASKS','result','failed']]);
});
