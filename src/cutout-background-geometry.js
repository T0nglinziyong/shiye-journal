export function backgroundCropGeometry(meta,backgroundWidth,backgroundHeight,frameWidth,frameHeight){
  if(!meta||![meta.x,meta.y].every(value=>Number.isFinite(value)&&value>=0)
    ||![meta.width,meta.height,meta.cropWidth,meta.cropHeight,meta.frameWidth,
      meta.frameHeight,backgroundWidth,backgroundHeight,frameWidth,frameHeight]
    .every(value=>Number.isFinite(value)&&value>0)
    ||meta.x+meta.width>1.001||meta.y+meta.height>1.001)return null;
  const angle=(Number(meta.rotation)||0)*Math.PI/180,
    x=meta.x*backgroundWidth,y=meta.y*backgroundHeight,
    width=meta.width*backgroundWidth,height=meta.height*backgroundHeight,
    scaleX=width/meta.cropWidth,scaleY=height/meta.cropHeight;
  const toBackground=(frameX,frameY)=>{
    const dx=(frameX-frameWidth/2)*meta.frameWidth/frameWidth,
      dy=(frameY-frameHeight/2)*meta.frameHeight/frameHeight;
    return {x:x+width/2+(dx*Math.cos(angle)+dy*Math.sin(angle))*scaleX,
      y:y+height/2+(-dx*Math.sin(angle)+dy*Math.cos(angle))*scaleY};
  };
  const toFrame=(backgroundX,backgroundY)=>{
    const dx=(backgroundX-x-width/2)/scaleX,dy=(backgroundY-y-height/2)/scaleY;
    return {x:frameWidth/2+(dx*Math.cos(angle)-dy*Math.sin(angle))*frameWidth/meta.frameWidth,
      y:frameHeight/2+(dx*Math.sin(angle)+dy*Math.cos(angle))*frameHeight/meta.frameHeight};
  };
  const drawFrame=(context,draw)=>{
    context.save();context.translate(x+width/2,y+height/2);
    context.scale(scaleX,scaleY);context.rotate(-angle);
    context.scale(meta.frameWidth/frameWidth,meta.frameHeight/frameHeight);
    context.translate(-frameWidth/2,-frameHeight/2);draw();context.restore();
  };
  return {x,y,width,height,toBackground,toFrame,drawFrame};
}
