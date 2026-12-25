import {cosineVector,matchedOptions} from './matching-vector-ranker.js';

// The descriptions interpret layout functions, not a prescribed subject.
// The same visual attribute index as the matching page runs offline.
const purposes={
 m:'主视觉，完整的照片、卡片或贴纸',
 b:'层次柔和的打底纸或便签',
 s:'呼应主体的照片、票据或剪贴纸片',
 w:'有可读文字的标题字或字条',
 t:'衔接画面的长条纸片、胶带或色带',
 a:'小巧的装饰贴纸或色块'
};
export function describeSlot(slot){
 const {role,shape,w,h}=slot;
 if(role==='m'&&Math.max(w/h,h/w)>3.3)return '贯穿画面的长条主视觉，胶带或长纸条';
 if(role==='m'&&shape==='custom')return '轮廓鲜明的异形主体，人物、植物或动物剪影';
 const outline=shape==='ellipse'?'圆形或弧形':w/h>1.45?'横向':h/w>1.45?'竖向':'方形';
 return outline+'，'+purposes[role];
}

const axes=['shape','theme','style','texture','mood','color'];
export function describeAsset(a){
 const labels=[a.title,...(a.tags||[]),...(a.contentTags||[]),...(a.styleTags||[]),...(a.themeTags||[]),
  ...(a.contentCategories||[])].join(' ');
 return Object.fromEntries(axes.map(axis=>[axis,new Set(matchedOptions(axis,labels).map(o=>o.id))]));
}
export function briefMatcher(text){
 const terms=axes.map(axis=>[axis,matchedOptions(axis,text)]).filter(([,options])=>options.length);
 const cache=new WeakMap();
 return row=>{
  if(cache.has(row))return cache.get(row);
  let sum=0;
  for(const [axis,options] of terms){
   const values=row.vector?.projected?.[axis];
   const direct=options.some(o=>row.labels[axis].has(o.id));
   const visual=values?Math.max(...options.map(o=>cosineVector(values,o.vector))):0;
   sum+=direct?1:Math.max(0,Math.min(1,.5+visual*.5));
  }
  const score=terms.length?sum/terms.length:.5;
  cache.set(row,score);
  return score;
 };
}

// A printed caption has a different purpose from a product code. Prefer
// positive evidence of lettering; an information role alone is ambiguous.
export function letteringStrength(asset){
 const words=[asset.title,...(asset.tags||[]),...(asset.contentTags||[])].join(' ');
 if(/条形码|条码|二维码|包装|barcode/i.test(words))return 0;
 if(asset.kind==='text'||asset.kindDetail==='graphic.writing')return 1;
 const print=/字母|字样|标语|短句|标题|手写|书法|语录|诗句|文字[剪卡贴]|汉字|lettering|typography/i;
 // A cassette labelled "A" can have a letter tag without being lettering.
 if(print.test(asset.title||''))return 1;
 if(asset.contentCategories?.[0]==='written')return print.test(words)?1:.68;
 if(!asset.contentCategories?.length&&print.test(words))return .8;
 return asset.role==='information'&&!asset.contentCategories?.length ? .48:0;
}
