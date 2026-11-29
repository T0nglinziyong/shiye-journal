import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {renderToStaticMarkup} from 'react-dom/server';
import {unlink} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const outfile=new URL(`./.journal-match-preview-${process.pid}.mjs`,import.meta.url);
let page;
try{
 await build({entryPoints:[fileURLToPath(new URL('../src/react-routes.jsx',import.meta.url))],bundle:true,
   platform:'node',format:'esm',packages:'external',loader:{'.css':'empty'},outfile:fileURLToPath(outfile),
   logLevel:'silent'});
 ({ImportMatchPage:page}=await import(outfile.href));
}finally{await unlink(outfile).catch(()=>{});}

test('matching page overlays only geometric matches and shows original inventory previews',()=>{
 const polygon=[[10,10],[80,10],[80,80],[10,80]];
 const result={width:200,height:120,matches:[
  {assetId:'real',score:3,geometryScore:20,inliers:22,inlierRatio:.7,sourceCoverage:.3,polygon},
  {assetId:'maybe',score:4,geometryScore:5.2,inliers:9,inlierRatio:.38,sourceCoverage:.05,polygon:[[100,10],[170,10],[170,80],[100,80]]},
  {assetId:'colour-only',score:.8}],
  textBoxes:[{bbox:[140,90,175,105],confidence:.9}],
  regions:[{bbox:[185,40,195,50],regularShape:'circle'}]};
 const assets=['real','maybe','colour-only'].map(id=>({id,title:id,blobId:id,kind:'paper'}));
 const markup=renderToStaticMarkup(page({state:{importMode:'match',importStep:'match',
   importRecords:[{url:'original.jpg',correctedURL:'corrected.jpg',matchStatus:'ready',matchResult:result,
     matchSelected:new Set(['real'])}],assets},source:id=>`/original-${id}.png`,
   onAction:()=>{},onMatchToggle:()=>{},onMatchRetry:()=>{},onMatchSkip:()=>{}}));
 assert.match(markup,/校正照片.*核对素材.*完成/);
 assert.match(markup,/corrected.jpg/);
 assert.equal((markup.match(/<polygon/g)||[]).length,1);
 assert.match(markup,/原始|已定位/);
 assert.match(markup,/original-real.png/);
 assert.match(markup,/original-maybe.png/);
 assert.doesNotMatch(markup,/original-colour-only.png/);
 assert.match(markup,/class="shape"/);
 assert.match(markup,/class="text"/);
});
