import test from 'node:test';
import assert from 'node:assert/strict';
import {recommendForDirection,scoreRecommendationCandidates,buildMaterialScope,recommendationDirections,recommendationWeights,normalizeRecommendationDirection} from '../src/matching-materials.js';
import {scoreEditorMaterials} from '../src/editor-matching.js';
import {rankRecommendationCandidates} from '../src/matching-materials.js';
import {matchingRecommendations,matchingViewModel,setMatchingVectors} from '../src/matching-view.js';
import {matchingAttributes,matchingVectorModel,matchedOptions,projectedAttributes} from '../src/matching-vector-ranker.js';
const make=(id,kind,title,tags=[])=>({id,kind,title,tags,reviewStatus:'ready',physicalWidthMM:30,physicalHeightMM:40,supply:{quantity:1}});
const assets=[make('paper','paper','浅绿方格纸',['清单']),make('photo','photo','旅途照片',['旅行']),make('ticket','paper','车票',['旅途']),make('flower','sticker','花朵贴纸',['植物']),make('hidden','photo','私人照片')];
test('direction order, descending weights and pre-encoded attribute descriptions stay aligned',()=>{
 assert.deepEqual(recommendationDirections,['全部','配色协调','主题呼应','结构补足','风格氛围','材质层次','尺寸节奏','换一个']);
 assert.deepEqual(Object.values(recommendationWeights),[.24,.22,.18,.16,.10,.10]);
 assert.ok(Math.abs(Object.values(recommendationWeights).reduce((sum,weight)=>sum+weight,0)-1)<1e-12);
 assert.equal(matchingAttributes.color.options.length,21);
 assert.equal(matchingAttributes.theme.options.length,30);
 for(const attribute of Object.values(matchingAttributes))for(const option of attribute.options)
  assert.ok(option.description&&option.vector.length===attribute.basis.length);
 assert.deepEqual(matchedOptions('theme','咖啡馆里的音乐会').map(option=>option.id).filter(id=>['cafe','music'].includes(id)),['cafe','music']);
});
test('theme intent and fine-grained color tags distinguish recommendations without inference',()=>{
 const start={...make('start','sticker','起点'),colorTags:['藏蓝']};
 const music={...make('music','sticker','唱片贴纸'),themeTags:['音乐'],colorTags:['深蓝']};
 const travel={...make('travel','sticker','地图贴纸'),themeTags:['旅行'],colorTags:['红色']};
 const input={assets:[start,music,travel],basket:['start'],intent:'音乐手帐'};
 assert.equal(recommendForDirection({...input,direction:'主题呼应'})[0].asset.id,'music');
 assert.equal(recommendForDirection({...input,direction:'配色协调'})[0].asset.id,'music');
});
test('recommendations begin with style and purpose before any basket selection',()=>{
 const travel=recommendForDirection({assets,styles:['旅行票据'],purposes:['旅途记录']});
 const list=recommendForDirection({assets,styles:['清单手帐'],purposes:['清单计划']});
 assert.ok(travel.findIndex(x=>x.asset.id==='ticket')<travel.findIndex(x=>x.asset.id==='flower'));
 assert.equal(list[0].asset.id,'paper');
 assert.notDeepEqual(travel.map(x=>x.asset.id),list.map(x=>x.asset.id));
});
test('four material states are disjoint and excluded records never enter model input',()=>{
 const scope=buildMaterialScope({basket:['photo','paper'],coreIDs:['photo'],recommendations:[{asset:assets[2]},{asset:assets[3]}],excluded:['flower'],autoIncludeRecommendations:true});
 assert.deepEqual(scope.required,['photo']);assert.deepEqual(scope.preferred,['paper']);assert.deepEqual(scope.available,['ticket']);assert.deepEqual(scope.excluded,['flower']);assert.deepEqual(scope.candidateAssetIDs,['photo','paper','ticket']);
 assert.deepEqual(buildMaterialScope({...scope,basket:['photo','paper'],coreIDs:['photo'],recommendations:[{asset:assets[2]}],autoIncludeRecommendations:false}).candidateAssetIDs,['photo','paper']);
});
test('historical basket IDs missing from the current library do not enter creation input',async()=>{
 const {matchingScopeForState}=await import('../src/matching-view.js');
 const state={assets:[assets[1]],basket:['removed','photo'],coreIDs:['removed','photo'],excludedAssetIDs:[],
  aiSettings:{autoIncludeRecommendations:false,requireAllCandidates:false},matchStyles:[],matchPurposes:[]};
 const scope=matchingScopeForState(state);
 assert.deepEqual(scope.candidateAssetIDs,['photo']);
 assert.deepEqual(scope.required,['photo']);
 assert.deepEqual(matchingViewModel(state).selected.map(asset=>asset.id),['photo']);
});
test('all candidates become required by default setting, while off keeps pinned required and others preferred',()=>{
 const options={basket:['photo','paper'],coreIDs:['photo'],recommendations:[{asset:assets[2]},{asset:assets[3]}],excluded:['flower'],autoIncludeRecommendations:true};
 const all=buildMaterialScope({...options,requireAllCandidates:true});
 assert.deepEqual(all.required,['photo','paper','ticket']);assert.deepEqual(all.preferred,[]);assert.deepEqual(all.available,[]);
 assert.deepEqual(all.candidateAssetIDs,['photo','paper','ticket']);
 const relaxed=buildMaterialScope({...options,requireAllCandidates:false});
 assert.deepEqual(relaxed.required,['photo']);assert.deepEqual(relaxed.preferred,['paper']);assert.deepEqual(relaxed.available,['ticket']);
});
test('matching model excludes rejected materials from recommendations and AI input',()=>{
 const state={assets,basket:[],coreIDs:[],excludedAssetIDs:['flower'],matchStyle:'旅行票据',matchStyles:['旅行票据'],matchPurpose:'旅途记录',matchPurposes:['旅途记录'],matchMode:'single',matchRatio:'a4',matchProcessing:'保留完整',matchIntent:'',recommendFilter:'全部',customPaperWidth:210,customPaperHeight:297,aiSettings:{autoIncludeRecommendations:true}};
 assert.ok(matchingRecommendations(state).length);
 const model=matchingViewModel(state);
 assert.ok(model.filtered.length);
 assert.ok(!model.filtered.some(item=>item.asset.id==='flower'));
 assert.ok(!model.scope.candidateAssetIDs.includes('flower'));
});
test('recommendations use all semantic tags and selected basket context',()=>{
 const selected=make('base','photo','旅行照片',['旅途']);selected.colorTags=['蓝色'];selected.materialTags=['光面'];
 const related=make('related','tape','浅蓝胶带');related.colorTags=['蓝色'];related.themeTags=['旅途'];related.materialTags=['光面'];
 const unrelated=make('unrelated','tape','纯红胶带');unrelated.colorTags=['红色'];
 const result=recommendForDirection({assets:[selected,related,unrelated],basket:['base'],purposes:['旅途记录']});
 assert.equal(result[0].asset.id,'related');assert.ok(result[0].reasons.includes('同色呼应'));
});

