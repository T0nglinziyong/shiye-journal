// All thresholds are screen pixels, independent of zoom and pointer density.
export function snapsToStart(points,scale){
  if(points.length<4)return false;
  const start=points[0],end=points.at(-1);
  let span=0;
  for(const p of points)span=Math.max(span,Math.hypot(p.x-start.x,p.y-start.y)*scale);
  return span>8&&Math.hypot(start.x-end.x,start.y-end.y)*scale<=Math.min(span*.45,Math.max(18,Math.min(44,span*.1)));
}
export function cutStroke(points,scale=1){
  if(points.length<3)return points;
  // Iterative Ramer–Douglas–Peucker. Reserve room for the closing segment.
  let tolerance=1/scale;
  for(;;){
    const keep=new Set([0,points.length-1]),stack=[[0,points.length-1]];
    while(stack.length&&keep.size<=240){
      const [a,b]=stack.pop(),p=points[a],dx=points[b].x-p.x,dy=points[b].y-p.y;
      let far=tolerance*tolerance,pivot=-1;
      for(let i=a+1;i<b;i++){
        const x=points[i].x-p.x,y=points[i].y-p.y;
        const t=Math.max(0,Math.min(1,(x*dx+y*dy)/(dx*dx+dy*dy||1)));
        const d=(x-t*dx)**2+(y-t*dy)**2;
        if(d>far){far=d;pivot=i;}
      }
      if(pivot>=0){keep.add(pivot);stack.push([a,pivot],[pivot,b]);}
    }
    if(keep.size<=240)return [...keep].sort((a,b)=>a-b).map(i=>points[i]);
    tolerance*=1.4;
  }
}
