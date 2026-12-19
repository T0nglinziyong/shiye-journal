import test from 'node:test';
import assert from 'node:assert/strict';
import {project,primitive,textBlock} from '../src/domain.js';
import {validateScenePhysical} from '../src/creative.js';
import {buildMaterialLedger} from '../src/material-ledger.js';
import {copyEditableScene} from '../src/scene-structure-edit.js';
import {USER_SCENE_POLICY} from '../src/scene-edit-policy.js';
import {restoreCutText,restoreCutMaterial,planSceneCut,rejoinMaterialPieces,restoreSceneMasks} from '../src/scene-cut-ops.js';

const asset={id:'cut-source',kind:'paper',title:'裁切源',physicalWidthMM:100,
  physicalHeightMM:80,supply:{kind:'single',quantity:1}};
const width=100*1000/297,height=80*1000/297;
const source={id:'piece',type:'material',assetID:'cut-source',x:200,y:200,width,height,
  rotation:0,zIndex:3,materialUnitIndex:0,isParked:false,materialMask:null,cropRect:null,
  generationBaseline:{x:200,y:200,width,height,rotation:0,zIndex:3,
    cropRect:null,materialMask:null,materialSteps:[]}};
function scene(){const d=project('剪切').drafts[0];d.layers.push(structuredClone(source));return d;}
let seq=0;const uid=()=>`cut-${++seq}`;
const split={operation:'split',scope:'object',selectedID:'piece',pathType:'line',
  points:[[-10,200],[410,200]]};

test('free line cut conserves one physical source and keeps offcuts recoverable',()=>{
  const original=scene(),before=structuredClone(original);
  const preview=planSceneCut(original,split,[asset],{uid});
  assert.equal(preview.pieces.length,2);
  assert.deepEqual(original,before,'Preview cannot mutate the saved Scene');
  const committed=planSceneCut(original,{...split,keepKeys:[preview.pieces[0].key]},[asset],{uid});
  assert.equal(committed.draft.items.filter(i=>i.isParked).length,1);
  assert.equal(committed.draft.items.filter(i=>!i.isParked).length,1);
  assert.equal(validateScenePhysical(committed.draft,[asset]),true);
  assert.ok(Math.abs(buildMaterialLedger(committed.draft,[asset]).units[0].usedAreaMM2-8000)<1e-5);
  const joined=rejoinMaterialPieces(committed.draft,committed.draft.items.map(i=>i.id),[asset],{uid});
  assert.equal(joined.draft.items.length,1);
  assert.equal(validateScenePhysical(joined.draft,[asset]),true);
});

test('joining two moved same-source pieces uses the larger piece as transform anchor',()=>{
  const cut=planSceneCut(scene(),{...split,preset:'edge',inset:.2},[asset],{uid});
  const group=cut.draft.layers[0],parts=group.children;
  const larger=parts.reduce((best,part)=>part.width>best.width?part:best,parts[0]);
  const smaller=parts.find(part=>part!==larger);
  larger.x+=23;larger.y+=17;larger.rotation=18;
  smaller.x-=50;smaller.y-=25;
  const joined=rejoinMaterialPieces(cut.draft,[smaller.id,larger.id],[asset],{uid});
  assert.equal(joined.draft.items.length,1);
  assert.equal(joined.draft.items[0].rotation,18);
  assert.equal(validateScenePhysical(joined.draft,[asset]),true);
});

test('joining selected same-source pieces works across different layer groups',()=>{
  const cut=planSceneCut(scene(),{...split,preset:'edge',inset:.2},[asset],{uid});
  const originalGroup=cut.draft.layers[0],moved=originalGroup.children.pop();
  cut.draft.layers.push({id:'another-group',type:'group',name:'另一组',opacity:1,
    children:[moved]});
  const kept=originalGroup.children[0];
  const joined=rejoinMaterialPieces(cut.draft,[moved.id,kept.id],[asset],{uid});
  assert.equal(joined.draft.items.length,1);
  assert.equal(validateScenePhysical(joined.draft,[asset]),true);
});

test('AI keyed material becomes a grouped set of independent valid fragments',()=>{
  const draft=scene();draft.layers[0].creativePieceID='butterfly';
  draft.layers[0].agentKey='butterfly';
  const plan=planSceneCut(draft,split,[asset],{uid});
  assert.equal(plan.draft.layers[0].type,'group');
  assert.equal(plan.draft.layers[0].children.length,2);
  assert.ok(plan.draft.items.every(item=>!item.creativePieceID&&!item.agentKey));
  assert.equal(validateScenePhysical(plan.draft,[asset]),true);
});

