import {boundedMap} from '../src/bounded-map.js';
// Same shortlist rules as CloudBase migrations 021 and 022. The database
// remains authoritative for visibility, image revisions and index versions.
const idOrder=(a,b)=>a.asset_id<b.asset_id?-1:a.asset_id>b.asset_id?1:0;
const texture=(a,b)=>b.overlap-a.overlap||b.color-a.color||idOrder(a,b);
const colour=(a,b)=>b.color-a.color||b.overlap-a.overlap||idOrder(a,b);
const hits=(tokens,words)=>{
  let n=0;
  for(const word of words)if(tokens.has(word))n++;
  return n;
};
function regionRows(entries,region,idx){
  const [l,a,b]=region.labMedian;
  return entries.map(e=>{
    const score=1/(1+Math.abs(l-e.lab[0])/18+Math.abs(a-e.lab[1])/14+
      Math.abs(b-e.lab[2])/14+.5*Math.min(1.5,Math.abs(Math.log(Math.max(.01,region.ratio)/e.aspect))));
    return {asset_id:e.asset_id,region_index:idx,overlap:hits(e.tokens,region.words||[]),color:Math.round(score*1e4)/1e4};
  });
}
function shortlist(rows,automatic){
  const selected=new Set(rows.sort(texture).slice(0,automatic?16:8).filter(r=>!automatic||r.overlap));
  for(const row of rows.sort(colour).slice(0,automatic?8:4))selected.add(row);
  return [...selected];
}
export function rankLocal(entries,page,manualOnly){
  const manual=(page.manualRegions||[]).flatMap(region=>
    shortlist(regionRows(entries,region,region.manualIndex),false)
      .map(r=>({...r,score:(Math.round(r.color*10000)*3+Math.min(12,r.overlap)*2500)/30000,match_source:'manual'}))
      .sort((a,b)=>b.score-a.score||idOrder(a,b)));
  if(manualOnly)return [[],manual];
  const words=[...new Set(page.words)];
  const global=entries.map(e=>{
    const overlap=hits(e.tokens,words);
    return {asset_id:e.asset_id,overlap,score:Math.round(1000*overlap/Math.sqrt(Math.max(1,e.count)))/1000,
      match_source:'database'};
  }).filter(r=>r.overlap).sort((a,b)=>b.score-a.score||b.overlap-a.overlap||idOrder(a,b)).slice(0,32);
  const regional=new Map();
  page.regions.forEach((region,i)=>{
    for(const row of shortlist(regionRows(entries,region,i),true)){
      const prior=regional.get(row.asset_id);
      const best=prior&&texture(prior.best,row)<=0?prior.best:row;
      regional.set(row.asset_id,{best,asset_id:row.asset_id,region_index:best.region_index,
        overlap:Math.max(prior?.overlap||0,row.overlap),color:Math.max(prior?.color||0,row.color)});
    }
  });
  const top=new Map([...regional.values()].sort(colour).slice(0,72).map(row=>[row.asset_id,row]));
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
  for(let i=0;i<ids.length;i+=24)groups.push('in.('+ids.slice(i,i+24).join(',')+')');
  return (await boundedMap(groups,3,load)).flat();
}

export function createJournalCache(query){
  const accounts=new Map(),payloads=new Map();
  let bytes=0;
  function evict(k){
    const item=payloads.get(k);
    if(item){bytes-=item.bytes;payloads.delete(k);}
  }
  function expire(){
    const cutoff=Date.now()-30*60*1000;
    for(const [user,entry] of accounts)if(entry.at<cutoff)accounts.delete(user);
    for(const [k,item] of payloads)if(item.at<cutoff)evict(k);
  }
  const timer=setInterval(expire,60000);
  timer.unref();
  async function sync(user){
    const params={user_id:'eq.'+user};
    const previous=accounts.get(user)?.map||new Map();
    const [records,versions]=await Promise.all([
      pages(query,'shiye_records',{...params,store:'eq.assets',
        select:'id,blob:record->>blobId,hash:record->>imageHash,hidden:record->>hidden,internal:record->>isProjectInternal,preset:record->>isCreativePreset'},'id'),
      pages(query,featureTable,{...params,select:identity},'asset_id')
    ]);
    const visible=new Map(records.filter(r=>![r.hidden,r.internal,r.preset].some(v=>String(v)==='true')).map(r=>[r.id,r]));
    const map=new Map(),missing=[];
    for(const row of versions){
      const a=visible.get(row.asset_id);
      if(!a||a.blob!==row.blob_id||(a.hash??'blob:'+a.blob)!==row.image_hash)continue;
      const old=previous.get(row.asset_id);
      if(old?.versionKey===key(row))map.set(row.asset_id,old);
      else {missing.push(row.asset_id);map.set(row.asset_id,{versionKey:key(row)});}
    }
    for(const item of payloads.values())if(item.user===user&&map.get(item.id)?.versionKey!==item.versionKey)evict(item.k);
    if(missing.length){
      const rows=missing.length>72?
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
    accounts.delete(user);
    accounts.set(user,{at:Date.now(),map});
    let total=0;
    for(const entry of accounts.values())total+=entry.map.size;
    while(accounts.size>8||total>5000){
      const oldest=accounts.keys().next().value;
      total-=accounts.get(oldest).map.size;accounts.delete(oldest);
    }
    return {user,map};
  }
  async function match({user,map},page,manualOnly){
    const result=rankLocal([...map.values()],page,manualOnly);
    const ids=[...new Set(result.flat().map(r=>r.asset_id))],found=new Map(),missing=[];
    const cacheKey=id=>JSON.stringify([user,map.get(id).versionKey]);
    for(const id of ids){
      const k=cacheKey(id),item=payloads.get(k);
      if(!item){missing.push(id);continue;}
      payloads.delete(k);item.at=Date.now();payloads.set(k,item);
      found.set(id,item.feature);
    }
    const rows=await batches(missing,asset_id=>query(featureTable,{user_id:'eq.'+user,asset_id,select:identity+',feature'}));
    for(const row of rows){
      const id=row.asset_id;
      if(!row.feature||map.get(id)?.versionKey!==key(row))throw Error('Journal candidate changed');
      const k=cacheKey(id),size=Buffer.byteLength(JSON.stringify(row.feature));
      evict(k);
      payloads.set(k,{k,user,id,versionKey:key(row),at:Date.now(),bytes:size,feature:row.feature});
      bytes+=size;
      while(bytes>96*1024*1024)evict(payloads.keys().next().value);
      found.set(id,row.feature);
    }
    for(const list of result)for(const row of list){
      row.feature=found.get(row.asset_id);
      if(!row.feature)throw Error('Missing journal candidate');
    }
    return {result,loaded:missing.length};
  }
  return {prepare:sync,match};
}
