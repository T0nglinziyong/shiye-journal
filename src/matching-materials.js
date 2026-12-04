import {isCurrentBuiltinMaterial} from './legacy-builtins.js';
import {cosineVector,preparedMatchingVector,optionSimilarity} from './matching-vector-ranker.js';

const uniq=items=>[...new Set(items.filter(Boolean))];
const usableForMatching=asset=>asset?.reviewStatus==='ready'||asset?.autoOrganized===true&&asset?.reviewStatus==='pendingReview';
const rolesOf=asset=>uniq([asset.role,...(asset.secondaryRoles||[])]);
const textOf=asset=>[asset.title,asset.kindDetail,...(asset.contentTags||[]),...(asset.themeTags||[]),...(asset.styleTags||[]),...(asset.moodTags||[]),...(asset.tags||[])].filter(Boolean).join(' ').toLowerCase();
const tokens=text=>uniq(String(text||'').toLowerCase().match(/[\p{Script=Han}]{2,}|[a-z]{3,}/gu)||[]);
const clamp=value=>Math.max(0,Math.min(10,value));
const scoreCos=value=>clamp(5+5*value);
const kindRole={paper:'background',background:'background',pattern:'background',photo:'focal',sticker:'focal',note:'information',card:'information',ticket:'information',text:'information',frame:'structure',tape:'connector',ornament:'accent',stamp:'accent'};
const roleOf=asset=>rolesOf(asset)[0]||kindRole[asset.kind]||'accent';
const complements={background:['focal','information','connector'],focal:['background','structure','accent'],information:['background','connector','accent'],structure:['focal','information'],connector:['background','information'],accent:['focal','information']};
const colorGroup=asset=>[...(asset.colorTags||[]),...(asset.semanticColorNames||[])].join(' ').toLowerCase();
const shared=(left,right)=>left.some(value=>right.includes(value));

export const recommendationDirections=Object.freeze(['全部','结构补足','配色协调','主题呼应','风格材质','尺寸节奏','不使用']);
export const recommendationWeights=Object.freeze({'结构补足':.25,'配色协调':.20,'主题呼应':.24,'风格材质':.19,'尺寸节奏':.12});
const legacyDirections={'配色关系':'配色协调','内容呼应':'主题呼应','材质':'风格材质','同系列':'主题呼应','尺寸层次':'尺寸节奏'};
export const normalizeRecommendationDirection=value=>legacyDirections[value]||(recommendationDirections.includes(value)?value:'全部');

