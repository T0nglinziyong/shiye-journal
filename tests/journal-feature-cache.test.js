import test from 'node:test';
import assert from 'node:assert/strict';
import {createJournalCache} from '../compute-server/journal-feature-cache.mjs';

function setup(){
  const rows=new Map(),calls=[];
  function put(user,id,stamp,patch={}){
    const r={id,asset_id:id,user_id:user,blob_id:id,blob:id,hash:'h',image_hash:'h',indexed_at:stamp,
      words:[1,2,3],lab:[80,50,110],width:100,height:100,version:4,feature:{user,stamp},...patch};
    rows.set(user+id,r);return r;
  }
  const cache=createJournalCache(async(table,params)=>{
    calls.push(params.select);
    return [...rows.values()].filter(r=>params.user_id==='eq.'+r.user_id&&
      (!params.asset_id||params.asset_id.slice(4,-1).split(',').includes(r.id)));
  });
  const region={words:[1,2],ratio:1,labMedian:[80,50,110],manualIndex:1};
  const match=async(user,manual=false)=>cache.match(await cache.prepare(user),
    {words:[1,1,2,3],regions:[region],manualRegions:[region]},manual);
  return {put,calls,match,cache};
}

test('local matching reuses verified payloads across modes, keeping accounts and revisions separate',async()=>{
  const {put,calls,match}=setup();
  put('one','a',1);put('two','a',1);
  const first=await match('one');
  assert.equal(first.loaded,1);
  assert.equal(first.result[0][0].overlap,3);
  assert.equal(first.result[1][0].region_index,1);
  calls.length=0;
  const warm=await match('one',true);
  assert.equal(warm.loaded,0);
  assert.equal(calls.length,2);
  assert.deepEqual(warm.result[0],[]);
  assert.equal(warm.result[1][0].feature.user,'one');
  assert.equal((await match('two')).result[0][0].feature.user,'two');
  put('one','a',2);
  assert.equal((await match('one')).result[0][0].feature.stamp,2);
});

test('hidden, removed, internal and outdated materials cannot be retrieved from a warm cache',async()=>{
  const {put,match}=setup();
  const row=put('one','a',1);
  await match('one');
  for(const change of [{hidden:'true'},{internal:'true'},{preset:'true'},{hash:'new'},{blob:'new'}]){
    Object.assign(row,change);
    assert.deepEqual((await match('one')).result,[[],[]]);
    Object.assign(row,{hidden:false,internal:false,preset:false,hash:'h',blob:'a'});
  }
  row.user_id='other';
  assert.deepEqual((await match('one')).result,[[],[]]);
});

test('automatic retry cache is scoped to one verified account and exact index snapshot',async()=>{
  const {put,cache}=setup();
  const row=put('a','asset',1);
  const original=await cache.prepare('a');
  cache.remember(original,'photo','{}');
  assert.equal(cache.recent('b','photo'),null);
  assert.equal(cache.recent('a','other'),null);
  assert.equal(cache.recent('a','photo').index,await cache.prepare('a'));
  row.hidden='true';
  const old=cache.recent('a','photo');
  assert.notEqual(old.index,await cache.prepare('a'));
  assert.equal(cache.recent('a','photo'),null);
});

test('all 120 dense sheet regions contribute local evidence, including late proposals',async()=>{
  const {put,cache}=setup();
  const regions=[];
  for(let i=0;i<120;i++){
    const lab=[i*2,128,128];
    put('a','paper'+i,1,{lab,words:[i]});
    regions.push({labMedian:lab,words:[i],ratio:1});
  }
  const index=await cache.prepare('a');
  const {result:[rows]}=await cache.match(index,{words:[],regions},false);
  assert.equal(rows.length,120);
  for(const r of rows)assert.equal(r.asset_id,'paper'+r.region_index);
});
