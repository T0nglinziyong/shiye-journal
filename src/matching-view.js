import {paperDimensions} from './paper-sizes.js';
import {scoreRecommendationCandidates,rankRecommendationCandidates,buildMaterialScope,diversifyRecommendations,normalizeRecommendationDirection} from './matching-materials.js';
import {styleGroups,purposeGroups,selectedDirections} from './matching-directions.js';
import {creationGuidanceRoute} from './creation-guidance.js';
import {isCurrentBuiltinMaterial} from './legacy-builtins.js';

const recommendationCache=new WeakMap();
const matchingVectorCache=new WeakMap();
export function setMatchingVectors(state,account,rows){
 const previous=matchingVectorCache.get(state);
 const signature=rows.map(row=>`${row.assetId}:${row.revision}:${row.profileVersion||''}`).join('|');
 if(previous?.account===account&&previous.signature===signature)return;
 matchingVectorCache.set(state,{account,rows,signature,revision:(previous?.revision||0)+1});
}
export function matchingVectorsForState(state){
 const cached=matchingVectorCache.get(state);
 return cached&&cached.account===state.accountId?cached.rows:[];
}
const recommendationFields=['id','updatedAt','sourceIdentifier','hidden','categoryEvidence','title','kind','kindDetail','role','secondaryRoles','contentCategories','layoutFits','tags','contentTags','themeTags','styleTags','colorTags','materialTags','moodTags','palette','semanticColorNames','physicalWidthMM','physicalHeightMM','seriesID','reviewStatus','autoOrganized','usageStatus','isProjectInternal','isCreativePreset','isBuiltinMaterial'];
function rankingForState(state,direction='全部'){
 const styles=selectedDirections(styleGroups,state.matchStyles||[]),purposes=selectedDirections(purposeGroups,state.matchPurposes||[]);
 const vectorCache=matchingVectorCache.get(state);
 const baseKey=JSON.stringify([state.accountId,state.assets.map(asset=>recommendationFields.map(field=>asset[field])),state.excludedAssetIDs,styles,purposes,state.matchIntent,state.matchRatio,state.matchMode]);
 const contextKey=JSON.stringify([baseKey,vectorCache&&vectorCache.account===state.accountId?vectorCache.revision:0]);
 const key=JSON.stringify([contextKey,state.basket,state.coreIDs]);
 let cached=recommendationCache.get(state);
 if(cached?.key!==key){
  const paper=paperDimensions(state.matchRatio);
  const previous=cached;
  cached={key,baseKey,contextKey,basket:[...(state.basket||[])],coreIDs:[...(state.coreIDs||[])],scored:scoreRecommendationCandidates({assets:state.assets,basket:state.basket,coreIDs:state.coreIDs,
   styles,purposes,excluded:state.excludedAssetIDs||[],intent:state.matchIntent,
   pageSize:paper?{...paper,width:paper.width*(state.matchMode==='spread'?2:1)}:null,
   vectors:matchingVectorsForState(state)}),rankings:new Map()};
  // A run of adding the first suggestion preserves the initial list. Explicit
  // star, removal, intent, library or vector changes start a new ranking.
  const previousAll=previous?.rankings.get('全部');
  if(previousAll&&previous.contextKey===contextKey&&
    JSON.stringify(previous.coreIDs)===JSON.stringify(cached.coreIDs)&&
    (cached.basket.length===previous.basket.length+1&&
      previous.basket.every((id,index)=>id===cached.basket[index])&&
      cached.basket.at(-1)===previousAll[0]?.asset.id)){
    const current=new Map(cached.scored.map(row=>[row.asset.id,row]));
    cached.rankings.set('全部',previousAll.map(row=>current.get(row.asset.id)).filter(Boolean));
  }
  recommendationCache.set(state,cached);
 }
 const mode=normalizeRecommendationDirection(direction);
 if(!cached.rankings.has(mode))cached.rankings.set(mode,rankRecommendationCandidates(cached.scored,mode));
 return cached.rankings.get(mode);
}
export function matchingRecommendations(state,direction='全部'){return rankingForState(state,direction);}
// One bounded scope for UI, API creation and exported ZIPs.
export function matchingScopeForState(state,ranked=matchingRecommendations(state)){
 const validIDs=new Set(state.assets.filter(asset=>!asset.isProjectInternal).map(asset=>asset.id));
 const basket=state.basket.filter(id=>validIDs.has(id));
 const recommendations=ranked.slice(0,18);
 const automaticPresets=state.aiSettings.autoUsePresets===true?diversifyRecommendations(
  ranked.filter(row=>row.asset.isCreativePreset),{limit:6,perKind:2}):[];
 const automaticIDs=new Set(automaticPresets.map(row=>row.asset.id));
 return buildMaterialScope({basket,coreIDs:state.coreIDs,
  recommendations:recommendations.filter(row=>!automaticIDs.has(row.asset.id)&&!row.asset.isCreativePreset&&!isCurrentBuiltinMaterial(row.asset)),automaticPresets,
  excluded:state.excludedAssetIDs,autoIncludeRecommendations:state.aiSettings.autoIncludeRecommendations,
  requireAllCandidates:state.aiSettings.requireAllCandidates});
}
export function matchingViewModel(state){
  const assetsByID=new Map(state.assets.map(asset=>[asset.id,asset]));
  const selected=state.basket.map(id=>assetsByID.get(id)).filter(Boolean);
  const ranked=matchingRecommendations(state),recommendations=ranked.slice(0,18),excluded=new Set(state.excludedAssetIDs||[]);
  const scope=matchingScopeForState(state,ranked);
  const direction=normalizeRecommendationDirection(state.recommendFilter);
  const filtered=direction==='换一个'?[...excluded].map(id=>assetsByID.get(id)).filter(Boolean).map(asset=>({asset,reasons:['已换下']})):matchingRecommendations(state,direction).slice(0,18);
  const styles=selectedDirections(styleGroups,state.matchStyles||[]),chosenPurposes=selectedDirections(purposeGroups,state.matchPurposes||[]);
  const guidance=creationGuidanceRoute({styles,pageMode:state.matchMode,purposes:chosenPurposes,contentPolicy:state.matchContentPolicy,intent:state.matchIntent,materials:scope.candidateAssetIDs.map(id=>assetsByID.get(id)).filter(Boolean)});
  return {selected,recommendations,excluded,scope,filtered,styles,chosenPurposes,guidance};
}
