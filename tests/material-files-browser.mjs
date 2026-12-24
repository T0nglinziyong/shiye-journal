import assert from 'node:assert/strict';
import {PDFDocument,rgb} from 'pdf-lib';
import {ZipWriter,Uint8ArrayWriter,Uint8ArrayReader} from '@zip.js/zip.js';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const pdf=await PDFDocument.create();
for(const size of [[200,100],[100,200]])pdf.addPage(size).drawRectangle({width:60,height:60,color:rgb(1,0,0)});
const bytes=await pdf.save();
const writer=new ZipWriter(new Uint8ArrayWriter(),{useWebWorkers:false});
await writer.add('folder/test.png',new Uint8ArrayReader(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')));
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
 await wait('[data-val="material-files"]');
 assert.ok(await evaluate(`document.querySelector('[data-val="material-files"]').getBoundingClientRect().right<=innerWidth`));
 await click('[data-val="material-files"]','.material-files');
 await evaluate(`(()=>{
 const dt=new DataTransfer();
 const file=(data,name)=>new File([Uint8Array.from(atob(data),x=>x.charCodeAt(0))],name);
 dt.items.add(file('${Buffer.from(bytes).toString('base64')}','sample.pdf'));
 dt.items.add(file('${Buffer.from(archive).toString('base64')}','sample.zip'));
 const input=document.querySelector('.material-files input[type=file]');
 input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));
 })()`);
 await wait('.material-file-list,.material-files [role=alert]',12000);
 assert.equal(await evaluate('document.querySelectorAll(".material-file-list label").length'),3,await evaluate('document.querySelector(".material-files").innerText'));
 await click('.material-file-list input');
 if(normal)await click('.material-file-list label:last-child input');
 await click('.material-files .primary');
 if(normal){
   await wait('.queue-card');
   assert.equal(await evaluate('document.querySelectorAll(".queue-card").length'),1);
   console.log('PASS: PDF page enters material inspection');
 }else{
 await wait('.review-direct-batch,.material-files [role=alert]',12000);
 assert.equal(await evaluate('document.querySelectorAll(".review-direct-item").length'),2,await evaluate('document.querySelector(".material-files")?.innerText'));
 }
 assert.deepEqual(b.errors,[]);
 if(!normal)console.log('PASS: mobile ZIP and selected PDF page reach review');
}catch(e){console.log(b.errors,b.consoleMessages.slice(-3),await evaluate('document.body.innerText.slice(-400)'));throw e;}
finally{await b.close();}
