import {pageColorScorer} from './inventory-colors.js';
import {visualEvidence,roleContext} from './matching-evidence.js';
import {isCurrentBuiltinMaterial} from './legacy-builtins.js';
import {cosineVector,preparedMatchingVector,optionSimilarity,matchedOptions} from './matching-vector-ranker.js';

const uniq=items=>[...new Set(items.filter(Boolean))];
const usableForMatching=asset=>asset?.reviewStatus==='ready'||asset?.autoOrganized===true&&asset?.reviewStatus==='pendingReview';
const textOf=asset=>[asset.title,asset.kindDetail,...(asset.contentTags||[]),...(asset.themeTags||[]),...(asset.styleTags||[]),...(asset.moodTags||[]),...(asset.tags||[])].filter(Boolean).join(' ').toLowerCase();
const tokens=text=>uniq(String(text||'').toLowerCase().match(/[\p{Script=Han}]{2,}|[a-z]{3,}/gu)||[]);
const clamp=value=>Math.max(0,Math.min(10,value));
const scoreCos=value=>clamp(5+5*value);
const shared=(left,right)=>left.some(value=>right.includes(value));

export const recommendationWeights=Object.freeze({'配色协调':.24,'主题呼应':.22,'结构补足':.18,'风格氛围':.16,'材质层次':.10,'尺寸节奏':.10});
export const recommendationDirections=Object.freeze(['全部',...Object.keys(recommendationWeights),'换一个']);
const legacyDirections={'配色关系':'配色协调','内容呼应':'主题呼应','材质':'材质层次','风格材质':'风格氛围','同系列':'主题呼应','尺寸层次':'尺寸节奏','不使用':'换一个'};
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
 return score===null?null:scoreCos(score);
}
function areaOf(asset){
 const w=Number(asset.physicalWidthMM),h=Number(asset.physicalHeightMM);
 return w>0&&h>0&&Number.isFinite(w*h)?w*h:0;
}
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
function purposeBoost(asset,purposes){
 let score=0;
 if((purposes||[]).some(value=>/清单|计划/.test(value))&&(['information','structure','background'].includes(asset.role)||/清单|方格|便签/.test(asset.title||'')))score+=3;
 if(/清单|计划/.test(asset.tags?.join(' ')||'')&&[...purposes].some(value=>/清单|计划/.test(value)))score+=2;
 if((purposes||[]).some(value=>/封面/.test(value))&&['focal','background'].includes(asset.role))score+=2;
 if((purposes||[]).some(value=>/旅|旅行/.test(value))&&(['ticket','photo','card'].includes(asset.kind)||/票|地图|车票/.test(asset.title||'')))score+=3;
 return clamp(score);
}
function metadataTheme(asset,selected,intent){
 const terms=tokens(textOf(asset)),context=tokens([intent,...selected.map(textOf)].join(' '));
 const description=textOf(asset),idea=String(intent||'').toLowerCase();
 if(idea&&[...(asset.contentTags||[]),...(asset.themeTags||[])].some(tag=>String(tag).length>=1&&idea.includes(String(tag).toLowerCase())))return 10;
 const intended=new Set(matchedOptions('theme',idea).map(option=>option.id));
 if(intended.size&&matchedOptions('theme',description).some(option=>intended.has(option.id)))return 8.5;
 if(idea&&tokens(idea).some(token=>description.includes(token)||token.length>2&&description.includes(token.slice(0,2))))return 10;
 if(selected.some(other=>shared(asset.themeTags||[],other.themeTags||[])||shared(asset.contentTags||[],other.contentTags||[])))return 8.5;
 return shared(terms,context)?8:5;
}
function appearanceColor(asset,selected){
 const colorTerms=value=>{
  const text=String(value).toLowerCase();
  const match=text.match(/^#([\da-f]{6})$/i);
  if(match){
   const channels=[1,3,5].map(index=>parseInt(match[1].slice(index-1,index+1),16)/255);
   const maximum=Math.max(...channels),minimum=Math.min(...channels),spread=maximum-minimum;
   if(spread<.12)return [maximum<.22?'black':maximum>.86?'white':'gray'];
   let hue=maximum===channels[0]?((channels[1]-channels[2])/spread)%6:maximum===channels[1]?(channels[2]-channels[0])/spread+2:(channels[0]-channels[1])/spread+4;
   hue=(hue*60+360)%360;
   return [hue<15||hue>=345?'red':hue<40?'orange':hue<70?'yellow':hue<160?'green':hue<195?'teal':hue<255?'blue':hue<310?'purple':'pink'];
  }
  const terms=[];
  for(const [name,pattern] of Object.entries({navy:/藏蓝|海军蓝|深蓝|navy/,mint:/薄荷|mint/,teal:/青色|蓝绿|湖蓝|青绿|teal|cyan/,coral:/珊瑚|鲑|coral|salmon/,beige:/米色|米白|奶油|象牙|beige|ivory|cream/,red:/红|赤|朱|\bred\b/,pink:/粉|玫瑰|pink|rose/,orange:/橙|桔|orange/,yellow:/黄|柠檬|yellow/,gold:/金色|赭|gold|ochre/,green:/绿|green/,blue:/蓝|blue/,purple:/紫|薰衣草|purple|violet/,brown:/棕|褐|咖色|brown/,gray:/灰|银|gray|grey/,black:/黑|black/,white:/白|white/}))if(pattern.test(text))terms.push(name);
  return terms;
 };
 const profile=item=>new Set([...(item.colorTags||[]),...(item.semanticColorNames||[]),...(item.palette||[]),...(item.tags||[])].filter(value=>typeof value==='string').flatMap(colorTerms));
 const current=profile(asset);
 if(!current.size||!selected.length)return null;
 const neighbors={red:['coral','pink','orange'],coral:['red','pink','orange'],pink:['red','coral','purple'],orange:['red','coral','yellow','gold'],yellow:['orange','gold','green'],gold:['yellow','orange','brown'],green:['yellow','mint','teal'],mint:['green','teal'],teal:['mint','green','blue'],blue:['teal','navy','purple'],navy:['blue','purple'],purple:['blue','pink'],brown:['gold','beige'],beige:['brown','white'],gray:['black','white'],black:['gray'],white:['gray','beige']};
 const neutrals=new Set(['beige','gray','black','white']);
 let best=null;
 for(const other of selected){
  const anchor=profile(other);
  for(const candidate of current)for(const color of anchor){
   const value=candidate===color?9.5:neighbors[candidate]?.includes(color)?8:neutrals.has(candidate)||neutrals.has(color)?7:5;
   best=Math.max(best??0,value);
  }
 }
 return best;
}
function meanSignals(pairs){
 let sum=0,total=0;
 for(const [value,weight] of pairs)if(Number.isFinite(value)){sum+=value*weight;total+=weight;}
 return total?clamp(sum/total):5;
}
function directionScores(asset,selected,anchors,vector,intent,styles,purposes,pageSize,roleGain){
 const physical=visualEvidence(vector,anchors);
 const indexed=!!vector&&anchors.length>0;
 const text=[intent,...styles,...purposes].join(' ');
 const visual=(attribute)=>anchorSimilarity(vector,anchors,attribute);
 const semantic=anchorSimilarity(vector,anchors,null,{semantic:true});
 const style=visual('style'),texture=visual('texture'),mood=visual('mood');
 const color=visual('color'),shape=visual('shape'),theme=visual('theme');
 const fallbackColor=indexed?null:appearanceColor(asset,selected);
 const fallbackStyle=!indexed&&selected.some(other=>shared(asset.styleTags||[],other.styleTags||[])||shared(asset.moodTags||[],other.moodTags||[]))?8:5;
 const styleHint=!indexed&&styles.some(style=>[asset.title,...(asset.styleTags||[]),...(asset.moodTags||[])].some(value=>value&&(String(style).includes(String(value))||String(value).includes(String(style).slice(0,2)))));
 const fallbackTheme=indexed?null:metadataTheme(asset,selected,intent);
 const textTheme=intentScore(vector,'theme',text);
 const textStyle=intentScore(vector,'style',text);
 const textColor=intentScore(vector,'color',text);
 const fallbackTexture=!indexed&&selected.some(other=>shared(asset.materialTags||[],other.materialTags||[]))?8:null;
 // Large, high-contrast candidates compete with an existing dominant element.
 const area=areaOf(asset),pageArea=pageSize?.width*pageSize?.height;
 const contrast=vector?.texture?.[0];
 const crowding=pageArea>0&&area>pageArea*.25&&Number.isFinite(contrast)&&
  anchors.some(({row})=>row.texture?.[0]>.55)&&selected.some(item=>areaOf(item)>pageArea*.25)
  ?Math.min(2,Math.max(0,contrast-.5)*4):0;
 const visualScore=x=>x==null?null:scoreCos(x);
 return {
  '配色协调':meanSignals([[visualScore(color),.60],[physical.histogram,.30],[physical.palette,.20],[physical.color,.10],[fallbackColor,.9],[textColor,.10]]),
  '主题呼应':meanSignals([[visualScore(semantic),.35],[visualScore(theme),.17],[physical.theme,.18],[physical.content,.25],[fallbackTheme,.7],[textTheme,.30]]),
  '结构补足':clamp(roleGain(asset,vector)+purposeBoost(asset,purposes)),
  '风格氛围':meanSignals([[visualScore(style),.30],[visualScore(mood),.18],[physical.style,.18],[physical.mood,.12],
    [indexed?null:Math.max(fallbackStyle,styleHint?9:0),.78],[textStyle,.22]]),
  '材质层次':meanSignals([[visualScore(texture),.30],[physical.texture,.25],[physical.grain,.45],[fallbackTexture,1]]),
  '尺寸节奏':clamp(meanSignals([[sizeFit(asset,selected,pageSize),.75],[shape!==null?scoreCos(shape):5,.25],
   [physical.shape,.08],[physical.layout,.12]])-crowding)
 };
}
// Shared with the isolated five-direction control used by the dev experiment.
export {anchorSimilarity,intentScore,metadataTheme,appearanceColor,sizeFit,scoreCos,clamp,shared};
export function scoreRecommendationCandidates({assets=[],basket=[],coreIDs=[],styles=[],purposes=[],excluded=[],intent='',pageSize=null,vectors=[]}={}){
 const selectedIDs=new Set(basket),excludedIDs=new Set(excluded),selected=assets.filter(asset=>selectedIDs.has(asset.id));
 const byVector=new Map(vectors.map(row=>[row.assetId,preparedMatchingVector(row)]).filter(([,row])=>row));
 const anchors=selected.map(asset=>({row:byVector.get(asset.id),weight:coreIDs.includes(asset.id)?3:1})).filter(item=>item.row);
 const roleGain=roleContext(selected,byVector);
 const colorScore=pageColorScorer(selected,coreIDs);
 const hasPersonal=assets.some(asset=>usableForMatching(asset)&&!asset.isProjectInternal&&!isCurrentBuiltinMaterial(asset)&&!asset.isCreativePreset);
 return assets.filter(asset=>asset?.id&&!selectedIDs.has(asset.id)&&!excludedIDs.has(asset.id)&&usableForMatching(asset)&&!asset.isProjectInternal&&asset.usageStatus!=='used'&&!asset.hidden).map(asset=>{
  const vector=byVector.get(asset.id),scores=directionScores(asset,selected,anchors,vector,intent,styles,purposes,pageSize,roleGain);
  if(colorScore)scores['配色协调']=colorScore(asset,scores['配色协调']);
  const penalty=hasPersonal&&(asset.isCreativePreset||isCurrentBuiltinMaterial(asset))?-5:0;
  const reasons=Object.keys(recommendationWeights).sort((a,b)=>scores[b]*recommendationWeights[b]-scores[a]*recommendationWeights[a]);
  if(selected.length&&scores['配色协调']>=8)reasons.push('同色呼应');
  if(pageSize&&areaOf(asset)&&sizeFit(asset,selected,pageSize)<4)reasons.push('整件偏大，需裁取');
  const directionReasons=Object.fromEntries(reasons.map(direction=>[direction,[direction]]));
  const score=Object.entries(recommendationWeights).reduce((sum,[direction,weight])=>sum+scores[direction]*weight,0)*2+penalty;
  return {asset,score,templateFit:null,reasons,directionScores:scores,directionReasons,penalty,penaltyReasons:[],vector};
 });
}
// Maximal marginal relevance with a bounded scan. Duplicate appearance gets a
// stronger penalty than repeated kind; exact ties use immutable asset IDs.
export function diversifyRecommendations(rows,{limit=rows.length,perKind=Infinity}={}){
 const remaining=[...rows],chosen=[],counts=new Map(),duplicates=new Map();
 while(remaining.length&&chosen.length<limit){
  let winner=-1,winnerScore=-Infinity;
  for(let i=0;i<remaining.length;i++){
   const row=remaining[i],kind=row.asset.kind;
   if((counts.get(kind)||0)>=perKind)continue;
   // Only the latest choice can increase the cached maximum.
   const previous=chosen.at(-1);
   let duplicate=duplicates.get(row)||0;
   if(previous){
    const cosine=cosineVector(row.vector?.embedding,previous.vector?.embedding);
    const sameText=textOf(row.asset)===textOf(previous.asset)?1:0;
    duplicate=Math.max(duplicate,cosine,sameText);
    duplicates.set(row,duplicate);
   }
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
 if(mode==='换一个')return [];
 const ranked=scored.filter(row=>mode==='全部'||row.directionScores[mode]>0).map(row=>mode==='全部'?row:{...row,score:row.directionScores[mode]+row.penalty,reasons:row.directionReasons[mode]})
  .sort((a,b)=>b.score-a.score||String(a.asset.id).localeCompare(String(b.asset.id)));
 // Similar alternatives are desirable when replacing a particular layer.
 if(ranked[0]?.replacement)return ranked;
 const front=diversifyRecommendations(ranked.slice(0,96),{limit:18}),chosen=new Set(front.map(row=>row.asset.id));
 return [...front,...ranked.filter(row=>!chosen.has(row.asset.id))];
}
export function buildRecommendationRankings(options={}){
 const scored=scoreRecommendationCandidates(options);
 return Object.fromEntries(recommendationDirections.filter(direction=>direction!=='换一个').map(direction=>[direction,rankRecommendationCandidates(scored,direction)]));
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
