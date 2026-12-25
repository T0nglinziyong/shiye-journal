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

const person=(id,extra={})=>asset(id,'portrait',{role:'focal',contentCategories:['people'],
  contentTags:['女孩'],physicalWidthMM:30,physicalHeightMM:40,...extra});
function replacements(layers,candidates,vectors=[],targetID='brown'){
  const draft={...page(),pageMode:'single',canvas:{width:200,height:200},layers};
  const context=editorMatchingContext(draft);
  return scoreEditorMaterials({context,assets:[person('brown'),...(context.visible.has('leaf')?[asset('leaf','garden',{role:'background'})]:[]),...candidates],
    vectors,scope:'replace',focusID:'brown',targetID});
}
test('replacement retains similar people alongside cross-category options in every direction',()=>{
  const original=item('brown',{x:100});
  const plant=person('plant',{contentCategories:['plants'],contentTags:['花'],themeTags:['garden'],role:'support'});
  const rows=replacements([item('leaf'),original],[plant,person('girl'),person('girl2',{title:'girl'})]);
  for(const direction of ['全部','主题呼应','结构补足']){
    const ranked=rankRecommendationCandidates(rows,direction);
    assert.deepEqual(ranked.map(r=>r.asset.id),['girl','girl2','plant']);
  }
  assert.ok(rows.every(r=>Number.isFinite(r.score)));
  const [same,differentRole,wide]=replacements([original],[person('same'),person('accent',{role:'accent'}),
    person('wide',{physicalWidthMM:60,physicalHeightMM:20})]);
  assert.ok(same.score>differentRole.score&&same.score>wide.score);
  assert.equal(same.replacement.fit,1);
  assert.ok(Math.abs(same.score-20)<1e-10);
});
test('new coverage respects actual selected instance, rotation, stacking and preexisting overlap',()=>{
  const target=item('brown',{x:100,rotation:90,zIndex:2});
  const detail=item('leaf',{x:100,y:122,width:8,height:8,zIndex:1});
  const wider=person('wide',{physicalWidthMM:54});
  const fit=(layers,id)=>replacements(layers,[wider],[],id)[0].replacement.fit;
  const safe=fit([target]);
  assert.ok(fit([target,detail])<safe);
  assert.equal(fit([target,{...detail,zIndex:3}]),safe);
  assert.equal(fit([target,{...detail,y:100}]),safe);
  assert.equal(fit([target,{...detail,isParked:true}]),safe);
  const copy={...target,id:'copy',x:30};
  assert.equal(fit([target,detail,copy],'copy'),safe);
});
test('transparent contour can preserve a detail even at identical physical size',()=>{
  const vector=(assetId,alphaOccupancy)=>({assetId,modelKey:'siglip2-base-patch16-384-768-v1',
    embedding:Array(768).fill(.01),profile:{visual:{alphaOccupancy},groups:{
      role:[1,...Array(9).fill(0)],content:[1,...Array(12).fill(0)]}}});
  const left=Array.from({length:64},(_,i)=>i%8<4?1:0);
  const rows=replacements([item('leaf',{x:110,width:6,height:6}),item('brown',{x:100})],
    [person('solid'),person('cutout')],[vector('brown',left),vector('solid',Array(64).fill(1)),vector('cutout',left)]);
  assert.equal(rows[0].replacement.fit,0);
  assert.equal(rows[1].replacement.fit,1);
  assert.equal(rankRecommendationCandidates(rows)[0].asset.id,'cutout');
});

test('extreme area mismatch has an extra penalty in every replacement direction',()=>{
 const [same,half]=replacements([item('brown',{x:100})],[person('same'),person('half',{physicalWidthMM:15,physicalHeightMM:20})]);
 const factor=.5*.25/.64;
 assert.equal(half.score,same.score*factor);
 for(const [key,value] of Object.entries(same.directionScores))assert.equal(half.directionScores[key],value*factor);
 assert.equal(same.style,undefined);
});
test('an editable block competes for backing paper without beating an equally suitable real paper',()=>{
 const draft={...page(),pageMode:'single',canvas:{width:200,height:200},layers:[item('paper',{x:100})]};
 const paper=(id,w=30,h=40)=>asset(id,'garden',{kind:'paper',role:'background',physicalWidthMM:w,physicalHeightMM:h});
 const rows=scoreEditorMaterials({context:editorMatchingContext(draft),assets:[paper('paper'),paper('good'),paper('tiny',6,8)],
   scope:'replace',focusID:'paper',targetID:'paper'});
 const ranked=rankRecommendationCandidates(rows);
 assert.equal(ranked[0].asset.id,'good');
 assert.equal(ranked[1].style.kind,'rectangle');
 assert.equal(ranked[2].asset.id,'tiny');
});

test('the principal subject beats an incidental match with the same categories and size',()=>{
 const rows=replacements([item('brown',{x:100})],[
  person('incidental',{contentCategories:['objects','people']}),
  person('portrait',{contentCategories:['people','objects']})]);
 assert.ok(rows[1].replacement.similar>rows[0].replacement.similar);
 assert.equal(rankRecommendationCandidates(rows)[0].asset.id,'portrait');
});
