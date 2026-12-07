// Local, hit-only material localization. The worker keeps only the current
// page's ORB descriptors; no photo or descriptor leaves the browser.
let page=null;
const release=value=>{try{value?.delete?.();}catch{}};
export function closeQuickPage(){
  if(!page)return;
  for(const value of [page.orb,page.points,page.descriptors,page.gray,page.rgba])release(value);
  page=null;
}
export function prepareQuickPage(cv,{pixels,width,height}){
  closeQuickPage();
  const rgba=cv.matFromArray(height,width,cv.CV_8UC4,pixels),gray=new cv.Mat(),
    points=new cv.KeyPointVector(),descriptors=new cv.Mat(),orb=new cv.ORB(3200,1.2,8,19,0,2,cv.ORB_HARRIS_SCORE,31,12);
  try{
    cv.cvtColor(rgba,gray,cv.COLOR_RGBA2GRAY);
    const mask=new cv.Mat();
    try{orb.detectAndCompute(gray,mask,points,descriptors);}finally{mask.delete();}
    page={rgba,gray,points,descriptors,orb,width,height};
    return {width,height,keypoints:points.size()};
  }catch(error){for(const value of [rgba,gray,points,descriptors,orb])release(value);throw error;}
}
const polygonArea=points=>Math.abs(points.reduce((total,p,i)=>{
  const q=points[(i+1)%points.length];return total+p[0]*q[1]-p[1]*q[0];
},0))/2;
const validPolygon=(points,width,height)=>{
  if(points.length!==4||points.some(([x,y])=>!Number.isFinite(x)||!Number.isFinite(y)||
    x<-.08*width||y<-.08*height||x>1.08*width||y>1.08*height))return false;
  const signs=points.map((a,i)=>{const b=points[(i+1)%4],c=points[(i+2)%4];
    return Math.sign((b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]));});
  const area=polygonArea(points)/(width*height);
  return signs.every(sign=>sign===signs[0]&&sign!==0)&&area>.00015&&area<.6;
};
function matchOne(cv,template){
  const temporary=[],own=value=>(temporary.push(value),value);
  try{
    const rgba=own(cv.matFromArray(template.height,template.width,cv.CV_8UC4,template.pixels)),
      gray=own(new cv.Mat()),mask=own(cv.matFromArray(template.height,template.width,cv.CV_8UC1,
        Uint8Array.from({length:template.width*template.height},(_,i)=>template.pixels[i*4+3]))),
      points=own(new cv.KeyPointVector()),
      descriptors=own(new cv.Mat());
    cv.cvtColor(rgba,gray,cv.COLOR_RGBA2GRAY);
    cv.threshold(mask,mask,35,255,cv.THRESH_BINARY);
    page.orb.detectAndCompute(gray,mask,points,descriptors);
    if(descriptors.rows>=10&&page.descriptors.rows>=10){
      const matcher=own(new cv.BFMatcher(cv.NORM_HAMMING,false)),pairs=own(new cv.DMatchVectorVector());
      matcher.knnMatch(descriptors,page.descriptors,pairs,2);
      const good=[];
      for(let i=0;i<pairs.size();i++){
        const pair=own(pairs.get(i));if(pair.size()<2)continue;
        const first=pair.get(0),second=pair.get(1);
        if(first.distance<.74*second.distance&&first.distance<65)good.push(first);
      }
      if(good.length>=9){
        const source=[],target=[];
        for(const match of good){const a=points.get(match.queryIdx).pt,b=page.points.get(match.trainIdx).pt;
          source.push(a.x,a.y);target.push(b.x,b.y);}
        const from=own(cv.matFromArray(good.length,1,cv.CV_32FC2,source)),
          to=own(cv.matFromArray(good.length,1,cv.CV_32FC2,target)),
          inlierMask=own(new cv.Mat());
        let homography;
        try{homography=own(cv.findHomography(from,to,cv.RANSAC,4,inlierMask));}
        catch{/* repeated patterns may be degenerate; try pixel evidence */}
        if(homography&&!homography.empty()){
          const inlierIndices=[];
          for(let i=0;i<good.length;i++)if(inlierMask.data[i])inlierIndices.push(i);
          const inliers=inlierIndices.length,ratio=inliers/good.length;
          const xs=inlierIndices.map(i=>source[2*i]),ys=inlierIndices.map(i=>source[2*i+1]);
          const coverage=inliers?(Math.max(...xs)-Math.min(...xs))*(Math.max(...ys)-Math.min(...ys))/
            (template.width*template.height):0;
          if(inliers>=9&&ratio>=.3&&coverage>=.035){
            const corners=own(cv.matFromArray(4,1,cv.CV_32FC2,[0,0,template.width,0,
              template.width,template.height,0,template.height])),warped=own(new cv.Mat());
            cv.perspectiveTransform(corners,warped,homography);
            const polygon=Array.from({length:4},(_,i)=>[warped.data32F[i*2],warped.data32F[i*2+1]]);
            if(validPolygon(polygon,page.width,page.height)){
              const geometryScore=inliers*ratio*Math.min(1,coverage/.2);
              return {assetId:template.assetId,polygon,inliers,inlierRatio:ratio,
                sourceCoverage:coverage,geometryScore,score:Math.min(1,geometryScore/35),
                matchSource:'local-orb'};
            }
          }
        }
      }
    }
    return matchByPixels(cv,template,gray,mask,own);
  }finally{for(const item of temporary.reverse())release(item);}
}
function matchByPixels(cv,template,gray,mask,own){
  const expected=Number(template.expectedWidth)||0;
  const base=expected>20?expected/template.width:1;
  const scales=expected>20?[base*.85,base,base*1.15]:[.4,.6,.8,1];
  let best=null;
  for(const scale of scales){
    const width=Math.round(template.width*scale),height=Math.round(template.height*scale);
    if(width<24||height<24||width>page.width*.7||height>page.height*.7)continue;
    const resized=own(new cv.Mat()),resizedMask=own(new cv.Mat()),result=own(new cv.Mat());
    cv.resize(gray,resized,new cv.Size(width,height),0,0,scale<1?cv.INTER_AREA:cv.INTER_LINEAR);
    cv.resize(mask,resizedMask,new cv.Size(width,height),0,0,cv.INTER_NEAREST);
    if(cv.countNonZero(resizedMask)<width*height*.12)continue;
    cv.matchTemplate(page.gray,resized,result,cv.TM_CCOEFF_NORMED,resizedMask);
    const found=cv.minMaxLoc(result),correlation=Math.min(1,found.maxVal);
    if(!Number.isFinite(correlation)||correlation<.78||best&&correlation<=best.score)continue;
    // CCOEFF is unstable for pale, nearly constant paper: a flat white patch
    // can report a perfect 1.0 correlation. Verify actual masked pixel error.
    const error=own(new cv.Mat());
    cv.matchTemplate(page.gray,resized,error,cv.TM_SQDIFF_NORMED,resizedMask);
    const mismatch=error.data32F[found.maxLoc.y*error.cols+found.maxLoc.x];
    if(!Number.isFinite(mismatch)||mismatch>.12)continue;
    const score=Math.min(correlation,1-mismatch);
    const {x,y}=found.maxLoc;
    best={assetId:template.assetId,polygon:[[x,y],[x+width,y],[x+width,y+height],[x,y+height]],
      score,matchSource:'local-template',inliers:0,inlierRatio:0,sourceCoverage:0,
      geometryScore:0,localConfidence:score};
  }
  return best;
}
export function matchQuickTemplates(cv,{templates}){
  if(!page)throw Error('本机匹配页面尚未准备');
  return {matches:templates.map(template=>matchOne(cv,template)).filter(Boolean),
    width:page.width,height:page.height};
}
