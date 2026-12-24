import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogIndex} from '../src/library-hierarchy.js';
import {catalogBranches,catalogScope} from '../src/series-contents.js';
import {libraryPageData} from '../src/library-page-data.js';
import {setCatalogDataPage,resetCatalogPage} from '../src/catalog-pagination.js';
import {normalizePreferences} from '../src/preferences.js';

test('library creates data for one page and filters before slicing',()=>{
  const assets=Array.from({length:200},(_,i)=>({id:String(i),title:i%2?'other '+i:'wanted '+i,kind:'paper',createdAt:new Date(2026,0,i+1).toISOString()}));
  const state={assets,query:'wanted',kind:'all',status:'all',seriesID:'all',sort:'newest',preferences:{maxPageItems:20}};
  resetCatalogPage('library');
  const first=libraryPageData(state);
  assert.equal(first.total,100);assert.equal(first.items.length,20);
  assert.equal(first.previousItems.length,0);
  assert.equal(first.nextItems.length,2);
  assert.ok(first.items.every(item=>item.title.startsWith('wanted')));
  setCatalogDataPage('library',2);
  const second=libraryPageData(state);
  setCatalogDataPage('library',3);
  const third=libraryPageData(state);
  assert.equal(third.items.length,20);assert.notEqual(third.items[0].id,first.items[0].id);
  assert.deepEqual(third.previousItems.map(item=>item.id),[second.items[18].id,second.items[19].id]);
  assert.equal(third.nextItems.length,2);
  resetCatalogPage('library');
});

test('saved page size is retired and the result set stays unbounded',()=>{
  const assets=Array.from({length:95},(_,index)=>({id:String(index),title:`素材 ${index}`}));
  const state={assets,query:'',kind:'all',status:'all',seriesID:'all',sort:'newest',
    preferences:normalizePreferences({maxPageItems:20})};
  const result=libraryPageData(state);
  assert.equal(state.preferences.maxPageItems,0);
  assert.equal(result.items.length,95);
  assert.equal(result.count,1);
});


test('each selected catalog page size changes the number of rendered material cards',()=>{
  const assets=Array.from({length:95},(_,index)=>({id:String(index),title:'素材 '+index,kind:'paper',createdAt:new Date(2026,0,index+1).toISOString()}));
  const state={assets,query:'',kind:'all',status:'all',seriesID:'all',sort:'newest',preferences:{maxPageItems:20}};
  resetCatalogPage('library');
  assert.equal(libraryPageData(state).items.length,20);
  state.preferences.maxPageItems=40;resetCatalogPage('library');
  assert.equal(libraryPageData(state).items.length,40);
  state.preferences.maxPageItems=80;resetCatalogPage('library');
  assert.equal(libraryPageData(state).items.length,80);
});

test('folder and series priorities follow the flat catalog across all shared sort directions',()=>{
  const state={preferences:{maxPageItems:0},folders:[{id:'f',kind:'libraryFolder'}],
    series:[{id:'direct'},{id:'nested',folderID:'f'}],projects:[],
    assets:['D','A','C','B'].map((title,i)=>({id:title,title:'纸'+title,kind:'paper',
      seriesID:i%2?'nested':'direct',createdAt:'2026-01-0'+(i+1),updatedAt:'2026-02-0'+(4-i),
      stockCount:[2,4,1,3][i]})),
    inventoryRecords:[{direction:'outflow',lines:[{assetId:'D',quantity:2},{assetId:'C',quantity:1}]}]};
  const index=catalogIndex(state);
  for(const sort of ['newest','oldest','updated','updated-oldest','name','name-desc',
    'usage','usage-asc','stock','stock-asc','relevance','relevance-asc']){
    state.sort=sort;
    state.query=sort.startsWith('relevance')?'纸':'';
    const flat=libraryPageData(state.query?catalogScope(state,index,null):state).items.map(a=>a.id);
    const {members,rank}=catalogBranches(state,index,null,!!state.query);
    assert.equal(flat.length,4);
    assert.deepEqual([...members.values()].flat().map(a=>a.id).sort((a,b)=>rank.get(a)-rank.get(b)),flat,sort);
  }
});
