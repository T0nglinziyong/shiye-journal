// All containers stay on this device. Only confirmed raster inputs enter the photo pipeline.
const limit=64*1024*1024;
const extensions={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',avif:'image/avif',gif:'image/gif',bmp:'image/bmp',jfif:'image/jpeg',heic:'image/heic',heif:'image/heif',tif:'image/tiff',tiff:'image/tiff'};
// For document containers import only embedded artwork, never the document
// thumbnail, external references or page layout.
const containers={zip:null,cbz:null,epub:null,docx:'word/media/',pptx:'ppt/media/',xlsx:'xl/media/',
  odt:'Pictures/',odp:'Pictures/',ods:'Pictures/'};
export const materialAccept='image/*,application/pdf,application/zip,application/x-zip-compressed,.pdf,'+
  [...Object.keys(containers),...Object.keys(extensions)].map(x=>'.'+x).join(',');
const ext=name=>name.split('.').pop().toLowerCase();
function checkSize(bytes){
  if(!Number.isSafeInteger(bytes)||bytes<0||bytes>limit)throw Error('文件过大，请分批选择，每批最多 64 MB。');
}
async function decodeTiff(file){
  const {default:tiff}=await import('utif');
  const data=await file.arrayBuffer(),[page]=tiff.decode(data);
  const width=page?.t256?.[0],height=page?.t257?.[0];
  if(!width||!height||width*height>40000000)throw Error();
  tiff.decodeImage(data,page);
  return createImageBitmap(new ImageData(new Uint8ClampedArray(tiff.toRGBA8(page)),width,height));
}
async function imageFile(blob,name,preview=false){
  const header=new Uint8Array(await blob.slice(0,12).arrayBuffer());
  const signature=String.fromCharCode(...header);
  const type=signature.startsWith('\x89PNG\r\n\x1a\n')?'image/png':
    header[0]===255&&header[1]===216?'image/jpeg':
    signature.startsWith('RIFF')&&signature.endsWith('WEBP')?'image/webp':
    signature.startsWith('GIF8')?'image/gif':signature.startsWith('BM')?'image/bmp':
    /^ftyp(avis|avif)$/.test(signature.slice(4))?'image/avif':
    /^ftyp(heic|heix|hevc|hevx|mif1|msf1)$/.test(signature.slice(4))?'image/heic':
    signature.startsWith('II*\x00')||signature.startsWith('MM\x00*')?'image/tiff':'';
  if(!Object.values(extensions).includes(type))throw Error('暂不支持此图片格式，请转换为 PNG 或 JPG。');
  const file=new File([blob],name,{type});
  const url=URL.createObjectURL(file);
  let bitmap;
  try{
    const img=new Image();img.src=url;
    try{await img.decode();}
    catch(error){
      if(type==='image/heic')bitmap=await (await import('heic-to/csp')).heicTo({blob:file,type:'bitmap'});
      else if(type==='image/tiff')bitmap=await decodeTiff(file);
      else throw error;
    }
    const width=bitmap?.width??img.naturalWidth,height=bitmap?.height??img.naturalHeight;
    if(!width||!height||width*height>40000000)throw Error();
    if(!preview&&['image/png','image/jpeg','image/webp'].includes(type))return {file};
    const scale=preview?Math.min(1,240/Math.max(width,height)):1;
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
    canvas.getContext('2d').drawImage(bitmap||img,0,0,canvas.width,canvas.height);
    const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    canvas.width=canvas.height=0;
    if(!png)throw Error();
    if(preview)return png;
    return {file:new File([png],name.replace(/\.[^.]+$/,'.png'),{type:'image/png'})};
  }catch{throw Error('图片无法解码或尺寸过大，请检查 '+name);}
  finally{bitmap?.close();URL.revokeObjectURL(url);}
}
function imageItem(name,bytes,load){
  const filename=name.split('/').pop();
  return {name,bytes,preview:async()=>imageFile(await load(),filename,true),
    read:async()=>imageFile(await load(),filename)};
}
async function renderPage(doc,n,maxSide=3000){
  const page=await doc.getPage(n),canvas=document.createElement('canvas');
  try{
    const unit=page.getViewport({scale:1});
    const scale=Math.min(3,maxSide/Math.max(unit.width,unit.height));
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
    add({name,page:i,preview:async()=>(await renderPage(doc,i,180)).blob,read:async()=>{
      const {blob,width,height}=await renderPage(doc,i);
      return {file:new File([blob],name+'.png',{type:'image/png'}),width,height};
    }});
  }
}
async function zipItems(file,add,release,folder){
  const {ZipReader,BlobReader}=await import('@zip.js/zip.js');
  const reader=new ZipReader(new BlobReader(file),{useWebWorkers:false,checkSignature:true,checkOverlappingEntry:true});
  release.push(()=>reader.close());
  let count=0,ignored=0;
  for await(const entry of reader.getEntriesGenerator()){
    if(++count>2000)throw Error('压缩包条目过多，请先解压后选择。');
    const name=entry.filename;
    if(entry.directory||/(^|\/)(\.|__MACOSX\/)/.test(name))continue;
    if(folder&&!name.startsWith(folder))continue;
    if(!Object.hasOwn(extensions,ext(name))){ignored++;continue;}
    if(entry.encrypted)throw Error('请先解锁压缩包。');
    add(imageItem(name,entry.uncompressedSize,async()=>{
      checkSize(entry.uncompressedSize);
      let size=0;const parts=[];
      await entry.getData(new WritableStream({write(chunk){
        size+=chunk.byteLength;
        if(size>entry.uncompressedSize)throw Error('压缩文件大小异常');
        parts.push(chunk.slice());
      }}));
      if(size!==entry.uncompressedSize)throw Error('压缩文件不完整');
      return new Blob(parts);
    }));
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
  let ignored=0,choose=false;
  try{
    checkSize(files.reduce((n,f)=>n+f.size,0));
    for(const f of files){
      const suffix=ext(f.name);
      if(suffix==='pdf'||f.type==='application/pdf'){choose=true;await pdfItems(f,add,release);}
      else if(Object.hasOwn(containers,suffix)||f.type==='application/zip'||f.type==='application/x-zip-compressed'){choose=true;ignored+=await zipItems(f,add,release,containers[suffix]);}
      else if(Object.hasOwn(extensions,suffix)||Object.values(extensions).includes(f.type))
        add(imageItem(f.name,f.size,()=>f));
      else ignored++;
    }
    if(!items.length)throw Error('未找到支持的图片，请检查文件格式或文档内是否有图片。');
    return {items,ignored,close,choose};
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
