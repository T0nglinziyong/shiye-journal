import React,{useEffect,useRef,useState} from 'react';
import {SeriesArtwork} from './react-series-artwork.jsx';
import {loadSeriesCoverSnapshot,peekSeriesCoverSnapshot,seriesCoverSignature} from './series-cover-snapshot.js';
import {coverPrefetchMargin} from './image-load-policy.js';

export function SeriesCover({series,assets,seriesCovers,source,priority,account,defaultCoverLayout='auto'}){
  const coverRef=useRef(null);
  const [snapshot,setSnapshot]=useState(null);
  const effectiveSeries={...series,coverLayout:series.coverLayout??defaultCoverLayout};
  const members=seriesCovers(effectiveSeries,assets);
  const key=JSON.stringify([account,series.id,seriesCoverSignature(effectiveSeries,assets),
    members.map(asset=>source(asset.blobId)||asset.staticPath||'')]);
  useEffect(()=>{
    const cover=coverRef.current;
    if(!cover)return;
    let cancelled=false;
    const start=()=>void loadSeriesCoverSnapshot({cover,series:effectiveSeries,assets,account})
      .then(url=>{if(!cancelled&&url)setSnapshot({key,url});})
      .catch(()=>{});
    if(priority||typeof IntersectionObserver!=='function')start();
    else{
      const observer=new IntersectionObserver(entries=>{
        if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();start();}
      },{rootMargin:`${coverPrefetchMargin()}px`});
      observer.observe(cover);
      return ()=>{cancelled=true;observer.disconnect();};
    }
    return ()=>{cancelled=true;};
  },[key]);
  const visibleSnapshot=snapshot?.key===key?snapshot.url:peekSeriesCoverSnapshot({series:effectiveSeries,assets,account});
  return <div className="series-cover" ref={coverRef}>
    <SeriesArtwork members={members} mode={effectiveSeries.coverLayout} source={source} priority={priority}/>
    {visibleSnapshot?<img className="series-cover-snapshot" alt="" src={visibleSnapshot}
      loading="eager" decoding="async"/>:null}
  </div>;
}
