// SAM needs enough detail to propose regions, not the full export resolution.
// Keep the corrected source untouched for final material extraction.
export const SAM_INPUT_LONG_EDGE=1024;
export const SAM_INPUT_MIME='image/png';

export function samInputSize(width,height,longEdge=SAM_INPUT_LONG_EDGE){
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1||longEdge<1)
    throw Error('SAM 输入尺寸无效');
  // Small phone images are enlarged to keep the A4 short edge above the
  // model's minimum input size; this cannot create detail but avoids failure.
  const scale=longEdge/Math.max(width,height);
  return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))};
}

export function samInputBox(box,sourceSize,inputSize){
  const x=Math.max(0,Math.floor(box[0]*inputSize.width/sourceSize.width));
  const y=Math.max(0,Math.floor(box[1]*inputSize.height/sourceSize.height));
  const right=Math.min(inputSize.width,Math.ceil(box[2]*inputSize.width/sourceSize.width));
  const bottom=Math.min(inputSize.height,Math.ceil(box[3]*inputSize.height/sourceSize.height));
  return [x,y,Math.max(x+1,right),Math.max(y+1,bottom)];
}

export async function samInputBlob(source){
  const size=samInputSize(source.width,source.height);
  const canvas=document.createElement('canvas');canvas.width=size.width;canvas.height=size.height;
  const context=canvas.getContext('2d');context.imageSmoothingEnabled=true;
  context.imageSmoothingQuality='high';context.drawImage(source,0,0,size.width,size.height);
  // Lossless transport matters for small printed details. JPEG at 84–98
  // quality lost 1–5 proposals in the collage regression image.
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('SAM 输入导出失败')),SAM_INPUT_MIME));
  return {blob,size};
}

// Chromium can wrap VP8L in an extended WebP container with an ICC profile.
// Walk chunk boundaries instead of looking for a byte pattern in metadata.
function losslessFrameSize(buffer){
  const bytes=new Uint8Array(buffer),view=new DataView(buffer);
  const tag=i=>String.fromCharCode(...bytes.subarray(i,i+4));
  if(tag(0)!=='RIFF'||tag(8)!=='WEBP')return false;
  for(let i=12;i+8<=bytes.length;){
    const type=tag(i),size=view.getUint32(i+4,true);
    if(type==='VP8L'){
      if(size<5||i+13>bytes.length||bytes[i+8]!==0x2f)return false;
      const bits=view.getUint32(i+9,true);
      if(bits>>>29)return false;
      return {width:(bits&16383)+1,height:((bits>>>14)&16383)+1};
    }
    if(type!=='VP8X'&&type!=='ICCP')return false;
    i+=8+size+(size%2);
  }
  return false;
}

export function hasLosslessFrame(buffer){return Boolean(losslessFrameSize(buffer));}

// Manual matching may reuse a prior automatic upload. Read the actual format,
// including a VP8L frame behind optional container metadata, not the object key.
export function correctedPageSize(buffer){
  const v=new DataView(buffer);
  if(v.byteLength>=24&&v.getUint32(0)===0x89504e47&&v.getUint32(4)===0x0d0a1a0a&&
      v.getUint32(8)===13&&v.getUint32(12)===0x49484452)
    return {width:v.getUint32(16),height:v.getUint32(20)};
  const size=losslessFrameSize(buffer);
  if(!size)throw Error('无法读取校正图尺寸');
  return size;
}

// The database reserves a fixed input.png *object key*. The content type and
// file signature describe the bytes. Keep original PNG for masks and exports.
export async function losslessPageBlob(canvas,png,{matching=false}={}){
  if(!canvas||png?.type!=='image/png'||png.size<128*1024||
    (matching?Math.max(canvas.width,canvas.height)>1800:Math.max(canvas.width,canvas.height)!==SAM_INPUT_LONG_EDGE))return png;
  try{
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',1));
    if(blob?.type!=='image/webp'||blob.size>=png.size)return png;
    // Some engines encode lossy VP8 even at quality 1. Only VP8L is
    // accepted, and decoded pixels must also exactly match the source canvas.
    if(!hasLosslessFrame(await blob.slice(0,4096).arrayBuffer()))return png;
    const bitmap=await createImageBitmap(blob);
    try{
      const {width,height}=canvas;
      if(bitmap.width!==width||bitmap.height!==height)return png;
      const check=document.createElement('canvas');
      check.width=width;check.height=height;
      const ctx=check.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(bitmap,0,0);
      const expected=new Uint32Array(canvas.getContext('2d').getImageData(0,0,width,height).data.buffer);
      const actual=new Uint32Array(ctx.getImageData(0,0,width,height).data.buffer);
      for(let i=0;i<expected.length;i++)if(expected[i]!==actual[i])return png;
      return blob;
    }finally{bitmap.close();}
  }catch{return png;}
}
