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
const validEmbeddings=new WeakSet();
export function preparedMatchingVector(row){
 if(row?.modelKey!==matchingVectorModel||row.embedding?.length!==dimensions)return null;
 const vector=row.embedding;
 if(!validEmbeddings.has(vector)){
  if(!(Array.isArray(vector)||ArrayBuffer.isView(vector))||!vector.every(Number.isFinite)||!vector.some(x=>x!==0))return null;
  validEmbeddings.add(vector);
 }
 return {...row,projected:row.projected||projectedAttributes(vector)};
}
const attributePatterns={
  color:{red:/红|赤|朱|crimson|\bred\b/,coral:/珊瑚|鲑|coral|salmon/,pink:/粉|玫瑰|pink|rose/,orange:/橙|桔|orange/,yellow:/黄|柠檬|yellow/,gold:/金|姜黄|赭|gold|ochre/,green:/绿|草色|green/,mint:/薄荷|mint/,teal:/青|湖蓝|蓝绿|turquoise|teal|cyan/,blue:/蓝|蔚蓝|blue/,navy:/藏蓝|海军蓝|深蓝|navy/,purple:/紫|薰衣草|purple|violet|lilac/,brown:/棕|褐|咖色|brown/,beige:/米色|米白|奶油|象牙|beige|cream|ivory/,gray:/灰|银|gray|grey|silver/,black:/黑|black/,white:/白|white/,pastel:/浅淡|低饱和|柔和|马卡龙|pastel/,vivid:/鲜明|亮色|高饱和|撞色|vivid/,earth:/大地|泥土|土色|earth/,monochrome:/单色|同色系|monochrome/},
  shape:{round:/圆|弧|柔和|round/,angular:/方|几何|矩形|angular/,organic:/植物|花|自然|organic/,linear:/长条|胶带|线|linear/,compact:/小|紧凑|compact/,open:/留白|疏朗|open/},
  style:{photographic:/摄影|照片|影像|photo/,illustrated:/插画|手绘|illustrat/,vintage:/复古|旧物|怀旧|vintage/,minimal:/极简|简洁|留白|minimal/,editorial:/杂志|排版|标题|editorial/,stationery:/文具|手帐|日系|stationery/},
  texture:{paper:/纸|便签|票|paper/,transparent:/透明|通透|transparent/,smooth:/平滑|数码|smooth/,rough:/粗糙|颗粒|rough/,glossy:/光泽|亮面|glossy/},
  mood:{calm:/宁静|淡雅|安静|calm/,playful:/可爱|童趣|活泼|playful/,romantic:/浪漫|梦幻|romantic/,nostalgic:/怀旧|复古|nostalgic/,dramatic:/强烈|大胆|dramatic/,natural:/自然|植物|清新|natural/},
  theme:{travel:/旅行|旅途|地图|车票|机票|旅券|travel|journey/,plants:/植物|花|叶|草|树|botan|flower|plant/,animals:/动物|宠物|猫|狗|鸟|蝴蝶|animal|pet/,landscape:/风景|山|森林|田野|landscape|mountain/,sea:/海|沙滩|贝壳|ocean|beach|\bsea\b/,sky:/天空|云|月亮|星星|宇宙|sky|moon|star/,food:/食物|美食|蛋糕|甜点|烘焙|food|dessert/,cafe:/咖啡|茶|饮料|cafe|coffee|\btea\b/,home:/居家|房间|家居|home|room/,daily:/日常|生活|每日|daily|routine/,reading:/阅读|读书|图书|read|book/,writing:/书写|文字|信件|手写|日记|letter|journal|writing/,study:/学习|学校|课堂|study|school/,work:/工作|清单|计划|待办|\bwork\b|plan|checklist/,celebration:/庆祝|生日|派对|礼物|celebrat|birthday|\bparty\b/,holiday:/节日|春节|圣诞|新年|holiday|christmas/,spring:/春|spring/,summer:/夏|summer/,autumn:/秋|autumn|fall/,winter:/冬|雪|winter|snow/,love:/爱情|恋爱|爱心|情侣|love|romance/,friends:/友情|朋友|闺蜜|friend/,family:/家庭|亲子|家人|family/,music:/音乐|歌曲|乐器|演唱会|music|concert/,film:/电影|影院|胶片|film|cinema/,city:/城市|街道|建筑|city|street/,portrait:/人物|人像|肖像|portrait|people/,fashion:/穿搭|服饰|衣服|时尚|fashion|outfit/,sports:/运动|健身|球类|sports|exercise/,art:/艺术|绘画|画展|手工|\bart\b|painting|craft/}
 };
export function matchedOptions(attribute,text){
 const normalized=String(text||'').toLowerCase();
 if(!normalized)return [];
 const options=matchingAttributes[attribute]?.options||[];
 return options.filter(option=>attributePatterns[attribute]?.[option.id]?.test(normalized));
}
export function optionMatch(attribute,text){return matchedOptions(attribute,text)[0]||null;}
export function optionSimilarity(projected,attribute,text){
 const value=projected?.[attribute];
 if(!value)return null;
 const matches=matchedOptions(attribute,text);
 return matches.length?Math.max(...matches.map(option=>cosineVector(value,option.vector))):null;
}
