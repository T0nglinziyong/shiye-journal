import patterns from './cover-patterns/pattern-monster.json' with {type:'json'};

// Pattern paths are selected from Pattern Monster (MIT); see cover-patterns/LICENSE.md.
// A cover is project metadata, never a scene page or a page background.
export const WORK_COVER_PRESETS=[
  {id:'linen-sage',name:'鼠尾草布纹',layout:'label',background:'#dfe9dc',ink:'#304a3c',accent:'#728c70',pattern:'lines-1'},
  {id:'blue-waves',name:'蓝色波纹',layout:'center',background:'#dfe9f0',ink:'#254859',accent:'#8aaebe',pattern:'waves-1'},
  {id:'rose-stars',name:'粉色星点',layout:'label',background:'#f5e5e6',ink:'#704850',accent:'#d49ba6',pattern:'stars-1'},
  {id:'cocoa-herringbone',name:'可可人字纹',layout:'band',background:'#d9c6ac',ink:'#49362b',accent:'#987b61',pattern:'herringbone-1'},
  {id:'cream-diamonds',name:'奶油菱格',layout:'center',background:'#f4eddb',ink:'#655645',accent:'#c8b597',pattern:'diamonds-1'},
  {id:'mint-leaves',name:'薄荷叶影',layout:'arch',background:'#e8eee4',ink:'#365541',accent:'#b2c4a5',pattern:'leaves-1'},
  {id:'night-sprinkles',name:'夜色碎点',layout:'band',background:'#263c47',ink:'#f8f1dd',accent:'#c5b995',pattern:'sprinkles-1'},
  {id:'sunset-waves',name:'夕照波纹',layout:'arch',background:'#f4dfca',ink:'#704b43',accent:'#d8a58c',pattern:'waves-1'},
  {id:'forest-plain',name:'森林精装',layout:'frame',background:'#496355',ink:'#f4ebd7',accent:'#bdcbb5'},
  {id:'terracotta-plain',name:'陶土字帖',layout:'band',background:'#ba7460',ink:'#fff5e5',accent:'#e4bb9f'},
  {id:'lavender-grid',name:'薰衣草格',layout:'frame',background:'#e6e1eb',ink:'#584d69',accent:'#ada0bd',pattern:'diamonds-1'},
  {id:'paper-minimal',name:'素纸留白',layout:'minimal',background:'#f4efe3',ink:'#3f4f45',accent:'#b9c8ab'}
];

export function coverPreset(id){return WORK_COVER_PRESETS.find(row=>row.id===id)||null;}
// Legacy notebooks may have no cover field. Derive a stable design from the
// notebook ID so their appearance is consistent across devices and restores.
export function workCoverDesign(project){
  if(project?.coverDesign?.kind==='image'&&project.coverDesign.blobId)return project.coverDesign;
  if(project?.coverDesign?.kind==='preset'&&coverPreset(project.coverDesign.id))return project.coverDesign;
  const key=String(project?.id||project?.draftNotebookKey||project?.title||'');
  let hash=0;
  for(const character of key)hash=(Math.imul(hash,31)+character.codePointAt(0))>>>0;
  return {kind:'preset',id:WORK_COVER_PRESETS[hash%WORK_COVER_PRESETS.length].id};
}
export function validCoverDesign(value){
  if(value==null)return false;
  return value?.kind==='preset'&&!!coverPreset(value.id)||
    value?.kind==='image'&&typeof value.blobId==='string'&&!!value.blobId;
}
export function patternImage(slug,color){
  const entry=patterns.find(row=>row.slug===slug);
  if(!entry||!/^#[0-9a-f]{6}$/i.test(color))return '';
  const stroke=entry.mode.startsWith('stroke');
  const marks=entry.path.split('~').map(path=>path.replace('/>',
    ` ${stroke?`fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round"`:`fill="${color}"`}/>`)).join('');
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${entry.width}" height="${entry.height}" viewBox="0 0 ${entry.width} ${entry.height}">${marks}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
