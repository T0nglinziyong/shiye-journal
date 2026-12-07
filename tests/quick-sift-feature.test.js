import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {zlibSync} from 'fflate';
import {siftVisualWords,unpackIndexedSift} from '../src/quick-sift-feature.js';

test('browser vocabulary matches the existing Python SIFT index',()=>{
  const bytes=readFileSync(new URL('../src/data/quick-sift-projections.bin',import.meta.url));
  const descriptors=Float32Array.from({length:256},(_,i)=>i<128?(i*37+11)%240:((i-128)*19+73)%200);
  assert.deepEqual(siftVisualWords(descriptors,bytes),
    [14528,14554,22131,24426,34918,35781,50996,55558]);
});

test('decodes the deployed v3 compact descriptor coordinates and values',()=>{
  const raw=new Uint8Array(70),view=new DataView(raw.buffer);
  view.setUint16(0,320,true);view.setUint16(2,144,true);
  raw[6]=0xa3;raw[7]=0xf1;
  const feature={version:3,count:1,width:100,height:80,
    sift:Buffer.from(zlibSync(raw)).toString('base64')};
  const decoded=unpackIndexedSift(feature);
  assert.deepEqual([...decoded.points],[20,9]);
  assert.deepEqual([...decoded.descriptors.slice(0,4)],[160,48,240,16]);
  assert.throws(()=>unpackIndexedSift({...feature,count:2}),/长度错误/);
});

test('keeps compatibility with older v4 compact descriptors',()=>{
  const raw=new Uint8Array(38),view=new DataView(raw.buffer);
  view.setUint16(0,160,true);view.setUint16(2,320,true);raw[6]=0b00011011;
  const decoded=unpackIndexedSift({version:4,count:1,width:40,height:40,
    sift:Buffer.from(zlibSync(raw)).toString('base64')});
  assert.deepEqual([...decoded.points],[10,20]);
  assert.deepEqual([...decoded.descriptors.slice(0,4)],[0,16,40,96]);
});
