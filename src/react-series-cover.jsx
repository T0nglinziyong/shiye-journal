import React,{useEffect,useRef,useState} from 'react';
import {SeriesArtwork} from './react-series-artwork.jsx';
import {loadSeriesCoverSnapshot,peekSeriesCoverSnapshot,readSeriesCoverSnapshot,rejectSeriesCoverSnapshot,seriesCoverSignature} from './series-cover-snapshot.js';
import {coverPrefetchMargin} from './image-load-policy.js';

export function SeriesCover({assetRank,series,assets,seriesCovers,source,priority,account,className='series-cover',defaultCoverLayout='auto'}){
  const coverRef=useRef(null);
  const [snapshot,setSnapshot]=useState(null);
  const [cacheMiss,setCacheMiss]=useState(null);
  const effectiveSeries={...series,coverLayout:series.coverLayout??defaultCoverLayout};
  const members=seriesCovers(effectiveSeries,assets);
  const key=JSON.stringify([account,series.id,seriesCoverSignature(effectiveSeries,assets)]);
  useEffect(()=>{
    const cover=coverRef.current;
    if(!cover)return;
    let cancelled=false;
    // A saved composite is one small IndexedDB read. Do not mount every
    // member image behind it: those hidden reads used to compete with the
    // visible material gallery on every return to the series list.
    const start=()=>void readSeriesCoverSnapshot({series:effectiveSeries,assets,account})
      .then(url=>{if(cancelled)return;if(url)setSnapshot({key,url});else setCacheMiss({key});})
      .catch(()=>{if(!cancelled)setCacheMiss({key});});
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
  useEffect(()=>{
    if(cacheMiss?.key!==key)return;
    const cover=coverRef.current;
    if(!cover)return;
    let cancelled=false;
    void loadSeriesCoverSnapshot({cover,series:effectiveSeries,assets,account,skipCache:true})
      .then(url=>{if(!cancelled&&url)setSnapshot({key,url});})
      .catch(()=>{});
    return ()=>{cancelled=true;};
  },[key,cacheMiss]);
  const visibleSnapshot=snapshot?.key===key?snapshot.url:peekSeriesCoverSnapshot({series:effectiveSeries,assets,account});
  return <div className={className} ref={coverRef}
    data-cover-pending={assetRank&&members.length&&!visibleSnapshot&&cacheMiss?.key!==key?'true':undefined}>
    {!visibleSnapshot&&(cacheMiss?.key===key||!members.length)?<SeriesArtwork assetRank={assetRank} members={members}
      mode={effectiveSeries.coverLayout} source={source} priority={priority}/>:null}
    {visibleSnapshot?<img className="series-cover-snapshot" alt="" src={visibleSnapshot}
      loading="eager" decoding="async" onError={()=>{
        rejectSeriesCoverSnapshot({series:effectiveSeries,assets,account});
        setSnapshot(null);
        if(cacheMiss?.key!==key)setCacheMiss({key});
      }}/>:null}
  </div>;
}
