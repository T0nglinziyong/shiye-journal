import * as cv from '@banou/opencv-wasm';
import wasmUrl from '@banou/opencv-wasm/opencv_js.wasm?url';
import projectionUrl from './data/quick-sift-projections.bin?url';
import {siftVisualWords,unpackIndexedSift} from './quick-sift-feature.js';

let projectionBytes,page=null,matcher=null,training=null;
const release=value=>{try{value?.delete?.();}catch{}};
function close(){release(matcher);release(training);release(page?.descriptors);matcher=training=page=null;}
async function ready(){
  await cv.initOpenCV({wasmUrl});
  projectionBytes??=await (await fetch(projectionUrl)).arrayBuffer();
}
function grayPixels(pixels){
  const out=new Uint8Array(pixels.length/4);
  for(let i=0,j=0;j<out.length;i+=4,j++){
    const alpha=pixels[i+3]/255;
    out[j]=Math.round(alpha*(.299*pixels[i]+.587*pixels[i+1]+.114*pixels[i+2])+(1-alpha)*255);
  }
  return out;
}
function prepare({pixels,width,height}){
  close();
  const image=cv.matFromArray(height,width,cv.CV_8UC1,grayPixels(pixels)),mask=new cv.Mat(),
    keys=new cv.KeyPointVector(),descriptors=new cv.Mat(),detector=cv.SIFT.create(5000,3,.015);
  if(!detector)throw Error('本机 SIFT 引擎不可用');
  try{
    detector.detectAndCompute(image,mask,keys,descriptors);
    const points=new Float32Array(keys.size()*2);
    for(let i=0;i<keys.size();i++){const point=keys.get(i);points[2*i]=point.pt.x;points[2*i+1]=point.pt.y;release(point);}
    const words=siftVisualWords(descriptors.data32F.slice(),projectionBytes);
    if(descriptors.rows>=2){
      matcher=new cv.FlannBasedMatcher();training=new cv.MatVector();training.push_back(descriptors);
      matcher.add(training);matcher.train();
    }
    page={width,height,points,descriptors};
    return {width,height,keypoints:descriptors.rows,words};
  }catch(error){close();release(descriptors);throw error;}
  finally{release(image);release(mask);release(keys);release(detector);}
}
function validQuad(polygon,width,height){
  if(polygon.some(p=>!p.every(Number.isFinite)||p[0]<-.15*width||p[0]>1.15*width||p[1]<-.15*height||p[1]>1.15*height))return false;
  let twiceArea=0,sign=0;
  for(let i=0;i<4;i++){
    const a=polygon[i],b=polygon[(i+1)%4],c=polygon[(i+2)%4];
    twiceArea+=a[0]*b[1]-a[1]*b[0];
    const cross=(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);
    if(Math.abs(cross)<1)return false;
    if(sign&&Math.sign(cross)!==sign)return false;sign=Math.sign(cross);
  }
  const area=Math.abs(twiceArea)/2;
  return area>=80&&area<=.85*width*height;
}
function matchOne({asset_id:assetId,feature}){
  if(!page||!matcher)return null;
  const indexed=unpackIndexedSift(feature);
  if(indexed.count<4)return null;
  const query=cv.matFromArray(indexed.count,128,cv.CV_32FC1,indexed.descriptors),pairs=new cv.DMatchVectorVector();
  try{
    matcher.knnMatch1(query,pairs,2);
    const source=[],target=[];
    for(let i=0;i<pairs.size();i++){
      const pair=pairs.get(i);
      try{
        if(pair.size()<2)continue;
        const first=pair.get(0),second=pair.get(1);
        try{if(first.distance>=.72*second.distance)continue;
          source.push(indexed.points[2*first.queryIdx],indexed.points[2*first.queryIdx+1]);
          target.push(page.points[2*first.trainIdx],page.points[2*first.trainIdx+1]);
        }finally{release(first);release(second);}
      }finally{release(pair);}
    }
    if(source.length<10)return null;
    const from=cv.matFromArray(source.length/2,1,cv.CV_32FC2,Float32Array.from(source)),
      to=cv.matFromArray(target.length/2,1,cv.CV_32FC2,Float32Array.from(target)),mask=new cv.Mat();
    let transform;
    try{
      transform=cv.findHomography(from,to,cv.RANSAC,5,mask,3000,.995);
      if(!transform||transform.empty())return null;
      let inliers=0,minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
      const unique=new Set();
      for(let i=0;i<source.length/2;i++)if(mask.data[i]){
        inliers++;const x=source[2*i],y=source[2*i+1];
        minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
        unique.add(`${Math.round(x)},${Math.round(y)}`);
      }
      const ratio=inliers/(source.length/2),coverage=(maxX-minX)*(maxY-minY)/(indexed.width*indexed.height);
      const broad=inliers>=12&&unique.size>=10&&ratio>=.3&&coverage>=.2;
      if(inliers<5||coverage<.015||ratio<.4&&!broad)return null;
      const corners=cv.matFromArray(4,1,cv.CV_32FC2,Float32Array.from([0,0,indexed.width,0,
        indexed.width,indexed.height,0,indexed.height])),warped=new cv.Mat();
      try{
        cv.perspectiveTransform(corners,warped,transform);
        const polygon=Array.from({length:4},(_,i)=>[warped.data32F[2*i],warped.data32F[2*i+1]]);
        if(!validQuad(polygon,page.width,page.height))return null;
        const geometryScore=inliers*ratio*Math.min(1,coverage/.12);
        if(geometryScore<3)return null;
        return {assetId,polygon,inliers,inlierRatio:ratio,sourceCoverage:coverage,
          geometryScore,score:Math.min(1,geometryScore/20),matchSource:'local-sift'};
      }finally{release(corners);release(warped);}
    }finally{release(from);release(to);release(mask);release(transform);}
  }finally{release(query);release(pairs);}
}
self.onmessage=async({data})=>{
  const {id,operation,parameters}=data;
  try{
    if(operation!=='close')await ready();
    const result=operation==='prepare'?prepare(parameters):operation==='match'?
      {matches:parameters.candidates.map(candidate=>{
        try{return matchOne(candidate);}catch{return null;}
      }).filter(Boolean)}:operation==='close'?(close(),{closed:true}):null;
    self.postMessage({id,result});
  }catch(error){self.postMessage({id,error:error?.message||String(error)});}
};
