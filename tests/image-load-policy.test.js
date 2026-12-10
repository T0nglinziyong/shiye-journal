import test from 'node:test';
import assert from 'node:assert/strict';
import {coverPrefetchMargin,createImageLoadPolicy} from '../src/image-load-policy.js';

test('cover prefetch reaches past the next viewport without depending on device type',()=>{
  assert.equal(coverPrefetchMargin(800),1000);
  assert.equal(coverPrefetchMargin(1024),1280);
});

test('image concurrency increases after quick completions and decreases after slow reads or decoding failures',()=>{
  const policy=createImageLoadPolicy();
  assert.equal(policy.limit,4);
  for(let i=0;i<6;i++)policy.report({durationMs:300,backlog:true});
  assert.equal(policy.limit,5);
  for(let i=0;i<6;i++)policy.report({durationMs:300,backlog:true});
  assert.equal(policy.limit,6);
  for(let i=0;i<6;i++)policy.report({durationMs:4000,backlog:true});
  assert.equal(policy.limit,5);
  policy.report({decodeFailed:true});
  assert.equal(policy.limit,4);
  policy.report({failed:true});
  assert.equal(policy.limit,3);
  for(let i=0;i<6;i++)policy.report({decodeMs:1200});
  assert.equal(policy.limit,2);
  for(let i=0;i<6;i++)policy.report({durationMs:300,backlog:false});
  assert.equal(policy.limit,2,'without waiting work there is no reason to open more slots');
});
