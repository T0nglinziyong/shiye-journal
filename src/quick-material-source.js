// Image retrieval is allowed in Quick Use; only recognition stays on device.
export async function loadQuickMaterialBlob(id,{url,localBlob,previewBlob,originalBlob,fetchImage=fetch}){
  if(url)try{
    const response=await fetchImage(url);
    if(response.ok){const blob=await response.blob();if(blob?.size)return blob;}
  }catch{/* A stale object URL must not prevent a cloud read. */}
  const local=await localBlob(id).catch(()=>null);
  if(local?.size)return local;
  const preview=await previewBlob(id).catch(()=>null);
  if(preview?.size)return preview;
  return originalBlob(id);
}
