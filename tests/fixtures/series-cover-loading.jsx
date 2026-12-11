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
