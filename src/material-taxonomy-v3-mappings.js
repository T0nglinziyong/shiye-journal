// key is v2 kind. In each array: v3 kind, then v2 detail -> [v3 full id or null, optional review reason, optional kind override].
export const mappings={
 sticker:['sticker',{
  subject:[null,'主体是画面作用，不能判断专用功能'],
  decoration:['sticker.decorate'],text:[null,'文字可能是标签、日历、记录或装饰'],
  label:['sticker.label'],functional:[null,'功能贴需判断具体用途']}],
 note:['note',{
  sticky:[null,'局部、全背胶或临时索引未知'],paper:[null,'便签纸不能证明无胶'],
  strip:[null,'条形不决定粘附方式'],card:[null,'便签卡不能证明粘附方式，必要时核对卡片']}],
 tape:['tape',{
  washi:['tape.washi'],fabric:['tape.cloth'],transparent:[null,'透明不能证明 PET'],
  decoration:[null,'装饰用途不能证明基材'],border:[null,'边框图案不能证明基材']}],
 paper:['paper',{
  solid:[null,'纯色不决定用途'],patterned:[null,'花纹不决定用途'],letter:['paper.letter'],
  grid:[null,'方格是版式'],lined:[null,'横线是版式'],dot:[null,'点阵是版式'],textured:[null,'纹理不决定用途']}],
 card:['card',{
  postcard:['postal.postcard',null,'postal'],greeting:['card.greeting'],
  photo:[null,'照片卡发行目的未知'],title:['card.journal','核对是否为手帐标题卡'],information:['card.info']}],
 ticket:['ticket',{
  train:['ticket.transport'],flight:['ticket.flight'],admission:['ticket.admission'],receipt:['ticket.receipt'],
  boarding:['ticket.boarding'],stub:[null,'票根只代表保存状态']}],
 photo:['photo',{
  ordinary:[null,'数字原片或冲印未明'],instant:['photo.instant'],strip:['photo.strip'],
  screenshot:[null,'截图仅表示获取方式，需按内容重判','other'],scan:[null,'核对扫描对象和照片形制']}],
 stamp:['postal',{postage:['postal.postage']}],
 seal:['seal',{postmark:['seal.postmark'],seal:[null,'实体章的成印机制未知'],imprint:['seal.imprint']}],
 frame:['graphic',{photo:['graphic.frame','核对是否独立图形'],decoration:['graphic.frame','核对是否独立图形'],
  corner:['graphic.frame','核对是否独立图形'],album:['graphic.frame','核对是否独立图形']}],
 text:['graphic',{title:['graphic.writing'],letter:['graphic.writing'],number:['graphic.writing'],
  phrase:['graphic.writing'],art:['graphic.writing']}],
 ornament:['ornament',{paperclip:['ornament.clip'],clip:['ornament.clip'],ribbon:['ornament.ribbon'],
  dried_flower:['ornament.botanic'],badge:['ornament.pin'],button:['ornament.button']}],
 pattern:['graphic',{paper_texture:['graphic.texture'],fabric_texture:['graphic.texture'],
  repeat:['graphic.repeat'],ornamental:[null,'需区分循环、背景、条饰与独立图形']}],
 other:['other',{unclassified:[null,'旧数据尚未归类']}]
};
export function resolveV2(kind,detail){
 if(!Object.hasOwn(mappings,kind))throw Error('未知旧大类');
 const [parent,map]=mappings[kind];
 if(detail==null)return {kind:parent,kindDetail:null,reason:kind==='stamp'?'旧邮票未细分，核对旧印章歧义':'原记录未细分'};
 if(typeof detail!=='string'||!detail.startsWith(kind+'.')||!Object.hasOwn(map,detail.slice(kind.length+1)))
   throw Error('未知旧小类或父子不匹配');
 const [kindDetail,reason=null,next=parent]=map[detail.slice(kind.length+1)];
 return {kind:next,kindDetail,reason};
}
