// A detected carrier can supply the paper between printed elements. Without
// one, keep the selected masks' union: the calibration paper between separate
// materials must stay transparent.
function paintMaskUnion(target,targetWidth,targetHeight,originX,originY,item){
  const {alpha,width:maskWidth,height:maskHeight}=item.mask;
  const drawWidth=item.drawWidth??maskWidth,drawHeight=item.drawHeight??maskHeight;
  for(let y=0;y<drawHeight;y++){
    const ty=item.y-originY+y;
    if(ty<0||ty>=targetHeight)continue;
    const sy=Math.min(maskHeight-1,Math.floor(y*maskHeight/drawHeight));
    for(let x=0;x<drawWidth;x++){
      const tx=item.x-originX+x;
      if(tx<0||tx>=targetWidth)continue;
      const sx=Math.min(maskWidth-1,Math.floor(x*maskWidth/drawWidth));
      const at=ty*targetWidth+tx;
      target[at]=Math.max(target[at],alpha[sy*maskWidth+sx]);
    }
  }
}

export function maskCoverage(inner,outer){
  const width=inner?.segmentationFrameWidth,height=inner?.segmentationFrameHeight;
  if(!width||!height||width!==outer?.segmentationFrameWidth||
     height!==outer?.segmentationFrameHeight||!inner.mask?.alpha||!outer.mask?.alpha)return 0;
  const ix=Math.round(inner.x*width),iy=Math.round(inner.y*height);
  const ox=Math.round(outer.x*width),oy=Math.round(outer.y*height);
  let total=0,covered=0;
  for(let y=0;y<inner.mask.height;y++)for(let x=0;x<inner.mask.width;x++){
    if(inner.mask.alpha[y*inner.mask.width+x]<128)continue;
    total++;
    const tx=ix+x-ox,ty=iy+y-oy;
    if(tx>=0&&ty>=0&&tx<outer.mask.width&&ty<outer.mask.height&&
       outer.mask.alpha[ty*outer.mask.width+tx]>=128)covered++;
  }
  return covered/Math.max(1,total);
}

function connectedMask(alpha,width,height){
  const first=alpha.findIndex(value=>value>=128);
  if(first<0)return false;
  const visited=new Uint8Array(alpha.length),queue=new Int32Array(alpha.length);
  visited[first]=1;queue[0]=first;
  let head=0,tail=1,solid=0;
  while(head<tail){
    const at=queue[head++];solid++;
    const x=at%width,y=(at-x)/width;
    if(x>0&&!visited[at-1]&&alpha[at-1]>=128){visited[at-1]=1;queue[tail++]=at-1;}
    if(x+1<width&&!visited[at+1]&&alpha[at+1]>=128){visited[at+1]=1;queue[tail++]=at+1;}
    if(y>0&&!visited[at-width]&&alpha[at-width]>=128){visited[at-width]=1;queue[tail++]=at-width;}
    if(y+1<height&&!visited[at+width]&&alpha[at+width]>=128){visited[at+width]=1;queue[tail++]=at+width;}
  }
  return solid===alpha.reduce((count,value)=>count+(value>=128),0);
}

function solidPixels(region){
  let count=0;
  for(const value of region.mask.alpha)if(value>=128)count++;
  return count;
}

const noCarrierMessage='没有检测到能覆盖这些区域的共同底纸；分离的素材不能凭外接框合成一件。请分别选择，或框选整张素材纸重新分割。';

