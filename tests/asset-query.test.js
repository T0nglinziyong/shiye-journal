import test from 'node:test';
import assert from 'node:assert/strict';
import {queryAssets,searchAssets} from '../src/asset-query.js';

test('library, shelf and inventory picker share partial text and relevance across series, tags and descriptions',()=>{
  const series=[{id:'vintage',title:'复古旅行'}];
  const assets=[
    {id:'description',title:'纸片',description:'复古旅行场景'},
    {id:'series',title:'纸片',seriesID:'vintage'},
    {id:'tag',title:'纸片',tags:['复古旅行']},
    {id:'title',title:'复古旅行纸片'}];
  const expected=['title','series','tag','description'];
  assert.deepEqual(searchAssets(assets,'古旅',{series}).map(asset=>asset.id),expected);
  assert.deepEqual(queryAssets(assets,{query:'古旅',series,sort:'relevance'}).map(asset=>asset.id),expected);
  assert.deepEqual(searchAssets(assets,'旅行 纸片',{series}).map(asset=>asset.id),expected);
});
import {seriesMembers,searchableSeries,seriesInventoryTotals} from '../src/library-model.js';
import {catalogScope,catalogBranches} from '../src/series-contents.js';
import {catalogIndex,OUTSIDE} from '../src/library-hierarchy.js';
import {libraryMatches} from '../src/library-page-data.js';

test('whole-library and series search use the same structured fields and status rule',()=>{
  const assets=[
    {id:'a',title:'纸片',seriesID:'s',styleTags:['韩系'],contentTags:['蝴蝶'],semanticTags:['春天'],usageStatus:'unused',createdAt:'2026-01-02'},
    {id:'b',title:'纸片',seriesID:'s',styleTags:['韩系'],usageStatus:'used',createdAt:'2026-01-02'},
    {id:'c',title:'别的',seriesID:'other',styleTags:['韩系'],usageStatus:'unused',createdAt:'2026-01-02'}
  ];
  assert.deepEqual(queryAssets(assets,{seriesID:'s',query:'蝴蝶'}).map(x=>x.id),
    seriesMembers('s',assets,{query:'蝴蝶'}).map(x=>x.id));
  assert.deepEqual(queryAssets(assets,{seriesID:'s',query:'韩系',status:'unused'}).map(x=>x.id),['a']);
  assert.deepEqual(seriesMembers('s',assets,{query:'韩系',status:'unused'}).map(x=>x.id),['a']);
});

test('same name, missing dates and page boundaries have deterministic ID order',()=>{
  const rows=Array.from({length:90},(_,i)=>({id:String(90-i).padStart(3,'0'),title:'相同',createdAt:''}));
  const first=queryAssets(rows,{sort:'name'}).map(x=>x.id);
  assert.deepEqual(first,[...first].sort());
  assert.equal(new Set([...first.slice(0,40),...first.slice(40,80)]).size,80);
});

test('public used filter follows actual usage count instead of a manual flag',()=>{
  const assets=[{id:'old',usageStatus:'used'},
    {id:'matched',usageStatus:'unused',inventoryMatchIds:['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']}];
  assert.deepEqual(queryAssets(assets,{status:'used',usageByCount:true}).map(row=>row.id),['matched']);
  assert.deepEqual(queryAssets(assets,{status:'unused',usageByCount:true}).map(row=>row.id),['old']);
});

test('耗材筛选与余量都随素材类型切换，记录数量不变',()=>{
  const intake={direction:'intake',lines:[{assetId:'a',quantity:2}]};
  const outflow={direction:'outflow',lines:[{assetId:'a',quantity:3}]};
  const asset={id:'a',inventoryRecordTracking:true,nonConsumable:false};
  const options={inventoryRecords:[intake,outflow]};
  assert.deepEqual(queryAssets([asset],{...options,status:'consumable'}),[asset]);
  assert.deepEqual(queryAssets([asset],{...options,status:'outOfStock'}),[asset]);
  asset.nonConsumable=true;
  assert.deepEqual(queryAssets([asset],{...options,status:'nonConsumable'}),[asset]);
  assert.deepEqual(queryAssets([asset],{...options,status:'inStock'}),[asset]);
});

