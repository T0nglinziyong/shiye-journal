// Keep a user cover small enough for the catalogue while preserving its crop.
export async function prepareWorkCoverImage(file,{decode=createImageBitmap,makeCanvas=()=>document.createElement('canvas')}={}){
  if(!(file instanceof Blob)||!['image/jpeg','image/png','image/webp'].includes(file.type)||
    !file.size||file.size>15*1024*1024)throw Error('请选择不超过 15 MB 的 JPG、PNG 或 WebP 图片');
  const bitmap=await decode(file);
  try{
    if(!(bitmap.width>0&&bitmap.height>0))throw Error('封面图片无法读取');
    const scale=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));
    const canvas=makeCanvas();canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const context=canvas.getContext('2d');if(!context)throw Error('当前浏览器无法处理封面图片');
    context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):
      reject(Error('封面图片压缩失败')),'image/webp',.86));
    if(!blob.size)throw Error('封面图片压缩失败');
    return blob;
  }finally{bitmap.close?.();}
}