test('mask changes visibility without allocating another material source',()=>{
  const draft=scene(),result=planSceneCut(draft,{operation:'mask',scope:'object',
    selectedID:'piece',preset:'window',inset:.2,hideRegion:true},[asset],{uid});
  assert.equal(result.draft.items.length,1);
  assert.equal(result.draft.items[0].vectorMask.holes.length,1);
  assert.equal(validateScenePhysical(result.draft,[asset]),true);
  assert.ok(Math.abs(buildMaterialLedger(result.draft,[asset]).units[0].usedAreaMM2-8000)<1e-5);
});

test('a drawn line previews the same fragments for mask and crop, then masks one source',()=>{
  const draft=scene(),before=structuredClone(draft);
  const cropped=planSceneCut(draft,split,[asset],{uid});
  const spec={...split,operation:'mask',hideRegion:true};
  const preview=planSceneCut(draft,{...spec,previewOnly:true},[asset],{uid});
  assert.equal(preview.pieces.length,cropped.pieces.length);
  assert.equal(preview.defaultKeepKeys.length,1);
  assert.deepEqual(preview.draft,before);
  const result=planSceneCut(draft,{...spec,keepKeys:preview.defaultKeepKeys},[asset],{uid});
  assert.equal(result.draft.items.length,1);
  assert.ok(result.draft.items[0].vectorMask);
  assert.equal(validateScenePhysical(result.draft,[asset]),true);
});

test('mask steps can be continued, undone, and fully restored',()=>{
  const first=planSceneCut(scene(),{operation:'mask',scope:'object',
    selectedID:'piece',preset:'window',inset:.2,hideRegion:true},[asset],{uid});
  const second=planSceneCut(first.draft,{operation:'mask',scope:'object',
    selectedID:'piece',preset:'edge',inset:.1,hideRegion:true},[asset],{uid});
  assert.equal(second.draft.items[0].vectorMaskHistory.length,2);
  const back=restoreSceneMasks(second.draft,'piece',{last:true});
  assert.deepEqual(back.items[0].vectorMask,first.draft.items[0].vectorMask);
  const original=restoreSceneMasks(back,'piece');
  assert.equal(original.items[0].vectorMask,undefined);
  assert.equal(validateScenePhysical(original,[asset]),true);
  const splitAgain=planSceneCut(original,split,[asset],{uid});
  assert.equal(validateScenePhysical(splitAgain.draft,[asset]),true);
});

test('curved and inset presets keep complementary physical pieces valid',()=>{
  for(const preset of ['window','ellipse','edge','ring']){
    const result=planSceneCut(scene(),{operation:'split',scope:'object',selectedID:'piece',
      preset,inset:.18},[asset],{uid});
    assert.equal(result.draft.items.length,2,preset);
    assert.equal(validateScenePhysical(result.draft,[asset]),true,preset);
  }
});

test('all-layer cut skips locked and hidden nodes and invalid cut stays atomic',()=>{
  const draft=scene();draft.layers.push({...structuredClone(source),id:'locked',assetID:'other',locked:true});
  draft.layers.push({...structuredClone(source),id:'hidden',assetID:'other',hidden:true});
  const original=structuredClone(draft);
  const result=planSceneCut(draft,{...split,scope:'all'},[asset],{uid});
  assert.equal(result.affected.length,1);
  assert.deepEqual(draft,original);
  assert.throws(()=>planSceneCut(draft,{...split,points:[[180,180],[190,190]]},[asset],{uid}));
  assert.deepEqual(draft,original);
});

test('one continuous line can split a material into three physical pieces',()=>{
  const result=planSceneCut(scene(),{...split,points:[[-10,130],[410,130],[410,250],[-10,250]]},[asset],{uid});
  assert.equal(result.pieces.length,3);
  assert.equal(validateScenePhysical(result.draft,[asset]),true);
  assert.ok(Math.abs(buildMaterialLedger(result.draft,[asset]).units[0].usedAreaMM2-8000)<1e-5);
});

