// Goodnotes schema-24 container writer. Wire layout adapted from gnnote
// (https://github.com/jakubfabrici/notability-goodnotes), MIT licensed.
// See src/vendor/gnnote-LICENSE. Each page uses a PDF paper attachment and
// keeps images/text as separate Goodnotes elements rather than flattening them.
import {zipSync} from 'fflate';

const enc=new TextEncoder(),CANVAS_PER_POINT=132/72,SCHEMA=24;
const CONSTANT_UUID='5A53E89E-F4C2-4548-8DD3-E9DF9FB4592E';
const PAGE_COLOUR=Uint8Array.from('0a2e122c0a140ddedd5d3f15dedd5d3f1ddedd5d3f250000803f12140d0000803f150000803f1d0000803f250000803f'.match(/../g).map(x=>parseInt(x,16)));
const join=(...parts)=>{const bytes=parts.filter(Boolean),out=new Uint8Array(bytes.reduce((n,x)=>n+x.length,0));let at=0;for(const x of bytes){out.set(x,at);at+=x.length;}return out;};
const vb=value=>{let n=BigInt(value),out=[];if(n<0n)n=BigInt.asUintN(64,n);do{let b=Number(n&127n);n>>=7n;if(n)b|=128;out.push(b);}while(n);return Uint8Array.from(out);};
const key=(field,wire)=>vb(field*8+wire);
const bytes=(field,value)=>{const payload=typeof value==='string'?enc.encode(value):value;return join(key(field,2),vb(payload.length),payload);};
const msg=bytes;
const num=(field,value)=>join(key(field,0),vb(value));
const float=(field,value)=>{const data=new Uint8Array(4);new DataView(data.buffer).setFloat32(0,value,true);return join(key(field,5),data);};
const double=(field,value)=>{const data=new Uint8Array(8);new DataView(data.buffer).setFloat64(0,value,true);return join(key(field,1),data);};
const records=values=>join(...values.map(x=>join(vb(x.length),x)));
const point=(x,y)=>join(float(1,x),float(2,y));
const rect=(x,y,w,h)=>join(msg(1,point(x,y)),msg(2,point(w,h)));
const uuid=()=>crypto.randomUUID().toUpperCase();
const pageIDs=()=>{let p=uuid(),tail=Math.floor(Math.random()*15);p=p.slice(0,-1)+tail.toString(16).toUpperCase();return [p,p.slice(0,-1)+(tail+1).toString(16).toUpperCase()];};
const rgb=value=>{const m=/^#([0-9a-f]{6})$/i.exec(value||'');return m?[0,2,4].map(i=>parseInt(m[1].slice(i,i+2),16)): [0,0,0];};
const rtfEscape=value=>Array.from(String(value||'').replace(/\r\n?/g,'\n')).map(ch=>{
  if(ch==='\\'||ch==='{'||ch==='}')return '\\'+ch;
  if(ch==='\n')return '\\par\n';
  if(ch==='\t')return '\\tab ';
  const cp=ch.codePointAt(0);
  if(cp>=32&&cp<127)return ch;
  if(cp<32)return '';
  const units=cp>65535?[0xd800+((cp-65536)>>10),0xdc00+((cp-65536)&1023)]:[cp];
  return units.map(n=>'\\u'+(n>=32768?n-65536:n)+' ').join('');
}).join('');
function textRTF(element,size){
  const [r,g,b]=rgb(element.color),font='HelveticaNeue',half=Math.max(1,Math.round(size*2));
  const bold=!!element.bold,italic=!!element.italic,face=font+(bold&&italic?'-BoldItalic':bold?'-Bold':italic?'-Italic':'');
  const align=element.alignment==='center'?'\\qc':element.alignment==='right'?'\\qr':'';
  return enc.encode('{\\rtf1\\ansi\\ansicpg1252\\cocoartf2709\n'+
    '\\cocoatextscaling1\\cocoaplatform1{\\fonttbl\\f0\\fnil\\fcharset0 '+face+';}\n'+
    '{\\colortbl;\\red255\\green255\\blue255;\\red'+r+'\\green'+g+'\\blue'+b+';}\n'+
    '{\\*\\expandedcolortbl;;\\cssrgb\\c'+Math.round(r/255*100000)+'\\c'+Math.round(g/255*100000)+'\\c'+Math.round(b/255*100000)+';}\n'+
    '\\pard'+Array.from({length:12},(_,i)=>'\\tx'+560*(i+1)).join('')+'\\sl-'+Math.round(size*559/24)+align+'\\pardirnatural\\partightenfactor0\n\n'+
    '\\f0'+(italic?'\\i':'')+(bold?'\\b':'')+'\\fs'+half+' \\cf2 \\uc0'+rtfEscape(element.text)+'}');
}
function ids(){const device=(BigInt(crypto.getRandomValues(new Uint32Array(1))[0])<<30n)|BigInt(crypto.getRandomValues(new Uint32Array(1))[0]&0x3fffffff),now=Date.now();let seq=BigInt(now),counter=0;return {device,now,uuid,nonce:()=>crypto.getRandomValues(new Uint32Array(1))[0],seq:()=>++seq,counter:()=>++counter,clock(v){return join(num(1,v),num(2,this.nonce()));},vclock(){return num(2,this.nonce());}};}
const stamp=id=>join(double(10,id.now),bytes(11,id.uuid()));
const trio=(id,first)=>join(num(first,id.device),num(first+1,id.seq()),num(first+2,SCHEMA));
const register=(id,value)=>join(value,msg(2,id.clock(1)));
const event=(entity,kind,body)=>join(bytes(1,entity),msg(kind,body));
const metadata=(id,element,clock,attachment)=>join(bytes(1,element),msg(2,clock),attachment?bytes(4,attachment):null,num(8,id.device),num(9,id.counter()),num(14,5381),num(16,SCHEMA));

function imageRecords(id,item,attachment,sx,sy){
  const e=id.uuid(),clock=id.clock(2),x=item.x*sx,y=item.y*sy,w=item.w*sx,h=item.h*sy;
  const body=join(bytes(1,e),msg(2,rect(x,y,w,h)),msg(3,rect(x+w/2,y+h/2,w,h)),bytes(4,attachment),
    msg(5,msg(1,id.clock(1))),item.format==='jpeg'?num(6,1):null,msg(15,clock),num(18,SCHEMA));
  return [metadata(id,e,clock,attachment),msg(1,body)];
}
function textRecords(id,item,sx,sy){
  const e=id.uuid(),clock=id.vclock(),pad=10,x=item.x*sx,y=item.y*sy,w=item.w*sx,h=item.h*sy;
  const content=join(bytes(1,e),msg(2,rect(x-pad,y-pad,w+pad*2,h+pad*2)),msg(3,rect(x,y,w,h)),
    msg(4,join(float(1,1),float(4,1))),msg(5,msg(1,id.clock(1))),bytes(6,textRTF(item,item.fontSize*(sx+sy)/2)),
    msg(7,join(point(1,1),float(3,1))),msg(9,join(point(1,1),float(3,1))),float(10,pad),msg(15,clock),
    msg(18,float(2,5)),msg(19,float(4,.2)),bytes(20,'.tb-0'),bytes(21,new Uint8Array()),num(27,SCHEMA));
  return [metadata(id,e,clock),msg(8,content)];
}

// pages: [{width,height,paperPdf: Uint8Array, elements:[{kind:'image'|'text',...}]}]
// All geometry is in PDF points. Image bytes are PNG or JPEG, each with its own box.
export function createGoodnotesNative({title,pages}){
  if(!Array.isArray(pages)||!pages.length)throw Error('没有可导出的页面');
  const id=ids(),doc=id.uuid(),attachments=[],templates=[],out=[];
  for(const [index,page] of pages.entries()){
    if(!(page.width>0&&page.height>0&&page.paperPdf?.length))throw Error('Goodnotes 纸张无效');
    const paper={uuid:id.uuid(),data:page.paperPdf,isPdf:true};attachments.push(paper);
    const tmpl={uuid:id.uuid(),attachment:paper,width:page.width,height:page.height,
      name:`${index+1}.pdf`,pdfPage:1};templates.push(tmpl);
    const [entity,notes]=pageIDs(),content=[];
    const sx=CANVAS_PER_POINT,sy=CANVAS_PER_POINT;
    for(const item of page.elements||[]){
      if(item.kind==='image'){
        if(!(item.w>0&&item.h>0&&item.data?.length))continue;
        const attachment={uuid:id.uuid(),data:item.data,isPdf:false};attachments.push(attachment);
        content.push(...imageRecords(id,item,attachment.uuid,sx,sy));
      }else if(item.kind==='text'&&item.text?.trim()&&item.w>0&&item.h>0)
        content.push(...textRecords(id,item,sx,sy));
    }
    out.push({index,entity,notes,content:records(content),template:tmpl});
  }
  const events=[];
  events.push(event(doc,30,join(bytes(1,doc),msg(2,register(id,bytes(1,title||'未命名手帐'))),
    msg(3,register(id,bytes(1,CONSTANT_UUID))),msg(6,register(id,bytes(1,'P'))),
    msg(7,register(id,bytes(1,CONSTANT_UUID))),bytes(9,'auto'),stamp(id),num(13,id.device),num(14,id.seq()),
    bytes(17,new Uint8Array()),bytes(18,new Uint8Array()),msg(19,msg(2,id.clock(1))),num(20,SCHEMA))));
  for(const a of attachments.filter(x=>x.isPdf)){
    events.push(event(a.uuid,6,join(bytes(1,a.uuid),bytes(2,a.uuid),num(5,a.data.length),bytes(6,doc),stamp(id),
      msg(12,join(num(1,1),num(2,1))),trio(id,14))));
    for(const t of templates.filter(x=>x.attachment===a))events.push(event(t.uuid,2,join(bytes(1,doc),bytes(2,t.uuid),
      bytes(4,a.uuid),num(5,1),num(6,1),msg(8,point(t.width*CANVAS_PER_POINT,t.height*CANVAS_PER_POINT)),
      bytes(9,t.name),stamp(id),msg(12,msg(2,id.clock(1))),msg(13,msg(2,id.clock(1))),
      num(15,id.device),num(16,id.seq()),msg(17,register(id,num(1,1))),msg(19,msg(2,id.clock(1))),num(21,SCHEMA))));
  }
  for(const a of attachments.filter(x=>!x.isPdf))events.push(event(a.uuid,6,join(bytes(1,a.uuid),bytes(2,a.uuid),
    num(5,a.data.length),bytes(6,doc),stamp(id),bytes(12,new Uint8Array()),trio(id,14))));
  for(const p of out)events.push(event(p.entity,54,join(bytes(1,doc),bytes(2,p.entity),
    msg(3,register(id,bytes(1,p.template.uuid))),msg(4,register(id,bytes(1,'43'+(p.index+1).toString(36).toUpperCase().padStart(4,'0')))),
    stamp(id),trio(id,13),msg(17,register(id,PAGE_COLOUR)))));
  for(const p of out)events.push(event(p.notes,105,join(num(1,1),bytes(2,doc),bytes(4,p.notes),bytes(6,'auto'),stamp(id),trio(id,13))));
  events.push(event(doc,10,join(bytes(1,doc),bytes(2,out[0].entity),bytes(3,'PagingViewServiceUpdater:'+id.uuid()),stamp(id),trio(id,13))));
  for(const p of out)if(p.content.length)events.push(event(p.notes,102,join(bytes(1,p.notes),stamp(id),trio(id,13),bytes(16,doc))));
  const members={'index.search.pb':new Uint8Array(),
    'index.notes.pb':records(out.map(p=>join(bytes(1,p.notes),bytes(2,'notes/'+p.notes)))),
    'index.events.pb':records(events),'index.attachments.pb':records(attachments.map(a=>join(bytes(1,a.uuid),bytes(2,'attachments/'+a.uuid)))),
    'schema.pb':Uint8Array.of(8,24)};
  for(const p of out)members['notes/'+p.notes]=p.content;
  for(const a of attachments)members['attachments/'+a.uuid]=a.data;
  // A valid thumbnail is required for Goodnotes' importer. The baseline
  // white JPEG is supplied by the caller, so no sample notebook is bundled.
  members['thumbnail.jpg']=pages[0].thumbnailJpeg;
  if(!members['thumbnail.jpg']?.length)throw Error('Goodnotes 缩略图缺失');
  return new Blob([zipSync(members,{level:6})],{type:'application/octet-stream'});
}

// Goodnotes also imports a backup ZIP containing .goodnotes documents. The
// outer archive preserves the filename and file type through iOS downloads.
export async function createGoodnotesBackup(documentBlob,filename){
  const name=String(filename||'拾页手帐.goodnotes').replace(/[\\/]/g,'-');
  if(!name.toLowerCase().endsWith('.goodnotes'))throw Error('Goodnotes 文件名无效');
  const data=new Uint8Array(await documentBlob.arrayBuffer());
  return {filename:name+'.zip',blob:new Blob([zipSync({[name]:data},{level:0})],{type:'application/zip'})};
}