test('remaining stock filters use the displayed balance and combine with other facets',()=>{
  const assets=[
    {id:'available',seriesID:'s',stockCount:2,isFavorite:true,usageStatus:'used'},
    {id:'empty',seriesID:'s',stockCount:0,isFavorite:true,usageStatus:'used'},
    {id:'legacy',seriesID:'s',isFavorite:true,usageStatus:'used'},
    {id:'other',seriesID:'s',stockCount:0,usageStatus:'unused'}
  ];
  assert.deepEqual(queryAssets(assets,{statusFilter:'inStock'}).map(row=>row.id).sort(),['available','legacy']);
  assert.deepEqual(queryAssets(assets,{statusFilter:'outOfStock'}).map(row=>row.id).sort(),['empty','other']);
  assert.deepEqual(queryAssets(assets,{statusFilter:'favorite|used|outOfStock'}).map(row=>row.id),['empty']);
  assert.deepEqual(seriesMembers('s',assets,{status:'favorite|used|outOfStock'}).map(row=>row.id),['empty']);
});

test('search index invalidates for an in-place edit without a timestamp change',()=>{
  const asset={id:'a',title:'蓝色',tags:['纸'],createdAt:'2026-01-02'};
  assert.equal(queryAssets([asset],{query:'蓝色'}).length,1);
  asset.title='绿色';asset.tags.push('春天');
  assert.equal(queryAssets([asset],{query:'蓝色'}).length,0);
  assert.equal(queryAssets([asset],{query:'春天'}).length,1);
});

test('space and plus separated words match across description, type and tags in any order',()=>{
  const assets=[{id:'a',title:'纸片',kind:'sticker',description:'一张泛着蓝色光泽的纸片',
    styleTags:['复古'],colorTags:['湖蓝'],contentCategories:['plants']},
  {id:'b',title:'蓝色复古卡片',kind:'card',description:'有花草装饰'},
  {id:'c',title:'蓝色贴纸',kind:'sticker',styleTags:['现代']}];
  for(const query of ['蓝色 复古 贴纸','贴纸+蓝色+复古','复古＋贴纸   蓝色'])
    assert.deepEqual(queryAssets(assets,{query}).map(item=>item.id),['a']);
  assert.deepEqual(queryAssets(assets,{query:'植物 蓝色'}).map(item=>item.id),['a']);
  assert.deepEqual(queryAssets(assets,{query:'蓝色 复古 胶带'}),[]);
  const series={id:'s',title:'收藏'};
  const text=searchableSeries(series,[{...assets[0],seriesID:'s'}]);
  assert.ok(['蓝色','复古','贴纸'].every(term=>text.includes(term)));
});

test('relevance prioritizes title, then tags and colour, then description',()=>{
  const assets=[
    {id:'description',title:'碎纸',description:'蓝色花纹',createdAt:'2026-03-03'},
    {id:'tag',title:'碎纸',colorTags:['蓝色'],createdAt:'2026-03-02'},
    {id:'title',title:'蓝色碎纸',createdAt:'2026-03-01'}];
  assert.deepEqual(queryAssets(assets,{query:'蓝色',sort:'relevance'}).map(item=>item.id),
    ['title','tag','description']);
  assert.deepEqual(queryAssets(assets,{query:'蓝色',sort:'relevance-asc'}).map(item=>item.id),
    ['description','tag','title']);
  assert.deepEqual(queryAssets(assets,{sort:'relevance'}).map(item=>item.id),
    ['description','tag','title']);
  assert.deepEqual(queryAssets(assets,{sort:'relevance-asc'}).map(item=>item.id),
    ['title','tag','description']);
});

test('one query traverses matching folders and series before pagination without crossing accounts',()=>{
  const state={folders:[{kind:'libraryFolder',id:'f',title:'旅行'},{kind:'libraryFolder',id:'g',title:'内页',folderID:'f'}],
    series:[{id:'s',title:'春天',folderID:'g'},{id:'other',title:'其他'}],
    assets:[{id:'a',title:'粉花',kind:'tape',seriesID:'s'},{id:'b',title:'粉花',kind:'seal',seriesID:'s'},
      {id:'c',title:'白花',kind:'tape',seriesID:'other'},{id:'d',title:'粉花',kind:'tape'}],
    query:'粉花',catalogKindFilter:'tape',sort:'name'};
  const index=catalogIndex(state);
  const rows=id=>catalogBranches(state,index,id,true);
  assert.deepEqual(rows(null).children.get(null).map(g=>g.id),['f',OUTSIDE]);
  for(const id of ['f','g','s']){
    assert.deepEqual(rows(id).members.get('s').map(a=>a.id),['a']);
    assert.deepEqual(libraryMatches(catalogScope(state,index,id)).map(a=>a.id),['a']);
  }
  state.query='旅行 春天';
  assert.deepEqual(rows(null).children.get(null).map(g=>g.id),['f']);
  state.query='未归入系列素材';
  state.catalogStatusFilter='outside';
  assert.deepEqual(rows(null).members.get(OUTSIDE).map(a=>a.id),['d']);
  assert.equal(catalogBranches({...state,series:[],assets:[]},catalogIndex({}),null,false).members.size,0);
});

