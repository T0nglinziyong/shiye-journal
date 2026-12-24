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

// Hold only the display through brief dropouts. Never pass stale corners to
// the shutter. At 160 ms per sample a new target must persist for ~320 ms.
export function trackCameraCorners(previous,result){
  const prior=previous?.outline;
  const shift=(a,b)=>Math.max(...a.map((p,i)=>Math.hypot(p.x-b[i].x,p.y-b[i].y)));
  const lost=(previous?.lost||0)+1;
  if(!validCameraCorners(result))
    return {outline:lost<4?prior??null:null,lost,capture:null};
  if(!prior)return {outline:result,capture:result};
  const distance=shift(result,prior);
  if(distance>.045){
    const streak=previous.pending&&shift(result,previous.pending)<.035?previous.streak+1:1;
    if(streak<3)return {outline:lost<6?prior:null,lost,pending:result,streak,capture:null};
    return {outline:result,capture:result,changed:true};
  }
  // Ignore sub-pixel flutter, then follow deliberate motion progressively.
  const weight=Math.min(.64,Math.max(0,(distance-.004)*20));
  const outline=weight===0?prior:result.map((p,i)=>({
    x:prior[i].x+(p.x-prior[i].x)*weight,y:prior[i].y+(p.y-prior[i].y)*weight
  }));
  return {outline,capture:outline};
}
