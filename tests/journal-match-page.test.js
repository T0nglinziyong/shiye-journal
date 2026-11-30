import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
import {unlink} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const outfile=new URL(`./.journal-match-preview-${process.pid}.mjs`,import.meta.url);
let page,inspection;
try{
 await build({entryPoints:[fileURLToPath(new URL('../src/react-routes.jsx',import.meta.url))],bundle:true,
   platform:'node',format:'esm',packages:'external',loader:{'.css':'empty'},outfile:fileURLToPath(outfile),
   logLevel:'silent'});
 ({ImportMatchPage:page,ImportInspectionPage:inspection}=await import(outfile.href));
}finally{await unlink(outfile).catch(()=>{});}

test('matching page overlays only geometric matches and shows original inventory previews',()=>{
 const polygon=[[10,10],[80,10],[80,80],[10,80]];
 const result={width:200,height:120,matches:[
  {assetId:'real',score:3,geometryScore:20,inliers:22,inlierRatio:.7,sourceCoverage:.3,polygon},
  {assetId:'maybe',score:4,geometryScore:5.2,inliers:9,inlierRatio:.38,sourceCoverage:.05,polygon:[[100,10],[170,10],[170,80],[100,80]]},
  {assetId:'colour-only',score:.8}],
  textBoxes:[{bbox:[140,90,175,105],confidence:.9}],
  regions:[{bbox:[185,40,195,50],regularShape:'circle'}]};
 const assets=['real','maybe','colour-only'].map(id=>({id,title:id,blobId:id,kind:'paper',
   stockCount:id==='real'?0:1}));
 const markup=renderToStaticMarkup(page({state:{importMode:'match',importStep:'match',
   importRecords:[{url:'original.jpg',correctedURL:'corrected.jpg',matchStatus:'ready',matchResult:result,
     matchSelected:new Set(['real'])}],assets},source:id=>`/original-${id}.png`,
   onAction:()=>{},onMatchToggle:()=>{},onMatchRetry:()=>{},onMatchSkip:()=>{}}));
 assert.match(markup,/校正与匹配.*核对作品.*完成/);
 assert.match(markup,/corrected.jpg/);
 assert.equal((markup.match(/<polygon/g)||[]).length,2);
 assert.match(markup,/class="uncertain"/);
 assert.match(markup,/原始|已定位/);
 assert.match(markup,/original-real.png/);
 assert.match(markup,/original-maybe.png/);
 assert.doesNotMatch(markup,/original-colour-only.png/);
 assert.match(markup,/是否扣除库存/);
 assert.match(markup,/库存不足，可取消勾选跳过扣减并保存作品/);
 assert.match(markup,/原笔迹/);
 assert.match(markup,/class="shape"/);
 assert.match(markup,/class="text"/);
});

test('first correction page already shows located library material and text overlay',()=>{
 const result={width:200,height:100,matches:[{assetId:'real',score:2,
  geometryScore:16,inliers:20,inlierRatio:.8,sourceCoverage:.3,
  polygon:[[10,10],[80,10],[80,80],[10,80]]}],
  textBoxes:[{bbox:[100,15,160,35],text:'手写',confidence:.9}],regions:[]};
 const state={importMode:'match',importStep:'inspect',importRecords:[{
  url:'original.jpg',correctedURL:'corrected.jpg',matchStatus:'ready',matchResult:result,
  matchSelected:new Set(['real']),candidates:[]}],importIndex:0,assets:[{id:'real',title:'真实卡片',blobId:'real'}],
  correctedURL:'corrected.jpg',importURL:'original.jpg',importCandidates:[],
  paperSize:'a4',paperOrientation:'landscape',preferences:{recognition:'fastsam-sam2-small'},
  importSamMergeSelection:new Set()};
 const markup=renderToStaticMarkup(createElement(inspection,{state,format:String,onAction:()=>{},
  onSettingChange:()=>{},onRecognitionSettingChange:()=>{},assetImage:id=>`/library-${id}.png`,onMatchToggle:()=>{}}));
 assert.match(markup,/corrected.jpg/);
 assert.match(markup,/journal-inspection-overlay/);
 assert.match(markup,/library-real.png/);
 assert.match(markup,/真实卡片/);
 assert.match(markup,/match-candidate-grid/);
 assert.match(markup,/match-candidate-thumb/);
 assert.match(markup,/替换匹配/);
 assert.match(markup,/添加素材/);
 assert.doesNotMatch(markup,/素材 1/);
 assert.match(markup,/下一步 · 核对作品/);
});
