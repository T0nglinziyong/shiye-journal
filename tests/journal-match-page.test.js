import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
import {unlink} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const outfile=new URL(`./.journal-match-preview-${process.pid}.mjs`,import.meta.url);
let page,inspection,review,empty,assetDetail;
try{
 await build({entryPoints:[fileURLToPath(new URL('../src/react-routes.jsx',import.meta.url))],bundle:true,
   platform:'node',format:'esm',packages:'external',loader:{'.css':'empty'},outfile:fileURLToPath(outfile),
   logLevel:'silent'});
 ({ImportMatchPage:page,ImportInspectionPage:inspection,ImportReviewPage:review,
   ImportSimplePage:empty,AssetDetailPage:assetDetail}=await import(outfile.href));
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
 const markup=renderToStaticMarkup(createElement(page,{state:{importMode:'match',importStep:'match',
   importRecords:[{url:'original.jpg',correctedURL:'corrected.jpg',matchStatus:'ready',matchResult:result,
     matchSelected:new Set(['real'])}],assets},source:id=>`/original-${id}.png`,
   onAction:()=>{},onMatchToggle:()=>{},onMatchRetry:()=>{},onMatchSkip:()=>{}}));
 assert.match(markup,/检查照片.*确认处理.*完成/);
 assert.match(markup,/corrected.jpg/);
 assert.doesNotMatch(markup,/<polygon/);
 assert.doesNotMatch(markup,/本批默认处理|只增加使用次数|素材处理/);
 assert.match(markup,/original-real.png/);
 assert.match(markup,/original-maybe.png/);
 assert.doesNotMatch(markup,/original-colour-only.png/);
 assert.match(markup,/aria-label="maybe，未选择，点击选择"/);
 assert.match(markup,/aria-label="余量 0，本次使用 1，使用后余量为负"/);
 assert.match(markup,/aria-label="使用加一"/);
 assert.match(markup,/class="match-stock-line match-stock-shortage"/);
 assert.doesNotMatch(markup,/作品页面|作品名称|纸张样式/);
});

test('leaving an unfinished import shows an in-app confirmation with clear actions',()=>{
 const markup=renderToStaticMarkup(createElement(empty,{state:{importStep:'inspect',
   importMode:'material',importExitPending:true,importRecords:[{url:'photo.jpg'}],
   preferences:{}},onAction:()=>{}}));
 assert.match(markup,/role="alertdialog"/);
 assert.match(markup,/放弃这批照片/);
 assert.match(markup,/继续编辑/);
 assert.match(markup,/放弃并退出/);
});

test('material import keeps the intake form concise',()=>{
 const markup=renderToStaticMarkup(createElement(review,{state:{importMode:'material',
   importStep:'review',importRecords:[],series:[],inventoryRecords:[],
   importIntake:{batch:{mode:'new'},photos:{}}},onAction:()=>{},onSeriesChange:()=>{}}));
 assert.match(markup,/入库记录/);
 assert.match(markup,/入库日期/);
 assert.doesNotMatch(markup,/同一张照片内的素材共用一笔|留空则使用录入时间/);
});

test('material detail back label follows the similar-search entry path',()=>{
 const props={asset:{id:'a',title:'蓝色卡片',blobId:'b',kind:'paper'},
   source:()=>'/asset.png',kindName:()=> '纸张',format:value=>String(value),onAction:()=>{}};
 const fromLibrary=renderToStaticMarkup(createElement(assetDetail,props));
 const fromSimilar=renderToStaticMarkup(createElement(assetDetail,{...props,fromSimilar:true}));
 assert.match(fromLibrary,/返回素材库/);
 assert.match(fromSimilar,/返回找相似/);
});

