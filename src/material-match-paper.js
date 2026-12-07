// Fast matching must not mistake one material card for the whole paper.
// A small quadrilateral can still be reviewed manually, but matching the
// entire photograph is safer than warping away the other materials.
export function materialMatchPaperCorners(corners,{minimumArea=.34}={}){
  if(!Array.isArray(corners)||corners.length!==4)return null;
  if(corners.some(point=>!Number.isFinite(point?.x)||!Number.isFinite(point?.y)))return null;
  const area=Math.abs(corners.reduce((sum,point,index)=>{
    const next=corners[(index+1)%4];return sum+point.x*next.y-point.y*next.x;
  },0))/2;
  return area>=minimumArea?corners:null;
}