test('each recommendation direction has its own ranking and all uses the published weights',()=>{
 const base={...make('base','photo','原始照片'),role:'focal',physicalWidthMM:60,physicalHeightMM:80,colorTags:['蓝色'],themeTags:['旅行'],materialTags:['光面']};
 const common={reviewStatus:'ready',physicalWidthMM:60,physicalHeightMM:80};
 const candidates=[
  {...common,id:'structure',kind:'frame',title:'照片框',role:'structure',layoutFits:['frame.photo']},
  {...common,id:'color',kind:'photo',title:'蓝色照片',role:'focal',colorTags:['蓝色']},
  {...common,id:'theme',kind:'photo',title:'旅行记录',role:'focal',themeTags:['旅行']},
  {...common,id:'style',kind:'photo',title:'复古照片',role:'focal',styleTags:['复古'],materialTags:['毛面']},
  {...common,id:'size',kind:'photo',title:'小幅照片',role:'focal',physicalWidthMM:30,physicalHeightMM:40}
 ];
 const input={assets:[base,...candidates],basket:['base'],styles:['复古旧物'],intent:'旅行'};
 for(const [direction,id] of [['结构补足','structure'],['配色协调','color'],['主题呼应','theme'],['风格材质','style'],['尺寸节奏','size']]){
  const rows=recommendForDirection({...input,direction});
  assert.equal(rows[0].asset.id,id,`${direction} should lead with ${id}`);
  assert.ok(rows[0].reasons.length);
  const view=matchingViewModel({...input,coreIDs:[],excludedAssetIDs:[],matchStyles:['复古旧物'],matchPurposes:[],matchIntent:'旅行',matchRatio:'a4',aiSettings:{},recommendFilter:direction});
  assert.equal(view.filtered[0].asset.id,id,`${direction} must rerank the visible cards`);
 }
 const all=recommendForDirection(input);
 for(const row of all){const weighted=Object.entries(recommendationWeights).reduce((total,[key,weight])=>total+row.directionScores[key]*weight,0)*2;
  assert.ok(Math.abs(row.score-weighted)<1e-9);}
 assert.equal(normalizeRecommendationDirection('配色关系'),'配色协调');
 assert.equal(normalizeRecommendationDirection('尺寸层次'),'尺寸节奏');
 assert.equal(normalizeRecommendationDirection('不使用'),'换一个');
});

