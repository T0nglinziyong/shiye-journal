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

import {storedColors} from '../src/inventory-colors.js';
import {materialImageAttributes} from '../src/material-image-attributes.js';

test('reuse imported fractions or a matching profile only for the same image',async()=>{
  const data=[255,0,0,255,255,0,0,255,0,0,255,255,0,255,0,0];
  const attrs=await materialImageAttributes({size:12},{decode:async()=>({width:4,height:1}),
    createCanvas:()=>({getContext:()=>({drawImage(){},getImageData:()=>({data})})})});
  const a={id:'a',blobId:'b',imageHash:'hash',systemAttributes:attrs};
  attrs.colorDistribution.imageHash='hash';
  const row={assetId:'a',blobId:'b',imageHash:'hash',profile:{colors:[['#0000ff',.9],['#ff0000',.1]]}};
  assert.equal(storedColors(a,row).bucket,0);
  assert.equal(storedColors(a,row).palette[0].w,.666667);
  assert.equal(storedColors({...a,systemAttributes:null},row).bucket,8);
  assert.equal(storedColors({...a,imageHash:'changed'},row),null);
});
