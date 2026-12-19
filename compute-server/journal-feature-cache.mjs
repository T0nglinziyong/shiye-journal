import {boundedMap} from '../src/bounded-map.js';
// Same shortlist rules as CloudBase migrations 021 and 022. The database
// remains authoritative for visibility, image revisions and index versions.
const idOrder=(a,b)=>a.asset_id<b.asset_id?-1:a.asset_id>b.asset_id?1:0;
const texture=(a,b)=>b.overlap-a.overlap||b.color-a.color||idOrder(a,b);
const colour=(a,b)=>b.color-a.color||b.overlap-a.overlap||idOrder(a,b);
// Build postings once per verified library version. A query touches only
// assets sharing a visual word, including duplicate words within a region.
export const textureLimit=40,colourLimit=180;
function wordIndex(entries){
  const postings=new Map();
  entries.forEach(({tokens},index)=>{
    for(const token of tokens){
      let ids=postings.get(token);
      if(!ids){ids=[];postings.set(token,ids);}
      ids.push(index);
    }
  });
  return words=>{
    const counts=new Uint16Array(entries.length);
    for(const word of words){
      const ids=postings.get(word);
      if(ids)for(const id of ids)counts[id]++;
    }
    return counts;
  };
}
function regionRows(entries,region,idx,count){
  const [l,a,b]=region.labMedian,counts=count(region.words||[]);
  return entries.map((e,i)=>{
    const score=1/(1+Math.abs(l-e.lab[0])/18+Math.abs(a-e.lab[1])/14+
      Math.abs(b-e.lab[2])/14+.5*Math.min(1.5,Math.abs(Math.log(Math.max(.01,region.ratio)/e.aspect))));
    return {asset_id:e.asset_id,region_index:idx,overlap:counts[i],color:Math.round(score*1e4)/1e4};
  });
}
function shortlist(rows,automatic){
  const selected=new Set(rows.sort(texture).slice(0,automatic?16:8).filter(r=>!automatic||r.overlap));
  for(const row of rows.sort(colour).slice(0,automatic?8:4))selected.add(row);
  return [...selected];
}
export function rankLocal(entries,page,manualOnly,count=wordIndex(entries)){
  const manual=(page.manualRegions||[]).flatMap(region=>
    shortlist(regionRows(entries,region,region.manualIndex,count),false)
      .map(r=>({...r,score:(Math.round(r.color*10000)*3+Math.min(12,r.overlap)*2500)/30000,match_source:'manual'}))
      .sort((a,b)=>b.score-a.score||idOrder(a,b)));
  if(manualOnly)return [[],manual];
  const totals=count(new Set(page.words));
  const global=entries.map((e,i)=>{
    const overlap=totals[i];
    return {asset_id:e.asset_id,overlap,score:Math.round(1000*overlap/Math.sqrt(Math.max(1,e.count)))/1000,
      match_source:'database'};
  }).filter(r=>r.overlap).sort((a,b)=>b.score-a.score||b.overlap-a.overlap||idOrder(a,b)).slice(0,textureLimit);
  const regional=new Map();
  page.regions.forEach((region,i)=>{
    for(const row of shortlist(regionRows(entries,region,i,count),true)){
      const prior=regional.get(row.asset_id);
      const best=prior&&texture(prior.best,row)<=0?prior.best:row;
      regional.set(row.asset_id,{best,asset_id:row.asset_id,region_index:best.region_index,
        overlap:Math.max(prior?.overlap||0,row.overlap),color:Math.max(prior?.color||0,row.color)});
    }
  });
  const top=new Map([...regional.values()].sort(colour).slice(0,colourLimit).map(row=>[row.asset_id,row]));
  for(const row of global){
    row.region_index=top.get(row.asset_id)?.region_index??null;
    top.delete(row.asset_id);
  }
  global.sort((a,b)=>b.score-a.score||idOrder(a,b));
  const rest=[...top.values()].map(({asset_id,region_index,overlap,color})=>({
    asset_id,region_index,overlap,score:color,match_source:'segment'
  })).sort((a,b)=>b.score-a.score||idOrder(a,b));
  return [[...global,...rest],manual];
}