test('direction switches reuse precomputed scores until recommendation inputs change',()=>{
 const base={...make('base','photo','蓝色旅行照'),role:'focal',colorTags:['蓝色'],themeTags:['旅行']};
 const color={...make('color','sticker','蓝色贴纸'),colorTags:['蓝色']};
 const theme={...make('theme','card','旅行卡片'),themeTags:['旅行']};
 const state={assets:[base,color,theme],basket:['base'],excludedAssetIDs:[],coreIDs:[],matchStyles:[],matchPurposes:[],matchIntent:'',matchRatio:'a4',recommendFilter:'全部',aiSettings:{}};
 const all=matchingRecommendations(state),colorRanking=matchingRecommendations(state,'配色协调');
 state.recommendFilter='配色协调';
 assert.strictEqual(matchingRecommendations(state),all);
 assert.strictEqual(matchingRecommendations(state,'配色协调'),colorRanking);
 assert.strictEqual(matchingViewModel(state).filtered[0],colorRanking[0]);
 assert.strictEqual(all.find(row=>row.asset.id==='color').directionScores,colorRanking[0].directionScores);
 state.assets[1].colorTags=['红色'];
 assert.notStrictEqual(matchingRecommendations(state),all);
 const updated=matchingRecommendations(state);
 state.excludedAssetIDs=['theme'];
 assert.notStrictEqual(matchingRecommendations(state),updated);
 assert.equal(matchingViewModel({...state,recommendFilter:'换一个'}).filtered[0].asset.id,'theme');
 assert.ok(matchingRecommendations(state).every(row=>row.asset.id!=='theme'));
});
test('large libraries keep every candidate without template matching',()=>{
 const many=Array.from({length:300},(_,index)=>make('large-'+index,'paper','素材 '+index));
 const rows=scoreRecommendationCandidates({assets:many,pageSize:{width:210,height:297}});
 assert.equal(rows.length,300);
 assert.ok(rows.every(row=>row.templateFit===null));
 assert.ok(rows.every(row=>Number.isFinite(row.score)));
});

test('personal materials retain priority over equally relevant current built-ins',()=>{
 const builtin=make('builtin','paper','蓝色书写卡',['日常']);builtin.isBuiltinMaterial=true;
 const personal=make('personal','paper','蓝色书写卡',['日常']);
 const result=recommendForDirection({assets:[builtin,personal],purposes:['日常记录']});
 assert.equal(result[0].asset.id,'personal');
});

