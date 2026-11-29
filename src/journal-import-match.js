// Relate database-localized library materials to the already segmented page.
// Coordinates are normalized before comparison because SAM and SIFT may use
// different resolutions of the same corrected image.
const area=box=>Math.max(0,box.x1-box.x0)*Math.max(0,box.y1-box.y0);
const overlap=(a,b)=>{
  const x=Math.max(0,Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0));
  const y=Math.max(0,Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0));
  const intersection=x*y;
  return intersection/Math.max(1e-9,Math.min(area(a),area(b)));
};
export function associateJournalMatches(candidates,result){
  if(!result?.width||!result?.height)return [];
  const assigned=new Set(),links=[];
  const located=(result.matches||[]).filter(item=>item.polygon?.length===4)
    .sort((a,b)=>Number(b.suggested)-Number(a.suggested)||b.score-a.score);
  for(const match of located){
    const xs=match.polygon.map(point=>point[0]/result.width);
    const ys=match.polygon.map(point=>point[1]/result.height);
    const box={x0:Math.min(...xs),y0:Math.min(...ys),x1:Math.max(...xs),y1:Math.max(...ys)};
    let best=null;
    for(const [index,candidate] of candidates.entries()){
      if(assigned.has(index))continue;
      const region=candidate.region||candidate;
      if(!region||![region.x,region.y,region.w,region.h].every(Number.isFinite))continue;
      const segment={x0:region.x,y0:region.y,x1:region.x+region.w,y1:region.y+region.h};
      const score=overlap(box,segment);
      if(score>.22&&(!best||score>best.score))best={candidateIndex:index,score};
    }
    if(best){assigned.add(best.candidateIndex);links.push({...best,assetId:match.assetId,
      suggested:match.suggested});}
  }
  for(const region of result.regions||[]){
    const [x0,y0,x1,y1]=region.bbox||[];
    if(![x0,y0,x1,y1].every(Number.isFinite)||!region.candidates?.length)continue;
    const box={x0:x0/result.width,y0:y0/result.height,
      x1:x1/result.width,y1:y1/result.height};
    let best=null;
    for(const [index,candidate] of candidates.entries()){
      if(assigned.has(index))continue;
      const source=candidate.region||candidate;
      if(!source||![source.x,source.y,source.w,source.h].every(Number.isFinite))continue;
      const segment={x0:source.x,y0:source.y,x1:source.x+source.w,y1:source.y+source.h};
      const score=overlap(box,segment);
      if(score>.35&&(!best||score>best.score))best={candidateIndex:index,score};
    }
    if(best){assigned.add(best.candidateIndex);links.push({...best,
      assetId:region.candidates[0].assetId,suggested:false,source:'segment'});}
  }
  return links;
}