const safeID=/^[a-zA-Z0-9_-]{1,128}$/;
const key=row=>JSON.stringify([row.asset_id,row.blob_id,row.image_hash,row.indexed_at]);
const featureTable='shiye_material_features';
const identity='asset_id,blob_id,image_hash,indexed_at';
const summary='words,lab:feature->summary->labMedian,width:feature->width,height:feature->height,version:feature->version';
const pageSize=200;
async function pages(query,table,params,id){
  const rows=[];
  for(;;){
    const cursor=rows.at(-1)?.[id];
    const batch=await query(table,{...params,order:id+'.asc',limit:String(pageSize),...(cursor?{[id]:'gt.'+cursor}:{})});
    if(!Array.isArray(batch)||batch.some(row=>!safeID.test(row[id]))||rows.length+batch.length>4000||
       (cursor&&batch.length&&batch.at(-1)[id]===cursor))throw Error('Unsupported journal index page');
    rows.push(...batch);
    if(batch.length<pageSize)return rows;
  }
}
async function batches(ids,load){
  const groups=[];
  let group=[];
  for(const id of ids){
    if(group.length>=48||group.join(',').length+id.length>2300){
      groups.push('in.('+group.join(',')+')');group=[];
    }
    group.push(id);
  }
  if(group.length)groups.push('in.('+group.join(',')+')');
  return (await boundedMap(groups,3,load)).flat();
}

