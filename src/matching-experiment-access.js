// The experiment never accepts a caller-specified target account.
export const devOrigin='https://shiye-journal-dev-shiye-pg-test-d1gg723f7fb356ccc.webapps.tcloudbase.com';
export function canRunMatchingExperiment(origin,current,session){
 return origin===devOrigin&&!!current&&session?.user?.id===current&&
  session?.account?.user_id===current&&session.account.username==='lzy';
}
const fields=['id','kind','kindDetail','title','role','secondaryRoles','contentTags','themeTags','styleTags',
 'moodTags','tags','colorTags','semanticColorNames','palette','materialTags','physicalWidthMM','physicalHeightMM',
 'seriesID','reviewStatus','autoOrganized','usageStatus','sourceIdentifier','isBuiltinMaterial'];
export function experimentSnapshot(assets,vectors,account){
 const rows=assets.filter(x=>!x.hidden&&!x.isProjectInternal&&!x.isCreativePreset&&!x.isBuiltinMaterial&&
  x.sourceIdentifier!=='shiye-current-builtin');
 const ids=new Set(rows.map(x=>x.id));
 return {
  assets:rows.map(x=>({...Object.fromEntries(fields.map(k=>[k,x[k]])),
   categoryEvidence:{role:{source:x.categoryEvidence?.role?.source}}})),
  vectors:vectors.filter(x=>x.account===account&&ids.has(x.assetId)).map(
   ({assetId,embedding,modelKey,projected,texture,labHistogram,profile,profileVersion})=>({assetId,embedding,modelKey,projected,texture,labHistogram,profile,profileVersion}))
 };
}
