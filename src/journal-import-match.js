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
const intersection=(a,b)=>Math.max(0,Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0))*
  Math.max(0,Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0));
const normalized=(candidate)=>{
  const r=candidate.region||candidate;
  return r&&[r.x,r.y,r.w,r.h].every(Number.isFinite)?
    {x0:r.x,y0:r.y,x1:r.x+r.w,y1:r.y+r.h}:null;
};
const imageBox=(bbox,result)=>bbox?.length===4&&bbox.every(Number.isFinite)?
  {x0:bbox[0]/result.width,y0:bbox[1]/result.height,
    x1:bbox[2]/result.width,y1:bbox[3]/result.height}:null;
const highlight=(region,result,box)=>{
  if(!Array.isArray(region.rgbMedian)||!box)return false;
  const rgb=region.rgbMedian,ratio=(box.x1-box.x0)/Math.max(1e-9,box.y1-box.y0);
  if(ratio<4||Math.max(...rgb)-Math.min(...rgb)<25||area(box)>.025)return false;
  return (result.textBoxes||[]).some(item=>{
    const textBox=imageBox(item.bbox,result);
    return item.confidence>=.5&&textBox&&intersection(box,textBox)/Math.max(area(box),1e-9)>.42;
  });
};

// A page candidate is not automatically inventory. Recognized library pieces,
// OCR text and geometric marks each have their own editable layer type. Keep
// uncertain regions reviewable instead of silently discarding them.
export function classifyJournalCandidates(candidates,result,matchChoice={}){
  const boxes=candidates.map(normalized),kinds=boxes.map(()=> 'new');
  for(const [index,box] of boxes.entries()){
    if(!box){kinds[index]='fragment';continue;}
    if(matchChoice[index]){kinds[index]='matched';continue;}
    const shape=(result?.regions||[]).some(region=>{
      const found=imageBox(region.bbox,result);
      return found&&(region.regularShape==='circle'||highlight(region,result,found))&&
        overlap(box,found)>.76&&
        Math.min(area(box),area(found))/Math.max(area(box),area(found))>.55;
    });
    if(shape){kinds[index]='shape';continue;}
    const surface=(result?.regions||[]).some(region=>{
      const found=imageBox(region.bbox,result);
      if(!found||!Array.isArray(region.rgbMedian)||!Array.isArray(result.pageColor)||
        Math.min(...region.rgbMedian)<200||
        area(box)<.015||overlap(box,found)<.85||
        Math.min(area(box),area(found))/Math.max(area(box),area(found))<.7||
        Math.max(...region.rgbMedian.map((value,channel)=>Math.abs(value-result.pageColor[channel])))>23)
        return false;
      return (result.textBoxes||[]).filter(item=>{
        const textBox=imageBox(item.bbox,result);
        return item.confidence>=.6&&textBox&&intersection(box,textBox)/Math.max(area(textBox),1e-9)>.8;
      }).length>=3;
    });
    if(surface){kinds[index]='surface';continue;}
    const text=(result?.textBoxes||[]).some(item=>{
      if(item.confidence<.7)return false;
      const found=imageBox(item.bbox,result);
      return found&&intersection(box,found)/Math.max(area(box),1e-9)>.55&&
        area(found)/Math.max(area(box),1e-9)>.42;
    });
    if(text){kinds[index]='text';continue;}
    if(area(box)<.00035)kinds[index]='fragment';
  }
  // SAM often returns near-identical nested masks. This removes only peers of
  // comparable size; a small sticker placed on a larger card stays independent.
  const kept=[];
  const colorOf=box=>{
    const region=result?.regions?.find(item=>{
      const found=imageBox(item.bbox,result);
      return found&&overlap(box,found)>.9&&
        Math.min(area(box),area(found))/Math.max(area(box),area(found))>.7;
    });
    return region?.rgbMedian;
  };
  const matchedBoxes=boxes.flatMap((box,index)=>kinds[index]==='matched'?[{box,color:colorOf(box)}]:[]);
  for(const assetId of Object.values(matchChoice||{})){
    const match=result?.matches?.find(item=>item.assetId===assetId&&item.polygon?.length===4);
    if(!match)continue;
    const xs=match.polygon.map(point=>point[0]/result.width),ys=match.polygon.map(point=>point[1]/result.height);
    const linkedIndex=Object.entries(matchChoice).find(([,id])=>id===assetId)?.[0];
    matchedBoxes.push({box:{x0:Math.min(...xs),y0:Math.min(...ys),x1:Math.max(...xs),y1:Math.max(...ys)},
      color:colorOf(boxes[Number(linkedIndex)])});
  }
  for(const index of boxes.map((_,i)=>i).sort((a,b)=>area(boxes[b]||{x0:0,x1:0,y0:0,y1:0})-
    area(boxes[a]||{x0:0,x1:0,y0:0,y1:0}))){
    if(kinds[index]!=='new')continue;
    const box=boxes[index];
    const color=colorOf(box);
    if(matchedBoxes.some(parent=>color&&parent.color&&
      Math.max(...color.map((value,channel)=>Math.abs(value-parent.color[channel])))<=60&&
      intersection(box,parent.box)/Math.max(area(box),1e-9)>.77&&
      area(box)/Math.max(area(parent.box),1e-9)<.16))kinds[index]='fragment';
    else if(kept.some(other=>overlap(box,boxes[other])>.87&&
      area(box)/Math.max(area(boxes[other]),1e-9)>.56))kinds[index]='fragment';
    else kept.push(index);
  }
  return kinds;
}

export function journalPageAnnotations(candidates,result){
  if(!result?.width||!result?.height)return {texts:[],shapes:[]};
  const occupied=candidates.filter(candidate=>candidate.selected).map(normalized).filter(Boolean);
  for(const candidate of candidates){
    if(!candidate.selected||!candidate.matchedAssetId)continue;
    const match=result.matches?.find(item=>item.assetId===candidate.matchedAssetId&&
      item.polygon?.length===4);
    if(!match)continue;
    const xs=match.polygon.map(point=>point[0]/result.width),
      ys=match.polygon.map(point=>point[1]/result.height);
    occupied.push({x0:Math.min(...xs),y0:Math.min(...ys),x1:Math.max(...xs),y1:Math.max(...ys)});
  }
  const uncovered=box=>!occupied.some(other=>intersection(box,other)/Math.max(area(box),1e-9)>.72);
  const texts=(result.textBoxes||[]).filter(item=>item.confidence>=.7).map(item=>{
    const box=imageBox(item.bbox,result);return box&&uncovered(box)?{...item,box}:null;
  }).filter(Boolean);
  const shapes=(result.regions||[]).filter(region=>region.regularShape==='circle'||
    highlight(region,result,imageBox(region.bbox,result)))
    .map(region=>{const box=imageBox(region.bbox,result);
      return box&&uncovered(box)?{box,rgb:region.rgbMedian,
        kind:region.regularShape==='circle'?'circle':'highlight'}:null;
    }).filter(Boolean);
  return {texts,shapes};
}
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
      assetId:region.candidates[0].assetId,matchScore:region.candidates[0].score,
      suggested:false,source:'segment'});}
  }
  return links;
}
