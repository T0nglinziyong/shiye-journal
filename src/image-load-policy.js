// A whole upcoming viewport is warmed before it enters view. Keep the same
// distance for material thumbnails and the snapshots assembled from them.
export function coverPrefetchMargin(height=globalThis.innerHeight||800){
  return Math.min(2400,Math.max(600,Math.ceil(height*1.25)));
}

// Storage reads include local thumbnail generation when a derivative is
// missing. Adjust from completed work instead of guessing from device width.
export function createImageLoadPolicy({initial=4,min=2,max=6}={}){
  let limit=initial,successful=[],decoded=[];
  return {
    get limit(){return limit;},
    report({durationMs=0,decodeMs=null,failed=false,decodeFailed=false,backlog=false}={}){
      if(failed||decodeFailed){
        limit=Math.max(min,limit-1);
        successful=[];decoded=[];
        return limit;
      }
      if(Number.isFinite(decodeMs)&&decodeMs>=0){
        decoded.push(decodeMs);
        if(decoded.length>=6){
          const sorted=decoded.sort((a,b)=>a-b);
          if((sorted[2]+sorted[3])/2>800)limit=Math.max(min,limit-1);
          decoded=[];
        }
        return limit;
      }
      if(!Number.isFinite(durationMs)||durationMs<0)return limit;
      successful.push(durationMs);
      if(successful.length<6)return limit;
      const sorted=successful.sort((a,b)=>a-b);
      const median=(sorted[2]+sorted[3])/2;
      successful=[];
      if(median>3000)limit=Math.max(min,limit-1);
      else if(backlog&&median<1200)limit=Math.min(max,limit+1);
      return limit;
    }
  };
}
