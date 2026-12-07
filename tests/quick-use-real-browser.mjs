import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';

const directory=process.env.SHIYE_QUICK_USE_REAL_DIR;
if(!directory)throw Error('SHIYE_QUICK_USE_REAL_DIR is required');
// Cases 1, 2, 4 and 5 have no visible A4 sheet. A material card in case 2
// must not be stretched into a page; the other six show an actual A4 sheet.
const expectedPaper=[false,false,true,false,false,true,true,true,true,true];
const browser=await browserHarness('quick-use-real-browser',process.env.SHIYE_TEST_URL||'http://127.0.0.1:5173');
try{
  await browser.wait('.series-grid');
  for(let index=1;index<=10;index++){
    const filename=path.join(directory,`${index}-照片-${index}.jpg`);
    const base64=fs.readFileSync(filename).toString('base64');
    const result=await browser.evaluate(`(async()=>{
      const blob=new Blob([Uint8Array.from(atob(${JSON.stringify(base64)}),c=>c.charCodeAt(0))],{type:'image/jpeg'});
      const {decodeRecognitionImage}=await import('/src/recognition-raster.js');
      const {suggestPaperCorners,rectifyA4Frame}=await import('/src/perspective.js');
      const {quickUsePaperCorners}=await import('/src/quick-use-paper.js');
      const bitmap=await decodeRecognitionImage(blob,{research:true});
      const ratio=bitmap.width>=bitmap.height?297/210:210/297;
      const started=performance.now();
      const suggested=await suggestPaperCorners(bitmap,ratio);
      const corners=quickUsePaperCorners(suggested);
      const correction=await rectifyA4Frame(bitmap,corners||[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}],1800,corners?ratio:bitmap.width/bitmap.height);
      const area=suggested?Math.abs(suggested.reduce((sum,point,i)=>sum+point.x*suggested[(i+1)%4].y-point.y*suggested[(i+1)%4].x,0))/2:null;
      const out={width:bitmap.width,height:bitmap.height,suggestedArea:area,corrected:!!corners,
        output:[correction.canvas.width,correction.canvas.height],bytes:correction.blob.size,
        elapsedMS:Math.round(performance.now()-started)};
      bitmap.close?.();return out;
    })()`);
    assert.equal(result.corrected,expectedPaper[index-1],`photo ${index}: paper decision`);
    assert.ok(result.bytes>0&&result.bytes<=20_000_000,`photo ${index}: match payload`);
    const outputRatio=result.output[0]/result.output[1];
    const expectedRatio=result.corrected?(result.width>=result.height?297/210:210/297):result.width/result.height;
    assert.ok(Math.abs(outputRatio-expectedRatio)<.003,`photo ${index}: aspect ratio`);
    console.log(JSON.stringify({case:index,...result}));
  }
}finally{await browser.close()}
