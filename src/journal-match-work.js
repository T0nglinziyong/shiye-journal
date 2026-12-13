import {creationMaterial} from './creation-material.js';
import {project,primitive} from './domain.js';
import {importPaperDimensions} from './import-save.js';
import {journalMatchPresentation,journalMatchResultWithOverrides,polygonBox} from './journal-match-policy.js';

const hex=rgb=>Array.isArray(rgb)&&rgb.length===3&&rgb.every(x=>Number.isInteger(x)&&x>=0&&x<=255)
  ?'#'+rgb.map(x=>x.toString(16).padStart(2,'0')).join(''):'#fcfaf0';
const bounds=(box,result,d)=>({x:(box[0]+box[2])/(2*result.width)*d.canvas.width,
  y:(box[1]+box[3])/(2*result.height)*d.canvas.height,
  width:(box[2]-box[0])/result.width*d.canvas.width,
  height:(box[3]-box[1])/result.height*d.canvas.height});

export function buildMatchedJournalWork(record,assets,title='导入手账'){
  const result=journalMatchResultWithOverrides(record.matchResult,record.matchOverrides);
  if(!result?.width||!result?.height)throw Error('请先完成素材与文字识别');
  const [paperWidth,paperHeight]=importPaperDimensions(record);
  const ratio=result.width/result.height;
  const p=project(title,{mode:ratio>1.1?'spread':'single',style:'imported'}),d=p.drafts[0];
  d.canvas={width:1000*ratio,height:1000};
  d.physicalPageHeightMM=paperHeight;
  d.pageRatio=`custom:${Math.round(paperWidth/(d.pageMode==='spread'?2:1))}x${Math.round(paperHeight)}`;
  d.paperColor=record.workPaperColor||hex(result.pageColor);
  if(d.pageMode==='spread')d.paperColors={
    left:record.workPaperColorLeft||d.paperColor,
    right:record.workPaperColorRight||d.paperColor};
  d.paperPattern=record.workPaperPattern||'plain';
  d.paperColumns=record.workPaperColumns===true;
  d.items=[];d.textBlocks=[];d.primitives=[];
  const byId=new Map(assets.filter(asset=>!asset.hidden&&!asset.isProjectInternal&&!asset.isCreativePreset)
    .map(asset=>[asset.id,asset]));
  const {reliable,uncertain,textBoxes,circles}=journalMatchPresentation(result,byId.keys());
  const selected=record.matchSelected||new Set();
  const reliableIds=new Set(reliable.map(item=>item.assetId));
  p.usedAssetIDs=[...selected].filter(id=>byId.has(id));
  p.candidateAssetIDs=[];
  p.sourceMatchJobId=record.matchJobId||null;
  for(const match of [...reliable,...uncertain.filter(item=>!reliableIds.has(item.assetId))]){
    if(!selected.has(match.assetId))continue;
    const asset=byId.get(match.assetId),box=polygonBox(match.polygon);
    if(!asset)continue;
    if(!box||!(asset.physicalWidthMM>0&&asset.physicalHeightMM>0)){
      p.candidateAssetIDs.push(asset.id);continue;
    }
    const at=bounds(box,result,d);
    const item=creationMaterial(asset,d,at.x,at.y,d.items.length+10);
    item.rotation=Math.atan2(match.polygon[1][1]-match.polygon[0][1],
      match.polygon[1][0]-match.polygon[0][0])*180/Math.PI;
    item.generationBaseline={x:item.x,y:item.y,width:item.width,height:item.height,
      rotation:item.rotation,zIndex:item.zIndex};
    d.items.push(item);
  }
  // Older reviews may contain an explicit user choice that is no longer
  // presented after colour-only suggestions are suppressed. Keep that choice
  // on the candidate shelf without inventing a position on the page.
  for(const id of selected){
    if(byId.has(id)&&!d.items.some(item=>item.assetID===id)&&!p.candidateAssetIDs.includes(id))
      p.candidateAssetIDs.push(id);
  }
  for(const id of record.matchAddedAssetIds||[]){
    if(selected.has(id)&&byId.has(id)&&!p.candidateAssetIDs.includes(id))p.candidateAssetIDs.push(id);
  }
  const chosenText=record.matchTextSelected;
  textBoxes.forEach((item,index)=>{
    if(chosenText&&!chosenText.has(index))return;
    // OCR text is only a review hint. Printing it with a font changes the
    // user's handwriting; the recognized ink silhouettes remain vector paths.
    const paths=(item.vectorPaths||[]).filter(path=>Array.isArray(path)&&path.length>=3&&
      path.every(point=>Array.isArray(point)&&point.length===2&&point.every(Number.isFinite)));
    if(!paths.length)return;
    const at=bounds(item.bbox,result,d);
    d.primitives.push({...primitive('vector',d),...at,vectorPaths:paths,
      fill:item.inkColor||'#262824',stroke:null,lineWidth:0,zIndex:1000+index});
  });
  const chosenShapes=record.matchShapeSelected;
  circles.forEach((region,index)=>{
    if(chosenShapes&&!chosenShapes.has(index))return;
    const at=bounds(region.bbox,result,d);
    d.primitives.push({...primitive('ellipse',d),...at,fill:hex(region.rgbMedian),
      stroke:null,lineWidth:0,zIndex:900+index});
  });
  p.isDraft=false;p.source='imported';p.isUsed=false;
  p.initialEditorSnapshot={drafts:[structuredClone(d)],activeDraftID:d.id};
  p.draftHistorySnapshots={[d.id]:structuredClone(d)};
  return p;
}
