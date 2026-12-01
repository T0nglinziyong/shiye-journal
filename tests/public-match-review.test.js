import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
import {unlink} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const outfile=new URL(`./.public-match-preview-${process.pid}.mjs`,import.meta.url);
let matchPage;
try{
  await build({entryPoints:[fileURLToPath(new URL('../src/react-routes.jsx',import.meta.url))],bundle:true,
    platform:'node',format:'esm',packages:'external',loader:{'.css':'empty'},
    define:{'import.meta.env.VITE_SHIYE_SITE_MODE':'"public"'},
    outfile:fileURLToPath(outfile),logLevel:'silent'});
  ({ImportMatchPage:matchPage}=await import(outfile.href));
}finally{await unlink(outfile).catch(()=>{});}

test('public match review keeps candidates visible so a second tap can deselect them',()=>{
  const polygon=[[0,0],[20,0],[20,20],[0,20]];
  const state={importMode:'match',importStep:'match',importBatchDeductStock:true,
    assets:[{id:'used',title:'蓝纸',blobId:'used',stockCount:0},
      {id:'unselected',title:'未勾选纸',blobId:'unselected',stockCount:3}],
    importRecords:[{url:'private-original.jpg',correctedURL:'private-corrected.jpg',
      matchStatus:'ready',matchJobId:'16c82090-08f3-4765-8ea8-7ee6576df07d',
      matchSelected:new Set(['used']),matchResult:{width:100,height:100,matches:[
        {assetId:'used',polygon,geometryScore:12,inliers:20,inlierRatio:.7,sourceCoverage:.3},
        {assetId:'unselected',polygon:[[30,0],[50,0],[50,20],[30,20]],geometryScore:12,inliers:20,inlierRatio:.7,sourceCoverage:.3}]}}]};
  const html=renderToStaticMarkup(createElement(matchPage,{state,source:id=>`/asset-${id}.png`,
    onAction:()=>{},onMatchToggle:()=>{},onMatchRetry:()=>{},onMatchSkip:()=>{}}));
  assert.match(html,/检查照片.*确认处理.*完成/);
  assert.match(html,/本批默认处理/);
  assert.match(html,/只增加使用次数/);
  assert.match(html,/照片 1 的校正结果/);
  assert.match(html,/照片 1 素材处理/);
  assert.match(html,/review-candidates/);
  assert.match(html,/蓝纸/);
  assert.match(html,/aria-label="库存 0，本次使用 1，库存不足"/);
  assert.match(html,/private-corrected.jpg/);
  assert.match(html,/库存不足/);
  assert.match(html,/未勾选纸，未选择，点击选择/);
  assert.match(html,/蓝纸，已选择，点击取消/);
  assert.match(html,/aria-pressed="false"/);
  assert.doesNotMatch(html,/待确认素材|替换匹配/);
  assert.match(html,/class="review-thumbnail"><img[^>]+alt="蓝纸"[^>]*><\/span><span class="match-review-title"/);
});
