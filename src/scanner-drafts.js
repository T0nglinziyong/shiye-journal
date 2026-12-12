import {openDB} from 'idb';

let connection;
const database=()=>connection??=openDB('shiye-scanner-drafts',1,{upgrade(db){
  db.createObjectStore('batches',{keyPath:'accountId'});
  db.createObjectStore('photos',{keyPath:'key'});
}});
const photoKey=(accountId,id)=>`${accountId}:${id}`;

export async function loadScannerDraft(accountId){
  if(!accountId)return [];
  const db=await database(),batch=await db.get('batches',accountId);
  if(!batch?.ids?.length)return [];
  const records=await Promise.all(batch.ids.map(id=>db.get('photos',photoKey(accountId,id))));
  return records.filter(Boolean).map(record=>({id:record.id,blob:record.blob,
    name:record.name,type:record.type,lastModified:record.lastModified,corners:record.corners}));
}

export async function saveScannerDraft(accountId,items){
  if(!accountId)return;
  const db=await database(),tx=db.transaction(['batches','photos'],'readwrite'),
    batches=tx.objectStore('batches'),photos=tx.objectStore('photos'),
    previous=await batches.get(accountId),oldIds=new Set(previous?.ids||[]),
    ids=items.map(item=>item.id);
  for(const item of items){
    if(oldIds.delete(item.id))continue;
    const file=item.file;
    await photos.put({key:photoKey(accountId,item.id),id:item.id,blob:file,
      name:file.name,type:file.type,lastModified:file.lastModified,corners:item.corners||null});
  }
  for(const id of oldIds)await photos.delete(photoKey(accountId,id));
  if(ids.length)await batches.put({accountId,ids,updatedAt:Date.now()});
  else await batches.delete(accountId);
  await tx.done;
}

export async function clearScannerDraft(accountId){
  if(!accountId)return;
  const db=await database(),tx=db.transaction(['batches','photos'],'readwrite'),
    batches=tx.objectStore('batches'),photos=tx.objectStore('photos'),
    batch=await batches.get(accountId);
  for(const id of batch?.ids||[])await photos.delete(photoKey(accountId,id));
  await batches.delete(accountId);
  await tx.done;
}
