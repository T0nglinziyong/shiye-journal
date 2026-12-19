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

import {colorDistribution,unpackDistribution,lab,colorAffinity} from '../src/inventory-colors.js';

const extractPalette=data=>unpackDistribution(colorDistribution(data))?.palette||[];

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
  const attrs=await materialImageAttributes(new Blob([new Uint8Array(data)]),{decode:async()=>({width:4,height:1}),
    createCanvas:()=>({getContext:()=>({drawImage(){},getImageData:()=>({data})})})});
  const imageHash=attrs.colorDistribution.imageHash;
  assert.match(imageHash,/^sha256:[0-9a-f]{64}$/);
  const a={id:'a',blobId:'b',imageHash,systemAttributes:attrs};
  const row={assetId:'a',blobId:'b',imageHash,profile:{colors:[['#0000ff',.9],['#ff0000',.1]]}};
  assert.equal(storedColors(a,row).bucket,0);
  assert.equal(storedColors(a,row).palette[0].w,2/3);
  assert.equal(storedColors({...a,systemAttributes:null},row).bucket,8);
  assert.equal(storedColors({...a,imageHash:'changed'},row),null);
});

test('all shades survive storage including low coverage and translucent accents',()=>{
  const data=Array.from({length:16},(_,i)=>i===15?[255,0,0,1]:[i*16,i*16,i*16,255]).flat();
  const record=JSON.parse(JSON.stringify(colorDistribution(data)));
  const {palette}=unpackDistribution(record);
  assert.ok(palette.length>5);
  assert.ok(palette.some(p=>Math.abs(p.w-1/(15*255+1))<1e-9));
  assert.ok(Math.abs(palette.reduce((s,p)=>s+p.w,0)-1)<1e-9);
});

import {dominantShade,insightSwatches} from '../src/inventory-colors.js';
test('inventory groups similar shades by visible area and separates warm paper tones',()=>{
  const shade=(...pairs)=>insightSwatches[dominantShade(pairs.map(([rgb,w])=>({lab:lab(rgb),w})))]?.name;
  assert.equal(shade([[246,239,223],1]),'米白');
  assert.equal(shade([[255,255,255],1]),'白');
  assert.equal(shade([[246,210,217],1]),'浅粉');
  assert.equal(shade([[147,94,57],.32],[[150,95,55],.3],[[235,136,47],.38]),'棕');
  assert.equal(dominantShade([]),null);
});
