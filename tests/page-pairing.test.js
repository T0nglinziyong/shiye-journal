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
   assert.equal(applied.newIDs.length+applied.shapeCount,plan.template.slots.length,plan.template.title);
   assert.equal(new Set(applied.newIDs).size,applied.newIDs.length);
   validateUserSceneEdit(page,applied.page,assets);
   for(const {b} of [...plan.entries,...plan.shapes]){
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

test('projection uses a single centered scale and saved layouts keep their own page aspect',()=>{
 const paper=draft({mode:'spread',ratio:'a5'}),t=passportLayouts[1];
 const original=projectArrangement(t,spread()),scaled=projectArrangement(t,paper);
 const k=Math.min(paper.canvas.width/1408,paper.canvas.height/1000);
 for(const key of ['slots','writing'])for(const [i,a] of original[key].entries()){
  const b=scaled[key][i];
  assert.ok(Math.abs(b.w/a.w-k)<1e-8&&Math.abs(b.h/a.h-k)<1e-8);
  assert.ok(Math.abs(b.x-paper.canvas.width/2-(a.x-704)*k)<1e-8);
 }
 const source=draft({mode:'single',ratio:'weeks'});
 source.layers.push(creationMaterial(assets[1],source,200,500,1));
 const saved=saveArrangement(source,assets,'长页');
 const {slots}=projectArrangement(saved,spread());
 assert.ok(Math.abs(slots[0].w-slots[0].h)<1e-7);
 assert.equal(saved.aspect,source.canvas.width/source.canvas.height);
});

test('physical paper size changes the winning subject even with identical aspect ratios',()=>{
 const t={personal:true,aspect:1,slots:[[.5,.5,.5,.5,0,'m','rect']],writing:[]};
 const choices=[12,50,100].map((mm,i)=>({...assets[0],id:'size-'+i,physicalWidthMM:mm,physicalHeightMM:mm}));
 for(const height of [100,200]){
  const page=spread();page.canvas.width=1000;page.physicalPageHeightMM=height;
  const engine=buildPairing({page,assets:choices});
  const plan=engine.choices([t])[0],applied=engine.realize(plan);
  assert.equal(applied.page.layers[0].width,500);
  assert.equal(plan.entries[0].row.asset.physicalWidthMM,height/2);
  const empty=buildPairing({page,assets:choices.slice(0,1)}).choices([t])[0];
  assert.equal(empty.missingMain,1);
  assert.equal(empty.added,0);
 }
});
test('a bottle is not a tape strip, an arbitrary stamp is not lettering, blank margins do not fill a focal slot',()=>{
 const square={...assets[0],physicalWidthMM:50,physicalHeightMM:50};
 const blank={...square,systemAttributes:{visualBoundsRatio:[.35,.35,.65,.65]}};
 const bottle={...assets[1],physicalWidthMM:12,physicalHeightMM:60};
 const stamp={...assets[2],kind:'seal',physicalWidthMM:38,physicalHeightMM:13};
 const word={...stamp,id:'word',kind:'graphic',kindDetail:'graphic.writing'};
 const page=spread(),t={personal:true,aspect:176/125,slots:[
  [.25,.5,50/176,50/125,0,'m','rect'],[.63,.5,12/176,60/125,0,'t','rect'],
  [.84,.8,38/176,13/125,0,'w','rect']],writing:[]};
 const plan=buildPairing({page,assets:[blank,stamp,bottle,word]}).choices([t])[0];
 assert.deepEqual(plan.entries.map(e=>e.row.asset.id),['word']);
});
test('ruled writing areas survive apply, reapply and personal save without multiplying or counting as inventory',()=>{
 const t=passportLayouts[1],page=spread();
 function apply(page,mode='arrange'){
  const engine=buildPairing({page,assets,mode});
  return engine.realize(engine.choices([t])[0]);
 }
 const first=apply(page),notes=p=>p.layers.filter(n=>n.kind==='linedNote');
 assert.deepEqual(notes(first.page).map(n=>n.shapeOptions.rows),[4,4]);
 assert.equal(first.newIDs.length+first.shapeCount,first.page.layers.length-2);
 assert.equal(notes(apply(first.page).page).length,2);
 assert.equal(notes(apply(first.page,'fill').page).length,2);
 const saved=saveArrangement(first.page,assets,'书写');
 assert.equal(saved.slots.length,first.newIDs.length+first.shapeCount);
 assert.deepEqual(saved.writing.map(r=>r[5]),[4,4]);
 const protectedNote=notes(first.page)[0];
 protectedNote.stroke='#aabbcc';
 assert.deepEqual(apply(first.page).page.layers.find(n=>n.id===protectedNote.id),protectedNote);
});

test('shortening a tape path fits the projected strip without scaling band width',()=>{
 const page=spread(),tape={...assets[4],physicalWidthMM:130,physicalHeightMM:12};
 const t={personal:true,aspect:176/125,slots:[[.5,.5,70/176,12/125,0,'t','rect']],writing:[]};
 const engine=buildPairing({page,assets:[tape]});
 const result=engine.realize(engine.choices([t])[0]);
 const [band]=result.page.layers;
 assert.ok(Math.abs(band.tapeStrip.pathLengthMM-70)<1e-5);
 assert.equal(band.tapeStrip.physicalWidthMM,12);
 validateUserSceneEdit(page,result.page,[tape]);
});

test('a tiny preselected accent does not take the focal slot and identical photos are not repeated',()=>{
 const page=spread();
 const photo={...assets[0],imageHash:'same'};
 const copy={...photo,id:'another'};
 const alt={...photo,id:'other',imageHash:'unique',physicalWidthMM:60};
 page.layers.push(creationMaterial(assets[1],page,720,500,1));
 const t={personal:true,aspect:176/125,slots:[
  [.23,.5,63/176,90/125,0,'m','rect'],[.77,.5,63/176,90/125,0,'m','rect'],
  [.5,.5,18/176,18/125,0,'a','ellipse']],writing:[]};
 const plan=buildPairing({page,assets:[photo,copy,alt,assets[1]],coreIDs:[assets[1].id]}).choices([t])[0];
 assert.equal(plan.entries.find(p=>p.row.node).slot.role,'a');
 assert.equal(plan.missingMain,0);
 assert.ok(plan.entries.some(e=>e.row.asset.id==='other'));
});

test('descriptions of the page and of a slot can each break a size tie',()=>{
 const t={personal:true,aspect:176/125,title:'试排',slots:[[.5,.5,63/176,90/125,0,'m','rect']],writing:[]};
 const pool=['人物','植物'].map((title,i)=>({...assets[0],id:String(i),title}));
 const engine=buildPairing({page:spread(),assets:pool});
 for(const title of ['人物','植物']){
  for(const text of [{description:title},{slotDescriptions:[title]}]){
   assert.equal(engine.choices([{...t,...text}])[0].entries[0].row.asset.title,title);
  }
 }
});
test('editable geometry fills every vacant role without inventory IDs or duplicate shapes',()=>{
 const page=spread();
 const t={personal:true,aspect:176/125,slots:[[.25,.5,63/176,90/125,0,'m','rect'],
  [.72,.27,.3,.08,0,'t','rect'],[.72,.5,.16,.22,0,'a','ellipse'],[.72,.75,.3,.08,0,'w','rect']],writing:[]};
 const engine=buildPairing({page,assets:[assets[0]]});
 const plan=engine.choices([t])[0];
 assert.equal(plan.missing,0);
 const result=engine.realize(plan);
 assert.deepEqual(result.newIDs,[assets[0].id]);
 assert.equal(result.shapeCount,3);
 assert.ok(result.page.layers.filter(n=>n.type==='shape').every(n=>!n.assetID));
 validateUserSceneEdit(page,result.page,assets);
 const repeat=buildPairing({page:result.page,assets:[assets[0]]});
 assert.equal(repeat.realize(repeat.choices([t])[0]).page.layers.length,4);
 assert.equal(buildPairing({page,assets:[]}).choices([t])[0].shapes.length,4);
});
test('shape replacement rechecks selection, retains position and drops the physical material reference',async()=>{
 const {replaceMaterialWithShape}=await import('../src/scene-material-edit.js');
 const page=spread(),before=spread(),asset={...assets[2],role:'background'};
 const node=creationMaterial(asset,page,350,580,8);
 node.rotation=12;page.layers.push(node);before.layers.push(structuredClone(node));
 assert.throws(()=>replaceMaterialWithShape(page,node.id,'unrelated',[asset]));
 const shape=replaceMaterialWithShape(page,node.id,asset.id,[asset]);
 assert.equal(shape.type,'shape');
 for(const key of ['width','height','x','y','id','rotation','zIndex'])assert.equal(shape[key],before.layers[0][key]);
 assert.equal(page.items.length,0);
 assert.equal(shape.sourceBlobId,undefined);
 validateUserSceneEdit(before,page,[asset]);
});

test('a lettering slot avoids printed codes and incidental letters on an object',()=>{
 const page=spread(),t={personal:true,aspect:176/125,slots:[[.5,.5,38/176,13/125,0,'w','rect']],writing:[]};
 const label={...assets[1],role:'information',physicalWidthMM:38,physicalHeightMM:13,contentCategories:['written']};
 const codes=[{...label,id:'code',title:'条形码标签',tags:['字母']},
  {...label,id:'tape',title:'蓝色磁带',contentCategories:['objects','written'],tags:['字母A']}];
 assert.equal(buildPairing({page,assets:codes}).choices([t])[0].entries.length,0);
 const text={...label,id:'title',title:'手写短句'};
 const plan=buildPairing({page,assets:[...codes,text]}).choices([t])[0];
 assert.equal(plan.entries[0].row.asset.id,'title');
});

test('all 22 layouts can be used as editable paper drafts with an empty library',()=>{
 for(const [mode,ratio] of [['spread','tn-passport'],['spread','a5'],['single','weeks']]){
  const page=draft({mode,ratio}),engine=buildPairing({page,assets:[]});
  for(const plan of engine.choices()){
   const output=engine.realize(plan);
   assert.deepEqual(output.newIDs,[]);
   assert.equal(output.shapeCount,plan.template.slots.length);
   assert.equal(new Set(plan.shapes.map(s=>s.slot.i)).size,output.shapeCount);
   for(const {b,slot} of plan.shapes){
    assert.ok(slot.profile);
    assert.ok(b.x>=b.rx-1e-6&&b.x+b.rx<=page.canvas.width+1e-6&&b.y>=b.ry-1e-6&&b.y+b.ry<=page.canvas.height+1e-6,plan.template.title);
   }
   validateUserSceneEdit(page,output.page,[]);
  }
 }
});

test('right-page photo and ticket restrict kind first, then projected size and proportions',()=>{
 const page=spread(),t=passportLayouts[1],{slots}=projectArrangement(t,page);
 const make=(i,kind,x=1,y=1)=>({...assets[0],kind,id:kind+i,physicalWidthMM:slots[i].w/8*x,physicalHeightMM:slots[i].h/8*y});
 const choose=(...pool)=>buildPairing({page,assets:pool}).choices([t])[0];
 for(const wrong of [make(0,'card'),make(0,'photo',.7,.7),make(0,'photo',1.3,1.3),make(0,'photo',.75,1.2)]){
  const p=choose(wrong,make(2,'photo'));
  assert.ok(p.shapes.some(s=>s.slot.i===0));
  assert.ok(p.shapes.some(s=>s.slot.i===2));
 }
 const plan=choose(make(0,'photo',.91,.9),make(2,'ticket'));
 assert.equal(plan.entries.find(p=>p.slot.i===0).row.asset.kind,'photo');
 assert.equal(plan.entries.find(p=>p.slot.i===2).row.asset.kind,'ticket');
});

test('saved material kinds are binding and a locked piece is never covered by a fallback',()=>{
 const page=spread(),photo=assets[0],n=creationMaterial(photo,page,704,500,1);
 page.layers.push(n);
 const t=saveArrangement(page,[photo],'单张照片');
 const wrong={...photo,id:'card',kind:'card'};
 const p=buildPairing({page:spread(),assets:[wrong]}).choices([t])[0];
 assert.equal(p.added,0);
 assert.equal(p.shapes.length,1);
 const blocked=buildPairing({page,assets:[photo],mode:'fill'}).choices([{...t,slots:t.slots.map(s=>[...s.slice(0,7),'card'])}])[0];
 assert.equal(blocked.shapes.length,0);
 assert.equal(blocked.missing,1);
});
