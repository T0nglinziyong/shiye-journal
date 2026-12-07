// Use the same decode, corner detection and 1800 px warp as material matching.
// All inputs and corrected outputs stay local; this script never reads the library.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {basename,resolve} from 'node:path';
import {browserHarness} from '../tests/browser-harness.mjs';

const paths=process.argv.slice(2);
if(!paths.length)throw Error('Usage: node scripts/benchmark-match-rectification.mjs image1.jpg ...');
const output=process.env.SHIYE_MATCH_BENCHMARK_OUT||'/tmp/shiye-match-rectification';
await mkdir(output,{recursive:true});
const browser=await browserHarness('shiye-match-rectification',
  process.env.SHIYE_TEST_URL||'http://127.0.0.1:5173');
const report=[];
try{
  await browser.wait('#app');
  for(const [index,path] of paths.entries()){
    const encoded=(await readFile(resolve(path))).toString('base64');
    const result=await browser.evaluate(`(async()=>{
      const {decodeRecognitionImage}=await import('/src/recognition-raster.js');
      const {suggestPaperCorners,rectifyA4Frame}=await import('/src/perspective.js');
      const {materialMatchPaperCorners}=await import('/src/material-match-paper.js');
      const {importPaperDimensions}=await import('/src/import-save.js');
      const bytes=Uint8Array.from(atob(${JSON.stringify(encoded)}),c=>c.charCodeAt(0));
      const file=new File([bytes],'benchmark.jpg',{type:'image/jpeg'});
      const started=performance.now();
      const bitmap=await decodeRecognitionImage(file,{research:false});
      const initial=importPaperDimensions({paperSize:'a4',paperOrientation:'auto',bitmap});
      const suggested=await suggestPaperCorners(bitmap,initial[0]/initial[1]).catch(()=>null);
      const corners=materialMatchPaperCorners(suggested);
      const [pw,ph]=importPaperDimensions({paperSize:'a4',paperOrientation:'auto',bitmap,corners});
      const used=corners||[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];
      const {canvas,blob}=await rectifyA4Frame(bitmap,used,1800,corners?pw/ph:bitmap.width/bitmap.height);
      const data=await new Promise((resolve,reject)=>{
        const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));
        reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);
      });
      return {corners,usedWholePhoto:!corners,paperMM:[pw,ph],
        size:[canvas.width,canvas.height],elapsedMs:Math.round(performance.now()-started),
        png:data.split(',')[1]};})()`);
    const filename=String(index+1).padStart(2,'0')+'-'+basename(path).replace(/\.[^.]+$/,'.png');
    await writeFile(output+'/'+filename,Buffer.from(result.png,'base64'));
    delete result.png;
    report.push({source:basename(path),corrected:filename,...result});
    console.log(JSON.stringify(report.at(-1)));
  }
  await writeFile(output+'/report.json',JSON.stringify(report,null,2));
}finally{await browser.close();}
