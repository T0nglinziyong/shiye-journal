import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const browser=await browserHarness('shiye-admin-statistics',
  process.env.SHIYE_TEST_URL||'http://127.0.0.1:5185',async({command})=>{
    await command('Page.addScriptToEvaluateOnNewDocument',{
      source:`(${installUiCloudBase.toString()})(window,{username:'lzy',isAdmin:false,
        assets:[{id:'a1',title:'测试素材',kind:'paper'}]});`,
    });
  });
try{
  await browser.wait('.cloud-account-menu',8000);
  await browser.click('.cloud-account-trigger, .cloud-account-trigger-name, .cloud-account .btn.mini');
  await browser.click('[data-admin-statistics]','.admin-statistics-table');
  assert.equal(await browser.evaluate('document.querySelector(".admin-statistics-table tbody th").textContent'),
    'lzy');
  assert.equal(await browser.evaluate('document.querySelector(".admin-statistics-cards").textContent.includes("1")'),true);
  assert.equal(await browser.evaluate('document.querySelector(".admin-statistics-table button")'),null,
    'The administrator table has no editing actions');
  assert.deepEqual(browser.errors,[]);
  console.log('Administrator sees the read-only cross-account statistics page');
}finally{await browser.close();}

const ordinary=await browserHarness('shiye-admin-statistics-ordinary',
  process.env.SHIYE_TEST_URL||'http://127.0.0.1:5185',async({command})=>{
    await command('Page.addScriptToEvaluateOnNewDocument',{
      source:`(${installUiCloudBase.toString()})(window,{username:'reader',isAdmin:false});`,
    });
  });
try{
  await ordinary.wait('.cloud-account-menu',8000);
  await ordinary.click('.cloud-account-trigger, .cloud-account-trigger-name, .cloud-account .btn.mini');
  assert.equal(await ordinary.evaluate('document.querySelector("[data-admin-statistics]")'),null);
  assert.equal(await ordinary.evaluate('document.querySelector(".cloud-account-menu").textContent.includes("管理员统计")'),false);
  assert.deepEqual(ordinary.errors,[]);
}finally{await ordinary.close();}