test('one imported batch preserves physical sheet order despite UUID sort',()=>{
 const date='2026-10-19T04:00:00Z';
 const rows=[{id:'z1',sourcePageIndex:0,sourceCandidateIndex:0},
 {id:'a1',sourcePageIndex:0,sourceCandidateIndex:1},
 {id:'c2',sourcePageIndex:1,sourceCandidateIndex:0},
 {id:'b2',sourcePageIndex:1,sourceCandidateIndex:1}]
 .map(r=>({...r,createdAt:date,importBatchID:'batch',title:'素材'}));
 for(const sort of ['newest','oldest'])
   assert.deepEqual(queryAssets([...rows].reverse(),{sort}).map(r=>r.id),['z1','a1','c2','b2']);
});

test('recently updated and recently added are distinct in library and series',()=>{
 const assets=[
  {id:'older',seriesID:'s',createdAt:'2026-01-01',updatedAt:'2026-03-01'},
  {id:'newer',seriesID:'s',createdAt:'2026-02-01',updatedAt:'2026-02-02'}];
 assert.deepEqual(queryAssets(assets,{sort:'updated'}).map(item=>item.id),['older','newer']);
 assert.deepEqual(queryAssets(assets,{sort:'newest'}).map(item=>item.id),['newer','older']);
 assert.deepEqual(seriesMembers('s',assets,{sort:'updated'}).map(item=>item.id),['older','newer']);
 assert.deepEqual(seriesMembers('s',assets,{sort:'recent'}).map(item=>item.id),['newer','older']);
});

test('usage and remaining stock sorting use actual asset counts in both directions',()=>{
  const assets=[
    {id:'a',title:'甲',seriesID:'one',stockCount:4,inventoryMatchUses:[{matchId:'a',quantity:3}]},
    {id:'b',title:'乙',seriesID:'one',stockCount:1,inventoryMatchUses:[{matchId:'b',quantity:1}]},
    {id:'c',title:'丙',seriesID:'two',stockCount:2,inventoryMatchUses:[{matchId:'c',quantity:2}]}
  ];
  assert.deepEqual(queryAssets(assets,{sort:'usage'}).map(asset=>asset.id),['a','c','b']);
  assert.deepEqual(queryAssets(assets,{sort:'usage-asc'}).map(asset=>asset.id),['b','c','a']);
  assert.deepEqual(queryAssets(assets,{sort:'stock'}).map(asset=>asset.id),['a','c','b']);
  assert.deepEqual(queryAssets(assets,{sort:'stock-asc'}).map(asset=>asset.id),['b','c','a']);
  assert.deepEqual(seriesMembers('one',assets,{sort:'usage',ascending:true}).map(asset=>asset.id),['b','a']);
  assert.deepEqual(seriesMembers('one',assets,{sort:'stock',ascending:false}).map(asset=>asset.id),['a','b']);
  const totals=seriesInventoryTotals(assets);
  assert.deepEqual(totals.get('one'),{usage:4,stock:5});
  assert.deepEqual(totals.get('two'),{usage:2,stock:2});
});

test('multi-select filters combine choices within a row and intersect across rows',()=>{
  const assets=[
    {id:'a',kind:'sticker',reviewStatus:'ready',seriesID:'one'},
    {id:'b',kind:'photo',reviewStatus:'pendingReview',seriesID:'two'},
    {id:'c',kind:'tape',reviewStatus:'ready',seriesID:'two'},
    {id:'d',kind:'photo',reviewStatus:'ready',seriesID:null}];
  assert.deepEqual(queryAssets(assets,{kindFilter:'sticker|photo',
    statusFilter:'ready',seriesFilter:'one|none'}).map(item=>item.id),['a','d']);
});

test('status facets intersect so combining review, usage and series narrows results',()=>{
  const assets=[
    {id:'match',kind:'sticker',reviewStatus:'ready',usageStatus:'used',seriesID:'s'},
    {id:'not-used',kind:'sticker',reviewStatus:'ready',usageStatus:'unused',seriesID:'s'},
    {id:'not-ready',kind:'sticker',reviewStatus:'pendingReview',usageStatus:'used',seriesID:'s'},
    {id:'outside',kind:'sticker',reviewStatus:'ready',usageStatus:'used',seriesID:null}];
  assert.deepEqual(queryAssets(assets,{statusFilter:'ready|used|inside'}).map(item=>item.id),['match']);
  assert.deepEqual(queryAssets(assets,{statusFilter:'used|unused'}).map(item=>item.id),['not-used']);
});