test('exclude 30 of 40 ranked assets before applying the 18-card view limit',()=>{
 const many=Array.from({length:40},(_,i)=>make('a'+i,'sticker','候选 '+String(i).padStart(2,'0')));
 const state={assets:many,basket:[],coreIDs:[],excludedAssetIDs:many.slice(0,30).map(a=>a.id),
   matchStyles:[],matchPurposes:[],recommendFilter:'全部',aiSettings:{autoIncludeRecommendations:true}};
 const view=matchingViewModel(state);
 assert.equal(view.filtered.length,10);assert.equal(view.recommendations.length,10);
});

test('older successfully AI-organized pending assets are still eligible for matching',()=>{
 const legacy={...make('legacy','paper','旧批次'),autoOrganized:true,reviewStatus:'pendingReview'};
 const unorganized={...make('unorganized','paper','刚导入'),reviewStatus:'pendingReview'};
 const rejected={...make('rejected','paper','被拒绝'),autoOrganized:true,reviewStatus:'rejected'};
 const ids=recommendForDirection({assets:[legacy,unorganized,rejected]}).map(row=>row.asset.id);
 assert.deepEqual(ids,['legacy']);
});

test('generic type and role do not count as content affinity; intent changes the shortlist',async()=>{
 const {creativePresetAssets}=await import('../src/creative-presets.js');
 const base={...make('base','sticker','素材1'),role:'accent',texture:'贴纸纸'};
 const generic={...make('plain','sticker','素材2'),role:'accent',texture:'贴纸纸'};
 const result=recommendForDirection({assets:[base,generic],basket:['base']});
 assert.ok(!result[0].reasons.includes('呼应已选素材'));
 const cats=recommendForDirection({assets:creativePresetAssets,intent:'想和猫待在一起'});
 const coffee=recommendForDirection({assets:creativePresetAssets,intent:'喝一杯咖啡'});
 assert.match(cats[0].asset.title,/猫/);assert.match(coffee[0].asset.title,/咖啡/);
 assert.notDeepEqual(cats.slice(0,6).map(r=>r.asset.id),coffee.slice(0,6).map(r=>r.asset.id));
});
test('automatic supplies are bounded, optional, persistent choices win, and UI/export scope agrees',async()=>{
 const {creativePresetAssets}=await import('../src/creative-presets.js');
 const {matchingScopeForState}=await import('../src/matching-view.js');
 const {normalizeMatchingDefaults}=await import('../src/cloud-matching-settings.js');
 const state={assets:[...assets,...creativePresetAssets],basket:['photo'],coreIDs:[],excludedAssetIDs:[creativePresetAssets[0].id],matchIntent:'咖啡',matchStyles:[],matchPurposes:[],aiSettings:{autoIncludeRecommendations:false,autoUsePresets:true,requireAllCandidates:true}};
 const scope=matchingScopeForState(state);
 assert.deepEqual(scope.required,['photo']);assert.equal(scope.available.length,6);
 assert.ok(!scope.candidateAssetIDs.includes(creativePresetAssets[0].id));
 const byKind=scope.available.map(id=>state.assets.find(a=>a.id===id).kind);
 for(const kind of new Set(byKind))assert.ok(byKind.filter(k=>k===kind).length<=2);
 assert.deepEqual(matchingViewModel(state).scope,scope);
 assert.equal(normalizeMatchingDefaults(state).matchAutoUsePresets,undefined);
 const off=matchingScopeForState({...state,aiSettings:{...state.aiSettings,autoUsePresets:false}});assert.deepEqual(off.candidateAssetIDs,['photo']);
 const recommended=matchingScopeForState({...state,aiSettings:{...state.aiSettings,autoUsePresets:false,autoIncludeRecommendations:true}});
 assert.ok(recommended.candidateAssetIDs.every(id=>!state.assets.find(asset=>asset.id===id)?.isCreativePreset));
 const pinned=matchingScopeForState({...state,basket:['photo',scope.available[0]]});assert.ok(pinned.required.includes(scope.available[0]));
});
test('automatic recommendations use the same finite 18 rows in view and export',async()=>{
 const {matchingScopeForState}=await import('../src/matching-view.js');
 const state={assets:Array.from({length:80},(_,i)=>make('a'+i,'sticker','素材'+i)),basket:[],coreIDs:[],excludedAssetIDs:[],aiSettings:{autoIncludeRecommendations:true,requireAllCandidates:false},matchStyles:[],matchPurposes:[]};
 const scope=matchingScopeForState(state);assert.equal(scope.candidateAssetIDs.length,18);assert.deepEqual(scope,matchingViewModel(state).scope);
});
test('recommendation front avoids redundant roles and warns when an intact item does not fit',()=>{
 const selected={...make('s','photo','蓝色山景',['山景']),semanticColorNames:['浅蓝']};
 const papers=Array.from({length:8},(_,i)=>({...make('p'+i,'paper','蓝色山景纸',['山景']),role:'background',semanticColorNames:['天空蓝']}));
 const tape={...make('t','tape','蓝色连接带',['山景']),role:'connector',semanticColorNames:['蓝色']};
 const oversized={...make('big','photo','大照片'),physicalWidthMM:300,physicalHeightMM:100};
 const rows=recommendForDirection({assets:[selected,...papers,tape,oversized],basket:['s'],pageSize:{width:105,height:148}});
 assert.ok(rows.slice(0,4).some(row=>row.asset.id==='t'));
 assert.ok(rows.find(row=>row.asset.id==='big').reasons.includes('整件偏大，需裁取'));
});
test('offline SigLIP attribute basis differentiates colors without model inference',()=>{
 const axis=matchingAttributes.color.basis[0];
 const row=(assetId,sign)=>({assetId,modelKey:matchingVectorModel,embedding:Float32Array.from(axis,value=>value*sign)});
 const items=[make('anchor','sticker','起点'),make('near','sticker','候选一'),make('far','sticker','候选二')];
 const rows=scoreRecommendationCandidates({assets:items,basket:['anchor'],vectors:[row('anchor',1),row('near',1),row('far',-1)]});
 assert.ok(rows.find(item=>item.asset.id==='near').directionScores['配色协调']>
   rows.find(item=>item.asset.id==='far').directionScores['配色协调']);
 assert.equal(projectedAttributes(row('x',1).embedding).color.length,matchingAttributes.color.basis.length);
});
test('starred anchors carry more influence than ordinary selected assets',()=>{
 const axis=matchingAttributes.color.basis[0],row=(assetId,sign)=>({assetId,modelKey:matchingVectorModel,embedding:Float32Array.from(axis,value=>value*sign)});
 const items=['a','b','candidate'].map(id=>make(id,'sticker',id));
 const vectors=[row('a',1),row('b',-1),row('candidate',1)];
 const positive=scoreRecommendationCandidates({assets:items,basket:['a','b'],coreIDs:['a'],vectors})[0];
 const negative=scoreRecommendationCandidates({assets:items,basket:['a','b'],coreIDs:['b'],vectors})[0];
 assert.ok(positive.directionScores['配色协调']>negative.directionScores['配色协调']);
});
test('the matching shelf reranks even when accepting the first item, just like the editor',()=>{
 const state={accountId:'owner',assets:['a','b','c','d'].map((id,i)=>({
  ...make(id,'sticker','素材'+id),themeTags:[i%2?'coffee':'flower']})),
  basket:[],coreIDs:[],excludedAssetIDs:[],matchStyles:[],matchPurposes:[],matchIntent:'',matchRatio:'a4',matchMode:'single',aiSettings:{}};
 const ids=rows=>rows.map(row=>row.asset.id);
 const initial=ids(matchingViewModel(state).filtered);
 state.basket.push(initial[0]);
 const fresh=matchingViewModel(state).filtered;
 assert.notDeepEqual(ids(fresh),initial.slice(1));
 const vectors=state.assets.map(({id},i)=>({assetId:id,revision:1,modelKey:matchingVectorModel,
  embedding:Float32Array.from(matchingAttributes.color.basis[0],v=>i%2?-v:v)}));
 setMatchingVectors(state,state.accountId,vectors);
 const context={reserved:new Set(state.basket),visible:new Set(state.basket),pageSize:{width:210,height:297}};
 const scored=scoreEditorMaterials({context,assets:state.assets,vectors,scope:'page'});
 for(const filter of ['全部',...Object.keys(recommendationWeights)]){
  state.recommendFilter=filter;
  const visible=matchingViewModel(state).filtered;
  assert.ok(visible.length&&visible.every(row=>row.vector));
  assert.deepEqual(visible,rankRecommendationCandidates(scored,filter));
 }
});
test('near-identical materials do not monopolize the first recommendation slots',()=>{
 const rows=recommendForDirection({assets:[make('a','sticker','同款花朵'),make('b','sticker','同款花朵'),make('c','sticker','不同的星星')]});
 assert.deepEqual(rows.slice(0,2).map(row=>row.asset.id),['a','c']);
});

