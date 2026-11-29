import {createHash} from 'node:crypto';

const endpoint='https://api.deepseek.com/files';
const daySeconds=24*60*60;
const validImage=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
const fileName=(kind,type,bytes)=>'shiye-'+kind+'-'+createHash('sha256').update(bytes).digest('hex')+
  (type==='jpeg'?'.jpg':'.'+type);
const safeExpiry=(file,kind,now)=>kind==='reference'
  ?!file.expires_at
  :Number.isFinite(Number(file.expires_at))&&Number(file.expires_at)*1000>now+5*60*1000;

export function createDeepSeekImageFiles({key,fetcher=fetch,clock=Date.now}={}){
  if(!key)throw Error('DeepSeek 图片文件缓存缺少密钥');
  const known=new Map(),inflight=new Map();let indexed=false,indexing=null;
  const headers={Authorization:'Bearer '+key};
  const request=async(url,options={},signal,timeoutMs=20000)=>{
    const timeout=AbortSignal.timeout(timeoutMs);
    return fetcher(url,{...options,headers:{...headers,...options.headers},
      signal:signal?AbortSignal.any([signal,timeout]):timeout,redirect:'error'});
  };
  const list=async signal=>{
    if(indexed)return;
    if(indexing)return indexing;
    indexing=(async()=>{
      let after='',seen=0;
      do{
        const url=new URL(endpoint);url.searchParams.set('purpose','user_data');
        url.searchParams.set('order','desc');url.searchParams.set('limit','1000');
        if(after)url.searchParams.set('after',after);
        const response=await request(url,{},signal);
        if(!response.ok)throw Error('DeepSeek 文件目录读取失败：HTTP '+response.status);
        const page=await response.json();
        if(!Array.isArray(page.data)||page.data.length>1000)throw Error('DeepSeek 文件目录无效');
        for(const file of page.data){
          if(typeof file.filename==='string'&&/^shiye-(reference|tray)-[a-f0-9]{64}\.(?:jpg|png|webp)$/.test(file.filename)&&
            typeof file.id==='string'){
            const current=known.get(file.filename),kind=file.filename.startsWith('shiye-reference-')?'reference':'tray';
            if(!current||!safeExpiry(current,kind,clock())&&safeExpiry(file,kind,clock()))known.set(file.filename,file);
          }
        }
        seen+=page.data.length;
        after=page.has_more?page.last_id:'';
        if(page.has_more&&(!after||seen>=10000))throw Error('DeepSeek 文件目录未能完整检查');
      }while(after);
      indexed=true;
    })().finally(()=>{indexing=null;});
    return indexing;
  };
  const resolve=async(part,signal)=>{
    const kind=part?._shiyeReuse;
    if(kind!=='reference'&&kind!=='tray')return null;
    const match=validImage.exec(part.image_url?.url||'');
    if(!match)return null;
    const bytes=Buffer.from(match[2],'base64'),name=fileName(kind,match[1],bytes);
    if(inflight.has(name))return inflight.get(name);
    const pending=(async()=>{
      await list(signal);
      let file=known.get(name);
      if(file&&safeExpiry(file,kind,clock()))return file.id;
      if(kind==='tray'){
        const permanent=known.get(fileName('reference',match[1],bytes));
        if(permanent&&safeExpiry(permanent,'reference',clock()))return permanent.id;
      }
      const form=new FormData();form.set('purpose','user_data');
      if(kind==='tray'){
        form.set('expires_after[anchor]','created_at');
        form.set('expires_after[seconds]',String(daySeconds));
      }
      form.set('file',new Blob([bytes],{type:'image/'+match[1]}),name);
      try{
        const response=await request(endpoint,{method:'POST',body:form},signal,45000);
        if(!response.ok)throw Error('DeepSeek 图片文件上传失败：HTTP '+response.status);
        file=await response.json();
        if(typeof file.id!=='string'||file.filename!==name||!safeExpiry(file,kind,clock()))
          throw Error('DeepSeek 图片文件回执无效');
        known.set(name,file);return file.id;
      }catch(error){indexed=false;throw error;}
    })().finally(()=>inflight.delete(name));
    inflight.set(name,pending);return pending;
  };
  const inline=messages=>messages.map(message=>Array.isArray(message.content)?{
    ...message,content:message.content.map(part=>part?._shiyeReuse?{
      type:'image_url',image_url:{...part.image_url,detail:'original'}
    }:part)
  }:message);
  const prepare=async(messages,signal)=>{
    const source=inline(messages),references=[];
    for(const [messageIndex,message] of messages.entries())if(Array.isArray(message.content))
      for(const [partIndex,part] of message.content.entries())if(part?._shiyeReuse)references.push({messageIndex,partIndex,part});
    if(!references.length)return {messages:source,inlineMessages:source,fileIds:[]};
    const ids=await Promise.all(references.map(({part})=>resolve(part,signal).catch(()=>null)));
    const prepared=source.map(message=>Array.isArray(message.content)?{...message,content:[...message.content]}:message);
    references.forEach(({messageIndex,partIndex},index)=>{
      if(ids[index])prepared[messageIndex].content[partIndex]={type:'file',file_id:ids[index]};
    });
    return {messages:prepared,inlineMessages:source,fileIds:ids.filter(Boolean)};
  };
  const invalidate=ids=>{
    const rejected=new Set(ids);
    for(const [name,file] of known)if(rejected.has(file.id))known.delete(name);
    // A stale provider ID must be rechecked on the next request.
    indexed=false;
  };
  return {prepare,invalidate};
}
