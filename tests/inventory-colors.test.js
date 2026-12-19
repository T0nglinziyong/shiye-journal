import test from 'node:test';
import assert from 'node:assert/strict';
import {dominantBucket} from '../src/inventory-colors.js';

test('the colour disc ignores transparent pixels and separates neutrals',()=>{
  assert.equal(dominantBucket([0,0,0,0]),null);
  assert.equal(dominantBucket([255,255,255,0,255,0,0,255]),0);
  assert.equal(dominantBucket([0,255,0,255]),4);
  assert.equal(dominantBucket([100,100,100,255]),13);
  assert.equal(dominantBucket([250,250,250,255]),14);
});
