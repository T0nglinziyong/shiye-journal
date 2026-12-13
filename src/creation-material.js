import {itemFromAsset} from './domain.js';
import {materialProcessingSource} from './material-postprocess.js';
import {createTapeStrip,tapeDimensions,tapeRepeatRange} from './tape-strip.js';

export function confirmedImprint(asset){
  const result=asset.kind==='seal'&&asset.imprintProcessing;
  return (result?.confirmed||result?.automatic)&&result.blobId&&result.source===materialProcessingSource(asset)?result:null;
}

// New placements reference the derivative. Existing works keep the version they used.
export function creationMaterial(asset,page,x,y,zIndex,strict=true,lengthScale=1){
  if(asset.kind==='tape'&&asset.physicalWidthMM>0&&asset.physicalHeightMM>0&&tapeRepeatRange(asset)){
    const scale=page.canvas.height/(page.physicalPageHeightMM||297);
    const length=Number(asset.tapeEffectiveLengthMM)||tapeDimensions(asset).lengthMM;
    const half=Math.max(2*scale,Math.min(length*scale*lengthScale,page.canvas.width*.65))/2;
    return createTapeStrip(asset,page,[[x-half,y],[x+half,y]],zIndex);
  }
  const item=itemFromAsset(asset,page,x,y,zIndex,strict);
  return applyImprint(item,confirmedImprint(asset));
}

export function applyImprint(item,imprint){
  if(!imprint)return item;
  delete item.sourceStaticPath;
  item.sourceBlobId=imprint.blobId;
  for(const box of [imprint.params?.crop,imprint.contentBounds]){
    if(!box)continue;
    item.width*=box.right-box.left;
    item.height*=box.bottom-box.top;
  }
  Object.assign(item.generationBaseline??={},{width:item.width,height:item.height});
  item.manualVisualResize=true;
  item.imprintPlacement={version:1,sourceBlobId:imprint.blobId};
  return item;
}