import {evaluateLibrary} from '../src/matching-experiment.js';
import {canRunMatchingExperiment,devOrigin,experimentSnapshot} from '../src/matching-experiment-access.js';
import {controlRows} from '../src/matching-control.js';
import {creativePresetAssets} from '../src/creative-presets.js';

test('local experiment is limited to the dev origin and the active signed-in owner',()=>{
 const session={user:{id:'owner'},account:{user_id:'owner',username:'lzy'}};
 assert.ok(canRunMatchingExperiment(devOrigin,'owner',session));
 assert.ok(!canRunMatchingExperiment('https://shiyejournal.vip','owner',session));
 assert.ok(!canRunMatchingExperiment(devOrigin,'other',session));
 assert.ok(!canRunMatchingExperiment(devOrigin,'owner',null));
 assert.ok(!canRunMatchingExperiment(devOrigin,'owner',{...session,account:{user_id:'owner',username:'other'}}));
 const data=experimentSnapshot([{...assets[0],secret:'omit'},creativePresetAssets[0]],
  [{account:'other',assetId:'paper'},{account:'owner',assetId:'paper',secret:'omit'}],'owner');
 assert.equal(data.assets.length,1);
 assert.equal(data.vectors.length,1);
 assert.ok(!JSON.stringify(data).includes('omit'));
});

