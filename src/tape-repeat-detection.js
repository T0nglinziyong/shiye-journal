// Find a translating motif in a photographed strip. This only proposes a
// repeat interval: the user still confirms the seam in the existing editor.
export function detectTapeRepeat(rgba,width,height,axis='x'){
  if(!rgba||!(width>4&&height>4))return null;
  const length=axis==='y'?height:width,thickness=axis==='y'?width:height;
  if(length<48)return null;
  const lanes=8,channels=3,features=new Float32Array(length*lanes*channels);
  for(let u=0;u<length;u++)for(let lane=0;lane<lanes;lane++){
    const v=Math.min(thickness-1,Math.max(0,Math.round(thickness*(.12+.76*(lane+.5)/lanes))));
    let sum=[0,0,0],weight=0;
    for(let du=-1;du<=1;du++)for(let dv=-1;dv<=1;dv++){
      const x=axis==='y'?v+dv:u+du,y=axis==='y'?u+du:v+dv;
      if(x<0||x>=width||y<0||y>=height)continue;
      const index=(y*width+x)*4,w=rgba[index+3]/255;
      for(let c=0;c<3;c++)sum[c]+=rgba[index+c]*w;
      weight+=w;
    }
    for(let c=0;c<3;c++)features[(u*lanes+lane)*channels+c]=weight?sum[c]/weight:0;
  }
  let axisVariance=0;
  for(let lane=0;lane<lanes;lane++)for(let channel=0;channel<channels;channel++){
    let mean=0;
    for(let u=0;u<length;u++)mean+=features[(u*lanes+lane)*channels+channel];
    mean/=length;
    for(let u=0;u<length;u++){
      const delta=features[(u*lanes+lane)*channels+channel]-mean;
      axisVariance+=delta*delta;
    }
  }
  axisVariance/=length*lanes*channels;
  if(axisVariance<45)return null;
  const maxLag=Math.floor(length/2),scores=new Float32Array(maxLag+1);
  for(let lag=8;lag<=maxLag;lag++){
    let diff=0,count=0;
    for(let u=0;u<length-lag;u+=2){
      const left=u*lanes*channels,right=(u+lag)*lanes*channels;
      for(let k=0;k<lanes*channels;k++){
        const delta=features[left+k]-features[right+k];diff+=delta*delta;count++;
      }
    }
    scores[lag]=Math.max(0,1-diff/Math.max(1,count*axisVariance*2));
  }
  let best=null;
  for(let lag=12;lag<=maxLag;lag++){
    const score=scores[lag];
    if(score<.83||score<scores[lag-1]||score<scores[Math.min(maxLag,lag+1)])continue;
    const neighborhood=Math.max(scores[Math.max(8,lag-5)]||0,scores[Math.min(maxLag,lag+5)]||0);
    if(score-neighborhood<.025&&score<.96)continue;
    if(!best||score>best.confidence+.035||score>=best.confidence-.015&&lag<best.periodPx)
      best={periodPx:lag,confidence:Math.round(score*100)/100};
  }
  return best;
}
