import {test} from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import {syncImageVectors,cachedImageVectors,rankImageSimilarity} from '../src/image-similarity.js';
import {matchingAttributes} from '../src/matching-vector-ranker.js';

const modelKey='siglip2-base-patch16-384-768-v1';
const vector=(a,b=0)=>[a,b,...Array(766).fill(0)];
const row=(revision,assetId,embedding,labHistogram,texture)=>({revision,assetId,
  blobId:`blob-${assetId}`,imageHash:`hash-${assetId}`,modelKey,embedding,labHistogram,texture});
const asset=id=>({id,blobId:`blob-${id}`,imageHash:`hash-${id}`});

test('account-scoped IndexedDB delta sync and browser ranking blend semantics, color and texture',async()=>{
  const neutral=Array(24).fill(.125),warm=neutral.map((value,i)=>i<8?value:0);
  const rows=[row(1,'source',vector(1),neutral,[.4,.3,.2,.4]),
    row(2,'close',vector(.9,.1),neutral,[.4,.3,.2,.4]),
    row(3,'different',vector(0,1),warm,[.9,.9,.9,.9])];
  let calls=0;
  const fetchPage=async after=>{calls++;return rows.filter(item=>item.revision>after);};
  assert.equal(await syncImageVectors('alice',fetchPage),3);
  assert.equal(await syncImageVectors('alice',fetchPage),0);
  assert.equal(calls,2);
  const cached=await cachedImageVectors('alice',rows.map(item=>asset(item.assetId)));
  assert.equal(cached[0].projected.color.length,matchingAttributes.color.basis.length);
  assert.ok(cached[0].projected.color instanceof Float32Array);
  assert.deepEqual(rankImageSimilarity('source',cached).map(item=>item.assetId),['close','different']);
  assert.equal((await cachedImageVectors('bob',rows.map(item=>asset(item.assetId)))).length,0);
  assert.equal((await cachedImageVectors('alice',[{...asset('source'),imageHash:'new'}])).length,0);
});
