import {primitive} from './domain.js';

const styles={
 m:{kind:'rectangle',title:'主体纸片',strength:.43},
 s:{kind:'rectangle',title:'拼贴纸片',strength:.23},
 w:{kind:'roundedRectangle',title:'标题色块',strength:.67},
 b:{kind:'rectangle',title:'打底纸',strength:.29},
 t:{kind:'rectangle',title:'装饰色带',strength:.54},
 a:{kind:'ellipse',title:'圆形点缀',strength:.62},
};
export function decorativeRole(asset){
 if(asset.kind==='photo'||asset.kind==='text'||asset.role==='information'||asset.role==='focal'||
    asset.contentCategories?.some(c=>c!=='abstract'))return null;
 if(asset.kind==='paper'||asset.role==='background')return 'b';
 if(asset.kind==='ornament'||asset.kind==='graphic'||asset.contentCategories?.includes('abstract')){
  return Math.max(asset.physicalWidthMM/asset.physicalHeightMM,asset.physicalHeightMM/asset.physicalWidthMM)>2?'t':'a';
 }
 return null;
}

export function placementShape(role,asset,outline){
 const style=styles[role];
 if(!style)return null;
 const colors=asset?.systemAttributes;
 const secondary=colors?.secondaryColorHex;
 const palette=[colors?.primaryColorHex,...(Array.isArray(secondary)?secondary:[])];
 // Skip white paper margins so the resulting shape stays visible.
 const rgb=palette.find(hex=>typeof hex==='string'&&/^#[0-9a-f]{6}$/i.test(hex)&&
   hex.slice(1).match(/../g).some(c=>parseInt(c,16)<200))||'#638272';
 const tone=style.strength;
 const fill='#'+rgb.slice(1).match(/../g).map(c=>Math.round(248*(1-tone)+parseInt(c,16)*tone).toString(16).padStart(2,'0')).join('');
 if(role==='m'&&outline==='custom'||role==='s'&&outline==='ellipse')
  return {kind:'ellipse',fill,title:style.title,role};
 const square=role==='a'&&outline==='rect';
 return {kind:square?'roundedRectangle':style.kind,fill,title:square?'方形点缀':style.title,role};
}
export function renderPlacementShape(page,style,box){
 const {x,y,width,height,rotation=0,zIndex=0}=box;
 return {...primitive(style.kind,page),x,y,width,height,rotation,zIndex,fill:style.fill,stroke:null,lineWidth:0};
}
