// Each thumbnail contributes one vote. Transparent margins have no weight.
export const swatches=['红','橙','黄','黄绿','绿','青绿','青','天蓝','蓝','紫','洋红','粉','黑','灰','白']
  .map((name,i)=>({name,id:'color-'+i,paint:['#ca7065','#db985b','#e0be58','#a3b562','#6aa672','#62aa8e',
    '#54a5a9','#6b9dca','#7887c1','#a486c5','#bd7eaf','#d78096','#373e38','#a5aaa2','#fff'][i]}));
export function dominantBucket(data){
  const votes=Array(15).fill(0);
  for(let i=0;i<data.length;i+=4){
    const alpha=data[i+3]/255;
    if(alpha<.2)continue;
    const r=data[i],g=data[i+1],b=data[i+2],hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo;
    const hue=hi===r?(g-b)/d:hi===g?2+(b-r)/d:4+(r-g)/d;
    const index=hi<48?12:d<21?(lo>218?14:13):Math.round((hue+6)*2)%12;
    votes[index]+=alpha;
  }
  const max=Math.max(...votes);
  return max?votes.indexOf(max):null;
}
export async function sampleThumbnail(url){
  const img=new Image();img.src=url;await img.decode();
  const canvas=document.createElement('canvas');canvas.width=canvas.height=32;
  const ctx=canvas.getContext('2d');
  ctx.drawImage(img,0,0,32,32);
  return dominantBucket(ctx.getImageData(0,0,32,32).data);
}
