export function visibleImageBounds(element){
  const width=element.naturalWidth||element.width,height=element.naturalHeight||element.height;
  if(!width||!height)return null;
  const fallback={width,height,x:0,y:0,visibleWidth:width,visibleHeight:height};
  try{
    const scale=Math.min(1,384/Math.max(width,height)),canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
    const context=canvas.getContext('2d',{willReadFrequently:true});
    context.drawImage(element,0,0,canvas.width,canvas.height);
    const alpha=context.getImageData(0,0,canvas.width,canvas.height).data;
    let left=canvas.width,top=canvas.height,right=0,bottom=0;
    const outline=[];
    for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){
      if(alpha[(y*canvas.width+x)*4+3]<16)continue;
      left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x+1);bottom=Math.max(bottom,y+1);
      if(x===0||y===0||x===canvas.width-1||y===canvas.height-1||
        alpha[(y*canvas.width+x-1)*4+3]<16||alpha[(y*canvas.width+x+1)*4+3]<16||
        alpha[((y-1)*canvas.width+x)*4+3]<16||alpha[((y+1)*canvas.width+x)*4+3]<16)
        outline.push((x+.5)*width/canvas.width,(y+.5)*height/canvas.height);
    }
    if(right<=left||bottom<=top)return fallback;
    return {width,height,x:left*width/canvas.width,y:top*height/canvas.height,
      visibleWidth:(right-left)*width/canvas.width,visibleHeight:(bottom-top)*height/canvas.height,
      outline};
  }catch{return fallback;}
}

const tickStep=millimetersPerPixel=>{
  const desired=millimetersPerPixel*12;
  const base=10**Math.floor(Math.log10(Math.max(desired,.001)));
  return [1,2,5,10].map(value=>value*base).find(value=>value>=desired)||10*base;
};

export function materialPreviewGeometry(bounds,panelWidth,panelHeight,rotation,widthMM,heightMM){
  if(!bounds||!panelWidth||!panelHeight)return null;
  const angle=rotation*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle),
    centerX=bounds.x+bounds.visibleWidth/2,centerY=bounds.y+bounds.visibleHeight/2;
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  const points=bounds.outline?.length?bounds.outline:[
    bounds.x,bounds.y,bounds.x+bounds.visibleWidth,bounds.y,
    bounds.x,bounds.y+bounds.visibleHeight,bounds.x+bounds.visibleWidth,bounds.y+bounds.visibleHeight];
  for(let i=0;i<points.length;i+=2){
    const x=points[i]-centerX,y=points[i+1]-centerY,rx=x*c-y*s,ry=x*s+y*c;
    minX=Math.min(minX,rx);maxX=Math.max(maxX,rx);
    minY=Math.min(minY,ry);maxY=Math.max(maxY,ry);
  }
  const boxWidth=Math.max(1,maxX-minX),boxHeight=Math.max(1,maxY-minY),
    scale=Math.min((panelWidth-76)/boxWidth,(panelHeight-66)/boxHeight),
    visibleWidth=bounds.visibleWidth*scale,visibleHeight=bounds.visibleHeight*scale,
    rotatedWidth=boxWidth*scale,rotatedHeight=boxHeight*scale,
    left=(panelWidth-rotatedWidth)/2,top=(panelHeight-rotatedHeight)/2,
    width=Number(widthMM),height=Number(heightMM);
  return {imageWidth:bounds.width*scale,imageHeight:bounds.height*scale,
    imageLeft:-bounds.x*scale,imageTop:-bounds.y*scale,visibleWidth,visibleHeight,
    artOffsetX:-(minX+maxX)*scale/2,artOffsetY:-(minY+maxY)*scale/2,
    rulerX:{left,width:rotatedWidth,top:top+rotatedHeight+5,
      tick:width>0?tickStep(width/rotatedWidth)*rotatedWidth/width:0},
    rulerY:{left:left+rotatedWidth+5,top,height:rotatedHeight,
      tick:height>0?tickStep(height/rotatedHeight)*rotatedHeight/height:0}};
}
