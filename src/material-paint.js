// Shared source crop/mask projection for the canvas and used-piece thumbnails.
// Caller owns position/rotation/opacity; this paints only local material pixels.
import {clipMaterial} from './material-mask.js';
import {sceneLayerStyle,applyVectorMask} from './scene-model.js';
import {paintTapeStrip} from './tape-strip.js';
export function materialImageBox(item,imageWidth,imageHeight){
 const crop=item.cropRect||{width:1,height:1};
 const sourceWidth=imageWidth*crop.width,sourceHeight=imageHeight*crop.height;
 if(!(sourceWidth>0&&sourceHeight>0&&item.width>0&&item.height>0))throw Error('素材图像尺寸无效');
 const scale=Math.min(item.width/sourceWidth,item.height/sourceHeight);
 const scaleX=item.manualVisualStretch?item.width/sourceWidth:scale;
 const scaleY=item.manualVisualStretch?item.height/sourceHeight:scale;
 return {width:sourceWidth*scaleX,height:sourceHeight*scaleY,scale,scaleX,scaleY};
}
export function paintMaterialImage(ctx,item,image,{createCanvas}={}){
 const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height;
 if(!(w>0&&h>0))throw Error('素材图像尺寸无效');
 ctx.save();try{
  ctx.scale(item.isFlippedHorizontally?-1:1,1);
  const style=sceneLayerStyle(item);if(style.mask)applyVectorMask(ctx,style.mask,item.width,item.height);
  if(item.tapeStrip){paintTapeStrip(ctx,item,image,{createCanvas});return;}
  clipMaterial(ctx,item);
  const crop=item.cropRect||{x:0,y:0,width:1,height:1};
  const box=materialImageBox(item,w,h);
  ctx.drawImage(image,crop.x*w,crop.y*h,crop.width*w,crop.height*h,-box.width/2,-box.height/2,box.width,box.height);
 }finally{ctx.restore();}
}
export function materialPreviewKey(item){
 return JSON.stringify([item.sourceBlobId,item.sourceStaticPath,item.width,item.height,item.cropRect,item.materialMask,item.vectorMask,item.isFlippedHorizontally,item.tapeStrip,item.opacity]);
}
export function drawMaterialThumbnail(canvas,item,image,{width=180,height=144,padding=6,fitVisible=false}={}){
 canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('无法生成素材缩略图');
 const iw=image.naturalWidth||image.width,ih=image.naturalHeight||image.height,crop=item.cropRect||{width:1,height:1};
 const node={...item,width:item.width||iw*crop.width,height:item.height||ih*crop.height};
 if(!(node.width>0&&node.height>0))throw Error('素材显示尺寸无效');
 const scale=Math.min((width-padding*2)/node.width,(height-padding*2)/node.height);
 const paint=(zoom,cx,cy)=>{
  ctx.clearRect(0,0,width,height);ctx.save();try{
   ctx.translate(width/2,height/2);ctx.scale(zoom,zoom);ctx.translate(-cx,-cy);
   ctx.globalAlpha=item.opacity??1;
   paintMaterialImage(ctx,node,image);
  }finally{ctx.restore();}
 };
 paint(scale,0,0);
 // Measure the rendered fragment including holes, source transparency and flip.
 // Redraw from the source to avoid enlarging a low-resolution pixel crop.
 if(fitVisible&&scale>0){
  let pixels;
  try{pixels=ctx.getImageData(0,0,width,height).data;}catch{return canvas;}
  let l=width,r=0,t=height,b=0;
  for(let i=3;i<pixels.length;i+=4)if(pixels[i]>0){
   const k=(i-3)/4,x=k%width,y=Math.floor(k/width);
   l=Math.min(l,x);r=Math.max(r,x+1);t=Math.min(t,y);b=Math.max(b,y+1);
  }
  if(r>l){
   const factor=Math.min((width-2*padding)/(r-l),(height-2*padding)/(b-t));
   if(Math.abs(factor-1)>.01||Math.abs(l+r-width)>1||Math.abs(t+b-height)>1)
    paint(scale*factor,(l+r-width)/(2*scale),(t+b-height)/(2*scale));
  }
 }
 return canvas;
}
