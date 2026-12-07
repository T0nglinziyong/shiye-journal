import {analysisPixels} from './recognition-raster.js';
import {queryQuickSiftCandidates} from './quick-sift-db.js';
import {quickSiftTask} from './quick-sift-runtime.js';

let queue=Promise.resolve();
export function matchQuickUseLocally(source,assets,options={}){
  const result=queue.then(()=>run(source,assets,options));
  queue=result.catch(()=>{});
  return result;
}
async function run(source,assets,{onProgress=()=>{}}={}){
  if(!source?.width||!source?.height)throw Error('照片尚未完成本机解码');
  const scale=Math.min(1,1800/Math.max(source.width,source.height));
  const width=Math.max(1,Math.round(source.width*scale)),height=Math.max(1,Math.round(source.height*scale));
  const started=performance.now();
  const pixels=await analysisPixels(source,{x:0,y:0,w:1,h:1},width,height);
  try{
    const {words,keypoints}=await quickSiftTask('prepare',{pixels,width,height});
    onProgress({completed:0,total:1,phase:'query',keypoints,elapsedMs:Math.round(performance.now()-started)});
    if(!words.length)return {version:'local-sift-db-1',width,height,pageColor:[252,250,240],
      matches:[],regions:[],textBoxes:[],localAvailable:0,localMissing:0,
      localElapsedMs:Math.round(performance.now()-started)};
    const indexed=await queryQuickSiftCandidates(words,{limit:120});
    const allowed=new Set(assets.map(asset=>asset.id));
    const candidates=indexed.filter(item=>allowed.has(item.asset_id)&&item.feature);
    const matches=[];
    for(let offset=0;offset<candidates.length;offset+=12){
      const result=await quickSiftTask('match',{candidates:candidates.slice(offset,offset+12)});
      matches.push(...result.matches);
      onProgress({completed:Math.min(candidates.length,offset+12),total:candidates.length,
        phase:'verify',elapsedMs:Math.round(performance.now()-started)});
    }
    return {version:'local-sift-db-1',width,height,pageColor:[252,250,240],
      matches,regions:[],textBoxes:[],localAvailable:candidates.length,localMissing:0,
      localElapsedMs:Math.round(performance.now()-started)};
  }finally{await quickSiftTask('close').catch(()=>{});}
}