export function createJournalCache(query,disk=null){
  const accounts=new Map(),payloads=new Map();
  let bytes=0;
  function evict(k){
    const item=payloads.get(k);
    if(item){bytes-=item.bytes;payloads.delete(k);}
  }
  function expire(){
    const cutoff=Date.now()-30*60*1000;
    for(const [user,entry] of accounts){
      if(entry.at<cutoff)accounts.delete(user);
      if(entry.last&&Date.now()-entry.last.at>=5*60*1000)delete entry.last;
    }
    for(const [k,item] of payloads)if(item.at<cutoff)evict(k);
  }
  const timer=setInterval(expire,60000);
  timer.unref();
  async function sync(user){
    const params={user_id:'eq.'+user};
    const prior=accounts.get(user);
    const saved=disk?.summaries(user)||new Map();
    const previous=prior?.map||saved;
    const incremental=!!prior||saved.size>0;
    const [records,versions]=await Promise.all([
      pages(query,'shiye_records',{...params,store:'eq.assets',
        select:'id,blob:record->>blobId,hash:record->>imageHash,hidden:record->>hidden,internal:record->>isProjectInternal,preset:record->>isCreativePreset'},'id'),
      pages(query,featureTable,{...params,select:incremental?identity:identity+','+summary},'asset_id')
    ]);
    const visible=new Map(records.filter(r=>![r.hidden,r.internal,r.preset].some(v=>String(v)==='true')).map(r=>[r.id,r]));
    const map=new Map(),missing=[];
    for(const row of versions){
      const a=visible.get(row.asset_id);
      if(!a||a.blob!==row.blob_id||(a.hash??'blob:'+a.blob)!==row.image_hash)continue;
      const old=previous.get(row.asset_id);
      if(old?.versionKey===key(row))map.set(row.asset_id,prior?old:{...old,tokens:new Set(old.tokens)});
      else {missing.push(row.asset_id);map.set(row.asset_id,{versionKey:key(row)});}
    }
    for(const item of payloads.values())if(item.user===user&&map.get(item.id)?.versionKey!==item.versionKey)evict(item.k);
    if(missing.length){
      const rows=!incremental?versions:missing.length>72?
        await pages(query,featureTable,{...params,select:identity+','+summary},'asset_id'):
        await batches(missing,asset_id=>query(featureTable,{...params,asset_id,select:identity+','+summary}));
      for(const r of rows){
        if(!map.has(r.asset_id))continue;
        if(key(r)!==map.get(r.asset_id).versionKey)throw Error('Journal index changed');
        if(![3,4].includes(Number(r.version))){map.delete(r.asset_id);continue;}
        if(r.lab?.length!==3||!(r.width>0&&r.height>0)||!Array.isArray(r.words))throw Error('Incomplete features');
        map.set(r.asset_id,{versionKey:key(r),asset_id:r.asset_id,lab:r.lab,aspect:Math.max(.01,r.width/r.height),
          count:r.words.length,tokens:new Set(r.words)});
      }
    }
    if([...map.values()].some(r=>!r.tokens))throw Error('Incomplete index');
    disk?.sync(user,map,saved);
    const unchanged=prior&&map.size===previous.size&&[...map].every(([id,row])=>previous.get(id)===row);
    const entry=unchanged?prior:{user,map,count:wordIndex([...map.values()])};
    entry.at=Date.now();
    accounts.delete(user);
    accounts.set(user,entry);
    let total=0;
    for(const entry of accounts.values())total+=entry.map.size;
    while(accounts.size>8||total>5000){
      const oldest=accounts.keys().next().value;
      total-=accounts.get(oldest).map.size;accounts.delete(oldest);
    }
    return entry;
  }
  async function match({user,map,count},page,manualOnly){
    const result=rankLocal([...map.values()],page,manualOnly,count);
    const ids=[...new Set(result.flat().map(r=>r.asset_id))],found=new Map(),missing=[];
    const cacheKey=id=>JSON.stringify([user,map.get(id).versionKey]);
    for(const id of ids){
      const k=cacheKey(id),item=payloads.get(k);
      if(!item){missing.push(id);continue;}
      payloads.delete(k);item.at=Date.now();payloads.set(k,item);
      found.set(id,item.feature);
    }
    const memoryHits=found.size;
    if(disk)for(const id of missing){
      const feature=disk.read(user,id,map.get(id).versionKey);
      if(feature)found.set(id,feature);
    }
    const diskHits=found.size-memoryHits;
    const rows=await batches(missing.filter(id=>!found.has(id)),asset_id=>query(featureTable,{user_id:'eq.'+user,asset_id,select:identity+',feature'}));
    for(const row of rows){
      const id=row.asset_id;
      if(!row.feature||map.get(id)?.versionKey!==key(row))throw Error('Journal candidate changed');
      found.set(id,row.feature);
    }
    if(rows.length)disk?.write(user,rows.map(row=>({id:row.asset_id,rev:key(row),feature:row.feature})));
    for(const id of missing){
      const feature=found.get(id);
      if(!feature)throw Error('Missing journal candidate');
      const k=cacheKey(id),size=Buffer.byteLength(JSON.stringify(feature));
      evict(k);
      payloads.set(k,{k,user,id,versionKey:map.get(id).versionKey,at:Date.now(),bytes:size,feature});
      bytes+=size;
      while(bytes>96*1024*1024)evict(payloads.keys().next().value);
    }
    for(const list of result)for(const row of list){
      row.feature=found.get(row.asset_id);
      if(!row.feature)throw Error('Missing journal candidate');
    }
    return {result,loaded:rows.length,memoryHits,diskHits};
  }
  // Keep one small result per account for a short retry window, never its photo.
  function remember(index,photoKey,json){
    if(accounts.get(index.user)===index&&Buffer.byteLength(json)<=2*1024*1024)
      index.last={photoKey,json,at:Date.now()};
  }
  function recent(user,photoKey){
    const index=accounts.get(user),last=index?.last;
    if(last&&last.photoKey===photoKey&&Date.now()-last.at<5*60*1000)
      return {index,json:last.json};
    return null;
  }
  // Serialize refreshes for one account so an older response cannot overwrite
  // a newer library. Index jobs already have descriptors and need not fetch them again.
  const pending=new Map();
  function prepare(user){
    const next=(pending.get(user)||Promise.resolve()).catch(()=>{}).then(()=>sync(user));
    pending.set(user,next);
    const done=()=>{if(pending.get(user)===next)pending.delete(user);};
    next.then(done,done);
    return next;
  }
  async function indexed(user,features){
    if(!disk||!features.length)return;
    const {map}=await prepare(user);
    const rows=[];
    for(const {assetId:id,blobId,imageHash,feature} of features){
      const rev=map.get(id)?.versionKey;
      if(!rev)continue;
      const [,blob,hash]=JSON.parse(rev);
      if(blob===blobId&&hash===imageHash)rows.push({id,rev,feature});
    }
    disk.write(user,rows);
  }
  return {prepare,match,remember,recent,indexed};
}

// A storage copy has identical bytes, but gets its own job path and lifetime.
// Keep only a short bounded retry window in RAM, never the user's photo on SSD.
export function journalInputs(limit=32*1024*1024,ttl=120000){
  const entries=new Map();
  let size=0;
  const discard=k=>{size-=entries.get(k).data.length;entries.delete(k);};
  const sweep=()=>{for(const [k,v] of entries)if(v.until<=Date.now())discard(k);};
  setInterval(sweep,30000).unref();
  return async(job,download)=>{
    sweep();
    const old=entries.get(job.parameters?.copiedFrom);
    const reused=!!old&&old.user===job.user_id;
    const data=reused?old.data:await download(job.input_path);
    if(data.length<=limit){
      if(entries.has(job.id))discard(job.id);
      entries.set(job.id,{data,user:job.user_id,until:reused?old.until:Date.now()+ttl});
      size+=data.length;
      while(size>limit)discard(entries.keys().next().value);
    }
    return {data,reused};
  };
}
