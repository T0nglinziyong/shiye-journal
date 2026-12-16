import {scoreReplacements} from './editor-replacement.js';
import {sceneLayerEntries} from './scene-v2.js';
import {materialOnVisiblePage} from './material-standby.js';
import {scoreRecommendationCandidates} from './matching-materials.js';

// The editor owns no basket. Parked, hidden and off-page items still reserve
// their material IDs, but must never vote for what goes on the visible page.
export function editorMatchingContext(draft,side=null){
  const reserved=new Set(),visible=new Set(),layers=[];
  for(const {kind,value,parents} of sceneLayerEntries(draft,{hidden:true,ink:false})){
    if(kind!=='material'||!value.assetID)continue;
    reserved.add(value.assetID);
    if([value,...parents].some(n=>n.isParked||n.parked||n.hidden||n.isHidden))continue;
    if(materialOnVisiblePage(draft,value,side)){
      visible.add(value.assetID);
      if([value,...parents].every(n=>n.opacity!==0))layers.push(value);
    }
  }
  const height=draft.physicalPageHeightMM;
  const width=draft.canvas.width*height/draft.canvas.height;
  return {reserved,visible,layers,scale:draft.canvas.height/height,pageSize:width>0&&height>0?
    {width:side&&draft.pageMode==='spread'?width/2:width,height}:null};
}

// The existing replace operation resets geometry to the incoming material's
// natural dimensions. Never offer it for a cut, a processed seal or a strip.
export function canReplaceWholeMaterial(entry,asset){
  const item=entry?.value;
  return entry?.kind==='material'&&asset&&asset.id===item.assetID&&
    !['tape','seal'].includes(asset.kind)&&!asset.isProjectInternal&&
    ![item,...(entry.parents||[])].some(n=>n.locked||n.isLocked)&&
    !['tapeStrip','imprintPlacement','splitParentId','cropRect','materialMask','vectorMask',
      'manualVisualCopy','craftDisplaySlices','materialRelation','craftProvenance'].some(key=>item[key]);
}

export function scoreEditorMaterials({context,assets,vectors=[],scope,focusID,targetID}){
  const {reserved,visible,pageSize}=context;
  const focus=visible.has(focusID);
  const replace=scope==='replace';
  if((scope==='focus'||replace)&&!focus)return [];
  const basket=scope==='focus'?[focusID]:[...visible].filter(id=>!replace||id!==focusID);
  const excluded=[...reserved];
  for(const a of assets){
    if(!(a.physicalWidthMM>0&&a.physicalHeightMM>0)||replace&&['tape','seal'].includes(a.kind))
      excluded.push(a.id);
  }
  const rows=scoreRecommendationCandidates({assets,basket,excluded,vectors,pageSize});
  if(!replace)return rows;
  const original=assets.find(a=>a.id===focusID);
  return original?scoreReplacements(rows,context,original,targetID,vectors,basket.length>0):[];
}
