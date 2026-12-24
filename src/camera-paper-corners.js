const area=points=>Math.abs(points.reduce((sum,point,index)=>{
  const next=points[(index+1)%points.length];
  return sum+point.x*next.y-next.x*point.y;
},0))/2;

export function validCameraCorners(points){
  if(points?.length!==4||points.some(point=>!Number.isFinite(point.x)||!Number.isFinite(point.y)||
      point.x<0||point.x>1||point.y<0||point.y>1))return false;
  if(points.some((point,index)=>{
    const next=points[(index+1)%4],after=points[(index+2)%4];
    return (next.x-point.x)*(after.y-next.y)-(next.y-point.y)*(after.x-next.x)<=.00001;
  }))return false;
  return area(points)>=.03;
}

export function selectCapturedPaperCorners(cameraCorners,preciseCorners){
  if(!validCameraCorners(cameraCorners))return preciseCorners||null;
  if(!validCameraCorners(preciseCorners))return cameraCorners;
  const largestShift=Math.max(...cameraCorners.map((point,index)=>
    Math.hypot(point.x-preciseCorners[index].x,point.y-preciseCorners[index].y)));
  const sizeRatio=Math.min(area(cameraCorners),area(preciseCorners))/
    Math.max(area(cameraCorners),area(preciseCorners));
  return largestShift>.07||sizeRatio<.82?cameraCorners:preciseCorners;
}

// Hold the outline through one noisy frame. A held outline is display-only:
// it must never trigger a shutter or override the full-resolution detection.
export function trackCameraCorners(previous,result){
  const prior=previous?.outline;
  const shift=(a,b)=>Math.max(...a.map((p,i)=>Math.hypot(p.x-b[i].x,p.y-b[i].y)));
  if(!validCameraCorners(result))
    return {outline:previous?.missing?null:prior??null,missing:true,capture:null};
  const distance=prior?shift(result,prior):Infinity;
  if(prior&&distance>.08&&(!previous.pending||shift(result,previous.pending)>.05))
    return {outline:prior,pending:result,capture:null};
  const weight=distance<.015?.32:distance<.08?.72:1;
  const outline=weight===1?result:result.map((p,i)=>({
    x:prior[i].x+(p.x-prior[i].x)*weight,y:prior[i].y+(p.y-prior[i].y)*weight
  }));
  return {outline,capture:outline};
}
