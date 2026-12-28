// Consult only on an automatic camera-free suggestion before rectification.
// A return value of true asks the UI to preserve the full image for review.
// A view of the entire frame does not count as verified measured A4.
export function suspectInteriorCrop(rgba,w,h,corners,debug){
  const long=Math.max(w,h),short=Math.min(w,h);
  if(!Array.isArray(corners)||corners.length!==4||short<80||rgba?.length!==w*h*4)return false;
  const line=[];
  for(let i=0;i<4;i++){
    const a=corners[i],b=corners[(i+1)%4];
    const dx=(b.x-a.x)*w, dy=(b.y-a.y)*h, length=Math.hypot(dx,dy);
    if(!(length>=8))return false;
    line.push([-dy/length,dx/length,(dy*a.x*w-dx*a.y*h)/length]);
  }
  // Compare repeated ink or paper appearance away from the proposed edge.
  // 64 colour cells and four bins of contrast. No dependence on file metadata.
  const inside=new Uint16Array(256),outside=new Uint16Array(256);
  const d=Math.max(1,Math.round(long/400)), margin=.025*long;
  let n=0,m=0,detail=0;
  for(let row=0;row<64;row++)for(let col=0;col<64;col++){
    const x=Math.floor(w*(.02+.96*(col+.5)/64)), y=Math.floor(h*(.02+.96*(row+.5)/64));
    if(x<d||x>=w-d||y<d||y>=h-d)continue;
    let depth=Infinity;
    for(const [a,b,c] of line)depth=Math.min(depth,a*x+b*y+c);
    if(Math.abs(depth)<margin)continue;
    const k=4*(y*w+x),r=rgba[k],g=rgba[k+1],b=rgba[k+2];
    let texture=0;
    for(const j of [k-4*d,k+4*d,k-4*w*d,k+4*w*d]){
      const u=r-rgba[j],v=g-rgba[j+1],t=b-rgba[j+2];
      texture=Math.max(texture,u*u+v*v+t*t);
    }
    const cell=((r>>6)<<6)|((g>>6)<<4)|((b>>6)<<2)|(texture<3*36?0:texture<3*24*24?1:texture<3*64*64?2:3);
    if(depth>0){inside[cell]++;n++;}
    else{outside[cell]++;m++;if(texture>=3*24*24)detail++;}
  }
  // A digital printable often has a flat white margin and small marks
  // outside the art. Do not snap to an interior frame on that background.
  if(n>=128&&m>0){
    const band=Math.max(1,Math.round(short*.01));
    let white=true;
    for(let y=0;y<h&&white;y++){
      for(let x=0;x<w;x++){
        if(y>=band&&y<h-band&&x===band)x=w-band;
        const k=4*(y*w+x);
        if(rgba[k+3]!==255||Math.min(rgba[k],rgba[k+1],rgba[k+2])<254){white=false;break;}
      }
    }
    if(white){
      for(let i=0;i<4;i++){
        const a=corners[i],b=corners[(i+1)%4],[nx,ny]=line[i];
        let cut=0;
        for(let j=0;j<96;j++){
          const t=(j+.5)/96;
          const ink=offset=>{
            const x=Math.floor((a.x+(b.x-a.x)*t)*w-nx*offset);
            const y=Math.floor((a.y+(b.y-a.y)*t)*h-ny*offset);
            if(x<0||y<0||x>=w||y>=h)return false;
            const k=4*(y*w+x);
            return rgba[k+3]>200&&Math.min(rgba[k],rgba[k+1],rgba[k+2])<242;
          };
          if(ink(-band/2)&&ink(0)&&ink(band/2))cut++;
        }
        if(cut>=16)return true;
      }
    }
  }
  if(n<128||m<128)return false;
  let overlap=0;
  for(let i=0;i<256;i++)overlap+=Math.min(inside[i]/n,outside[i]/m);
  if(debug)Object.assign(debug,{overlap,detail:detail/m,n,m});
  return overlap>.5&&detail/m>.125;
}

// A new custom 0 x 0 import has no measured paper and uses the full image.
// Re-running an existing page should do the same only for an unconfirmed
// automatic crop. Never discard a user's choice, even an unchanged preview.
export function replaceAutomaticCrop(state,record){
  if(state.importMode!=='material'||state.paperSize!=='custom'||
      Number(state.customImportWidth)!==0||Number(state.customImportHeight)!==0||
      !record||record.cameraCorners||record.paperCornersConfirmed||record.manualEdits||
      record.autoPaperCorners?.length!==4||state.paperCorners?.length!==4)return false;
  return record.autoPaperCorners.every(({x,y},i)=>
    x===state.paperCorners[i].x&&y===state.paperCorners[i].y);
}

// Screen only the automatic import proposal. User and camera geometry go
// straight through. Sampling or canvas failures leave the proposal intact.
export function reviewSuggestedPaper(bitmap,corners,mode,record){
  if(!corners||mode!=='material'||record?.cameraCorners||record?.paperCornersConfirmed)return corners;
  try{
    const scale=Math.min(1,800/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const {width,height}=canvas;
    const context=canvas.getContext('2d',{willReadFrequently:true});
    context.drawImage(bitmap,0,0,width,height);
    const rgba=context.getImageData(0,0,width,height).data;
    return suspectInteriorCrop(rgba,width,height,corners)?null:corners;
  }catch{return corners;}
}