export function mergeSamRegions(regions,indices,backgrounds=[],frame=null){
  const selected=[...new Set(indices)].sort((a,b)=>a-b),chosen=selected.map(index=>regions[index]);
  if(chosen.length<2||chosen.some(region=>!region?.mask?.alpha))throw Error('请至少选择两个已分割区域');
  const width=chosen[0].segmentationFrameWidth,height=chosen[0].segmentationFrameHeight;
  if(!Number.isInteger(width)||!Number.isInteger(height)){
    // Local CV masks use their own analysis raster. A merged material includes
    // the shared carrier between selections, so use one enclosing background
    // frame in the displayed image's coordinate system.
    const fw=frame?.width||1024,fh=frame?.height||1024;
    const x0=Math.max(0,Math.floor(Math.min(...chosen.map(item=>item.x))*fw)-Math.round(fw*.01));
    const y0=Math.max(0,Math.floor(Math.min(...chosen.map(item=>item.y))*fh)-Math.round(fh*.01));
    const x1=Math.min(fw,Math.ceil(Math.max(...chosen.map(item=>item.x+item.w))*fw)+Math.round(fw*.01));
    const y1=Math.min(fh,Math.ceil(Math.max(...chosen.map(item=>item.y+item.h))*fh)+Math.round(fh*.01));
    const outWidth=x1-x0,outHeight=y1-y0,alpha=new Uint8Array(outWidth*outHeight);
    for(const region of chosen)paintMaskUnion(alpha,outWidth,outHeight,x0,y0,{
      x:Math.round(region.x*fw),y:Math.round(region.y*fh),mask:region.mask,
      drawWidth:Math.max(1,Math.round(region.w*fw)),drawHeight:Math.max(1,Math.round(region.h*fh))});
    if(!connectedMask(alpha,outWidth,outHeight))throw Error(noCarrierMessage);
    return {x:x0/fw,y:y0/fh,w:outWidth/fw,h:outHeight/fh,
      pixels:alpha.reduce((count,value)=>count+(value>0),0),
      segmentationMethod:chosen[0].segmentationMethod,segmentationFailed:false,
      segmentationFrameWidth:fw,segmentationFrameHeight:fh,
      mask:{width:outWidth,height:outHeight,alpha,topologyPreserved:true},
      absorbedIndices:selected,splitSources:chosen,mergeBasis:'mask-union',manuallyMerged:true};
  }
  if(chosen.some(region=>
    region.segmentationFrameWidth!==width||region.segmentationFrameHeight!==height))
    throw Error('所选区域不在同一张分割图上');
  const box=region=>({x:Math.round(region.x*width),y:Math.round(region.y*height),
    width:region.mask.width,height:region.mask.height,alpha:region.mask.alpha});
  const chosenBoxes=chosen.map(box);
  const contains=(outer,inner)=>{
    const overlap=Math.max(0,Math.min(outer.x+outer.width,inner.x+inner.width)-Math.max(outer.x,inner.x))*
      Math.max(0,Math.min(outer.y+outer.height,inner.y+inner.height)-Math.max(outer.y,inner.y));
    return overlap>=inner.width*inner.height*.9;
  };
  const carrier=backgrounds.filter(item=>item?.mask?.alpha&&
    item.segmentationFrameWidth===width&&item.segmentationFrameHeight===height&&
    item.x>.01&&item.y>.01&&item.x+item.w<.99&&item.y+item.h<.99&&
    item.w*item.h<.65&&chosen.every(child=>maskCoverage(child,item)>=.7))
    .sort((a,b)=>solidPixels(a)-solidPixels(b))[0]||null;
  const carrierBox=carrier?box(carrier):null;
  const allBoxes=regions.map(box);
  const absorbedIndices=carrier?regions.flatMap((item,index)=>
    contains(carrierBox,allBoxes[index])&&maskCoverage(item,carrier)>=.7?[index]:[]):selected;
  const x0=carrier?carrierBox.x:Math.max(0,Math.min(...chosenBoxes.map(item=>item.x))-Math.round(width*.01));
  const y0=carrier?carrierBox.y:Math.max(0,Math.min(...chosenBoxes.map(item=>item.y))-Math.round(height*.01));
  const x1=carrier?carrierBox.x+carrierBox.width:Math.min(width,Math.max(...chosenBoxes.map(item=>item.x+item.width))+Math.round(width*.01));
  const y1=carrier?carrierBox.y+carrierBox.height:Math.min(height,Math.max(...chosenBoxes.map(item=>item.y+item.height))+Math.round(height*.01));
  const outWidth=x1-x0,outHeight=y1-y0,alpha=new Uint8Array(outWidth*outHeight);
  if(carrier){
    paintMaskUnion(alpha,outWidth,outHeight,x0,y0,{...carrierBox,mask:{
      width:carrierBox.width,height:carrierBox.height,alpha:carrierBox.alpha}});
    for(const index of absorbedIndices){
      const item=allBoxes[index];
      paintMaskUnion(alpha,outWidth,outHeight,x0,y0,{...item,mask:{
        width:item.width,height:item.height,alpha:item.alpha}});
    }
  }else for(const item of chosenBoxes)paintMaskUnion(alpha,outWidth,outHeight,x0,y0,{
    ...item,mask:{width:item.width,height:item.height,alpha:item.alpha}});
  if(!carrier&&!connectedMask(alpha,outWidth,outHeight))throw Error(noCarrierMessage);
  return {x:x0/width,y:y0/height,w:outWidth/width,h:outHeight/height,
    pixels:alpha.reduce((count,value)=>count+(value>0),0),
    segmentationMethod:chosen[0].segmentationMethod,segmentationFailed:false,
    segmentationFrameWidth:width,segmentationFrameHeight:height,
    mask:{width:outWidth,height:outHeight,alpha,topologyPreserved:true},
    absorbedIndices,splitSources:absorbedIndices.map(index=>regions[index]),
    mergeBasis:carrier?'sam-background':'mask-union',manuallyMerged:true};
}