test('every eligible personal anchor is tested once and only aggregates leave the experiment',()=>{
 const progress=[];
 const input=[...assets.map(x=>({...x,seriesID:'private-series'})),...creativePresetAssets,
  {...make('unused','tape','x'),usageStatus:'used'},{...make('review','tape','y'),reviewStatus:'pendingReview'},
  {...make('internal','tape','z'),isProjectInternal:true},{...make('hidden-id','tape','h'),hidden:true}];
 const report=evaluateLibrary({assets:input},p=>progress.push(p));
 assert.deepEqual([report.library,report.used,report.pending,report.eligible,report.queries],[7,1,1,5,5]);
 assert.equal(report.current.seriesHit,1);
 assert.equal(report.current.nearDuplicates,null);
 assert.deepEqual(progress.at(-1),{done:5,total:5});
 assert.deepEqual(Object.keys(report.removed),Object.keys(recommendationWeights));
 assert.doesNotMatch(JSON.stringify(report),/private-series|旅途照片|flower/);
 assert.equal(evaluateLibrary({assets:creativePresetAssets}).queries,0);
 assert.equal(evaluateLibrary({assets:[]}).queries,0);
});

test('role coverage declines as the basket repeats a role, keeping a fresh role attractive',()=>{
 const items=['a','b','c','d'].map(id=>({...make(id,'sticker',id),role:id==='d'?'accent':'focal'}));
 const gain=(basket,id)=>scoreRecommendationCandidates({assets:items,basket}).find(r=>r.asset.id===id).directionScores['结构补足'];
 assert.ok(gain(['a','b'],'c')<gain(['a'],'c'));
 assert.ok(gain(['a'],'c')<gain(['a','b'],'d'));
 assert.equal(normalizeRecommendationDirection('风格材质'),'风格氛围');
});

