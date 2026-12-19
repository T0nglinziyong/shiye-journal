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

import {extractPalette,lab,colorAffinity} from '../src/inventory-colors.js';

test('red background and red accents rank differently, regardless of transparent padding',()=>{
  const red=[255,0,0,255],blue=[0,0,255,255];
  const mix=n=>extractPalette([...Array(n).fill(red),...Array(10-n).fill(blue),[0,255,0,0]].flat());
  assert.deepEqual(mix(9).map(p=>p.w),[.9,.1]);
  assert.ok(colorAffinity(mix(9),lab(red))>colorAffinity(mix(1),lab(red)));
  assert.ok(colorAffinity(mix(9),lab(blue))<colorAffinity(mix(1),lab(blue)));
  assert.deepEqual(extractPalette([0,0,0,0]),[]);
  const near=extractPalette([245,15,10,255]);
  assert.ok(colorAffinity(near,lab(red))>colorAffinity(mix(1),lab(red)));
  assert.ok(colorAffinity(mix(9),lab(red))===colorAffinity(mix(9).reverse(),lab(red)));
});
