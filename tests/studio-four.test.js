import test from 'node:test';
import assert from 'node:assert/strict';
import {turnGeometry} from '../src/book-turn.js';
import {eraseSceneInk} from '../src/scene-ink-edit.js';
import {USER_SCENE_POLICY as policy} from '../src/scene-edit-policy.js';
function sample(){
 return {id:'page',sceneVersion:2,canvas:{width:1000,height:700},physicalPageHeightMM:200,
 layers:['pressure','marker'].map((penStyle,i)=>({type:'ink',penStyle,id:'ink'+i,width:2,zIndex:i+1,
 color:'#123456',points:[{x:0,y:50},{x:900,y:50}]}))};
}
const erase=(p,style,scope)=>eraseSceneInk(p,[{x:22,y:21},{x:320,y:210}],3,{policy,style,scope});
test('fine edits only the topmost unlocked crossing stroke',()=>{
 const page=sample(),before=structuredClone(page.layers[0]);
 erase(page,'fine');assert.equal(page.layers.length,3);
 assert.deepEqual(page.layers[0],before);assert.equal(page.layers.filter(n=>n.penStyle==='marker').length,2);
});
test('standard eraser splits all qualifying strokes at fast sparse crossings',()=>{
 const page=sample();erase(page,'standard');assert.equal(page.layers.length,4);
 for(const n of page.layers)assert.ok(n.points.every(p=>p.x<68)||n.points.every(p=>p.x>68));
});
test('whole stroke and filtered erasure preserve untouched layers',()=>{
 for(const [scope,kept] of [['all',[]],['pen',['marker']],['marker',['pressure']]]){
  const page=sample();erase(page,'brush',scope);assert.deepEqual(page.layers.map(n=>n.penStyle),kept);
 }
});
test('a locked upper stroke is protected in all three modes',()=>{
 for(const style of ['fine','standard','brush']){
  const page=sample();page.layers[1].isLocked=true;const before=structuredClone(page.layers[1]);
  erase(page,style);assert.deepEqual(page.layers.at(-1),before);
 }
});
test('a sheet has two faces and turns edge-on before exposing its reverse',()=>{
 const before=turnGeometry(.49999,8),after=turnGeometry(.50001,8);
 assert.equal(before.face,0);assert.equal(after.face,1);
 assert.ok(before.reach<.0001&&after.reach<.0001);
 for(let i=1;i<8;i++){
  const old=turnGeometry(i-.00001,8),next=turnGeometry(i,8);
  assert.equal(old.face,next.face);assert.ok(Math.abs(old.reach-next.reach)<.0001);
  assert.ok(Math.abs(old.balance-next.balance)<.00001);
 }
});
