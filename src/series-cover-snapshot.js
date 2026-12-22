import {SERIES_COVER_VERSION,SERIES_COVER_SIZE,seriesCoverLayout,paintSeriesCover} from './series-cover-layout.js';
import {tapeFlatCanvas} from './tape-flat-crop.js';
import {privateCache} from './private-cache.js';
import {seriesCovers} from './library-model.js';

const live=new Map();
const broken=new Set();
let scope;
function accountScope(account){
  if(scope===account)return;
  for(const url of live.values())URL.revokeObjectURL(url);
  live.clear();broken.clear();scope=account;
}
const coverKey=(series,assets,account)=>JSON.stringify([account,series.id,seriesCoverSignature(series,assets)]);
export function seriesCoverSignature(series,assets){
  // Classification changes updatedAt, titles and tags without changing pixels.
  // Keeping that timestamp here discarded the visible cover after every AI
  // result, making the series page flash while an identical cover regenerated.
  return JSON.stringify([SERIES_COVER_VERSION,series.coverLayout||'auto',seriesCovers(series,assets).map(a=>[a.id,a.blobId,a.staticPath,a.kind,a.tapeAxis,a.tapeFlatCrop,a.physicalWidthMM,a.physicalHeightMM])]);
}
export function peekSeriesCoverSnapshot({series,assets,account='browser'}){
  accountScope(account);
  const key=coverKey(series,assets,account);
  return broken.has(key)?null:live.get(key)||null;
}
export function rejectSeriesCoverSnapshot({series,assets,account='browser'}){
  accountScope(account);
  const key=coverKey(series,assets,account),url=live.get(key);
  if(url)URL.revokeObjectURL(url);
  live.delete(key);broken.add(key);
}
export function waitForCoverImage(img){
  const ready=()=>img.isConnected&&!img.src.includes('#shiye-image=')&&img.complete&&img.naturalWidth>1;
  if(ready())return Promise.resolve(img);
  return new Promise(resolve=>{
    const finish=()=>{observer.disconnect();clearTimeout(timeout);img.removeEventListener('load',check);img.removeEventListener('error',fail);resolve(ready()?img:null);};
    const check=()=>{if(ready())finish();};
    const fail=()=>finish();
    const observer=new MutationObserver(check),timeout=setTimeout(finish,30000);
    observer.observe(img,{attributes:true,attributeFilter:['src']});
    img.addEventListener('load',check);img.addEventListener('error',fail);check();
  });
}
async function drawCover(images,series,assets){
  const {width,height}=SERIES_COVER_SIZE,canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');if(!ctx)return null;
  const members=seriesCovers(series,assets);
  const views=images.map((img,i)=>{const asset=members[i];if(!img)return null;if(asset?.kind!=='tape')return img;
    const axis=asset.tapeAxis||(asset.physicalWidthMM>=asset.physicalHeightMM?'x':'y');return tapeFlatCanvas(img,axis,asset.tapeFlatCrop,{maxSize:360})?.canvas||img;});
  paintSeriesCover(ctx,views,seriesCoverLayout(views.length,series.coverLayout),{width,height});
  return new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.85));
}
export async function readSeriesCoverSnapshot({series,assets,account='browser',cache=privateCache}){
  if(!series||account==='tutorial')return null;
  accountScope(account);
  const key=coverKey(series,assets,account);
  if(broken.has(key))return null;
  let url=live.get(key);
  if(url)return url;
  const saved=await cache.get('series-cover:'+account,key).catch(()=>null);
  if(saved instanceof Blob&&saved.size){
    if(scope!==account)return null;
    url=URL.createObjectURL(saved);live.set(key,url);return url;
  }
  return null;
}
export async function loadSeriesCoverSnapshot({cover,series,assets,account='browser',cache=privateCache,skipCache=false}){
  if(!cover||!series||account==='tutorial')return null;
  const cached=skipCache?peekSeriesCoverSnapshot({series,assets,account}):
    await readSeriesCoverSnapshot({series,assets,account,cache});
  if(cached)return cached;
  const key=coverKey(series,assets,account);
  const slots=[...cover.querySelectorAll('[data-cover-index]')];
  const images=slots.map(slot=>slot.querySelector('img'));
  if(!images.some(Boolean))return null;
  const ready=await Promise.all(images.map(img=>img?waitForCoverImage(img):null));
  if(!cover.isConnected||ready.some((img,i)=>images[i]&&!img)||scope!==account)return null;
  const blob=await drawCover(ready,series,assets);
  if(!(blob instanceof Blob)||!blob.size)return null;
  await cache.put('series-cover:'+account,key,blob).catch(()=>{});
  if(scope!==account)return null;
  const url=URL.createObjectURL(blob);broken.delete(key);live.set(key,url);return url;
}
