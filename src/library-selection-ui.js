import {finishSelection} from './library-selection-model.js';
import {addMatchingFromLibrary} from './matching-selection.js';
import {beginAssetReclassification,runAssetReclassification} from './asset-reclassification.js';
import {hiddenAssetCopy} from './asset-retention.js';
import {updateShell} from './react-shell.jsx';
import {decodeImageBlob} from './image-blob-decoder.js';
import {planLegacyInventoryBatchConversion} from './legacy-inventory-conversion.js';

export async function runAssetBatchAction(c,selection,action,value){
  const {state,db,render}=c;
  const selected=()=>state.assets.filter(asset=>selection.selected.has(asset.id));
  if(['favorite','delete','assign-series','assign-new-series','set-consumable','classify'].includes(action)
    &&selected().some(asset=>asset.isCreativePreset))
    throw Error('预设素材属于公共图库；可加入创作、导出或打印，不能修改图库原件');
  switch(action){
    case 'add-matching':{
      addMatchingFromLibrary(state,[...selection.selected]);finishSelection(selection);
      updateShell({basketCount:state.basket.length});
      void c.matchingSession?.persist?.().catch(console.warn);
      c.toast('已加入搭配素材篮 · ★ 必须使用');return;
    }
    case 'delete':{
      const records=selected();
      if(!records.length||!c.confirmed&&!confirm('将所选 '+records.length+' 件素材移到最近删除？'))return;
      const entries=records.map(item=>({id:crypto.randomUUID(),kind:'asset',item:structuredClone(item),date:new Date().toISOString()}));
      const hidden=records.map(hiddenAssetCopy);
      await db.transaction(['assets','trash'],tx=>{
        for(let index=0;index<entries.length;index++){
          tx.objectStore('assets').put(hidden[index]);tx.objectStore('trash').put(entries[index]);
        }
      });
      for(const item of hidden)Object.assign(state.assets.find(asset=>asset.id===item.id),item);
      state.basket=state.basket.filter(id=>!selection.selected.has(id));
      state.trash.push(...entries);finishSelection(selection);render();return;
    }
    case 'export':return exportImages(c,selection,value);
    case 'print':return c.exportSelectedMaterials([...selection.selected]);
    case 'assign-series':return assignSeries(c,selection,value);
    case 'assign-new-series':{
      const name=String(value||'').trim();if(!name)throw Error('请填写系列名称');
      const series={id:crypto.randomUUID(),title:name,introduction:'',
        createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
      return assignSeries(c,selection,series.id,series);
    }
    case 'favorite':{
      const revised=selected().map(a=>({...a,isFavorite:!!value,updatedAt:new Date().toISOString()}));
      await db.transaction(['assets'],tx=>{for(const a of revised)tx.objectStore('assets').put(a);});
      const updates=new Map(revised.map(a=>[a.id,a]));
      state.assets=state.assets.map(a=>updates.get(a.id)||a);
      render();c.toast((value?'已收藏':'已取消收藏')+revised.length+' 件素材');return;
    }
    case 'set-consumable':{
      const nonConsumable=!!value,at=new Date().toISOString();
      const conversion=planLegacyInventoryBatchConversion(selected(),state.inventoryRecords,state.projects);
      const converted=new Map(conversion.assets.map(asset=>[asset.id,{...asset,nonConsumable,
        nonConsumableSource:'user'}]));
      const revised=selected().map(asset=>converted.get(asset.id)||
        {...asset,nonConsumable,nonConsumableSource:'user',updatedAt:at});
      const newRecords=conversion.records;
      const removedRecords=conversion.removedRecords;
      const operations=[...revised.map(item=>({store:'assets',action:'put',item})),
        ...newRecords.map(item=>({store:'meta',action:'put',item})),
        ...removedRecords.map(item=>({store:'meta',action:'delete',id:item.id})),
        ...conversion.revisedRecords.map(item=>({store:'meta',action:'put',item})),
        ...conversion.backups.map(item=>({store:'meta',action:'put',item}))];
      await db.stageImport({names:['assets','meta'],operations});
      for(const asset of revised){const existing=state.assets.find(item=>item.id===asset.id);
        if(asset.inventoryRecordTracking===true)delete existing.stockCount;
        Object.assign(existing,asset);}
      const removedIds=new Set(removedRecords.map(item=>item.id));
      const revisedRecords=new Map(conversion.revisedRecords.map(item=>[item.id,item]));
      state.inventoryRecords=[...state.inventoryRecords.filter(item=>!removedIds.has(item.id))
        .map(item=>revisedRecords.get(item.id)||item),...newRecords];
      render();c.toast('已设置 '+revised.length+' 件素材为'+(nonConsumable?'非耗材':'是耗材'));return;
    }
    case 'classify':{
      const records=await beginAssetReclassification(selected().map(asset=>structuredClone(asset)),
        {db,state,render});
      await runAssetReclassification(records,{...c,db,state,render});
      return;
    }
    default:throw Error('未知素材批量操作：'+action);
  }
}

async function assignSeries(c,selection,id,newSeries=null){
  const revised=c.state.assets.filter(asset=>selection.selected.has(asset.id))
    .map(asset=>({...asset,seriesID:id}));
  await c.db.transaction(newSeries?['assets','series']:['assets'],tx=>{
    if(newSeries)tx.objectStore('series').put(newSeries);
    for(const asset of revised)tx.objectStore('assets').put(asset);
  });
  if(newSeries)c.state.series.push(newSeries);
  for(const asset of revised)Object.assign(c.state.assets.find(item=>item.id===asset.id),asset);
  finishSelection(selection);c.render();c.toast('已更新所属系列');
}

async function exportImages(c,selection,format){
  const records=c.state.assets.filter(asset=>selection.selected.has(asset.id)),files=[];
  for(const asset of records){
    const blobId=format==='original'?asset.originalBlobId||asset.blobId:asset.blobId;
    let blob=blobId?(await c.db.get('blobs',blobId))?.data:null;
    if(!(blob instanceof Blob)||!blob.size){
      if(format==='original'&&asset.originalBlobId&&asset.originalBlobId!==asset.blobId)
        throw Error('「'+asset.title+'」没有可导出的原始图像');
      // The catalog image may be a low-resolution preview or a placeholder.
      // Only built-in presets have a static source suitable for export.
      if(!asset.isCreativePreset||!asset.staticPath)
        throw Error('「'+asset.title+'」的原图尚未准备好，请等待上传完成后重试');
      const response=await fetch(asset.staticPath);
      if(!response.ok)throw Error('「'+asset.title+'」的预设图像读取失败');
      blob=await response.blob();
    }
    if(format!=='original'){
      const bitmap=await decodeImageBlob(blob);
      try{
        const canvas=document.createElement('canvas');
        canvas.width=bitmap.width;canvas.height=bitmap.height;
        const context=canvas.getContext('2d');
        if(!context)throw Error('素材导出画布不可用');
        if(format==='jpeg'){context.fillStyle='white';context.fillRect(0,0,canvas.width,canvas.height);}
        context.drawImage(bitmap,0,0);
        blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/'+format,.95));
        if(!(blob instanceof Blob)||!blob.size)throw Error('「'+asset.title+'」的导出图片编码失败');
      }finally{bitmap.close?.();}
    }
    const ext=({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif',
      'image/svg+xml':'svg','image/avif':'avif','image/heic':'heic'})[blob.type]||'bin';
    files.push(new File([blob],asset.title.replace(/[\\/:*?"<>|]/g,'_')+'.'+ext,{type:blob.type}));
  }
  let shared=false;
  if(navigator.canShare?.({files})){
    try{await navigator.share({files,title:'拾页素材图像'});shared=true;}
    catch(error){if(error.name==='AbortError')return;}
  }
  if(!shared)for(const file of files)c.download(file,file.name);
  const at=new Date().toISOString();
  const revised=records.map((asset,index)=>({...asset,exportEvents:[...(asset.exportEvents||[]),
    {id:crypto.randomUUID(),at,format,filename:files[index].name}]}));
  await c.db.transaction(['assets'],tx=>{
    for(const asset of revised)tx.objectStore('assets').put(asset);
  });
  for(const asset of revised)Object.assign(c.state.assets.find(item=>item.id===asset.id),asset);
  c.toast('已导出 '+files.length+' 张图像');
}
