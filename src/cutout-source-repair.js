import {decodeImageBlob} from './image-blob-decoder.js';

export function restoreCandidateFramePixels(frame,photo,crop){
  if(!photo||!crop?.width||!crop?.height)return null;
  const width=frame.width,height=frame.height;
  const probe=document.createElement('canvas');probe.width=7;probe.height=7;
  probe.getContext('2d').drawImage(frame,0,0,width,height,0,0,7,7);
  const alpha=probe.getContext('2d').getImageData(0,0,7,7).data;
  if(!Array.from({length:49},(_,i)=>alpha[i*4+3]).some(value=>value<250))return null;
  const sourceX=crop.x*photo.width,sourceY=crop.y*photo.height;
  const sourceWidth=crop.width*photo.width,sourceHeight=crop.height*photo.height;
  if(!(sourceWidth>0&&sourceHeight>0))return null;
  const scaleX=(crop.cropWidth||sourceWidth)*width/(crop.frameWidth||width)/sourceWidth;
  const scaleY=(crop.cropHeight||sourceHeight)*height/(crop.frameHeight||height)/sourceHeight;
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const context=canvas.getContext('2d');
  context.translate(width/2,height/2);
  context.rotate((Number(crop.rotation)||0)*Math.PI/180);
  context.drawImage(photo,-(sourceX+sourceWidth/2)*scaleX,-(sourceY+sourceHeight/2)*scaleY,
    photo.width*scaleX,photo.height*scaleY);
  context.resetTransform();
  context.drawImage(frame,0,0);
  return canvas;
}

export async function restoreCandidateFrameBlob(frameBlob,photoBlob,crop){
  if(!photoBlob||!crop)return frameBlob;
  const frame=await decodeImageBlob(frameBlob),ownsPhoto=photoBlob instanceof Blob;
  try{
    const photo=ownsPhoto?await decodeImageBlob(photoBlob):photoBlob;
    try{
      const repaired=restoreCandidateFramePixels(frame,photo,crop);
      if(!repaired)return frameBlob;
      return await new Promise((resolve,reject)=>repaired.toBlob(blob=>
        blob?.size?resolve(blob):reject(Error('候选框原图修复失败')),'image/png'));
    }finally{if(ownsPhoto)photo.close?.();}
  }finally{frame.close?.();}
}
