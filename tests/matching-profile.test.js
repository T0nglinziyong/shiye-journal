import test from 'node:test';
import assert from 'node:assert/strict';
import directions from '../src/matching-text-directions.json' with {type:'json'};
import {groupLengths,validProfile,describeProfile,joinProfile} from '../src/matching-profile.js';
import {loadMatchingProfiles} from '../src/matching-profile-sync.js';
import {matchingVectorModel,matchingAttributes} from '../src/matching-vector-ranker.js';
import {materialRoles,contentCategories,layoutFits} from '../src/material-taxonomy.js';
import {neighborEvidence,withNeighbors} from '../src/matching-neighbors.js';
import {roleMass} from '../src/matching-evidence.js';
import {experimentSnapshot} from '../src/matching-experiment-access.js';
const groups=Object.fromEntries(Object.entries(groupLengths).map(([k,n])=>[k,Array(n).fill(1/n)]));
const profile={schema:'shiye.match/2',modelKey:matchingVectorModel,encoderRevision:directions.revision,groups,
 labHistogram:Array(24).fill(.125),textureStats:[.1,.2,.3,.4],
 visual:{visibleFraction:1,gradientStrength:20,alphaOccupancy:Array(64).fill(1),labZones:Array(9).fill([255,128,128])}};
const row={assetId:'a',account:'u',imageHash:'h',blobId:'b',revision:9,modelKey:matchingVectorModel};
const record={user_id:'u',asset_id:'a',image_hash:'h',blob_id:'b',model_key:matchingVectorModel,vector_revision:9,profile_version:'siglip2-121-v1',profile};
test('all zero-shot axes align with catalog and projection labels',()=>{
 const names={role:materialRoles,content:contentCategories,layout:layoutFits};
 assert.equal(directions.modelKey,matchingVectorModel);
 for(const [key,n] of Object.entries(groupLengths)){
  const group=directions.groups[key];
  assert.deepEqual(group.ids,names[key]?.map(x=>x[0])||matchingAttributes[key].options.map(x=>x.id));
  assert.equal(group.vectors.length,n);
  for(const v of group.vectors){
   assert.equal(v.length,768);
   assert.ok(Math.abs(Math.hypot(...v)/directions.scale-1)<.0001);
  }
 }
});
test('validation rejects missing distributions and stale or cross-account data',()=>{
 assert.ok(validProfile(profile));
 assert.ok(!validProfile({...profile,groups:{...groups,content:[1]}}));
 assert.ok(!validProfile({...profile,groups:{...groups,style:Array(6).fill(.5)}}));
 for(const key of ['user_id','asset_id','blob_id','image_hash','model_key','vector_revision'])
  assert.equal(joinProfile(row,{...record,[key]:'mismatch'},'u'),row);
 assert.equal(joinProfile(row,record,'other'),row);
 assert.deepEqual(describeProfile(profile).colors,[['#ffffff',1]]);
});
test('manual role wins and experiments keep the attached private profile',()=>{
 const item=joinProfile(row,record,'u');
 const asset={id:'a',kind:'paper',role:'focal',categoryEvidence:{role:{source:'user'}}};
 assert.equal(roleMass(asset,item)[0],1);
 assert.equal(experimentSnapshot([asset],[item],'u').vectors[0].profile,item.profile);
});
test('synchronization returns no partial rows after owner switches or a failed fetch',async()=>{
 const client={from(){return this},select(){return this},eq(){return this},in(){return this},order(){return this},range(){return {data:[record]}}};
 const load=fn=>loadMatchingProfiles('u',[row],client,fn);
 assert.equal((await load(()=>true)).length,1);
 let calls=0;
 assert.deepEqual(await load(()=>++calls===1),[]);
 client.range=()=>({error:true});
 await assert.rejects(()=>load(()=>true));
});
test('peer support excludes identical hashes, different owners, and the target',()=>{
 const vs=Array.from({length:7},(_,i)=>({...row,assetId:String(i),imageHash:i===1?'0':String(i),account:i===2?'foreign':'u',embedding:[1,0]}));
 const assets=vs.map((r,i)=>({id:r.assetId,contentCategories:[i<3?'people':'plants']}));
 const [[,e]]=neighborEvidence(vs,assets,['0']);
 assert.equal(e.content.mass[2],1);
 const enriched=withNeighbors({profile},e);
 assert.equal(enriched.profile.modelGroups,profile.groups);
 assert.ok(enriched.profile.groups.content[2]>.5);
 assert.equal(e.role,undefined);
});
