// Build an editable PowerPoint from the same page/object projection used by
// Goodnotes export. Paper, text, and each other visible object stay separate.
const mime='application/vnd.openxmlformats-officedocument.presentationml.presentation';
const base64=data=>{
  const bytes=data instanceof Uint8Array?data:new Uint8Array(data);
  if(typeof Buffer!=='undefined')return Buffer.from(bytes).toString('base64');
  let binary='';
  for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary);
};
const imageData=(data,format)=>`image/${format};base64,${base64(data)}`;
const color=value=>{const hex=String(value||'#30463d').replace(/^#/,'').slice(0,6);
  return hex.length===3?[...hex].map(part=>part+part).join(''):hex;};

export async function createEditablePptx(pages,{title='拾页手帐'}={}){
  if(!pages?.length)throw Error('没有可导出的页面');
  const {default:PptxGenJS}=await import('pptxgenjs');
  const pptx=new PptxGenJS();
  const first=pages[0];
  pptx.defineLayout({name:'SHIYE_PAGE',width:first.width/72,height:first.height/72});
  pptx.layout='SHIYE_PAGE';
  pptx.author='拾页';
  pptx.subject='可编辑手帐页面';
  pptx.title=title;
  for(const page of pages){
    const slide=pptx.addSlide();
    const fit=Math.min(first.width/page.width,first.height/page.height),
      offsetX=(first.width-page.width*fit)/144,offsetY=(first.height-page.height*fit)/144;
    const box=element=>({x:offsetX+element.x*fit/72,y:offsetY+element.y*fit/72,
      w:element.w*fit/72,h:element.h*fit/72});
    slide.background={color:'FFFFFF'};
    if(page.paperJpeg)slide.addImage({data:imageData(page.paperJpeg,'jpeg'),
      x:offsetX,y:offsetY,w:page.width*fit/72,h:page.height*fit/72});
    for(const element of page.elements||[]){
      if(element.kind==='image')slide.addImage({data:imageData(element.data,element.format||'png'),...box(element)});
      else if(element.kind==='text')slide.addText(element.text||'',{
        ...box(element),fontFace:element.fontName||'Arial',fontSize:element.fontSize*fit,
        color:color(element.color),bold:!!element.bold,italic:!!element.italic,
        align:['left','center','right','justify'].includes(element.alignment)?element.alignment:'left',
        valign:'top',margin:0,breakLine:false,transparency:0
      });
    }
  }
  const result=await pptx.write({outputType:'blob',compression:true});
  return new Blob([result],{type:mime});
}
