// Adapted from MeredyddKJones/scanner/js/detector.js with the author's permission.
// Live camera detection only; captured photos use Shiye's existing recognition path.
import {orderPaperCorners as orderCorners} from './paper-quad-optimized.js';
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

// A book spine or a calendar binding can interrupt the closed contour.
// Recover long, independently supported sides, then test their intersections.
function pageFromLines(cv,edges,width,height,own){
  const lines=own(new cv.Mat()),short=Math.min(width,height);
  cv.HoughLinesP(edges,lines,1,Math.PI/180,Math.round(short*.12),short*.26,short*.045);
  const sides=[[],[],[],[]];
  const segments=lines.data32S;
  if(!segments)return null;
  for(let i=0;i<segments.length;i+=4){
    const [x,y,u,v]=segments.subarray(i,i+4);
    const dx=u-x,dy=v-y,horizontal=Math.abs(dx)>Math.abs(dy);
    const slope=horizontal?dy/dx:dx/dy;
    if(Math.abs(slope)>.55)continue;
    const intercept=horizontal?y-slope*x:x-slope*y;
    const pos=horizontal?(intercept+slope*width/2)/height:(intercept+slope*height/2)/width;
    if(pos<.012||pos>.988||Math.abs(pos-.5)<.07)continue;
    const length=horizontal?Math.abs(dx)/width:Math.abs(dy)/height;
    const side=horizontal?(pos<.5?0:2):(pos<.5?3:1);
    sides[side].push({slope,intercept,rank:length+.55*Math.abs(pos-.5)});
  }
  for(const group of sides){
    if(!group.length)return null;
    group.sort((a,b)=>b.rank-a.rank);
    group.splice(5);
  }
  function intersection(h,v){
    const x=(v.intercept+h.intercept*v.slope)/(1-v.slope*h.slope);
    return {x,y:h.intercept+h.slope*x};
  }
  const data=edges.data;
  function support(a,b){
    const dx=b.x-a.x,dy=b.y-a.y,step=Math.abs(dx)>Math.abs(dy)?width:1;
    let count=0;
    for(let i=0;i<48;i++){
      const t=(i+.5)/48,index=Math.round(a.x+t*dx)+Math.round(a.y+t*dy)*width;
      if(data[index]||data[index-step]||data[index+step]||data[index-step*2]||data[index+step*2])count++;
    }
    return count/48;
  }
  let best=null;
  for(const top of sides[0])for(const right of sides[1])
    for(const bottom of sides[2])for(const left of sides[3]){
      const points=[intersection(top,left),intersection(top,right),intersection(bottom,right),intersection(bottom,left)];
      if(points.some(p=>p.x<2||p.y<2||p.x>=width-2||p.y>=height-2))continue;
      const area=polygonArea(points);
      if(area<width*height*.18)continue;
      const geometry=scoreQuad(points,area);
      if(!geometry)continue;
      const hits=points.map((a,i)=>support(a,points[(i+1)%4]));
      const mean=hits.reduce((sum,x)=>sum+x,0)/4;
      if(Math.min(...hits)<.48||mean<.72)continue;
      // Separate lines need more support than a continuous contour.
      const score=geometry*mean*.74;
      if(!best||score>best.score)best={points,area,score};
    }
  return best;
}

export function detectScannerLiveQuad(cv,{pixels,width,height,focusPoint},own){
  const source=own(cv.matFromArray(height,width,cv.CV_8UC4,pixels)),
    gray=own(new cv.Mat()),edges=own(new cv.Mat()),
    kernel=own(cv.Mat.ones(3,3,cv.CV_8U));
  cv.cvtColor(source,gray,cv.COLOR_RGBA2GRAY);
  cv.GaussianBlur(gray,gray,new cv.Size(5,5),0);
  const frameArea=width*height,minArea=frameArea*.06,maxArea=frameArea*.98,
    candidates=[];
  for(const [low,high] of [[45,140],[12,55]]){
    cv.Canny(gray,edges,low,high);
    const joined=own(new cv.Mat());
    cv.dilate(edges,joined,kernel,new cv.Point(-1,-1),2);
    const contours=new cv.MatVector(),hierarchy=new cv.Mat();
    try{
      cv.findContours(joined,contours,hierarchy,cv.RETR_LIST,cv.CHAIN_APPROX_SIMPLE);
      for(let index=0;index<contours.size();index++){
        const contour=contours.get(index);
        try{
          const area=cv.contourArea(contour);
          if(area<=minArea||area>=maxArea)continue;
          const fitted=fitContour(cv,contour);
          if(fitted?.points.some(p=>p.x<2||p.y<2||p.x>=width-2||p.y>=height-2))continue;
          if(!fitted||area/fitted.hullArea<=.7)continue;
          const score=scoreQuad(fitted.points,fitted.hullArea);
          if(score>0)candidates.push({points:fitted.points,score,area:polygonArea(fitted.points)});
        }finally{contour.delete();}
      }
    }finally{contours.delete();hierarchy.delete();}
  }
  // Closed contours are preferable when a complete large sheet is visible.
  if(!candidates.some(c=>c.area>=frameArea*.46)){
    const page=pageFromLines(cv,edges,width,height,own);
    if(page)candidates.push(page);
  }
  if(!candidates.length)return null;
  // A small inset is more often a print than the page. A deliberate tap
  // still allows small documents, including cards inside a larger spread.
  let choices=candidates.filter(c=>c.area>=frameArea*.18&&c.score>=c.area*.56);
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
  if(!choices.length)return null;
  const best=choices.reduce((winner,candidate)=>candidate.score>winner.score?candidate:winner);
  return best.points.map(point=>({x:point.x/width,y:point.y/height}));
}
