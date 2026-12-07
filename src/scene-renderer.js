import {hasGraphicEffects,graphicPaintFrame,inkEffectSVG} from './graphic-effects.js';
import {prepareJournalFont} from './journal-fonts.js';
import {paintMaterialImage} from './material-paint.js';
import {sceneDisplaySiblings} from './craft-display.js';
import {validateSceneExtensions,sceneLayerStyle,applyVectorMask} from './scene-model.js';
import {drawPaper} from './paper-rendering.js';
import {shapeSVG,drawInk,textFont,textFontFamily,drawSceneText} from './editor-tools-model.js';
import {craftSceneHash} from './craft-fingerprint.js';
import {SCENE_MAX_GROUP_DEPTH} from './scene-v2.js';
import {groupMatrix,inverseMatrix,multiplyMatrix,IDENTITY} from './scene-spatial.js';

export const SCENE_RENDERER_VERSION='shiye-scene-v2';
export async function decodeSceneImage(source){
 const image=new Image();image.src=source;
 await image.decode();if(!image.naturalWidth)throw Error('素材图像未解码，不能生成缺图预览');return image;
}
export async function prepareSceneFonts(draft){
 const fonts=globalThis.document?.fonts;
 const texts=[];
 const collect=nodes=>{for(const node of nodes||[]){
   if(node.type==='text')texts.push(node);
   else if(node.type==='group')collect(node.children);
 }};
 collect(draft.layers);
 const requested=[...new Set(texts.map(textFontFamily))];
 if(!fonts)return {status:'environment-unavailable',families:requested};
 const loads=await Promise.all(texts.map(t=>prepareJournalFont(t)));
 if(loads.includes('web-artistic-unavailable'))return {status:'artistic-font-unavailable',families:requested,note:'艺术字体加载失败，当前使用环境后备字体'};
 return {status:'environment-fonts-loaded',families:requested,note:'同一字体名称不证明跨设备字体文件一致'};
}
export async function renderSceneCanvas(draft,{scale=1,loadMaterialImage,createCanvas=()=>document.createElement('canvas'),loadShapeImage=decodeSceneImage,waitForFonts=true,backgroundYield,drawBackground=true,includeParked=false}={}){
 if(!Number.isFinite(scale)||scale<=0||scale>8)throw Error('画面输出比例无效');
 validateSceneExtensions(draft);
 const width=Math.round(draft.canvas.width*scale),height=Math.round(draft.canvas.height*scale);
 if(width<1||height<1||width*height>32_000_000)throw Error('画面输出超过像素预算');
 const fontProfile=waitForFonts?await prepareSceneFonts(draft):{status:'not-checked'};
 const canvas=createCanvas();canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('无法创建画布');ctx.scale(scale,scale);if(drawBackground)drawPaper(ctx,draft);
 const decoded=new Map(),shapes=new Map(),drawMaterial=async(item,target)=>{
   const sourceKey=item.sourceBlobId||item.sourceStaticPath||item.assetID;
   if(!decoded.has(sourceKey))decoded.set(sourceKey,Promise.resolve(loadMaterialImage?.(item.assetID,item)));
   const image=await decoded.get(sourceKey);if(!image)throw Error('缺少素材图像：'+item.assetID);
   paintMaterialImage(target,item,image,{createCanvas});
 };
 const drawLeaf=async(kind,item,target)=>{
   target.save();
   try{
     if(item.shadow){target.shadowColor=item.shadow.color;target.shadowBlur=item.shadow.blur;target.shadowOffsetX=item.shadow.offsetX;target.shadowOffsetY=item.shadow.offsetY;}
     if(kind==='ink'&&hasGraphicEffects(item)){const {svg,frame}=inkEffectSVG(item),key=svg;if(!shapes.has(key))shapes.set(key,loadShapeImage('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg),frame));target.globalAlpha=item.opacity??1;target.globalCompositeOperation=item.blendMode==='multiply'?'multiply':'source-over';target.drawImage(await shapes.get(key),frame.x,frame.y,frame.width,frame.height);return;}
     if(kind==='ink'){target.globalAlpha=item.opacity??1;target.globalCompositeOperation=(item.blendMode==='multiply'?'multiply':'source-over');drawInk(target,[item]);return;}
     target.translate(item.x,item.y);target.rotate((item.rotation||0)*Math.PI/180);
     target.globalAlpha=item.opacity??1;
     const style=sceneLayerStyle(item);
     target.globalCompositeOperation=style.blendMode==='multiply'?'multiply':'source-over';
     if(style.mask&&kind!=='material')applyVectorMask(target,style.mask,item.width,item.height);
     if(kind==='material')await drawMaterial(item,target);
     else if(kind==='shape'){
       const svg=shapeSVG(item),frame=hasGraphicEffects(item)?graphicPaintFrame(item):{width:item.width,height:item.height,left:0,top:0};
       const key=svg+'@'+item.width+'x'+item.height;
       if(!shapes.has(key))shapes.set(key,loadShapeImage('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg),frame));
       target.drawImage(await shapes.get(key),-item.width/2-frame.left,-item.height/2-frame.top,frame.width,frame.height);
     }else if(kind==='text')drawSceneText(target,item);
   }finally{target.restore();}
 };
 let isolatedGroups=0,lastYield=globalThis.performance?.now?.()??0;
 const yieldIfNeeded=async()=>{
   if(!backgroundYield)return;
   const now=globalThis.performance?.now?.()??Date.now();
   if(now-lastYield<12&&!globalThis.navigator?.scheduling?.isInputPending?.({includeContinuous:true}))return;
   await backgroundYield();lastYield=globalThis.performance?.now?.()??Date.now();
 };
 const drawTree=async(nodes,target,depth=0,parentWorld=IDENTITY)=>{
   if(depth>SCENE_MAX_GROUP_DEPTH)throw Error('图层组嵌套超过渲染预算');
   // Physical weave display fragments are projections of one source piece.
   const expanded=sceneDisplaySiblings(nodes).map(node=>({type:node.type,value:node}));
   for(const entry of expanded){
     await yieldIfNeeded();
     const node=entry.value;
     if(node.hidden||node.isHidden||(!includeParked&&(node.isParked||node.parked)))continue;
     if(entry.type!=='group'){await drawLeaf(entry.type,node,target);continue;}
     const style=sceneLayerStyle(node);
     const isolate=(node.opacity??1)!==1||style.blendMode!=='normal'||!!style.mask||!!node.shadow;
     const matrix=groupMatrix(node),world=multiplyMatrix(parentWorld,matrix);
     if(!isolate){target.save();try{target.transform(...matrix);await drawTree(node.children||[],target,depth+1,world);}finally{target.restore();}continue;}
     if(++isolatedGroups>8||width*height*(isolatedGroups+1)>64_000_000)throw Error('复杂图层组合超出内存预算；请降低导出分辨率或减少隔离组');
     const surface=createCanvas();surface.width=width;surface.height=height;
     const inner=surface.getContext('2d');if(!inner)throw Error('无法创建图层组合缓冲');
     // Isolated surfaces are page-sized. Paint in world coordinates so a
     // nested group's negative local coordinates are not clipped at (0,0).
     inner.scale(scale,scale);inner.transform(...world);await drawTree(node.children||[],inner,depth+1,world);
     target.save();
     try{
       target.globalAlpha=node.opacity??1;
       target.globalCompositeOperation=style.blendMode==='multiply'?'multiply':'source-over';
       if(node.shadow){target.shadowColor=node.shadow.color;target.shadowBlur=node.shadow.blur;target.shadowOffsetX=node.shadow.offsetX;target.shadowOffsetY=node.shadow.offsetY;}
       if(style.mask){
         if(node.localTransform){
           if(!node.layoutBox)throw Error('局部组合蒙版需要稳定 layoutBox');
           target.transform(...matrix);
           applyVectorMask(target,style.mask,node.layoutBox.width,node.layoutBox.height);
           target.transform(...inverseMatrix(matrix));
         }else{
           target.translate(draft.canvas.width/2,draft.canvas.height/2);
           applyVectorMask(target,style.mask,draft.canvas.width,draft.canvas.height);
           target.translate(-draft.canvas.width/2,-draft.canvas.height/2);
         }
       }
       // The surface is already in page coordinates. Preserve the parent's
       // current clip, but do not apply its transform a second time.
       target.transform(...inverseMatrix(parentWorld));
       target.drawImage(surface,0,0,draft.canvas.width,draft.canvas.height);
     }finally{target.restore();}
   }
 };
 await drawTree(draft.layers,ctx);
 await yieldIfNeeded();
 return {canvas,report:{rendererVersion:'shiye-scene-v2',sceneHash:craftSceneHash(draft),width,height,fontProfile,resources:'provided-source-images',isolatedGroups}};
}
