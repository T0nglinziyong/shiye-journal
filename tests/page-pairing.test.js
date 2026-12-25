import test from 'node:test';
import assert from 'node:assert/strict';
import {draft} from '../src/domain.js';
import {creationMaterial} from '../src/creation-material.js';
import {validateUserSceneEdit} from '../src/creative.js';
import {buildPairing,saveArrangement,checkPairingStock,projectArrangement} from '../src/page-pairing.js';
import {passportLayouts,passportCredit} from '../src/passport-layouts.js';

const assets=Array.from({length:18},(_,i)=>({
 id:'asset-'+i,title:'私有素材名'+i,blobId:'private-'+i,role:i%3===0?'focal':'accent',
 kind:['photo','sticker','paper','card','tape','sticker'][i%6],
 physicalWidthMM:[63,18,67,39,52,24][i%6],physicalHeightMM:[90,18,38,29,13,26][i%6],
 tags:[],reviewStatus:'ready',stockCount:1
}));
const spread=()=>draft({mode:'spread',ratio:'tn-passport'});
test('only the 22 populated formulas are exposed, with original source attribution',()=>{
 assert.match(passportCredit,/点点胶大王.*打爆妮脑壳/);
 assert.equal(new Set(passportLayouts.map(t=>t.id)).size,22);
 assert.deepEqual([1,2,3].map(i=>passportLayouts.filter(t=>t.sheet===i).length),[8,8,6]);
 assert.equal(passportLayouts.flatMap(t=>t.slots).length,130);
 assert.equal(passportLayouts.flatMap(t=>t.writing).length,53);
 // Right-page subject spans ~70 x 105 mm on a passport spread. The two
 // smaller pieces overlap on the opposite leaf at different angles.
 const {slots}=projectArrangement(passportLayouts[1],spread());
 assert.ok(Math.abs(slots[0].w/8-69.5)<.2&&Math.abs(slots[0].h/8-105)<.4);
 assert.ok(slots[1].angle<0&&slots[2].angle>0&&slots[1].x<704);
 assert.ok(projectArrangement(passportLayouts[16],spread()).slots[0].x<704);
});
test('every layout yields bounded, editable, unique pieces at actual scale',()=>{
 for(const mode of ['spread','single']){
  const page=draft({mode,ratio:'tn-passport'}),engine=buildPairing({page,assets});
  for(const plan of engine.choices()){
   const applied=engine.realize(plan);
   assert.ok(applied.newIDs.length>0,plan.template.title);
   assert.equal(new Set(applied.newIDs).size,applied.newIDs.length);
   validateUserSceneEdit(page,applied.page,assets);
   for(const {b} of plan.entries){
    assert.ok(b.x>=b.rx-1e-7&&b.x+b.rx<=page.canvas.width+1e-7&&b.y>=b.ry-1e-7&&b.y+b.ry<=1000+1e-7);
   }
  }
  assert.equal(page.layers.length,0);
 }
});
test('pin, fill and replace preserve originals and locked nodes',()=>{
 const page=spread(),a=creationMaterial(assets[0],page,365,510,1),b=creationMaterial(assets[1],page,1100,380,2);
 page.layers.push(a,b);
 const before=structuredClone(page.layers);
 for(const mode of ['arrange','fill','replace']){
  const engine=buildPairing({page,assets,pins:[a.id],mode});
  const plan=engine.choices().find(p=>p.added);
  const {page:applied}=engine.realize(plan);
  assert.deepEqual(applied.layers.find(n=>n.id===a.id),a);
  assert.deepEqual(page.layers,before);
  const other=applied.layers.find(n=>n.id===b.id);
  if(mode==='fill')assert.deepEqual(other,b);
  if(mode==='replace')assert.equal(other,undefined);
  validateUserSceneEdit(page,applied,assets);
 }
});
test('out of stock, hidden, skipped and too-large supplies never get forced into slots',()=>{
 const page=spread();
 const restricted=[{...assets[0],stockCount:0},{...assets[1],hidden:true},assets[2],
  {...assets[3],physicalWidthMM:300},{...assets[4],inventoryRecordTracking:true}];
 assert.ok(buildPairing({page,assets:restricted,excluded:[assets[2].id]}).choices().every(p=>!p.added));
 assert.throws(()=>checkPairingStock(restricted,[],[assets[0].id]),/余量/);
 assert.throws(()=>buildPairing({page,assets:[],mode:'replace'}).realize({added:0}),/保留/);
});
test('personal templates store geometry, never material IDs, files or writing',()=>{
 const page=spread();
 page.layers.push(creationMaterial(assets[0],page,405,480,1),{type:'text',id:'text-secret',text:'私密正文',x:951,y:180,width:240,height:80,zIndex:2});
 const saved=saveArrangement(page,assets,'小记');
 assert.doesNotMatch(JSON.stringify(saved),/private-|asset-|私密|私有|text-secret/);
 assert.equal(saved.writing.length,1);
 const engine=buildPairing({page:spread(),assets:assets.slice(1)});
 assert.equal(engine.choices([saved])[0].added,1);
});
