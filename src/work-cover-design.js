import patterns from './cover-patterns/pattern-monster.json' with {type:'json'};

// Pattern paths are selected from Pattern Monster (MIT); see cover-patterns/LICENSE.md.
// A cover is project metadata, never a scene page or a page background.
const LEGACY_WORK_COVER_PRESETS=[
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

// New designs are code-drawn and use the same MIT-licensed local pattern paths.
// Keep the first generation separate: adding a collection must not reshuffle
// the deterministic covers of notebooks that have no saved coverDesign yet.
const NEW_WORK_COVER_PRESETS=[
  {id:'title-ivory',name:'象牙书签',collection:'title',layout:'bookmark',background:'#f5efdf',ink:'#324b3c',accent:'#c6a472'},
  {id:'title-navy',name:'午夜书签',collection:'title',layout:'bookmark',background:'#25364c',ink:'#fff7e8',accent:'#d4aa71'},
  {id:'title-rose',name:'玫瑰书签',collection:'title',layout:'bookmark',background:'#ead1d0',ink:'#693b42',accent:'#b9787c'},
  {id:'title-green',name:'松绿书脊',collection:'title',layout:'spine',background:'#24463e',ink:'#f6eedb',accent:'#a5bb9f'},
  {id:'title-blue',name:'蓝灰书脊',collection:'title',layout:'spine',background:'#8096a4',ink:'#fffaf0',accent:'#d3dfe0'},
  {id:'title-sand',name:'砂金题签',collection:'title',layout:'label',background:'#d2ba92',ink:'#4f3e32',accent:'#f2e3c5'},

  {id:'line-olive',name:'橄榄线稿',collection:'line',layout:'art',art:'flower',background:'#f1f0e5',ink:'#556744',accent:'#8da185',showTitle:false},
  {id:'line-blue',name:'蓝色圆弧',collection:'line',layout:'art',art:'orbit',background:'#ecf0ef',ink:'#496b75',accent:'#9bb4bb',showTitle:false},
  {id:'line-ink',name:'墨色枝叶',collection:'line',layout:'art',art:'branch',background:'#f6f2e9',ink:'#333b36',accent:'#aab6a2',showTitle:false},
  {id:'line-terra',name:'赤陶日线',collection:'line',layout:'art',art:'sun',background:'#f4e9dd',ink:'#a7614d',accent:'#d4a88c',showTitle:false},
  {id:'line-purple',name:'紫色曲线',collection:'line',layout:'art',art:'wave',background:'#f0ecf2',ink:'#76647f',accent:'#bcaac5',showTitle:false},
  {id:'line-forest',name:'森林轮廓',collection:'line',layout:'art',art:'hills',background:'#e6ece5',ink:'#3e6656',accent:'#a5bb9f',showTitle:false},

  {id:'paper-oat',name:'燕麦布纹',collection:'paper',layout:'plain',background:'#d8c8ad',ink:'#5a4c3d',accent:'#ae997d',pattern:'lines-1',showTitle:false},
  {id:'paper-sage',name:'鼠尾草布纹',collection:'paper',layout:'plain',background:'#a9b9a3',ink:'#365444',accent:'#718e76',pattern:'lines-1',showTitle:false},
  {id:'paper-cloud',name:'云灰纸张',collection:'paper',layout:'plain',background:'#d7d8d2',ink:'#4d5855',accent:'#abb2aa',showTitle:false},
  {id:'paper-blush',name:'樱粉纸张',collection:'paper',layout:'plain',background:'#e8d5cf',ink:'#795950',accent:'#bd9d90',showTitle:false},
  {id:'paper-ink',name:'深蓝布纹',collection:'paper',layout:'plain',background:'#334c60',ink:'#eff1e8',accent:'#698295',pattern:'lines-1',showTitle:false},
  {id:'paper-cream',name:'奶油纸张',collection:'paper',layout:'plain',background:'#f5efdF',ink:'#5b5949',accent:'#d9c9a9',showTitle:false},

  {id:'geo-sun',name:'日落拼形',collection:'geometric',layout:'art',art:'geometry',background:'#f4dfce',ink:'#a9674d',accent:'#d5a267',showTitle:false},
  {id:'geo-sky',name:'蓝色拼形',collection:'geometric',layout:'art',art:'geometry',background:'#dfe7ec',ink:'#47687e',accent:'#8eb9c3',showTitle:false},
  {id:'geo-moss',name:'苔绿拼形',collection:'geometric',layout:'art',art:'geometry',background:'#e7eadb',ink:'#536a4b',accent:'#9ead85',showTitle:false},
  {id:'geo-rose',name:'玫瑰拼形',collection:'geometric',layout:'art',art:'geometry',background:'#f2e1df',ink:'#a15d61',accent:'#d8a6a6',showTitle:false},
  {id:'geo-cocoa',name:'可可拼形',collection:'geometric',layout:'art',art:'geometry',background:'#e4d6c4',ink:'#705747',accent:'#b69a7b',showTitle:false},
  {id:'geo-night',name:'夜色拼形',collection:'geometric',layout:'art',art:'geometry',background:'#253a48',ink:'#f1e2c1',accent:'#bc9e75',showTitle:false},

  {id:'pattern-leaves',name:'绿色叶影',collection:'patterns',layout:'plain',background:'#e4eee1',ink:'#405e42',accent:'#7fa37c',pattern:'leaves-1',showTitle:false},
  {id:'pattern-waves',name:'浅蓝波纹',collection:'patterns',layout:'plain',background:'#e2edf0',ink:'#426777',accent:'#91b8c6',pattern:'waves-1',showTitle:false},
  {id:'pattern-stars',name:'杏粉星点',collection:'patterns',layout:'plain',background:'#f3e4dc',ink:'#835c57',accent:'#cc9c85',pattern:'stars-1',showTitle:false},
  {id:'pattern-diamonds',name:'米色菱格',collection:'patterns',layout:'plain',background:'#ece6d8',ink:'#6d6554',accent:'#bdb09a',pattern:'diamonds-1',showTitle:false},
  {id:'pattern-herringbone',name:'暖棕人字纹',collection:'patterns',layout:'plain',background:'#d8cbb7',ink:'#675546',accent:'#ae9a7f',pattern:'herringbone-1',showTitle:false},
  {id:'pattern-sprinkles',name:'彩点碎花',collection:'patterns',layout:'plain',background:'#f0e9df',ink:'#725d56',accent:'#b9988e',pattern:'sprinkles-1',showTitle:false}
];

export const WORK_COVER_COLLECTIONS=[
  {id:'title',name:'题签与名字',description:'让手帐名字成为封面的主角'},
  {id:'line',name:'简单线条',description:'植物、弧线与山形'},
  {id:'paper',name:'布纹与素纸',description:'安静的常规封面'},
  {id:'geometric',name:'几何拼贴',description:'鲜明而克制的图形'},
  {id:'patterns',name:'轻巧图案',description:'重复纹样与颜色'},
  {id:'classic',name:'经典款',description:'保留原有封面'}
];
export const WORK_COVER_PRESETS=[...NEW_WORK_COVER_PRESETS,...LEGACY_WORK_COVER_PRESETS.map(row=>({...row,collection:'classic'}))];

export function coverPreset(id){return WORK_COVER_PRESETS.find(row=>row.id===id)||null;}
// Legacy notebooks may have no cover field. Derive a stable design from the
// notebook ID so their appearance is consistent across devices and restores.
export function workCoverDesign(project){
  if(project?.coverDesign?.kind==='image'&&project.coverDesign.blobId)return project.coverDesign;
  if(project?.coverDesign?.kind==='preset'&&coverPreset(project.coverDesign.id))return project.coverDesign;
  const key=String(project?.id||project?.draftNotebookKey||project?.title||'');
  let hash=0;
  for(const character of key)hash=(Math.imul(hash,31)+character.codePointAt(0))>>>0;
  return {kind:'preset',id:LEGACY_WORK_COVER_PRESETS[hash%LEGACY_WORK_COVER_PRESETS.length].id};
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