test('explicit all-layer targets leave other intersected layers unchanged',()=>{
  const draft=scene();draft.layers.push({...structuredClone(source),id:'other',x:200,y:200,
    assetID:'other-source',zIndex:4});
  const result=planSceneCut(draft,{...split,scope:'all',targetIDs:['piece']},[asset],{uid});
  assert.deepEqual(result.affected,['piece']);
  assert.ok(result.draft.layers.some(node=>node.id==='other'));
  assert.throws(()=>planSceneCut(draft,{...split,scope:'all',targetIDs:[]},[asset],{uid}));
});

test('an underlying material can be split although another material covers it',()=>{
  const draft=scene(),cover={...structuredClone(source),id:'cover',assetID:'cover-source',zIndex:10};
  draft.layers.push(cover);
  const result=planSceneCut(draft,split,[asset,{...asset,id:'cover-source'}],{uid});
  assert.deepEqual(result.affected,['piece']);
  assert.ok(result.draft.layers.some(node=>node.id==='cover'));
  assert.equal(result.pieces.length,2);
  assert.equal(validateScenePhysical(result.draft,[asset,{...asset,id:'cover-source'}]),true);
});

test('preset width changes the actual cut geometry',()=>{
  const narrow=planSceneCut(scene(),{...split,preset:'window',inset:.1},[asset],{uid});
  const wide=planSceneCut(scene(),{...split,preset:'window',inset:.3},[asset],{uid});
  assert.notDeepEqual(narrow.pieces.map(piece=>Math.round(piece.area)),
    wide.pieces.map(piece=>Math.round(piece.area)));
});

test('shape and text split into independent visible regions; ink cuts at intersections',()=>{
  const draft=project('图形').drafts[0],shape={...primitive('rectangle',draft),id:'shape',type:'shape',
    x:200,y:200,width:160,height:100},text={...textBlock('剪切',draft),id:'text',type:'text',
    x:450,y:200,width:140,height:80},ink={id:'ink',type:'ink',
    points:[{x:100,y:200,p:.5},{x:600,y:200,p:.5}],width:3,color:'#285d46',zIndex:1000};
  draft.layers.push(shape,text,ink);
  const result=planSceneCut(draft,{operation:'split',scope:'all',pathType:'line',
    points:[[350,50],[350,350]]},[],{uid});
  assert.equal(result.affected.length,1,'Only painted layers crossed by the path split');
  assert.equal(result.draft.strokes.length,2);
  assert.equal(validateScenePhysical(result.draft,[]),true);
  const vector=planSceneCut(draft,{operation:'split',scope:'object',selectedID:'shape',
    preset:'ellipse',inset:.2},[],{uid});
  assert.equal(vector.draft.primitives.length,2);
  assert.ok(vector.draft.primitives.every(part=>part.vectorMask));
  assert.equal(validateScenePhysical(vector.draft,[]),true);
  const textMask=planSceneCut(draft,{operation:'mask',scope:'object',selectedID:'text',
    preset:'window',inset:.2,hideRegion:true},[],{uid});
  assert.equal(textMask.draft.textBlocks.length,1);
  assert.ok(textMask.draft.textBlocks[0].vectorMask?.holes?.length);
  assert.equal(validateScenePhysical(textMask.draft,[]),true);
});

test('dense hand loop, mask keeps frame, repeated mask and recovery',()=>{
  const points=Array.from({length:1200},(_,i)=>[200+85*Math.cos(i*Math.PI/600),200+75*Math.sin(i*Math.PI/600)]);
  const spec={...split,operation:'mask',pathType:'loop',points};
  const preview=planSceneCut(scene(),{...spec,previewOnly:true},[asset]);
  assert.equal(preview.pieces.length,2);
  const inner=preview.pieces.find(p=>p.area<.5);
  const first=planSceneCut(scene(),{...spec,keepKeys:[inner.key]},[asset]).draft;
  assert.equal(first.items[0].width,width);
  const again=planSceneCut(first,{...split,operation:'mask'},[asset]).draft;
  assert.equal(again.items[0].height,height);
  assert.equal(restoreSceneMasks(again,'piece').items[0].vectorMask,undefined);
  assert.throws(()=>planSceneCut(scene(),{...spec,points:[[0,0],[400,0],[400,400],[0,400]]},[asset]),/整个对象/);
});
test('independent cuts keep tight frames, group parked siblings on restore, and respect moved pieces',()=>{
  const spec={...split,independent:true};
  const cut=planSceneCut(scene(),spec,[asset],{uid});
  assert.equal(cut.draft.layers.length,2);
  const [a,b]=cut.draft.items;
  assert.ok(Math.abs(a.height-height/2)<.01);
  const again=planSceneCut(cut.draft,{...spec,selectedID:a.id,preset:'edge',inset:.3},[asset],{uid});
  assert.equal(again.draft.items.length,3);
  again.draft.items[1].isParked=true;
  const full=restoreCutMaterial(again.draft,again.selectionID).draft;
  assert.equal(full.items.length,1);
  assert.equal(validateScenePhysical(full,[asset]),true);
  b.x+=45;
  const one=restoreCutMaterial(cut.draft,a.id).draft;
  assert.equal(one.items.length,2);
  assert.equal(one.items.find(n=>n.id===b.id).x,b.x);
  const both=restoreCutMaterial(one,b.id).draft;
  assert.equal(both.items.filter(n=>n.manualVisualCopy).length,1);
  assert.ok(both.items.every(n=>!n.cropRect&&!n.materialMask));
  assert.equal(validateScenePhysical(both,[asset]),true);
});
test('fit-to-frame image uses displayed width and mirrored placement for a physical cut',()=>{
  const d=scene();d.items[0].isFlippedHorizontally=true;
  const result=planSceneCut(d,{...split,independent:true,preset:'edge',inset:.25,imageSizes:{piece:[400,800]}},[asset],{uid});
  const piece=result.draft.items.find(n=>n.width<height/4);
  assert.ok(Math.abs(piece.width-height/8)<.01&&piece.x>200);
  assert.equal(validateScenePhysical(result.draft,[asset]),true);
});

