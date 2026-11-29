import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {browserHarness} from './browser-harness.mjs';

const fixture=await build({entryPoints:['tests/fixtures/ui-cloudbase-harness.mjs'],bundle:true,
  platform:'browser',format:'iife',globalName:'ShiyeUiFixture',write:false});
const b=await browserHarness('shiye-import-entry',process.env.SHIYE_TEST_URL||'http://127.0.0.1:5173',
  async({command})=>command('Page.addScriptToEvaluateOnNewDocument',
    {source:fixture.outputFiles[0].text+'\nShiyeUiFixture.installUiCloudBase(window);'}));
const {command,evaluate,click,wait}=b;
try{
  await wait('.series-grid');
  await evaluate('window.__galleryOpens=0;document.querySelector("#file-input").click=()=>window.__galleryOpens++');
  for(const [width,height] of [[390,844],[768,1024],[1024,768],[1440,900]]){
    await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<700});
    await click('[data-route="library"]');
    if(!await evaluate('!!document.querySelector(".asset-grid")'))
      await click('.swift-tabs button:nth-child(2)','.asset-grid');
    const before=await evaluate('window.__galleryOpens');await click('[data-act="import"]','.import-nav');
    assert.equal(await evaluate('window.__galleryOpens'),before+1,'素材入口应直接打开图库');
    const sourceBefore=await evaluate('window.__galleryOpens');await click('[data-act="select-file"][data-val="gallery"]');
    assert.equal(await evaluate('window.__galleryOpens'),sourceBefore+1,'导入页“从图库中选择”必须直接激活系统文件选择器');
    assert.equal(await evaluate('document.querySelectorAll(".import-source-actions").length'),1,'不能再打开应用自己的二级菜单');
    await click('[data-act="import-exit"]','.asset-grid');
    const matchBefore=await evaluate('window.__galleryOpens');
    await click('[data-act="match-materials"]','.import-nav');
    assert.equal(await evaluate('window.__galleryOpens'),matchBefore+1,'素材匹配复用同一个照片导入入口');
    assert.match(await evaluate('document.querySelector(".import-progress").textContent'),/校正照片.*核对素材.*完成/);
    assert.ok(await evaluate('(()=>{const nav=document.querySelector(".import-nav");return nav.scrollWidth<=nav.clientWidth+1&&[...nav.querySelectorAll(".import-progress>span")].every(step=>step.scrollWidth<=step.clientWidth+1)})()'),
      '匹配步骤在手机和平板上应完整显示');
    await click('[data-act="import-exit"]','.asset-grid');
    await click('[data-route="works"]','.works-grid');
    const prior=await evaluate('window.__galleryOpens');await evaluate('[...document.querySelectorAll(".work-entry")].find(e=>e.textContent.includes("导入手账")).click()');await wait('.import-nav');
    assert.equal(await evaluate('window.__galleryOpens'),prior+1,'作品入口应直接打开图库');
    const workBefore=await evaluate('window.__galleryOpens');await click('[data-act="select-file"][data-val="gallery"]');
    assert.equal(await evaluate('window.__galleryOpens'),workBefore+1,'作品导入页相同按钮也应直接激活系统选择器');
    await click('[data-route="matching"]');
    await click('[data-route="works"]','.works-grid');
    assert.equal(await evaluate('!!document.querySelector(".import-nav")'),false,
      '切回作品标签不应重新进入临时导入流程');
    await evaluate('[...document.querySelectorAll(".work-entry")].find(e=>e.textContent.includes("导入手账")).click()');
    await wait('.import-nav');
    await click('[data-act="import-exit"]','.works-grid');
  }
  assert.deepEqual(b.errors,[]);
  console.log('Material import, matching and work import open the gallery in four Chromium viewports');
}finally{await b.close();}
