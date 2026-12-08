import test from 'node:test';
import assert from 'node:assert/strict';
import {assetInsightKeywords,inventoryInsights} from '../src/inventory-insights.js';

test('inventory insights count visible assets, distinct keywords and six months of recorded changes',()=>{
  const assets=[
    {id:'a',kind:'sticker',tags:['花草','花草'],semanticTags:['植物']},
    {id:'b',kind:'sticker',tags:['花草']},
    {id:'c',kind:'paper',contentTags:['复古']},
    {id:'hidden',kind:'paper',tags:['花草'],hidden:true}
  ];
  const records=[
    {direction:'intake',at:'2026-12-02T12:00:00Z',lines:[{assetId:'a',quantity:3},{assetId:'b',quantity:2}]},
    {direction:'outflow',at:'2026-12-03T12:00:00Z',lines:[{assetId:'a',quantity:1}]},
    {direction:'outflow',at:'2026-11-04T12:00:00Z',lines:[{assetId:'c',quantity:2}]},
    {direction:'intake',at:'2026-05-04T12:00:00Z',lines:[{assetId:'a',quantity:99}]}
  ];
  const result=inventoryInsights(assets,records,new Date('2026-12-08T12:00:00Z'));
  assert.deepEqual(result.kinds.map(({id,count})=>[id,count]),[['sticker',2],['paper',1]]);
  assert.equal(result.keywords.find(item=>item.name==='花草').count,2);
  assert.deepEqual(assetInsightKeywords(assets[0]),['花草','植物']);
  assert.equal(result.months.length,6);
  assert.equal(result.months.at(-1).intake,5);
  assert.equal(result.months.at(-1).outflow,1);
  assert.deepEqual(result.months.at(-1).assetIDs,['a','b']);
  assert.equal(result.usageByAsset.get('c'),2);
});
