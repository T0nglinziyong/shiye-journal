const paper='./import-paper-demo.webp'
const journal='./import-journal-demo.webp'

const items=[
  ['湖畔明信片','卡片 · 明信片','105 × 74','湖泊 山野 水彩 自然 旅行 风景 蓝绿 清新', [428,209,430,330],'M437 250 L832 219 847 501 454 526Z'],
  ['枝叶贴纸','贴纸 · 异形贴纸','72 × 89','植物 枝叶 清新 花草 水彩 橄榄绿 自然 手绘',[920,185,294,355],'M966 521 Q959 511 972 489 Q984 476 951 469 Q923 457 931 410 Q935 372 984 385 Q982 359 998 349 L994 327 Q994 297 1018 290 L1017 264 Q1017 222 1050 239 Q1061 243 1079 215 Q1116 176 1137 216 Q1156 251 1144 286 Q1233 291 1186 348 Q1178 362 1147 377 Q1161 396 1145 421 Q1151 447 1115 455 Q1105 485 1060 490 Q1028 485 1012 506 Q983 540 966 521Z'],
  ['格纹胶带','胶带 · 和纸胶带','80 × 23','格纹 鼠尾草绿 复古 方格 田园 清新 边框 拼贴',[475,607,337,117],'M501 620H797L789 634L793 645L777 666L782 680L769 700L776 707H485L496 690L492 683L501 672L493 658L501 648L491 635Z'],
  ['复古票根','纸品 · 票据','82 × 42','票据 复古 暖黄 票根 纸品 怀旧 留白 拼贴',[869,575,330,181],'M880 607Q899 607 903 585H1161 Q1165 603 1186 607V621Q1171 630 1186 639V683Q1172 695 1186 703V719Q1166 720 1162 741H902Q898 720 880 719V704Q896 694 880 684V639Q897 630 880 621Z']
]
// The four inside edges of the sheet in the built-in 1672 × 941 desk photo.
export const sheet={left:283,top:89,width:1104,height:762}
export const a4={width:1188,height:840}
// This example is photographed straight on. The measured inner page edges
// exclude the desk and cover. All positions use the same rectified frame.
export const spread={left:224,top:104,width:1278,height:682}
export const book={width:spread.width,height:spread.height}
export let correctedPaper,correctedJournal
const locations=[[380,211,451,337,0],[902,217,281,357,1],[480,184,217,94,2],[974,465,334,176,3],[1071,598,151,61,2]]
 .map(([x,y,w,h,i])=>[x-spread.left,y-spread.top,w,h,i])
export {items,locations,paper,journal}
const toBlob=c=>new Promise(r=>c.toBlob(r))
function rectify(img,area,size){
 const canvas=document.createElement('canvas')
 Object.assign(canvas,size)
 canvas.getContext('2d').drawImage(img,area.left,area.top,area.width,area.height,0,0,size.width,size.height)
 return canvas.toDataURL('image/webp',.96)
}
export async function sampleData(){
 const img=new Image(),pages=new Image()
 img.src=paper;pages.src=journal
 await Promise.all([img.decode(),pages.decode()])
 correctedPaper=rectify(img,sheet,a4)
 correctedJournal=rectify(pages,spread,book)
 return Promise.all(items.map(async ([title,,sz,tags,[x,y,w,h],path],i)=>{
   const c=document.createElement('canvas');c.width=w;c.height=h
   const g=c.getContext('2d',{willReadFrequently:true})
   g.translate(-x,-y);g.drawImage(img,0,0)
   const original=await toBlob(c)
   g.clearRect(x,y,w,h);g.clip(new Path2D(path));g.drawImage(img,0,0)
   const pixels=g.getImageData(0,0,w,h).data
   const mask={width:w,height:h,alpha:Uint8Array.from({length:w*h},(_,n)=>pixels[n*4+3])}
   const saved=await toBlob(c)
   const [width,height]=sz.split(' × ').map(Number)
   const region={x:(x-sheet.left)/sheet.width,y:(y-sheet.top)/sheet.height,w:w/sheet.width,h:h/sheet.height,mask}
   return {id:'new'+i,i,title,width,height,region,original,saved,selected:true,importQuantity:[3,3,5,3][i],url:c.toDataURL(),tags:tags.split(' ')}
 }))
}
