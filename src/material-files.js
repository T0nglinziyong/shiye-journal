// All containers stay on this device. Only confirmed raster inputs enter the photo pipeline.
const limit=64*1024*1024;
const extensions={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',avif:'image/avif',gif:'image/gif',bmp:'image/bmp'};
const ext=name=>name.split('.').pop().toLowerCase();
function checkSize(bytes){
  if(!Number.isSafeInteger(bytes)||bytes<0||bytes>limit)throw Error('文件过大，请分批选择，每批最多 64 MB。');
}
export function fileURL(text){
  const link=text.match(/https:\/\/[^\s<>"，。]+/i)?.[0];
  if(!link)throw Error('请粘贴 HTTPS 图片、PDF 或 ZIP 文件直链。');
  const url=new URL(link);
  if(url.username||url.password)throw Error('链接不能包含账号或密码。');
  if(/(^|\.)(xiaohongshu\.com|xhslink\.com|taobao\.com|tmall\.com|tb\.cn|taobao\.cn)$/i.test(url.hostname))
    throw Error('这是分享页面。请在原应用中保存有权使用的图片，再选择文件或粘贴图片。');
  return url;
}
export async function downloadMaterial(text,signal){
  const url=fileURL(text);
  const response=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer',mode:'cors'});
  const type=response.headers.get('content-type')?.split(';')[0]||'';
  if(!response.ok||!response.body||type.startsWith('text/'))throw Error('无法读取文件，请先保存到设备后再选择。');
  checkSize(Number(response.headers.get('content-length')));
  const reader=response.body.getReader(),chunks=[];
  try{
    let bytes=0;
    while(true){
      const {value,done}=await reader.read();if(done)break;
      bytes+=value.length;checkSize(bytes);chunks.push(value);
    }
  }finally{await reader.cancel().catch(()=>{});}
  return new File(chunks,url.pathname.split('/').pop()||'素材',{type});
}
async function imageFile(blob,name){
  const header=new Uint8Array(await blob.slice(0,12).arrayBuffer());
  const signature=String.fromCharCode(...header);
  const type=signature.startsWith('\x89PNG\r\n\x1a\n')?'image/png':
    header[0]===255&&header[1]===216?'image/jpeg':
    signature.startsWith('RIFF')&&signature.endsWith('WEBP')?'image/webp':
    signature.startsWith('GIF8')?'image/gif':signature.startsWith('BM')?'image/bmp':
    /^ftyp(avis|avif)$/.test(signature.slice(4))?'image/avif':'';
  if(!Object.values(extensions).includes(type))throw Error('暂不支持此图片格式，请转换为 PNG 或 JPG。');
  const file=new File([blob],name,{type});
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();img.src=url;await img.decode();
    if(!img.naturalWidth||img.naturalWidth*img.naturalHeight>40000000)throw Error();
    if(['image/png','image/jpeg','image/webp'].includes(type))return {file};
    // The private storage upload contract accepts only PNG, JPEG and WebP.
    const canvas=document.createElement('canvas');
    canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
    canvas.getContext('2d').drawImage(img,0,0);
    const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    canvas.width=canvas.height=0;
    if(!png)throw Error();
    return {file:new File([png],name.replace(/\.[^.]+$/,'')+'.png',{type:'image/png'})};
  }catch{throw Error('图片无法解码或尺寸过大，请检查 '+name);}
  finally{URL.revokeObjectURL(url);}
}
async function renderPage(doc,n){
  const page=await doc.getPage(n),canvas=document.createElement('canvas');
  try{
    const unit=page.getViewport({scale:1});
    const scale=Math.min(3,3000/Math.max(unit.width,unit.height));
    const viewport=page.getViewport({scale});
    canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
    if(!canvas.width||!canvas.height)throw Error('PDF 页面尺寸异常');
    await page.render({canvas,viewport}).promise;
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!blob)throw Error('PDF 转换失败，请减少页数。');
    return {blob,width:unit.width*25.4/72,height:unit.height*25.4/72};
  }finally{page.cleanup();canvas.width=canvas.height=0;}
}
async function pdfItems(file,add,release){
  const [pdf,{default:workerSrc}]=await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')
  ]);
  pdf.GlobalWorkerOptions.workerSrc=workerSrc;
  const base=new URL(import.meta.env.DEV?'/node_modules/pdfjs-dist/':import.meta.env.BASE_URL+'pdf-resources/',document.baseURI).href;
  const task=pdf.getDocument({cMapUrl:base+'cmaps/',cMapPacked:true,standardFontDataUrl:base+'standard_fonts/',
    wasmUrl:base+'wasm/',data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,
    maxImageSize:40000000,enableXfa:false,useWasm:true,stopAtErrors:true});
  release.push(()=>task.destroy());
  const doc=await task.promise.catch(e=>{throw Error(e.name==='PasswordException'?'请先解锁 PDF 再导入。':'无法读取 PDF，请检查文件是否完整。');});
  for(let i=1;i<=doc.numPages;i++){
    const name=file.name.replace(/\.pdf$/i,'')+' · 第 '+i+' 页';
    add({name,read:async()=>{
      const {blob,width,height}=await renderPage(doc,i);
      return {file:new File([blob],name+'.png',{type:'image/png'}),width,height};
    }});
  }
}
async function zipItems(file,add,release){
  const {ZipReader,BlobReader}=await import('@zip.js/zip.js');
  const reader=new ZipReader(new BlobReader(file),{useWebWorkers:false,checkSignature:true,checkOverlappingEntry:true});
  release.push(()=>reader.close());
  let count=0,ignored=0;
  for await(const entry of reader.getEntriesGenerator()){
    if(++count>2000)throw Error('压缩包条目过多，请先解压后选择。');
    const name=entry.filename;
    if(entry.directory||/(^|\/)(\.|__MACOSX\/)/.test(name))continue;
    if(!Object.hasOwn(extensions,ext(name))){ignored++;continue;}
    if(entry.encrypted)throw Error('请先解锁压缩包。');
    add({name,bytes:entry.uncompressedSize,read:async()=>{
      checkSize(entry.uncompressedSize);
      let size=0;const parts=[];
      await entry.getData(new WritableStream({write(chunk){
        size+=chunk.byteLength;
        if(size>entry.uncompressedSize)throw Error('压缩文件大小异常');
        parts.push(chunk.slice());
      }}));
      if(size!==entry.uncompressedSize)throw Error('压缩文件不完整');
      return imageFile(new Blob(parts),name.split('/').pop());
    }});
  }
  return ignored;
}
export async function materialSources(files){
  const items=[],release=[];
  const close=()=>Promise.allSettled(release.splice(0).map(fn=>Promise.resolve().then(fn)));
  const add=item=>{
    if(items.length>=500)throw Error('超过 500 项，请拆分文件后导入。');
    items.push(item);
  };
  let ignored=0;
  try{
    checkSize(files.reduce((n,f)=>n+f.size,0));
    for(const f of files){
      const suffix=ext(f.name);
      if(suffix==='pdf'||f.type==='application/pdf')await pdfItems(f,add,release);
      else if(suffix==='zip'||f.type==='application/zip')ignored+=await zipItems(f,add,release);
      else if(Object.hasOwn(extensions,suffix)||Object.values(extensions).includes(f.type))
        add({name:f.name,bytes:f.size,read:()=>imageFile(f,f.name)});
      else ignored++;
    }
    if(!items.length)throw Error('未找到支持的图片。请选择图片、PDF 或含图片的 ZIP。');
    return {items,ignored,close};
  }catch(e){await close();throw e;}
}
export async function readSelection(items,signal,progress){
  const results=[];
  let bytes=0;
  for(const item of items){
    signal.throwIfAborted();
    progress(results.length+1);
    checkSize(bytes+(item.bytes||0));
    const row=await item.read();
    bytes+=row.file.size;checkSize(bytes);results.push(row);
  }
  return results;
}
