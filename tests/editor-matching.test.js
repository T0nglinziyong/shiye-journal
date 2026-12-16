import assert from 'node:assert/strict';
import test from 'node:test';
import {editorMatchingContext,scoreEditorMaterials,canReplaceWholeMaterial} from '../src/editor-matching.js';
import {matchingVectorsForState,setMatchingVectors} from '../src/matching-view.js';
import {rankRecommendationCandidates} from '../src/matching-materials.js';

const item=(id,extra={})=>({type:'material',id,assetID:id,width:30,height:40,x:10,y:100,...extra});
const page=()=>({id:'test',sceneVersion:2,pageMode:'spread',physicalPageHeightMM:200,canvas:{width:1200,height:800},
  layers:[item('a'),item('a2',{assetID:'a'}),item('b',{x:850}),item('standby',{isParked:true}),
    {id:'g',type:'group',hidden:true,children:[item('hidden')]},item('invisible',{isHidden:true})]});
const asset=(id,tag,extra={})=>({id,title:id,kind:'sticker',reviewStatus:'ready',themeTags:[tag],physicalWidthMM:30,physicalHeightMM:35,...extra});
const assets=[asset('a','coffee'),asset('b','flower'),asset('c','coffee'),asset('d','flower'),
  ...['standby','hidden','invisible'].map(id=>asset(id,'cake')),asset('private','coffee',{isProjectInternal:true}),
  asset('unmeasured','coffee',{physicalWidthMM:0}),asset('used','tea',{usageStatus:'used'})];

test('linked leaves share visible materials and reserve all existing fragments without mutating Scene',()=>{
  const d=page(),before=JSON.stringify(d),context=editorMatchingContext(d);
  assert.deepEqual([...context.visible],['a','b']);
  assert.deepEqual(context.pageSize,{width:300,height:200});
  assert.deepEqual([...editorMatchingContext(d,'left').visible],['a']);
  assert.deepEqual([...editorMatchingContext(d,'right').visible],['b']);
  assert.deepEqual(editorMatchingContext(d,'left').pageSize,{width:150,height:200});
  assert.deepEqual(scoreEditorMaterials({context,assets,scope:'page'}).map(row=>row.asset.id),['c','d']);
  assert.equal(JSON.stringify(d),before);
});
test('focus uses only the requested material, replacement uses the surviving composition',()=>{
  const context=editorMatchingContext(page());
  const top=(scope,focusID)=>rankRecommendationCandidates(scoreEditorMaterials({assets,context,scope,focusID}),'主题呼应')[0]?.asset.id;
  assert.equal(top('focus','a'),'c');assert.equal(top('focus','b'),'d');
  assert.equal(top('replace','a'),'d');assert.equal(top('replace','b'),'c');
  assert.equal(top('replace','hidden'),undefined);
  assert.equal(top('focus','missing'),undefined);
  const d=page();d.layers=[];
  assert.ok(scoreEditorMaterials({assets,context:editorMatchingContext(d),scope:'page'}).length);
});
test('only whole editable materials can use quick replacement',()=>{
  const can=(extra,parents=[],a=assets[0])=>canReplaceWholeMaterial({kind:'material',value:item('a',extra),parents},a);
  assert.equal(can({}),true);
  for(const key of ['locked','cropRect','splitParentId','materialMask','vectorMask','imprintPlacement','tapeStrip'])
    assert.equal(can({[key]:true}),false,key);
  assert.equal(can({},[{locked:true}]),false);
  assert.equal(can({},[],asset('a','tea',{kind:'seal'})),false);
});
test('the shared vector index stays scoped to the current account',()=>{
  const state={accountId:'a'},rows=[{assetId:'one',revision:1}];
  setMatchingVectors(state,'a',rows);
  assert.equal(matchingVectorsForState(state),rows);
  state.accountId='b';assert.deepEqual(matchingVectorsForState(state),[]);
});
