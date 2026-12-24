import assert from 'node:assert/strict';
import {PDFDocument,rgb} from 'pdf-lib';
import {ZipWriter,Uint8ArrayWriter,Uint8ArrayReader} from '@zip.js/zip.js';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const zipOnly=process.argv.includes('--zip');
const pdf=await PDFDocument.create();
for(const size of [[200,100],[100,200]])pdf.addPage(size).drawRectangle({width:60,height:60,color:rgb(1,0,0)});
const grid=process.argv.includes('--grid');
const album=process.argv.includes('--album');
const multiple=grid||album||process.argv.includes('--multiple');
if(multiple)for(let i=0;i<(grid?24:10);i++)pdf.addPage([50,50]).drawRectangle({width:10+i,height:20,color:rgb(0,1,0)});
const bytes=await pdf.save();
const writer=new ZipWriter(new Uint8ArrayWriter(),{useWebWorkers:false});
for(const filename of zipOnly?['01-素材.png','子目录/02-贴纸.png','03-便签.png']:['folder/test.png'])await writer.add(filename,new Uint8ArrayReader(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')));
await writer.add('readme.txt',new Uint8ArrayReader(new Uint8Array(1)));
const archive=await writer.close();
const b=await browserHarness('shiye-material-files',process.env.SHIYE_TEST_URL||'http://127.0.0.1:4793',
 async({command})=>command('Page.addScriptToEvaluateOnNewDocument',{source:`(${installUiCloudBase.toString()})(window);`}));
const {wait,click,evaluate,command}=b;
try{
 await wait('.main-nav-add');
 await command('Emulation.setDeviceMetricsOverride',{width:375,height:812,deviceScaleFactor:1,mobile:true});
 const normal=process.argv.includes('--inspect');
 await click('.main-nav-add','.shell-add-sheet');
 await evaluate(`[...document.querySelectorAll('.shell-add-option')].find(x=>x.querySelector('strong').textContent==='${normal?'导入素材':'直接导入'}').click()`);
 await wait('[data-val="gallery"]');
 assert.ok(await evaluate(`document.querySelector('[data-val="gallery"]').getBoundingClientRect().right<=innerWidth`));
 assert.equal(await evaluate('document.querySelector(".material-manual")'),null);
 await command('Page.setInterceptFileChooserDialog',{enabled:true});
 await b.sleep(350);
 const point=await evaluate(`(()=>{const rect=document.querySelector('[data-val="gallery"]').getBoundingClientRect();return {x:rect.left+rect.width/2,y:rect.top+rect.height/2};})()`);
 for(const type of ['mousePressed','mouseReleased'])await command('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1});
 for(let i=0;i<40&&!b.fileChoosers.length;i++)await b.sleep(50);
 assert.equal(b.fileChoosers.length,1);
 assert.equal(b.fileChoosers[0].mode,'selectMultiple');
 assert.equal(await evaluate('document.querySelector(".material-files")===null'),true);
 const accept=await evaluate('document.querySelector("#file-input").accept');
 for(const type of ['image/*','application/pdf','application/zip'])assert.ok(accept.includes(type));
 if(album){
   await evaluate(`(async()=>{
     const canvas=document.createElement('canvas');canvas.width=100;canvas.height=90;
     const ctx=canvas.getContext('2d'),dt=new DataTransfer();
     for(let i=0;i<13;i++){
       ctx.fillStyle='hsl('+i*25+' 70% 50%)';ctx.fillRect(0,0,100,90);
       dt.items.add(new File([await new Promise(r=>canvas.toBlob(r))],i+'.png',{type:'image/png'}));
     }
     const input=document.querySelector('#file-input');input.files=dt.files;input.dispatchEvent(new Event('change'));
   })()`);
 }else{
 await evaluate(`(()=>{
 const dt=new DataTransfer();
 const file=(data,name)=>new File([Uint8Array.from(atob(data),x=>x.charCodeAt(0))],name);
 if(!${zipOnly})dt.items.add(file('${Buffer.from(bytes).toString('base64')}','sample.pdf'));
 if(!${grid})dt.items.add(file('${Buffer.from(archive).toString('base64')}','sample.zip'));
 const input=document.querySelector('#file-input');
 input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));
 })()`);
 }
 if(!album){
 await wait('.material-file-list,.material-files [role=alert]',12000);
 assert.equal(await evaluate('document.querySelectorAll(".material-file-list label").length'),grid?26:multiple?13:3,await evaluate('document.querySelector(".material-files").innerText'));
 await wait('.material-file-list img[src]');
 if(!multiple){
   await wait('.page-grid label:last-child img[src]');
   for(let i=1;i<=3;i++)await wait(".page-grid label:nth-child("+i+") img[src]");
   const sizes=await evaluate(`Promise.all([...document.querySelectorAll('.page-grid img')].map(async img=>{
     await img.decode();return img.naturalWidth;
   }))`);
   assert.equal(sizes.length,3);
   assert.ok(sizes.every(width=>width>0&&width<=240));
   assert.equal(await evaluate('getComputedStyle(document.querySelector(".page-grid")).gridTemplateColumns.split(" ").length'),3);
   if(zipOnly){
     assert.equal(await evaluate('document.querySelector(".material-files h2").textContent'),'选择素材');
     assert.equal(await evaluate('document.querySelector(".page-grid label:nth-child(2) span").textContent'),'02-贴纸.png');
     await click('.page-grid label:nth-child(2) img');
   }
 }
 if(grid){
   const stats=await evaluate(`(()=>{
     const list=document.querySelector('.page-grid'),box=list.getBoundingClientRect();
     const head=document.querySelector('.material-action-head'),title=head.querySelector('h2').getBoundingClientRect();
     return {centered:Math.abs(title.left+title.width/2-innerWidth/2)<2,cancel:getComputedStyle(head.querySelector('.material-dialog-cancel')).backgroundColor,first:list.children[0].offsetHeight,step:list.children[3].offsetTop-list.children[0].offsetTop,visible:[...list.children].filter(x=>x.getBoundingClientRect().bottom<=box.bottom+1).length,
       columns:getComputedStyle(list).gridTemplateColumns.split(' ').length,
       actions:[...document.querySelectorAll('.material-files button')].map(b=>b.textContent),
       scroll:list.scrollHeight>list.clientHeight};
   })()`);
   console.log(stats);
   assert.ok(stats.centered&&stats.cancel==="rgba(0, 0, 0, 0)"&&stats.first>95&&stats.step>=stats.first&&stats.visible>=9&&stats.visible<26&&stats.columns===3&&stats.scroll&&stats.actions.join(',')==='取消,完成,全选,清空');
   await click('.material-file-actions button:last-child');
   assert.ok(await evaluate('document.querySelector(".material-files .primary").disabled'));
   await click('.material-file-actions button:first-of-type');
   assert.equal(await evaluate('document.querySelectorAll(".page-grid input:checked").length'),26);
   await click('.material-file-actions button:last-child');
   assert.ok(await evaluate('document.querySelector(".material-files .primary").disabled'));
   await evaluate(`[...document.querySelectorAll('.page-grid input')].forEach((el,i)=>{if(i%2===0)el.click()})`);
 }

 if(normal){
 await click('.material-file-list input');
 await click('.material-file-list label:last-child input');
 }
 await click('.material-files .primary');
 }
 if(normal){
   await wait('.queue-card');
   assert.equal(await evaluate('document.querySelectorAll(".queue-card").length'),1);
   await wait('#paper-size');
   for(const width of [320,375,768,1280]){
     await command('Emulation.setDeviceMetricsOverride',{width,height:850,deviceScaleFactor:1,mobile:width<700});
     await b.sleep(100);
     const layout=await evaluate(`(()=>{
       const size=document.querySelector('#paper-size').getBoundingClientRect();
       const lock=document.querySelector('.import-paper-size-lock').getBoundingClientRect();
       return {width:size.width,aligned:Math.abs(size.top+size.height/2-lock.top-lock.height/2)<3,
         fits:size.right<=lock.left&&lock.right<=innerWidth,removed:!document.querySelector('#import-fill-mask-holes')};
     })()`);
     assert.ok(layout.aligned&&layout.fits&&layout.removed&&layout.width>65,JSON.stringify({width,layout}));
   }
   console.log('PASS: paper size and ratio lock aligned from 320 to 1280px');
 }else{
 await wait('.review-direct-batch,.material-files [role=alert]',12000);
 assert.equal(await evaluate('document.querySelectorAll(".review-direct-item").length'),multiple?12:zipOnly?2:3,await evaluate('document.querySelector(".material-files")?.innerText'));
 }
 if(multiple){
   await click('[data-act="confirm-import"]');
   await wait('.import-done',30000);
   assert.match(await evaluate('document.querySelector(".import-done").innerText'),/剩余 1 项/);
   await click('[data-act="import-continue"]','.review-direct-batch');
   assert.equal(await evaluate('document.querySelectorAll(".review-direct-item").length'),1);
   console.log('PASS: remaining item continues in second batch');
 }
 assert.deepEqual(b.errors,[]);
 if(!normal&&!album)console.log('PASS: mobile thumbnail selection reaches review');
}catch(e){console.log(b.errors,b.consoleMessages.slice(-3),await evaluate('document.body.innerText.slice(-400)'));throw e;}
finally{await b.close();}
