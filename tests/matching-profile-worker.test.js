import test from 'node:test';
import assert from 'node:assert/strict';
import {project,reconcile} from '../compute-server/matching-profiles.mjs';
import {validProfile} from '../src/matching-profile.js';
import {matchingProfileVersion as version} from '../src/matching-profile-sync.js';
import directions from '../src/matching-text-directions.json' with {type:'json'};

const center=Array(768).fill(0);
const row={assetId:'a',revision:'9007199254740993',
  embedding:JSON.stringify(directions.groups.content.vectors[3]),
  labHistogram:Array(24).fill(.125),textureStats:[.1,.2,.3,.4],
  visual:{alphaOccupancy:Array(64).fill(1),labZones:Array(9).fill([200,128,128]),gradientStrength:8,visibleFraction:1}};
test('text projection returns normalized axes and rejects unusable input',()=>{
  const p=project(row,center);
  assert.ok(validProfile(p));
  assert.equal(p.groups.content[3],Math.max(...p.groups.content));
  assert.equal(Object.values(p.groups).flat().length,121);
  assert.throws(()=>project({...row,visual:null},center));
  assert.throws(()=>project({...row,embedding:JSON.stringify(center)},center));
  assert.throws(()=>project(row,Array(768).fill(1)));
});
test('bounded batches, partial races, bad rows and check-only mode',async()=>{
  const items=Array.from({length:21},(_,i)=>({...row,assetId:'a'+i}));
  items[0].visual=null;
  let calls=0;
  const rpc=async(name,body)=>{
    assert.equal(body.p_scope,'test');
    if(name==='shiye_matching_pending_v1'){
      if(body.p_after)assert.equal(body.p_after,'a19');
      return {items:body.p_after?items.slice(20):items.slice(0,20),center,version};
    }
    assert.equal(name,'shiye_matching_commit_v1');
    assert.equal(body.p_version,version);
    assert.deepEqual(Object.keys(body.p_items[0]),['assetId','revision','groups','evidence']);
    assert.equal(body.p_items[0].revision,row.revision);
    calls++;
    return body.p_items.length-1;
  };
  assert.deepEqual(await reconcile(rpc,'test',{check:true}),{pending:21,invalid:1,stale:0,written:0});
  assert.equal(calls,0);
  assert.deepEqual(await reconcile(rpc,'test'),{pending:21,invalid:1,stale:2,written:18});
  assert.equal(calls,2);
  await assert.rejects(reconcile(async()=>({items:[row],center,version:'v2'}),'test'));
});