test('restoring a text copy leaves the source cut and parked text intact',()=>{
  const d=project('文字').drafts[0];
  const text={...textBlock('拾页',d),id:'title',type:'text',bold:true,x:200,y:200,width:160,height:80};
  d.layers.push(text);
  const cut=planSceneCut(d,{...split,selectedID:'title',independent:true,keepKeys:['title:0']},[],{uid});
  const [copy]=copyEditableScene(cut.draft,[cut.selectionID],uid,{policy:USER_SCENE_POLICY});
  const restored=restoreCutText(cut.draft,copy).draft;
  assert.equal(restored.layers.length,3);
  assert.equal(restored.layers.filter(n=>n.vectorMask).length,2);
  const full=restoreCutText(restored,cut.selectionID).draft;
  assert.equal(full.layers.length,2);
  assert.ok(full.layers.every(n=>!n.vectorMask&&n.content==='拾页'&&n.bold));
  assert.equal(validateScenePhysical(full,[]),true);
});

test('a diagonal offcut and a large window share a source without seam failures',()=>{
  for(const j of [56,400]){
    const a={...asset,physicalWidthMM:32.115+j*.124,physicalHeightMM:42.8+j*.153};
    let draft=scene(),id='piece';
    const n=draft.items[0];
    n.width=a.physicalWidthMM*1000/297;n.height=a.physicalHeightMM*1000/297;
    for(const action of [{points:[[200-n.width*.8,200-n.height*.02],[200-n.width*.02,200-n.height*.8]]},
      {preset:'window',inset:.025+(j%50)*.006}]){
      const spec={...split,independent:true,selectedID:id,...action};
      const preview=planSceneCut(draft,{...spec,previewOnly:true},[a],{uid});
      const keepKeys=[preview.pieces.sort((a,b)=>b.area-a.area)[0].key];
      const result=planSceneCut(draft,{...spec,keepKeys},[a],{uid});
      draft=result.draft;id=result.selectionID;
      assert.equal(validateScenePhysical(draft,[a]),true);
    }
    assert.equal(draft.items.length,3);
  }
});

test('line angle and two position controls split a non-square material at the expected location',()=>{
  for(const lineAngle of [0,27,45,90,135,180]){
    for(const [lineX,lineY] of [[.5,.5],[.25,.7],[.75,.3]]){
      const plan=planSceneCut(scene(),{...split,preset:'line',lineAngle,lineX,lineY},[asset],{uid});
      assert.equal(plan.pieces.length,2);
      const area=Math.min(...plan.pieces.map(p=>p.area));
      if(lineX===.5)assert.ok(Math.abs(area-4000)<1e-5);
      else if(lineAngle===90)assert.ok(Math.abs(area-2000)<1e-5);
      else if(lineAngle%180===0)assert.ok(Math.abs(area-2400)<1e-5);
      else if(lineAngle===45)assert.ok(Math.abs(area-49*49/2)<1e-5);
      assert.equal(validateScenePhysical(plan.draft,[asset]),true);
    }
  }
});
