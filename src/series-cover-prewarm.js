import {catalogBranches} from './series-contents.js';
import {catalogIndex} from './library-hierarchy.js';
import {seriesCovers} from './library-model.js';
import {seriesCoverSignature,warmSeriesCover} from './series-cover-snapshot.js';

const idle=()=>new Promise(resolve=>globalThis.requestIdleCallback
  ?globalThis.requestIdleCallback(resolve,{timeout:1500}):setTimeout(resolve,32));

export function createCoverWarmer(state,images,db){
  let timer,running=false,dirty=false,previous=[],completed=new Map();
  const arrivals=new Set();
  const paused=()=>document.hidden||images.stats().pending||['editor','import'].includes(state.route);
  async function run(){
    if(running||!dirty||document.hidden)return;
    if(paused()){timer=setTimeout(run,1200);return;}
    running=true;
    try{
      await idle();
      const account=state.accountId;
      dirty=false;
      if(!account||account==='tutorial')return;
      const index=catalogIndex(state),{groups}=index;
      const {members}=catalogBranches({...state,query:'',kind:'all',status:'all',
        catalogKindFilter:null,catalogStatusFilter:null,libraryRecent:false},index,null,false);
      const jobs=[],next=new Map();
      for(const [id,assets] of members){
        if(!assets.length)continue;
        const series={...groups.get(id),coverLayout:groups.get(id).coverLayout??state.preferences.seriesCoverLayout};
        const selected=seriesCovers(series,assets);
        const key=JSON.stringify([account,seriesCoverSignature(series,assets)]);
        const old=completed.get(id);
        if(old?.key===key&&(old.ready||!selected.some(a=>arrivals.has(a.blobId)))){
          next.set(id,old);continue;
        }
        jobs.push({id,assets,series,key});
      }
      arrivals.clear();completed=next;
      const current=()=>!dirty&&state.accountId===account&&!paused();
      for(const job of jobs){
        await idle();
        if(!current()){dirty=true;break;}
        let ready=false,n=0;
        try{
          ready=await warmSeriesCover({...job,account,current,source:async asset=>{
            if(++n%4===0)await idle();
            if(!current())return null;
            const id=asset.blobId;
            return images.available(id)?.url||(/^data:image/.test(asset.staticPath)?asset.staticPath:
              id&&db.previewBlob(id,480,{localOnly:true,accountId:account}));
          }});
        }catch{/* Missing local members wait for a foreground thumbnail. */}
        if(!current()){dirty=true;break;}
        completed.set(job.id,{key:job.key,ready});
      }
    }finally{
      running=false;
      if(dirty&&!document.hidden)schedule();
    }
  }
  function schedule(){
    dirty=true;clearTimeout(timer);timer=setTimeout(run,650);
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&dirty)schedule();});
  return (id,force=false)=>{
    const inputs=[state.accountId,state.sort,state.assets,state.assets.length,state.series,state.series.length,state.outsideSettings,state.preferences.seriesCoverLayout];
    if(id)arrivals.add(id);
    if(!force&&!id&&inputs.every((value,i)=>previous[i]===value))return;
    previous=inputs;schedule();
  };
}
