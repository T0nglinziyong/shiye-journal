// Control scores from 39103c9. Both arms share the eligible set and MMR.
import {anchorSimilarity,intentScore,metadataTheme,appearanceColor,sizeFit,scoreCos,clamp,shared} from './matching-materials.js';
const uniq=items=>[...new Set(items.filter(Boolean))];
const rolesOf=asset=>uniq([asset.role,...(asset.secondaryRoles||[])]);
const kindRole={paper:'background',photo:'focal',sticker:'focal',note:'information',card:'information',ticket:'information',graphic:'structure',tape:'connector',ornament:'accent',postal:'accent',seal:'accent'};
const roleOf=asset=>rolesOf(asset)[0]||kindRole[asset.kind]||'accent';
const complements={background:['focal','information','connector'],focal:['background','structure','accent'],information:['background','connector','accent'],structure:['focal','information'],connector:['background','information'],accent:['focal','information']};
export const recommendationWeights=Object.freeze({'配色协调':.30,'主题呼应':.26,'风格材质':.20,'结构补足':.14,'尺寸节奏':.10});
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
 const colorEvidence=color===null?(fallbackColor??5):fallbackColor===null?scoreCos(color):scoreCos(color)*.58+fallbackColor*.42;
 const scores={
  '结构补足':structureFit(asset,selected,purposes),
  '配色协调':clamp(textColor===null?colorEvidence:colorEvidence*.90+textColor*.10),
  '主题呼应':clamp((semantic!==null?scoreCos(semantic)*.42+scoreCos(theme??0)*.28+fallbackTheme*.30:fallbackTheme)*.7+(textTheme??5)*.3),
  '风格材质':clamp((style!==null?scoreCos(style)*.50+scoreCos(texture??0)*.25+scoreCos(mood??0)*.25:Math.max(fallbackStyle,styleHint?9:0))*.78+(textStyle??5)*.22),
  '尺寸节奏':clamp(sizeFit(asset,selected,pageSize)*.75+(shape!==null?scoreCos(shape):5)*.25)
 };
 return scores;
}

export function controlRows(scored,selected,anchors,pageSize){
 return scored.map(({asset,vector,penalty})=>{
  const scores=directionScores(asset,selected,anchors,vector,'',[],[],pageSize);
  const score=Object.entries(recommendationWeights).reduce((sum,[name,w])=>sum+w*scores[name],0)*2+penalty;
  return {asset,vector,score,penalty};
 });
}
