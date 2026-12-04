import {localDeviceRecords} from './local-device-records.js';
import {isPartialWorkCover} from './work-cover-snapshot.js';
import {scheduleForegroundIdle} from './foreground-idle.js';
import {workPages} from './work-pages.js';

// A missing remote cover must not leave a card blank while its upload waits.
// Render a complete 480px scene locally, show the Blob immediately, and cache
// only that thumbnail by account/project/revision. COS upload is independent.
export function createLocalWorkCovers({
  state,loadDocument,renderCover,hasUsableCover=()=>true,deviceRecords=localDeviceRecords,
  onReady=()=>{},onError=()=>{},createURL=blob=>URL.createObjectURL(blob),
  revokeURL=url=>URL.revokeObjectURL(url)
}){
  const entries=new Map(),jobs=new Map(),failures=new Map(),retryTimers=new Map(),partialAttempts=new Map();const maxMemory=24;
  const account=()=>String(state.accountId||'browser');
  const key=p=>JSON.stringify([account(),p.id,p.updatedAt,workPages(p)[0]?.id]);
  const missing=p=>!!p&&!p.isSnapshot&&!p.isTemplate&&!!p.drafts?.length&&
    !((workPages(p)[0]||p.drafts[0])?.coverImageID||
      (workPages(p)[0]||p.drafts[0])?.coverBlobId||
      (p.coverStaticPath&&p.coverBaselineUpdatedAt===p.updatedAt));
  function remember(p,blob,owner=account()){
    if(!(blob instanceof Blob)||!blob.size)return null;
    if(owner!==account())return null;
    const token=key(p),prior=entries.get(token);
    if(prior&&!isPartialWorkCover(prior.blob))return prior;
    if(prior&&isPartialWorkCover(blob))return prior;
    const entry={blob,url:createURL(blob)};
    entries.set(token,entry);
    if(prior)revokeURL(prior.url);
    failures.delete(token);clearTimeout(retryTimers.get(token));retryTimers.delete(token);
    if(!isPartialWorkCover(blob))partialAttempts.delete(token);
    while(entries.size>maxMemory){
      const oldest=entries.keys().next().value;
      if(oldest===token)break;
      const stale=entries.get(oldest);entries.delete(oldest);revokeURL(stale.url);
    }
    onReady(p,entry.url);
    return entry;
  }
  function retryPartial(p,owner,revision){
    const token=key(p),attempt=(partialAttempts.get(token)||0)+1;
    partialAttempts.set(token,attempt);
    if(retryTimers.has(token))return;
    retryTimers.set(token,setTimeout(()=>{
      retryTimers.delete(token);
      if(owner===account()&&p.updatedAt===revision&&
        ['works','projectPreview'].includes(state.route))void ensure(p,{refresh:true}).catch(()=>{});
    },Math.min(600000,30000*2**Math.min(attempt-1,5))));
  }
  function peek(p){return p?entries.get(key(p))?.url||null:null;}
  async function cached(p){
    if(!p?.id)return null;
    if(peek(p))return peek(p);
    await hydrate(p);
    return peek(p);
  }
  async function hydrate(p,owner=account(),revision=p.updatedAt){
    const existing=entries.get(key(p));
    if(existing&&!isPartialWorkCover(existing.blob))return existing.blob;
    const saved=await deviceRecords.get(owner,'work-cover:480-front:'+p.id).catch(()=>null);
    if(owner!==account()||p.updatedAt!==revision)return null;
    if(saved?.updatedAt===revision&&saved?.blob instanceof Blob&&saved.blob.size){
      remember(p,saved.blob,owner);return saved.blob;
    }
    return null;
  }
  async function ensure(p,{refresh=false}={}){
    if(!p?.id||p.isSnapshot)return null;
    const token=key(p),existing=entries.get(token);
    if(existing&&(!refresh||!isPartialWorkCover(existing.blob)))return existing.blob;
    if(jobs.has(token))return jobs.get(token);
    const owner=account(),revision=p.updatedAt;
    const job=(async()=>{
      const saved=await hydrate(p,owner,revision);
      if(saved)return saved;
      const complete=p.projectDocumentPath?await loadDocument(p):p;
      if(owner!==account()||p.updatedAt!==revision)return null;
      if(!complete?.drafts?.length)throw Error('作品缺少可编辑画布，无法生成本地封面');
      const blob=await renderCover(complete);
      if(!(blob instanceof Blob)||!blob.size)throw Error('本地作品封面生成失败');
      if(owner!==account()||p.updatedAt!==revision)return null;
      remember(p,blob,owner);
      if(isPartialWorkCover(blob)){
        retryPartial(p,owner,revision);
        return blob;
      }
      // A failed thumbnail cache write does not undo the successfully rendered
      // cover or block the independently managed cloud upload.
      void deviceRecords.put(owner,{id:'work-cover:480-front:'+p.id,updatedAt:revision,blob})
        .catch(error=>onError('封面本地缓存暂不可用',p.id,error));
      return blob;
    })().catch(error=>{
      onError('本地封面生成失败',p.id,error);
      const count=(failures.get(token)||0)+1;failures.set(token,count);
      if(count<=2&&!retryTimers.has(token))retryTimers.set(token,setTimeout(()=>{
        retryTimers.delete(token);
        if(owner===account()&&p.updatedAt===revision&&
          ['works','projectPreview'].includes(state.route))void ensure(p).catch(()=>{});
      },count*2500));
      throw error;
    })
      .finally(()=>jobs.delete(token));
    jobs.set(token,job);
    return job;
  }
  function observe(root,projects=[...(state.projects||[]),...(state.trash||[]).filter(entry=>entry.kind==='project').map(entry=>entry.item)]){
    if(!root)return ()=>{};
    const cards=[...root.querySelectorAll('[data-act="open-project"][data-id],[data-cover-project-id]')]
      .filter(card=>{const p=projects.find(item=>item.id===(card.dataset.coverProjectId||card.dataset.id));
        return p&&!p.isSnapshot&&!p.isTemplate&&!peek(p)&&(missing(p)||!hasUsableCover(p));});
    if(!cards.length)return ()=>{};
    let disposed=false,scheduled=false,running=false,cancelScheduled=()=>{};
    const queue=[],queued=new Set();
    const pump=async()=>{
      scheduled=false;
      if(disposed||running||!queue.length)return;
      running=true;
      const p=queue.shift();queued.delete(p.id);
      try{if(!peek(p)&&(missing(p)||!hasUsableCover(p)))await ensure(p);}
      catch{/* ensure reports the failure and retains the original work. */}
      finally{running=false;if(!disposed&&queue.length)schedule();}
    };
    const schedule=()=>{
      if(disposed||scheduled||running)return;
      scheduled=true;
      // Cover rendering is main-thread Canvas work. Wait for a genuinely idle
      // moment after navigation; a card click still loads its document directly.
      cancelScheduled=scheduleForegroundIdle(()=>{if(!disposed)void pump();},
        {minIdleMs:1200,delayMs:400});
    };
    const loadCard=card=>{
      if(disposed)return;
      const p=projects.find(project=>project.id===(card.dataset.coverProjectId||card.dataset.id));
      if(!p||queued.has(p.id)||peek(p)||!missing(p)&&hasUsableCover(p))return;
      const owner=account(),revision=p.updatedAt;
      // Reading a finished thumbnail from IndexedDB does no scene work. Do it
      // as soon as the card is visible; only a true cache miss waits for idle.
      void hydrate(p,owner,revision).then(saved=>{
        if(disposed||saved||owner!==account()||p.updatedAt!==revision||queued.has(p.id))return;
        queued.add(p.id);queue.push(p);schedule();
      });
    };
    const observer=typeof IntersectionObserver==='function'
      ?new IntersectionObserver(rows=>rows.filter(row=>row.isIntersecting)
        .sort((a,b)=>Math.max(0,a.boundingClientRect.top-innerHeight,-a.boundingClientRect.bottom)-
          Math.max(0,b.boundingClientRect.top-innerHeight,-b.boundingClientRect.bottom))
        .forEach(row=>{loadCard(row.target);observer.unobserve(row.target);}),{rootMargin:'350px'}):null;
    observer?.observe&&cards.forEach(card=>observer.observe(card));
    // Use viewport observation when available. Eagerly rendering four covers
    // also worked on offscreen cards and caused a visible pause on return.
    if(!observer)cards.slice(0,2).forEach(loadCard);
    return ()=>{disposed=true;queue.length=0;cancelScheduled();observer?.disconnect();};
  }
  return {peek,cached,ensure,remember,observe,missing,
    dispose(){for(const timer of retryTimers.values())clearTimeout(timer);retryTimers.clear();
      for(const value of entries.values())revokeURL(value.url);entries.clear();jobs.clear();failures.clear();partialAttempts.clear();}};
}