// Weighted nearest anchor prevents unrelated basket items from washing out a
// strong cue. A starred item has three times the influence of an ordinary one.
function anchorSimilarity(candidate,anchors,attribute,{semantic=false}={}){
 const vector=semantic?candidate?.embedding:candidate?.projected?.[attribute];
 if(!vector||!anchors.length)return null;
 let sum=0,total=0,best=-1;
 for(const {row,weight} of anchors){
  const other=semantic?row.embedding:row.projected?.[attribute];
  if(!other)continue;
  const similarity=cosineVector(vector,other);
  sum+=similarity*weight;total+=weight;best=Math.max(best,similarity*(weight>1?1.04:1));
 }
 return total?Math.min(1,best*.65+(sum/total)*.35):null;
}
function intentScore(row,attribute,text){
 const score=optionSimilarity(row?.projected,attribute,text);
 return score?scoreCos(score):null;
}
function areaOf(asset){return Number(asset.physicalWidthMM)*Number(asset.physicalHeightMM)||0;}
function sizeFit(asset,selected,pageSize){
 const area=areaOf(asset),other=selected.map(areaOf).filter(Boolean);
 let score=5;
 if(area&&other.length){
  const median=[...other].sort((a,b)=>a-b)[Math.floor(other.length/2)];
  const ratio=Math.max(area,median)/Math.min(area,median);
  score=ratio>=1.8&&ratio<=12?8.5:ratio>12?6.5:5;
 }
 if(pageSize&&area){
  const width=Number(asset.physicalWidthMM),height=Number(asset.physicalHeightMM);
  if(!((width<=pageSize.width&&height<=pageSize.height)||(height<=pageSize.width&&width<=pageSize.height)))score-=4;
 }
 return clamp(score);
}
function structureFit(asset,selected,purposes){
 const role=roleOf(asset),selectedRoles=new Set(selected.map(roleOf));
 let score=selected.length?(selectedRoles.has(role)?3.5:6):5;
 if(selected.some(other=>complements[role]?.includes(roleOf(other))))score+=3;
 if((purposes||[]).some(value=>/清单|计划/.test(value))&&(['information','structure','background'].includes(role)||/清单|方格|便签/.test(asset.title||'')))score+=3;
 if(/清单|计划/.test(asset.tags?.join(' ')||'')&&[...purposes].some(value=>/清单|计划/.test(value)))score+=2;
 if((purposes||[]).some(value=>/封面/.test(value))&&['focal','background'].includes(role))score+=2;
 if((purposes||[]).some(value=>/旅|旅行/.test(value))&&(['ticket','photo','card'].includes(asset.kind)||/票|地图|车票/.test(asset.title||'')))score+=3;
 return clamp(score);
}
function metadataTheme(asset,selected,intent){
 const terms=tokens(textOf(asset)),context=tokens([intent,...selected.map(textOf)].join(' '));
 const description=textOf(asset),idea=String(intent||'').toLowerCase();
 const motifs=['猫','咖啡','植物','花','旅行','蝴蝶','月亮','阅读','生日','海','山','票'];
 if(motifs.some(motif=>idea.includes(motif)&&description.includes(motif)))return 10;
 if(idea&&tokens(idea).some(token=>description.includes(token)||token.length>2&&description.includes(token.slice(0,2))))return 10;
 if(selected.some(other=>shared(asset.themeTags||[],other.themeTags||[])||shared(asset.contentTags||[],other.contentTags||[])))return 8.5;
 return shared(terms,context)?8:5;
}
function appearanceColor(asset,selected){
 const candidate=colorGroup(asset);
 if(!candidate||!selected.length)return null;
 const colors=selected.map(colorGroup).filter(Boolean);
 return colors.some(color=>candidate===color)?8.5:colors.some(color=>candidate.split(/\s+/).some(token=>color.includes(token)))?7:null;
}
function directionScores(asset,selected,anchors,vector,intent,styles,purposes,pageSize){
 const text=[intent,...styles,...purposes].join(' ');
 const visual=(attribute)=>anchorSimilarity(vector,anchors,attribute);
 const semantic=anchorSimilarity(vector,anchors,null,{semantic:true});
 const style=visual('style'),texture=visual('texture'),mood=visual('mood');
 const color=visual('color'),shape=visual('shape'),theme=visual('theme');
 const fallbackColor=appearanceColor(asset,selected);
 const fallbackStyle=selected.some(other=>shared(asset.styleTags||[],other.styleTags||[])||shared(asset.moodTags||[],other.moodTags||[]))?8:5;
 const styleHint=styles.some(style=>[asset.title,...(asset.styleTags||[]),...(asset.moodTags||[])].some(value=>value&&(String(style).includes(String(value))||String(value).includes(String(style).slice(0,2)))));
 const fallbackTheme=metadataTheme(asset,selected,intent);
 const textTheme=intentScore(vector,'theme',text);
 const textStyle=intentScore(vector,'style',text);
 const textColor=intentScore(vector,'color',text);
 const scores={
  '结构补足':structureFit(asset,selected,purposes),
  '配色协调':clamp((color!==null?scoreCos(color)*.72+(fallbackColor??5)*.28:(fallbackColor??5))*.75+(textColor??5)*.25),
  '主题呼应':clamp((semantic!==null?scoreCos(semantic)*.42+scoreCos(theme??0)*.28+fallbackTheme*.30:fallbackTheme)*.7+(textTheme??5)*.3),
  '风格材质':clamp((style!==null?scoreCos(style)*.50+scoreCos(texture??0)*.25+scoreCos(mood??0)*.25:Math.max(fallbackStyle,styleHint?9:0))*.78+(textStyle??5)*.22),
  '尺寸节奏':clamp(sizeFit(asset,selected,pageSize)*.75+(shape!==null?scoreCos(shape):5)*.25)
 };
 return scores;
}
export function scoreRecommendationCandidates({assets=[],basket=[],coreIDs=[],styles=[],purposes=[],excluded=[],intent='',pageSize=null,vectors=[]}={}){
 const selectedIDs=new Set(basket),excludedIDs=new Set(excluded),selected=assets.filter(asset=>selectedIDs.has(asset.id));
 const byVector=new Map(vectors.map(row=>[row.assetId,preparedMatchingVector(row)]).filter(([,row])=>row));
 const anchors=selected.map(asset=>({row:byVector.get(asset.id),weight:coreIDs.includes(asset.id)?3:1})).filter(item=>item.row);
 const hasPersonal=assets.some(asset=>usableForMatching(asset)&&!asset.isProjectInternal&&!isCurrentBuiltinMaterial(asset)&&!asset.isCreativePreset);
 return assets.filter(asset=>asset?.id&&!selectedIDs.has(asset.id)&&!excludedIDs.has(asset.id)&&usableForMatching(asset)&&!asset.isProjectInternal&&asset.usageStatus!=='used'&&!asset.hidden).map(asset=>{
  const vector=byVector.get(asset.id),scores=directionScores(asset,selected,anchors,vector,intent,styles,purposes,pageSize);
  const penalty=hasPersonal&&(asset.isCreativePreset||isCurrentBuiltinMaterial(asset))?-5:0;
  const reasons=Object.keys(recommendationWeights).sort((a,b)=>scores[b]*recommendationWeights[b]-scores[a]*recommendationWeights[a]);
  if(appearanceColor(asset,selected)>=8)reasons.push('同色呼应');
  if(pageSize&&areaOf(asset)&&sizeFit(asset,selected,pageSize)<4)reasons.push('整件偏大，需裁取');
  const directionReasons=Object.fromEntries(reasons.map(direction=>[direction,[direction]]));
  const score=Object.entries(recommendationWeights).reduce((sum,[direction,weight])=>sum+scores[direction]*weight,0)*2+penalty;
  return {asset,score,templateFit:null,reasons,directionScores:scores,directionReasons,penalty,penaltyReasons:[],vector};
 });
}
// Maximal marginal relevance with a bounded scan. Duplicate appearance gets a
// stronger penalty than repeated kind; exact ties use immutable asset IDs.
export function diversifyRecommendations(rows,{limit=rows.length,perKind=Infinity}={}){
 const remaining=[...rows],chosen=[],counts=new Map();
 while(remaining.length&&chosen.length<limit){
  let winner=-1,winnerScore=-Infinity;
  for(let i=0;i<remaining.length;i++){
   const row=remaining[i],kind=row.asset.kind;
   if((counts.get(kind)||0)>=perKind)continue;
   const duplicate=chosen.reduce((maximum,previous)=>{
    const cosine=cosineVector(row.vector?.embedding,previous.vector?.embedding);
    const sameText=textOf(row.asset)===textOf(previous.asset)?1:0;
    return Math.max(maximum,Math.max(cosine,sameText));
   },0);
   const value=row.score-8*Math.max(0,(duplicate-.80)/.20)-(counts.get(kind)||0)*.45;
   if(value>winnerScore+1e-9||Math.abs(value-winnerScore)<1e-9&&String(row.asset.id)<String(remaining[winner]?.asset.id)){
    winner=i;winnerScore=value;
   }
  }
  if(winner<0)break;
  const [row]=remaining.splice(winner,1);chosen.push(row);counts.set(row.asset.kind,(counts.get(row.asset.kind)||0)+1);
 }
 return chosen;
}
export function rankRecommendationCandidates(scored,direction='全部'){
 const mode=normalizeRecommendationDirection(direction);
 if(mode==='不使用')return [];
 const ranked=scored.filter(row=>mode==='全部'||row.directionScores[mode]>0).map(row=>mode==='全部'?row:{...row,score:row.directionScores[mode]+row.penalty,reasons:row.directionReasons[mode]})
  .sort((a,b)=>b.score-a.score||String(a.asset.id).localeCompare(String(b.asset.id)));
 const front=diversifyRecommendations(ranked.slice(0,96),{limit:18}),chosen=new Set(front.map(row=>row.asset.id));
 return [...front,...ranked.filter(row=>!chosen.has(row.asset.id))];
}
export function buildRecommendationRankings(options={}){
 const scored=scoreRecommendationCandidates(options);
 return Object.fromEntries(recommendationDirections.filter(direction=>direction!=='不使用').map(direction=>[direction,rankRecommendationCandidates(scored,direction)]));
}
export function recommendForDirection(options={}){return rankRecommendationCandidates(scoreRecommendationCandidates(options),options.direction);}
export function buildMaterialScope({basket=[],coreIDs=[],recommendations=[],excluded=[],autoIncludeRecommendations=false,requireAllCandidates=false,automaticPresets=[]}={}){
  const excludedSet=new Set(excluded),selected=uniq(basket).filter(id=>!excludedSet.has(id));
  const required=selected.filter(id=>coreIDs.includes(id)),preferred=selected.filter(id=>!coreIDs.includes(id));
  const available=autoIncludeRecommendations?uniq(recommendations.map(r=>typeof r==='string'?r:r.asset?.id)).filter(id=>!selected.includes(id)&&!excludedSet.has(id)):[];
  // Automatic supplies are always optional, even with ‘all candidates required’.
  const optionalPresets=uniq(automaticPresets.map(row=>typeof row==='string'?row:row.asset?.id)).filter(id=>!selected.includes(id)&&!available.includes(id)&&!excludedSet.has(id));
  const candidateAssetIDs=[...required,...preferred,...available,...optionalPresets];
  return requireAllCandidates
    ?{required:[...required,...preferred,...available],preferred:[],available:optionalPresets,excluded:uniq(excluded),candidateAssetIDs}
    :{required,preferred,available:[...available,...optionalPresets],excluded:uniq(excluded),candidateAssetIDs};
}