test('empty import opens inside the same three-step layout with mode-specific examples',()=>{
  for(const importMode of ['material','match']){
    const markup=renderToStaticMarkup(createElement(empty,{state:{importMode,
      importStep:'inspect',importRecords:[],preferences:{}},onAction:()=>{}}));
    assert.match(markup,/检查照片.*完成/);
    assert.match(markup,/class="import-inspect import-empty-inspect"/);
    assert.doesNotMatch(markup,/FROM YOUR DESK TO YOUR PAGES|检查这一批|校正手账照片/);
    assert.match(markup,/class="import-photo-title"[^>]*><h2>照片 1<\/h2><small>等待添加照片/);
    assert.match(markup,importMode==='material'?/import-paper-demo.webp/:/import-journal-demo.webp/);
    assert.match(markup,importMode==='material'?/白纸/:/手账/);
    assert.match(markup,importMode==='material'?/请将素材平铺在纸上，留出空隙，并注意拍出<strong>纸张四角<\/strong>（用于素材的校正）。/:/拍摄完成的手账，让整页入镜；双页请同时拍下/);
    assert.match(markup,/class="photo-preview import-demo-preview"[\s\S]*?<\/div><p class="import-demo-note">/);
    assert.deepEqual([...new Set([...markup.matchAll(/data-act="([^"]+)"/g)].map(match=>match[1]))].sort(),
      ['import-back','import-exit','select-file']);
    assert.match(markup,/添加照片/);
    assert.doesNotMatch(markup,/从图库中选择|拍摄图片|从文件中导入/);
  }
});

test('first correction page shows located library material without unrelated text overlay',()=>{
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
 assert.doesNotMatch(markup,/<rect class="text"/);
 assert.match(markup,/class="import-photo-title"[^>]*><h2>照片 1<\/h2><small class="import-processing" role="status">匹配完成 · 已核对素材库/);
 assert.doesNotMatch(markup,/<h1>校正手账照片<\/h1>/);
 assert.match(markup,/library-real.png/);
 assert.match(markup,/真实卡片/);
 assert.match(markup,/match-candidate-grid/);
 assert.match(markup,/使用素材 · 1 处已定位 · \d+ 处待确认/);
 assert.doesNotMatch(markup,/校正后对照素材库|请核对图中标注|自动查找素材|调整框选会在框内/);
 assert.doesNotMatch(markup,/class="candidate-size"|尺寸待检查/);
 assert.doesNotMatch(markup,/纸张尺寸|id="paper-size"|id="import-merge-carrier"|id="save-import-defaults"/);
 assert.doesNotMatch(markup,/库存1 使用|使用加一/);
 assert.match(markup,/class="candidate-thumb"/);
 assert.match(markup,/class="import-candidate-tile selected"/);
 assert.doesNotMatch(markup,/替换匹配/);
 assert.match(markup,/添加图片/);
 assert.doesNotMatch(markup,/素材 1/);
 assert.match(markup,/下一步 · 核对作品/);
});

test('matching remains in progress while the material index and database lookup run',()=>{
 const record={url:'original.jpg',correctedURL:'corrected.jpg',candidates:[]};
 const state={importMode:'match',importStep:'inspect',importRecords:[record],importIndex:0,
   assets:[],correctedURL:'corrected.jpg',importURL:'original.jpg',importCandidates:[],
   paperSize:'a4',paperOrientation:'landscape',preferences:{recognition:'fastsam-sam2-small'},
   importSamMergeSelection:new Set()};
 const render=()=>renderToStaticMarkup(createElement(inspection,{state,format:String,
   onAction:()=>{},onSettingChange:()=>{},onRecognitionSettingChange:()=>{},assetImage:()=>'',
   onMatchToggle:()=>{}}));
 record.matchStatus='indexing';
 assert.match(render(),/正在检查素材索引/);
 record.matchStatus='matching';
 assert.match(render(),/正在查询并核对素材库/);
 record.matchStatus='ready';
 assert.match(render(),/匹配完成 · 已核对素材库/);
});

test('a hand-drawn match shows only an outline and review candidate while region editing stays disabled',()=>{
 const result={width:200,height:100,matches:[{assetId:'manual',score:.01,
   manualSuggestion:true,manualIndex:0,matchSource:'segment',
   polygon:[[20,10],[80,10],[80,70],[20,70]],
   maskContours:[[[20,10],[80,10],[80,70],[20,70]]]}],regions:[]};
 const record={url:'original.jpg',correctedURL:'corrected.jpg',matchStatus:'ready',
   matchResult:result,manualMatchBoxes:[{x:.1,y:.1,w:.3,h:.6}],matchSelected:new Set(),candidates:[]};
 const state={importMode:'match',importStep:'inspect',importRecords:[record],importIndex:0,
   assets:[{id:'manual',title:'手动候选',blobId:'manual'}],correctedURL:'corrected.jpg',
   importURL:'original.jpg',importCandidates:[],paperSize:'a4',paperOrientation:'landscape',
   preferences:{recognition:'fastsam-sam2-small'},importSamMergeSelection:new Set(),importFile:{}};
 const markup=renderToStaticMarkup(createElement(inspection,{state,format:String,onAction:()=>{},
   onSettingChange:()=>{},onRecognitionSettingChange:()=>{},assetImage:()=>'/manual.png',
   onMatchToggle:()=>{}}));
 assert.doesNotMatch(markup,/match-mask/);
 assert.match(markup,/<polygon class="uncertain"/);
 assert.match(markup,/框 1 · 待人工确认/);
 assert.match(markup,/手动候选/);
 assert.match(markup,/data-act="manual-import-box"/);
 assert.match(markup,/<button[^>]*disabled=""[^>]*>区域编辑<\/button>/);
});

test('material import and matching use the same selection and review card structure',()=>{
 const assets=Array.from({length:3},(_,i)=>({id:`asset-${i}`,blobId:`asset-${i}`,
  title:`素材 ${i+1}`,kind:'paper',physicalWidthMM:50,physicalHeightMM:80}));
 const result={width:300,height:100,matches:assets.map((asset,i)=>({assetId:asset.id,
  geometryScore:20,inliers:22,inlierRatio:.7,sourceCoverage:.3,
  polygon:[[i*90,0],[i*90+70,0],[i*90+70,70],[i*90,70]]}))};
 const record={url:'photo.jpg',correctedURL:'corrected.jpg',matchStatus:'ready',matchResult:result,
  matchSelected:new Set(assets.map(asset=>asset.id)),candidates:[{},{},{}],
  selectedCandidates:assets.map(asset=>({title:asset.title,url:'photo.jpg',selected:true,width:50,height:80}))};
 const base={importStep:'inspect',importRecords:[record],importIndex:0,assets,
  correctedURL:'corrected.jpg',importURL:'photo.jpg',importCandidateURLs:['a.jpg','b.jpg','c.jpg'],
  importCandidates:[{},{},{}],importCandidateData:assets.map(()=>({width:50,height:80})),
  importCandidateSelection:new Set([0,1,2]),paperSize:'a4',preferences:{recognition:'fastsam-sam2-small'},
  importSamMergeSelection:new Set(),series:[]};
 const props={format:String,onAction:()=>{},onSettingChange:()=>{},onRecognitionSettingChange:()=>{},
  assetImage:id=>`/asset-${id}.png`,onMatchToggle:()=>{}};
 const match=renderToStaticMarkup(createElement(inspection,{state:{...base,importMode:'match'},...props}));
 const imported=renderToStaticMarkup(createElement(inspection,{state:{...base,importMode:'material'},...props}));
 for(const html of [match,imported]){
  assert.match(html,/class="import-candidate-grid/);
  assert.equal((html.match(/class="candidate-choice/g)||[]).length,3);
  assert.equal((html.match(/class="candidate-thumb"/g)||[]).length,3);
 }
 assert.doesNotMatch(match,/class="candidate-size"/);
 assert.match(imported,/class="candidate-size"/);
 assert.doesNotMatch(match,/纸张尺寸|id="paper-size"|id="import-fill-mask-holes"/);
 assert.match(imported,/id="paper-size"/);
 assert.doesNotMatch(imported,/import-quantity-stepper|导入加一/);
 assert.doesNotMatch(match,/import-quantity-stepper|使用加一/);
 assert.match(imported,/50 × 80 mm/);
 assert.doesNotMatch(match,/>50 × 80 mm</);
 const matchedReview=renderToStaticMarkup(createElement(page,{state:{...base,importMode:'match',importStep:'match'},
  source:id=>`/asset-${id}.png`,onAction:()=>{},onMatchToggle:()=>{}}));
 const importedReview=renderToStaticMarkup(createElement(review,{state:{...base,importMode:'material',importStep:'review'},
  format:String,onAction:()=>{},onSeriesChange:()=>{},onWorkTitleChange:()=>{}}));
 for(const html of [matchedReview,importedReview]){
  assert.equal((html.match(/class="review-candidate selected"/g)||[]).length,3);
  assert.equal((html.match(/class="review-thumbnail"/g)||[]).length,3);
 }
 assert.equal((matchedReview.match(/aria-label="使用加一"/g)||[]).length,3);
 assert.equal((importedReview.match(/aria-label="导入加一"/g)||[]).length,3);
 assert.equal((importedReview.match(/class="review-material-meta"/g)||[]).length,3);
 assert.equal((importedReview.match(/50 × 80 mm/g)||[]).length,3);
});

test('an empty server result ends waiting and leaves manual selection available',()=>{
 const state={importMode:'material',importStep:'inspect',importIndex:0,assets:[],series:[],
   importRecords:[{url:'photo.jpg',correctedURL:'page.jpg',computeRawCandidates:[],candidates:[],prefetchStatus:'ready'}],
   correctedURL:'page.jpg',importURL:'photo.jpg',importCandidates:[],importCandidateData:[],importCandidateURLs:[],
   importCandidateSelection:new Set(),importSamMergeSelection:new Set(),paperSize:'a4',preferences:{recognition:'fastsam-sam2-small'}};
 const html=renderToStaticMarkup(createElement(inspection,{state,format:String,onAction:()=>{},onSettingChange:()=>{}}));
 assert.match(html,/已完成分割 · 未找到素材/);
 assert.doesNotMatch(html,/等待素材识别/);
 assert.match(html,/调整框选.*手动画框/);
});
