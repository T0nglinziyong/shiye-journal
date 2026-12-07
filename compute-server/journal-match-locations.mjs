const box=polygon=>{
  if(!Array.isArray(polygon)||polygon.length!==4||polygon.some(point=>
    !Array.isArray(point)||point.length!==2||!point.every(Number.isFinite)))return null;
  return [Math.min(...polygon.map(point=>point[0])),
    Math.min(...polygon.map(point=>point[1])),
    Math.max(...polygon.map(point=>point[0])),
    Math.max(...polygon.map(point=>point[1]))];
};
const area=([x0,y0,x1,y1])=>Math.max(0,x1-x0)*Math.max(0,y1-y0);
const overlap=(a,b)=>Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0]))*
  Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1]));
const samePosition=(left,right)=>{
  const a=box(left.polygon),b=box(right.polygon);
  if(!a||!b)return false;
  return Math.min(area(a),area(b))/Math.max(1,Math.max(area(a),area(b)))>.7&&
    overlap(a,b)/Math.max(1,Math.min(area(a),area(b)))>.85;
};
const reliable=item=>!item.manualSuggestion&&!item.reviewOnly&&item.colorMismatch!==true&&
  ((item.inliers>=9&&item.inlierRatio>=.4&&item.sourceCoverage>=.04&&item.geometryScore>=8)||
    (item.inliers>=16&&item.inlierRatio>=.35&&item.sourceCoverage>=.2&&item.geometryScore>=6));
const quality=item=>(Number(item.geometryScore)||0)-
  (Number.isFinite(item.colorDistance)?item.colorDistance/4:0)+
  (Number(item.inliers)||0)/100+(Number(item.score)||0)/100;

// The database may nominate several assets for the same photographed object.
// Keep one returned candidate per placement, while preserving distinct repeats
// of one asset and small materials inside a larger paper group.
export function oneCandidatePerPosition(matches){
  const located=matches.filter(item=>box(item.polygon));
  const unlocated=matches.filter(item=>!box(item.polygon));
  located.sort((a,b)=>
    Number(b.manualSuggestion===true)-Number(a.manualSuggestion===true)||
    Number(reliable(b))-Number(reliable(a))||
    Number(a.colorMismatch===true)-Number(b.colorMismatch===true)||
    Number(a.reviewOnly===true)-Number(b.reviewOnly===true)||
    quality(b)-quality(a)||
    (Number(a.manualIndex)||0)-(Number(b.manualIndex)||0)||
    String(a.assetId).localeCompare(String(b.assetId)));
  const kept=[];
  for(const item of located)
    if(!kept.some(prior=>samePosition(prior,item)))kept.push(item);
  return [...kept,...unlocated];
}
