import assert from 'node:assert/strict';
import test from 'node:test';
import {createAssetOrganization} from '../src/asset-organization.js';
import {pendingAutoOrganizations,runAutoOrganization} from '../src/asset-auto-organization.js';
import {applyAIClassification,initialMaterialClassification} from '../src/material-classification.js';

const pending={id:'asset-1',title:'新素材',updatedAt:'before',reviewStatus:'pendingReview',
  reviewStatusSource:'import',autoOrganizationPendingAt:'2026-12-01T00:00:00Z',
  ...initialMaterialClassification({kind:'sticker',role:'focal'})};

test('cloud-completed organization is used on reopening without another request',()=>{
  const complete=applyAIClassification(pending,{modelVersion:'test',
    title:'蓝色贴纸',titleConfidence:1,kind:{id:'sticker',confidence:1},
    role:{id:'focal',confidence:1}},{minConfidence:.6});
  assert.equal(complete.autoOrganizationPendingAt,undefined);
  assert.equal(complete.autoOrganized,true);
  assert.equal(pendingAutoOrganizations([complete]).length,0);
});

test('unfinished cloud organization resumes after reopening and clears its durable marker',async()=>{
  const state={assets:[structuredClone(pending)],accountId:'account'};
  let flushed=0,refreshed=0,calls=0;
  const db={put:async()=>{},flushProjects:async()=>{flushed++;},refreshCloud:async()=>{refreshed++;}};
  const result=applyAIClassification(pending,{modelVersion:'test',
    title:'蓝色贴纸',titleConfidence:1,kind:{id:'sticker',confidence:1},
    role:{id:'focal',confidence:1}},{minConfidence:.6});
  await runAutoOrganization(pendingAutoOrganizations(state.assets),{
    db,state,assetOrganization:createAssetOrganization(),
    classify:async()=>{calls++;return result;}});
  assert.equal(flushed,2);
  assert.equal(calls,1);
  assert.equal(refreshed,1);
  assert.equal(state.assets[0].title,'蓝色贴纸');
  assert.equal(state.assets[0].autoOrganizationPendingAt,undefined);
  assert.equal(pendingAutoOrganizations(state.assets).length,0);
});

test('interrupted organization retries at most three times and stays pending on failure',async()=>{
  const state={assets:[structuredClone(pending)],accountId:'account'};
  const writes=[];
  const db={put:async(_store,asset)=>writes.push(asset.autoOrganizationAttempts),
    flushProjects:async()=>{},refreshCloud:async()=>{}};
  let calls=0;
  await runAutoOrganization(state.assets,{db,state,assetOrganization:createAssetOrganization(),
    classify:async()=>{calls++;throw Object.assign(Error('temporary outage'),{status:503});}});
  assert.equal(calls,3);
  assert.deepEqual(writes,[1,2,3]);
  assert.equal(state.assets[0].reviewStatus,'pendingReview');
  assert.equal(pendingAutoOrganizations(state.assets).length,0);
});
