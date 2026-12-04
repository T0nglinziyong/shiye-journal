import index from './matching-attribute-index.json' with {type:'json'};

export const matchingVectorModel=index.modelKey;
export const matchingAttributes=index.attributes;
const dimensions=768;
const projectCache=new WeakMap();

export function cosineVector(left,right){
 if(!left||!right||left.length!==right.length)return 0;
 let dot=0,ll=0,rr=0;
 for(let i=0;i<left.length;i++){dot+=left[i]*right[i];ll+=left[i]*left[i];rr+=right[i]*right[i];}
 return ll&&rr?dot/Math.sqrt(ll*rr):0;
}
export function projectedAttributes(embedding){
 if(!embedding||embedding.length!==dimensions)return null;
 if(projectCache.has(embedding))return projectCache.get(embedding);
 const result={};
 for(const [name,{basis}] of Object.entries(matchingAttributes)){
  result[name]=Float32Array.from(basis,row=>{
   let dot=0;for(let i=0;i<dimensions;i++)dot+=embedding[i]*row[i];return dot;
  });
 }
 projectCache.set(embedding,result);
 return result;
}
export function preparedMatchingVector(row){
 if(row?.modelKey!==matchingVectorModel||row.embedding?.length!==dimensions)return null;
 return {...row,projected:row.projected||projectedAttributes(row.embedding)};
}
export function optionMatch(attribute,text){
 const normalized=String(text||'').toLowerCase();
 if(!normalized)return null;
 const patterns={
  color:{warm:/暖|红|橙|金|黄|warm|red|orange/,cool:/冷|蓝|青|绿|cool|blue|green/,pastel:/浅|淡|柔|粉|pastel/,vivid:/鲜|亮|浓|撞色|vivid/,neutral:/中性|黑白|灰|奶油|neutral/,earth:/复古|牛皮|棕|大地|earth/,monochrome:/单色|同色|monochrome/},
  shape:{round:/圆|弧|柔和|round/,angular:/方|几何|矩形|angular/,organic:/植物|花|自然|organic/,linear:/长条|胶带|线|linear/,compact:/小|紧凑|compact/,open:/留白|疏朗|open/},
  style:{photographic:/摄影|照片|影像|photo/,illustrated:/插画|手绘|illustrat/,vintage:/复古|旧物|怀旧|vintage/,minimal:/极简|简洁|留白|minimal/,editorial:/杂志|排版|标题|editorial/,stationery:/文具|手帐|日系|stationery/},
  texture:{paper:/纸|便签|票|paper/,transparent:/透明|通透|transparent/,smooth:/平滑|数码|smooth/,rough:/粗糙|颗粒|rough/,glossy:/光泽|亮面|glossy/},
  mood:{calm:/宁静|淡雅|安静|calm/,playful:/可爱|童趣|活泼|playful/,romantic:/浪漫|梦幻|romantic/,nostalgic:/怀旧|复古|nostalgic/,dramatic:/强烈|大胆|dramatic/,natural:/自然|植物|清新|natural/},
  theme:{travel:/旅|地图|票据|travel/,nature:/植物|花|自然|动物|nature/,daily:/日常|生活|咖啡|食物|daily/,celebration:/庆祝|生日|节日|celebrat/,writing:/文字|阅读|书|清单|计划|writing/,portrait:/人物|肖像|时尚|portrait/}
 };
 const options=matchingAttributes[attribute]?.options||[];
 return options.find(option=>patterns[attribute]?.[option.id]?.test(normalized))||null;
}
export function optionSimilarity(projected,attribute,text){
 const option=optionMatch(attribute,text);
 return option&&projected?.[attribute]?cosineVector(projected[attribute],option.vector):0;
}
