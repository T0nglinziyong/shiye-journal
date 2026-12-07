import test from 'node:test';
import assert from 'node:assert/strict';
import {oneCandidatePerPosition} from '../compute-server/journal-match-locations.mjs';

const polygon=(x0,y0,x1,y1)=>[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
const found=(assetId,shape,extra={})=>({assetId,polygon:shape,geometryScore:12,
  inliers:14,inlierRatio:.6,sourceCoverage:.2,...extra});

test('server returns only the best asset for one photographed position',()=>{
  const correct=found('correct',polygon(100,100,200,200),{geometryScore:19,colorDistance:4});
  const alternate=found('alternate',polygon(103,101,202,202),{geometryScore:15});
  const weak=found('weak',polygon(98,102,199,201),{reviewOnly:true,geometryScore:3});
  assert.deepEqual(oneCandidatePerPosition([weak,alternate,correct]).map(item=>item.assetId),
    ['correct']);
});

test('repeated material positions and a smaller sticker inside a card remain separate',()=>{
  const first=found('same',polygon(10,10,70,80));
  const second=found('same',polygon(140,10,200,80));
  const card=found('card',polygon(0,100,120,220));
  const sticker=found('sticker',polygon(30,130,60,160));
  const matches=oneCandidatePerPosition([first,second,card,sticker]);
  assert.equal(matches.filter(item=>item.assetId==='same').length,2);
  assert.deepEqual(new Set(matches.map(item=>item.assetId)),
    new Set(['same','card','sticker']));
});

test('a manually adjusted box replaces the overlapping automatic candidate in the response',()=>{
  const automatic=found('old',polygon(10,10,60,70));
  const manual=found('new',polygon(11,10,61,70),{manualSuggestion:true,manualIndex:0,
    geometryScore:0});
  const unlocated={assetId:'colour-only',score:.8,matchSource:'segment'};
  assert.deepEqual(oneCandidatePerPosition([automatic,manual,unlocated]).map(item=>item.assetId),
    ['new','colour-only']);
});
