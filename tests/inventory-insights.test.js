import test from 'node:test';
import assert from 'node:assert/strict';
import {assetInsightKeywords,inventoryInsights,inventoryKeywordInsights,inventoryDimensionInsights,pieDimensionItems,niceTrendCeiling,niceTrendFloor} from '../src/inventory-insights.js';

test('trend bounds round the minimum down and maximum up without hiding zero',()=>{
  assert.equal(niceTrendFloor(16),10);
  assert.equal(niceTrendFloor(166),100);
  assert.equal(niceTrendFloor(0),0);
  assert.equal(niceTrendCeiling(16),20);
  assert.equal(niceTrendCeiling(166),200);
});

test('pie only groups categories below two percent and keeps the group last',()=>{
  const rows=[50,3,2,1,1].map((count,index)=>({id:String(index),name:`类别${index}`,
    count,assetIDs:[`asset-${index}`]}));
  const pie=pieDimensionItems(rows);
  assert.deepEqual(pie.map(item=>item.count),[50,3,2,2]);
  assert.equal(pie.at(-1).name,'其余2项');
  assert.deepEqual(pie.at(-1).assetIDs,['asset-3','asset-4']);
  assert.equal(pieDimensionItems([47,1].map((count,index)=>({id:String(index),count}))).length,2);
});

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
  assert.deepEqual(result.months.at(-1).intakeIDs,['a','b']);
  assert.deepEqual(result.months.at(-1).outflowIDs,['a']);
  assert.equal(result.usageByAsset.get('c'),2);
});

test('keyword discovery suppresses generic and color tags but can rank all tags by count',()=>{
  const assets=[
    {id:'a',contentTags:['花草'],colorTags:['绿色'],tags:['素材']},
    {id:'b',contentTags:['花草'],colorTags:['绿色']},
    {id:'c',themeTags:['旅行'],colorTags:['绿色']},
    {id:'d',themeTags:['旅行'],colorTags:['绿色']},
    {id:'e',themeTags:['旅行'],colorTags:['绿色']}
  ];
  const discovered=inventoryKeywordInsights(assets);
  assert.deepEqual(discovered.map(item=>item.name),['花草','旅行']);
  assert.equal(discovered[0].count,2);
  const all=inventoryKeywordInsights(assets,{metric:'count',includeColorMaterial:true});
  assert.equal(all[0].name,'绿色');
  assert.equal(all[0].count,5);
  assert.equal(all.some(item=>item.name==='素材'),false);
});

test('keyword insights retain enough distinct topics for a dense square cloud',()=>{
  const assets=Array.from({length:90},(_,index)=>({id:String(index),contentTags:[`主题${index}`]}));
  assert.equal(inventoryKeywordInsights(assets).length,80);
});

test('activity ranges share the same record totals and expose selectable days',()=>{
  const assets=[{id:'a',kind:'sticker'},{id:'b',kind:'paper'}];
  const records=[
    {direction:'intake',at:'2026-12-02T12:00:00Z',lines:[{assetId:'a',quantity:3}]},
    {direction:'outflow',at:'2026-12-02T13:00:00Z',lines:[{assetId:'b',quantity:2}]},
    {direction:'intake',at:'2026-04-01T12:00:00Z',lines:[{assetId:'b',quantity:4}]},
    {direction:'outflow',at:'2025-10-01T12:00:00Z',lines:[{assetId:'a',quantity:1}]}
  ];
  const now=new Date('2026-12-08T12:00:00Z');
  const month=inventoryInsights(assets,records,now,'month').activity;
  assert.equal(month.buckets.length,5);
  assert.equal(month.totalIntake,3);
  assert.equal(month.totalOutflow,2);
  assert.deepEqual(month.days.get('2026-12-02').assetIDs,['a','b']);
  assert.deepEqual(month.days.get('2026-12-02').intakeIDs,['a']);
  assert.deepEqual(month.days.get('2026-12-02').outflowIDs,['b']);
  const year=inventoryInsights(assets,records,now,'year').activity;
  assert.equal(year.buckets.length,12);
  assert.equal(year.totalIntake,7);
  assert.equal(year.totalOutflow,2);
  const all=inventoryInsights(assets,records,now,'all').activity;
  assert.equal(all.buckets[0].key,'m-2025-10');
  assert.equal(all.totalOutflow,3);
});

test('spending and purchase dimensions use saved intake records without multiplying amount by material lines',()=>{
  const assets=[{id:'a',kind:'sticker',kindDetail:'sticker.subject',role:'focal',contentCategories:['plants']},
    {id:'b',kind:'sticker',kindDetail:'sticker.decoration',role:'accent',contentCategories:['plants']},
    {id:'hidden',kind:'paper',hidden:true}];
  const records=[
    {id:'purchase-1',direction:'intake',at:'2026-12-02T12:00:00Z',purchaseMerchant:'纸铺',purchaseMethod:'taobao',purchaseAmountCents:2800,
      lines:[{assetId:'a',quantity:2},{assetId:'b',quantity:1}]},
    {id:'purchase-2',direction:'intake',at:'2026-12-03T12:00:00Z',purchaseMerchant:'纸铺',purchaseMethod:'taobao',purchaseAmountCents:1500,
      lines:[{assetId:'a',quantity:1}]},
    {id:'use-1',direction:'outflow',at:'2026-12-04T12:00:00Z',lines:[{assetId:'a',quantity:1}]}
  ];
  const activity=inventoryInsights(assets,records,new Date('2026-12-08T12:00:00Z'),'month').activity;
  assert.equal(activity.totalSpendCents,4300);
  assert.equal([...activity.days.values()].reduce((sum,day)=>sum+day.spendCents,0),4300);
  assert.deepEqual(inventoryDimensionInsights(assets,records,'merchant').map(row=>[row.name,row.count,row.assetIDs]),
    [['纸铺',2,['a','b']]]);
  assert.deepEqual(inventoryDimensionInsights(assets,records,'content').map(row=>[row.name,row.count]),[['植物',2]]);
  assert.equal(inventoryDimensionInsights(assets,records,'detail').length,2);
});
