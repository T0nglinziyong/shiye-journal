// Adapted from MeredyddKJones/scanner/js/detector.js with the author's permission.
// Live camera detection only; captured photos use Shiye's existing recognition path.
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const polygonArea=points=>Math.abs(points.reduce((sum,point,index)=>{
  const next=points[(index+1)%points.length];
  return sum+point.x*next.y-next.x*point.y;
},0))/2;
const contains=(point,quad)=>quad.reduce((inside,a,index)=>{
  const b=quad[(index+3)%quad.length];
  return (a.y>point.y)!==(b.y>point.y)&&
    point.x<(b.x-a.x)*(point.y-a.y)/(b.y-a.y)+a.x?!inside:inside;
},false);

function orderCorners(points){
  const bySum=[...points].sort((a,b)=>a.x+a.y-b.x-b.y),
    byDiff=[...points].sort((a,b)=>a.y-a.x-b.y+b.x);
  return [bySum[0],byDiff[0],bySum[3],byDiff[3]];
}

function scoreQuad(points,hullArea){
  const sides=points.map((point,index)=>distance(point,points[(index+1)%4]));
  if(Math.min(...sides)<1)return 0;
  const oppositeA=Math.min(sides[0],sides[2])/Math.max(sides[0],sides[2]),
    oppositeB=Math.min(sides[1],sides[3])/Math.max(sides[1],sides[3]);
  if(oppositeA<.45||oppositeB<.45)return 0;
  for(let index=0;index<4;index++){
    const previous=points[(index+3)%4],point=points[index],next=points[(index+1)%4],
      ax=previous.x-point.x,ay=previous.y-point.y,bx=next.x-point.x,by=next.y-point.y,
      cosine=(ax*bx+ay*by)/(Math.hypot(ax,ay)*Math.hypot(bx,by)),
      angle=Math.acos(Math.max(-1,Math.min(1,cosine)))*180/Math.PI;
    if(angle<40||angle>140)return 0;
  }
  const area=polygonArea(points),fit=area/hullArea;
  return fit<.75||fit>1.3?0:area*(.5+.5*Math.min(oppositeA,oppositeB));
}

function fitContour(cv,contour){
  const hull=new cv.Mat(),approx=new cv.Mat();
  try{
    cv.convexHull(contour,hull,false,true);
    const hullArea=cv.contourArea(hull),perimeter=cv.arcLength(hull,true);
    for(const tolerance of [.02,.035,.05]){
      cv.approxPolyDP(hull,approx,tolerance*perimeter,true);
      if(approx.rows!==4||!cv.isContourConvex(approx))continue;
      const points=orderCorners(Array.from({length:4},(_,index)=>({
        x:approx.data32S[index*2],y:approx.data32S[index*2+1]
      })));
      return {points,hullArea};
    }
    return null;
  }finally{hull.delete();approx.delete();}
}

export function detectScannerLiveQuad(cv,{pixels,width,height,focusPoint},own){
  const source=own(cv.matFromArray(height,width,cv.CV_8UC4,pixels)),
    gray=own(new cv.Mat()),edges=own(new cv.Mat()),
    kernel=own(cv.Mat.ones(3,3,cv.CV_8U));
  cv.cvtColor(source,gray,cv.COLOR_RGBA2GRAY);
  cv.GaussianBlur(gray,gray,new cv.Size(5,5),0);
  const frameArea=width*height,minArea=frameArea*.06,maxArea=frameArea*.98,
    candidates=[];
  for(const [low,high] of [[75,200],[30,120],[15,60]]){
    cv.Canny(gray,edges,low,high);
    cv.dilate(edges,edges,kernel,new cv.Point(-1,-1),2);
    const contours=new cv.MatVector(),hierarchy=new cv.Mat();
    try{
      cv.findContours(edges,contours,hierarchy,cv.RETR_EXTERNAL,cv.CHAIN_APPROX_SIMPLE);
      for(let index=0;index<contours.size();index++){
        const contour=contours.get(index);
        try{
          const area=cv.contourArea(contour);
          if(area<=minArea||area>=maxArea)continue;
          const fitted=fitContour(cv,contour);
          if(!fitted||area/fitted.hullArea<=.7)continue;
          const score=scoreQuad(fitted.points,fitted.hullArea);
          if(score>0)candidates.push({points:fitted.points,score,area:polygonArea(fitted.points)});
        }finally{contour.delete();}
      }
    }finally{contours.delete();hierarchy.delete();}
    if(candidates.length)break;
  }
  if(!candidates.length)return null;
  let choices=candidates;
  if(Number.isFinite(focusPoint?.x)&&Number.isFinite(focusPoint?.y)){
    const focus={x:focusPoint.x*width,y:focusPoint.y*height},
      containing=candidates.filter(candidate=>contains(focus,candidate.points));
    if(containing.length)choices=containing.sort((a,b)=>a.area-b.area).slice(0,1);
    else{
      const nearby=candidates.map(candidate=>({candidate,distance:Math.hypot(
        candidate.points.reduce((sum,p)=>sum+p.x,0)/4-focus.x,
        candidate.points.reduce((sum,p)=>sum+p.y,0)/4-focus.y)}))
        .sort((a,b)=>a.distance-b.distance)[0];
      if(!nearby||nearby.distance>.3*Math.hypot(width,height))return null;
      choices=[nearby.candidate];
    }
  }
  const best=choices.reduce((winner,candidate)=>candidate.score>winner.score?candidate:winner);
  return best.points.map(point=>({x:point.x/width,y:point.y/height}));
}
