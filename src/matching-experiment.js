import {rankRecommendationCandidates,scoreRecommendationCandidates,recommendationWeights} from './matching-materials.js';
import {cosineVector,preparedMatchingVector} from './matching-vector-ranker.js';
import {controlRows} from './matching-control.js';
import {isCurrentBuiltinMaterial} from './legacy-builtins.js';

const dimensions=Object.entries(recommendationWeights);
const avg=(sum,n)=>n?Math.round(1000*sum/n)/1000:null;
const top=rows=>rankRecommendationCandidates(rows).slice(0,6);
const role=item=>item.role&&item.role!=='other'?item.role:null;
const change=(a,b)=>a.filter(x=>!b.some(y=>x.asset.id===y.asset.id)).length;
const empty=()=>({fresh:0,known:0,seriesHit:0,seriesQueries:0,roles:0,duplicates:0,pairs:0});
function measure(stats,rows,anchor,hasPeer){
 const roles=new Set();
 for(const [i,row] of rows.entries()){
  if(role(row.asset)){
   roles.add(role(row.asset));
   if(role(anchor)){
    stats.known++;
    if(role(row.asset)!==role(anchor))stats.fresh++;
   }
  }
  if(row.vector)for(let j=0;j<i;j++)if(rows[j].vector){
   stats.pairs++;
   if(cosineVector(row.vector.embedding,rows[j].vector.embedding)>.95)stats.duplicates++;
  }
 }
 stats.roles+=roles.size;
 if(hasPeer){
  stats.seriesQueries++;
  if(rows.some(x=>x.asset.seriesID===anchor.seriesID))stats.seriesHit++;
 }
}
function summary(stats,n){
 return {differentRole:avg(stats.fresh,stats.known),distinctRoles:avg(stats.roles,n),
  seriesHit:avg(stats.seriesHit,stats.seriesQueries),seriesQueries:stats.seriesQueries,
  nearDuplicates:avg(stats.duplicates,stats.pairs),vectorPairs:stats.pairs};
}

// No sampling. Each eligible personal asset is held out once as the only
// anchor. Series membership is a diagnostic only, never a scoring feature.
export function evaluateLibrary({assets,vectors=[],includePresets=false},notify=()=>{}){
 const library=assets.filter(x=>x?.id&&!x.isProjectInternal&&!x.hidden&&
  (includePresets||(!isCurrentBuiltinMaterial(x)&&!x.isCreativePreset)));
 const eligible=library.filter(x=>x.reviewStatus==='ready'||x.autoOrganized===true&&x.reviewStatus==='pendingReview');
 const pool=eligible.filter(x=>x.usageStatus!=='used');
 const ids=new Set(pool.map(x=>x.id));
 if(ids.size!==pool.length)throw Error('Duplicate asset');
 const indexed=new Map();
 for(const v of vectors){
  if(!ids.has(v.assetId))continue;
  const row=preparedMatchingVector(v);
  if(row)indexed.set(row.assetId,row);
 }
 const prepared=[...indexed.values()];
 const report={library:library.length,pending:library.length-eligible.length,used:eligible.length-pool.length,
  eligible:pool.length,indexed:indexed.size,profiled:prepared.filter(item=>item.profile).length,queries:0};
 if(pool.length<2)return report;
 const five=empty(),six=empty(),removed=Object.fromEntries(dimensions.map(([name])=>[name,0]));
 let replaced=0;
 const pageSize={width:148,height:210};
 const elapsed=[];
 for(const anchor of pool){
  const start=performance.now();
  const scored=scoreRecommendationCandidates({assets:pool,vectors:prepared,basket:[anchor.id],pageSize});
  const current=top(scored);
  elapsed.push(performance.now()-start);
  const row=indexed.get(anchor.id);
  const control=top(controlRows(scored,[anchor],row?[{row,weight:1}]:[],pageSize));
  const hasPeer=anchor.seriesID&&scored.some(x=>x.asset.seriesID===anchor.seriesID);
  measure(five,control,anchor,hasPeer);
  measure(six,current,anchor,hasPeer);
  replaced+=change(current,control);
  for(const [name,w] of dimensions){
   const ablated=scored.map(({asset,vector,score,directionScores,penalty})=>({
    asset,vector,score:(score-penalty-2*w*directionScores[name])/(1-w)+penalty
   }));
   removed[name]+=change(current,top(ablated));
  }
  report.queries++;
  if(report.queries%5===0||report.queries===pool.length)notify({done:report.queries,total:pool.length});
 }
 const n=report.queries;
 for(const name of Object.keys(removed))removed[name]=avg(removed[name],n);
 elapsed.sort((a,b)=>a-b);
 return {...report,k:Math.min(6,pool.length-1),control:summary(five,n),current:summary(six,n),
  replaced:avg(replaced,n),removed,medianScoreMs:avg(elapsed[Math.floor(n/2)],1)};
}
