// For independent leaves, the editor trays belong to the visible physical
// page. Linked leaves pass no side filter so both halves share one material tray.
export function materialOnVisiblePage(draft,item,side=null){
 if(!side||draft.pageMode!=='spread')return true;
 if(!Number.isFinite(item.x)||!Number.isFinite(item.width)||!Number.isFinite(item.height))return true;
 const angle=(item.rotation||0)*Math.PI/180;
 const halfWidth=(Math.abs(item.width*Math.cos(angle))+Math.abs(item.height*Math.sin(angle)))/2;
 const seam=draft.canvas.width/2;
 return side==='left'?item.x-halfWidth<seam:item.x+halfWidth>seam;
}

export function standbyMaterialRows(draft,assets,side=null){
 const byID=new Map(assets.map(asset=>[asset.id,asset]));
 return draft.items.filter(item=>item.isParked&&materialOnVisiblePage(draft,item,side))
  .map(item=>({asset:byID.get(item.assetID),item})).filter(row=>row.asset);
}
