export function cameraShotMatchesPreview(preview,still){
  if(Math.abs(preview.width/preview.height-still.width/still.height)>.025)return false;
  const sample=image=>{
    const canvas=document.createElement('canvas');canvas.width=64;canvas.height=64;
    const context=canvas.getContext('2d',{willReadFrequently:true});
    context.drawImage(image,0,0,64,64);
    const rgba=context.getImageData(0,0,64,64).data,luma=new Float32Array(4096);
    for(let i=0;i<luma.length;i++){
      const j=i*4;luma[i]=rgba[j]*.2126+rgba[j+1]*.7152+rgba[j+2]*.0722;
    }
    return luma;
  };
  const a=sample(preview),b=sample(still);
  let difference=0,detail=0;
  for(let y=1;y<63;y++)for(let x=1;x<63;x++){
    const i=y*64+x;
    for(const offset of [1,64]){
      const da=a[i+offset]-a[i-offset],db=b[i+offset]-b[i-offset];
      difference+=Math.abs(da-db);detail+=Math.abs(da)+Math.abs(db);
    }
  }
  return detail>2500?difference/detail<.28:
    a.reduce((sum,value,index)=>sum+Math.abs(value-b[index]),0)/a.length<15;
}