test('texture evidence affects material independently of style, and histogram affects color',()=>{
 const items=['a','b','c'].map(id=>make(id,'photo',id));
 const vectors=items.map(({id},i)=>({assetId:id,modelKey:matchingVectorModel,embedding:matchingAttributes.style.basis[0],
  texture:new Float32Array(4).fill(i===2?.85:.1),labHistogram:Float32Array.from({length:24},(_,j)=>+(j%8===(i===2?5:0)))}));
 const [near,far]=scoreRecommendationCandidates({assets:items,basket:['a'],vectors}).map(x=>x.directionScores);
 assert.equal(near['风格氛围'],far['风格氛围']);
 assert.ok(near['材质层次']>far['材质层次']);
 assert.ok(near['配色协调']>far['配色协调']);
 const result=evaluateLibrary({assets:items,vectors});
 assert.equal(result.indexed,3);
 assert.equal(result.current.nearDuplicates,1);
});

test('invalid and model-mismatched embeddings use finite fallback scores',()=>{
 for(const embedding of [new Float32Array(768),new Float32Array(768).fill(NaN),[1]]){
  const result=scoreRecommendationCandidates({assets,basket:['paper'],vectors:[{assetId:'photo',modelKey:matchingVectorModel,embedding}]});
  assert.ok(result.every(x=>!x.vector&&Number.isFinite(x.score)));
 }
 const result=evaluateLibrary({assets,vectors:[{assetId:'photo',modelKey:'wrong',embedding:matchingAttributes.color.basis[0]}]});
 assert.equal(result.indexed,0);
});

test('control uses five weights, and new vectors invalidate a nonempty basket ranking',()=>{
 const state={accountId:'owner',assets:assets.slice(0,3),basket:['paper'],coreIDs:[],excludedAssetIDs:[],
  matchStyles:[],matchPurposes:[],matchIntent:'',matchRatio:'a4',matchMode:'single',aiSettings:{}};
 const first=matchingRecommendations(state);
 assert.ok(controlRows(first,[assets[0]],[],null).every(x=>Number.isFinite(x.score)));
 setMatchingVectors(state,'owner',state.assets.map(({id})=>({assetId:id,modelKey:matchingVectorModel,
  embedding:matchingAttributes.color.basis[0],revision:1})));
 assert.ok(matchingRecommendations(state).every(x=>!!x.vector));
 state.accountId='other';
 assert.ok(matchingRecommendations(state).every(x=>!x.vector));
});

test('measured colour area responds to core weighting without changing other directions',()=>{
 const make=(id,red)=>({id,title:id,kind:'sticker',reviewStatus:'ready',imageHash:id,
   systemAttributes:{colorDistribution:{version:2,bucket:0,imageHash:id,cells:[0xff0000,red,0x0000ff,100-red]}}});
 const assets=[make('a',95),make('b',5),make('c',80),make('d',20)];
 const score=core=>scoreRecommendationCandidates({assets,basket:['a','b'],coreIDs:[core]}).map(r=>r.directionScores);
 const [c,d]=score('a'),[otherC,otherD]=score('b');
 assert.ok(c['配色协调']>d['配色协调']);
 assert.ok(otherC['配色协调']<otherD['配色协调']);
 for(const key in c)if(key!=='配色协调')assert.equal(c[key],otherC[key]);
 assets[2].imageHash='changed';
 assert.equal(score('a')[0]['配色协调'],score('b')[0]['配色协调']);
});
