import {createCoverWarmer} from '../../src/series-cover-prewarm.js';
import {mountPrivateImages,imagePlaceholder} from '../../src/lazy-private-images.js';
import {FolderCover} from '../../src/react-folder-cover.jsx';
import {catalogBranches} from '../../src/series-contents.js';
import {catalogIndex} from '../../src/library-hierarchy.js';
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {SeriesCover} from '../../src/react-series-cover.jsx';
import {seriesCoverSignature} from '../../src/series-cover-snapshot.js';
import {privateCache} from '../../src/private-cache.js';
import {seriesCovers} from '../../src/library-model.js';
import '../../src/parity.css';
import '../../src/material-polish.css';

const account='cover-browser-fixture-'+Math.random().toString(36).slice(2);
const picture='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="#668b78"/></svg>');
const assets=Array.from({length:12},(_,index)=>({id:'piece-'+index,title:'素材 '+index,
  staticPath:picture,kind:'sticker',seriesID:'cached'}));
const idleState={accountId:account,sort:"newest",projects:[],inventoryRecords:[],series:[{id:'idle'}],preferences:{seriesCoverLayout:'grid'},
  assets:assets.map((a,i)=>({...a,seriesID:'idle',createdAt:new Date(1800000000000-i*1000).toISOString()}))};
const warm=createCoverWarmer(idleState,{stats:()=>({pending:0}),available:()=>null},{});
window.checkWarm=async layout=>{
  idleState.preferences.seriesCoverLayout=layout;
  warm();
  const series={id:'idle',coverLayout:layout};
  const key=JSON.stringify([account,series.id,seriesCoverSignature(series,idleState.assets)]);
  return (await privateCache.get('series-cover:'+account,key))?.size>0;
};
warm();
const cachedSeries={id:'cached',coverLayout:'grid'};
const coldSeries={id:'cold',coverLayout:'grid'};
const brokenSeries={id:'broken',coverLayout:'grid'};
const key=JSON.stringify([account,cachedSeries.id,seriesCoverSignature(cachedSeries,assets)]);
await privateCache.put('series-cover:'+account,key,new Blob([
  '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160"><rect width="240" height="160" fill="#668b78"/></svg>'
],{type:'image/svg+xml'}));
const brokenAssets=assets.map(asset=>({...asset,seriesID:'broken'}));
await privateCache.put('series-cover:'+account,
  JSON.stringify([account,brokenSeries.id,seriesCoverSignature(brokenSeries,brokenAssets)]),
  new Blob(['invalid cover'],{type:'image/webp'}));
window.__coverTiming={start:performance.now()};
document.addEventListener('load',event=>{
  if(event.target.classList?.contains('series-cover-snapshot'))
    window.__coverTiming.snapshot=performance.now()-window.__coverTiming.start;
},true);
function App(){
  const [series,setSeries]=useState(cachedSeries);
  const members=series.id==='cached'?assets:assets.map(asset=>({...asset,seriesID:series.id}));
  return <main><button id="cold" onClick={()=>{window.__coverTiming.start=performance.now();setSeries(coldSeries);}}>未缓存封面</button>
    <button id="broken" onClick={()=>setSeries(brokenSeries)}>损坏的缓存封面</button>
    <SeriesCover series={series} assets={members} seriesCovers={seriesCovers}
      source={()=>''} account={account} priority/>
  </main>;
}
createRoot(document.getElementById('root')).render(<App/>);

window.checkOrder=()=>{
  const folder={id:'f',kind:'libraryFolder'},direct={id:'direct'},nested={id:'nested',folderID:'f'};
  const state={folders:[folder],series:[direct,nested],sort:'name',assets:
    ['D','E','A','B','C'].map((title,i)=>({id:title,title,blobId:title,seriesID:i===1||i===4?'direct':'nested'}))};
  const {members,rank}=catalogBranches(state,catalogIndex(state),null,false);
  const props={account,assetRank:rank,source:imagePlaceholder,priority:true};
  const root=document.createElement('div');document.body.prepend(root);
  root.style.cssText='position:fixed;top:0;left:0;display:flex';
  window.order=[];
  mountPrivateImages({root,urls:new Map(),db:{previewBlob:id=>{
    window.order.push(id);return new Promise(()=>{});
  }}});
  createRoot(root).render(<>
    <div className="entry-card" data-group-id="direct" style={{width:160,height:160}}>
      <SeriesCover {...props} series={direct} assets={members.get('direct')} seriesCovers={seriesCovers}/>
    </div>
    <div className="entry-card" data-group-id="f" style={{width:160,height:160}}>
      <FolderCover {...props} samples={[{series:nested,assets:members.get('nested')}]}/>
    </div>
  </>);
};
