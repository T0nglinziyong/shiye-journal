import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const asset={id:'inventory-layout-asset',title:'测试纸张',kind:'paper',reviewStatus:'ready',
  seriesID:'inventory-layout-series',physicalWidthMM:50,physicalHeightMM:70,stockCount:1,
  staticPath:'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="300" height="60"%3E%3Crect width="300" height="60" fill="green"/%3E%3C/svg%3E'};
const record={id:'inventory:layout-record',kind:'inventoryRecord',direction:'intake',
  at:'2026-12-08T15:30:00.000Z',note:'测试入库记录',purchaseMerchant:'测试商家',
  purchaseMethod:'taobao',purchaseAmountCents:500,photoBlobIds:[],
  lines:[{assetId:asset.id,quantity:1}]};
const browser=await browserHarness('shiye-inventory-record-layout',
  process.env.SHIYE_TEST_URL||'http://127.0.0.1:5185',async({command})=>{
    await command('Page.addScriptToEvaluateOnNewDocument',{
      source:`(${installUiCloudBase.toString()})(window,{assets:${JSON.stringify([asset])},
        series:[{id:'inventory-layout-series',title:'测试系列'}],meta:${JSON.stringify([record])}});`});
  });
try{
  await browser.wait('.series-grid');
  for(const [width,height] of [[320,700],[390,844],[768,1024],[1024,768],[1440,900]]){
    await browser.command('Emulation.setDeviceMetricsOverride',{
      width,height,deviceScaleFactor:1,mobile:width<700});
    await browser.click('[data-route="data"]','.inventory-data-page');
    await browser.click('.inventory-data-actions button','.inventory-record-dialog');
    await browser.wait('.inventory-record-series-choice .inventory-record-series-cover');
    await browser.evaluate(`(()=>{const input=document.querySelector('.inventory-record-picker input[type="search"]');
      const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
      setter.call(input,'测试系列');input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    assert.ok(await browser.evaluate('document.querySelector(".inventory-record-series-choice")?.textContent.includes("测试系列")'),
      'A series can be found by name in the inventory picker');
    await browser.evaluate(`(()=>{const input=document.querySelector('.inventory-record-picker input[type="search"]');
      const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
      setter.call(input,'');input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    const empty=await browser.evaluate(`(()=>{const placeholder=document.querySelector('.inventory-record-empty');
      const row=document.querySelector('.inventory-record-line');
      return {text:placeholder?.textContent.trim(),height:placeholder?.getBoundingClientRect().height,
        rowHeight:row?.getBoundingClientRect().height};})()`);
    assert.equal(empty.text,'＋请添加关联素材');
    assert.ok(empty.height>=50,JSON.stringify({width,empty}));
    await browser.click('.inventory-record-choice','.inventory-record-line');
    assert.equal(await browser.evaluate('!!document.querySelector(".inventory-record-empty")'),false);
    const filledHeight=await browser.evaluate('document.querySelector(".inventory-record-line").getBoundingClientRect().height');
    assert.ok(Math.abs(empty.height-filledHeight)<=2,JSON.stringify({width,empty,filledHeight}));
    if(width===390){const shot=await browser.command('Page.captureScreenshot',{format:'png'});
      await writeFile('/tmp/shiye-inventory-record-mobile.png',Buffer.from(shot.data,'base64'));}
    if(width<900){
      const regions=await browser.evaluate(`(()=>{const box=selector=>{
        const element=document.querySelector(selector),rect=element.getBoundingClientRect();
        return {top:rect.top,bottom:rect.bottom,height:rect.height,scrollHeight:element.scrollHeight,
          clientHeight:element.clientHeight,overflow:getComputedStyle(element).overflowY};};
        return {layout:box('.inventory-record-editor-layout'),form:box('.inventory-record-editor-form'),picker:box('.inventory-record-editor-picker'),
          parent:box('.inventory-record-edit-scroll'),search:box('.inventory-record-picker input'),
          firstChoice:box('.inventory-record-choice'),
          label:document.querySelector('.inventory-record-editor-form').getAttribute('aria-label')};})()`);
      assert.equal(regions.label,'填写记录信息');
      assert.ok(regions.form.bottom<regions.picker.top,
        JSON.stringify({width,regions}));
      assert.equal(regions.parent.overflow,'auto');
      assert.ok(regions.search.top>=regions.picker.top,
        JSON.stringify({width,regions}));
      assert.ok(regions.firstChoice.top>=regions.search.bottom,JSON.stringify({width,regions}));
      const before=await browser.evaluate(`(()=>{const panel=document.querySelector('.inventory-record-edit-scroll');
        panel.scrollTop=90;return panel.scrollTop;})()`);
      await browser.evaluate('document.querySelector(".inventory-record-picker input").focus()');
      assert.ok(await browser.evaluate('document.querySelector(".inventory-record-edit-scroll").scrollTop')>=before);
    }
    await browser.evaluate(`document.querySelector('.inventory-record-choice img').decode().then(()=>true)`);
    await browser.evaluate(`(()=>{const input=document.querySelector('.inventory-record-fields input[type="datetime-local"]');
      const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
      setter.call(input,'2026-12-08T15:30');input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    const layout=await browser.evaluate(`(()=>{
      const selectors=['.inventory-record-backdrop','.inventory-record-dialog',
        '.inventory-record-dialog .asset-inventory-head','.inventory-record-dialog .asset-inventory-scroll',
        '.inventory-record-fields','.inventory-record-lines','.inventory-record-line'];
      const scroll=document.querySelector('.inventory-record-dialog .asset-inventory-scroll');
      const edge=scroll.getBoundingClientRect().right;
      return {viewport:innerWidth,document:document.documentElement.scrollWidth,
        overflowing:[...scroll.querySelectorAll('*')].map(element=>({tag:element.tagName,
          className:typeof element.className==='string'?element.className:'',
          right:element.getBoundingClientRect().right})).filter(row=>row.right>edge+1).slice(0,15),
        parts:selectors.map(selector=>{const element=document.querySelector(selector),box=element.getBoundingClientRect();
          return {selector,left:box.left,right:box.right,clientWidth:element.clientWidth,
            scrollWidth:element.scrollWidth};}),
        fields:[...scroll.querySelectorAll('.inventory-record-fields label>input,.inventory-record-fields label>select')].map(input=>({
          type:input.type,left:input.getBoundingClientRect().left,right:input.getBoundingClientRect().right})),
        thumbnail:(()=>{const img=scroll.querySelector('.inventory-record-choice img');
          return {fit:getComputedStyle(img).objectFit,naturalWidth:img.naturalWidth,
            naturalHeight:img.naturalHeight};})()};
    })()`);
    assert.ok(layout.document<=layout.viewport+1,JSON.stringify({width,layout}));
    for(const part of layout.parts){
      assert.ok(part.left>=-1&&part.right<=layout.viewport+1,JSON.stringify({width,part}));
      assert.ok(part.scrollWidth<=part.clientWidth+1,JSON.stringify({width,part,overflowing:layout.overflowing}));
    }
    assert.equal(layout.thumbnail.fit,'contain');
    assert.ok(layout.thumbnail.naturalWidth>layout.thumbnail.naturalHeight,JSON.stringify(layout.thumbnail));
    assert.ok(layout.fields.every(field=>field.right<=layout.viewport+1),JSON.stringify({width,fields:layout.fields}));
    const date=layout.fields.find(field=>field.type==='datetime-local');
    assert.ok(date,JSON.stringify(layout.fields));
    assert.ok(layout.fields.some(field=>field!==date&&field.type!=='datetime-local'&&
      Math.abs(date.left-field.left)<=1&&Math.abs(date.right-field.right)<=1),
    JSON.stringify({width,date,fields:layout.fields}));
    await browser.evaluate(`(()=>{const input=document.querySelector('.inventory-record-attachment input'),
      transfer=new DataTransfer();transfer.items.add(new File([new Blob(['photo'],{type:'image/png'})],
      'attachment.png',{type:'image/png'}));input.files=transfer.files;
      input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await browser.wait('.inventory-record-attachments img');
    await browser.click('.inventory-record-dialog .asset-inventory-head button:first-child');
    assert.equal(await browser.evaluate('!!document.querySelector(".inventory-record-dialog")'),false);
    if(width>=900){
      await browser.click('.inventory-data-actions button:nth-child(2)','.inventory-record-master-detail');
      const split=await browser.evaluate(`(()=>{const list=document.querySelector('.inventory-record-list').getBoundingClientRect();
        const detail=document.querySelector('.inventory-record-detail').getBoundingClientRect();
        const header=document.querySelector('.inventory-record-dialog .asset-inventory-head').getBoundingClientRect();
        return {listRight:list.right,detailLeft:detail.left,detailWidth:detail.width,
          headerRight:header.right,viewport:innerWidth,overflow:document.documentElement.scrollWidth-innerWidth};})()`);
      assert.ok(split.detailLeft>split.listRight&&split.detailWidth>0&&split.overflow<=1,
        JSON.stringify({width,split}));
      assert.ok(split.headerRight<=split.viewport+1,JSON.stringify({width,split}));
      assert.match(await browser.evaluate('document.querySelector(".inventory-record-detail").textContent'),/入库测试商家.*淘宝.*¥5\.00.*测试纸张/s);
      await browser.click('.inventory-record-detail-heading button','.inventory-record-editor-layout');
      const editor=await browser.evaluate(`(()=>{const form=document.querySelector('.inventory-record-editor-form').getBoundingClientRect();
        const picker=document.querySelector('.inventory-record-editor-picker').getBoundingClientRect();
        return {formRight:form.right,pickerLeft:picker.left,overflow:document.documentElement.scrollWidth-innerWidth};})()`);
      assert.ok(editor.pickerLeft>editor.formRight&&editor.overflow<=1,JSON.stringify({width,editor}));
      await browser.click('.inventory-record-dialog .asset-inventory-head button:first-child');
      await browser.click('.inventory-record-dialog .asset-inventory-head button:first-child');
    }
    const importFields=await browser.evaluate(`(()=>{
      const host=document.createElement('div');host.style.width='min(100% - 32px, 720px)';
      host.className='review-photo-intake';host.innerHTML='<div class="inventory-record-fields compact">'+
        '<label>购买商家<input value="测试商家"></label><label>入库日期<input type="datetime-local" value="2026-12-08T15:30"></label></div>';
      document.body.append(host);
      const inputs=[...host.querySelectorAll('input')].map(input=>{
        const box=input.getBoundingClientRect();return {left:box.left,right:box.right};});
      const overflow=document.documentElement.scrollWidth>innerWidth+1;host.remove();
      return {inputs,overflow};
    })()`);
    assert.ok(!importFields.overflow&&importFields.inputs.every(field=>field.right<=width+1),
      JSON.stringify({width,importFields}));
    assert.ok(Math.abs((importFields.inputs[0].right-importFields.inputs[0].left)-
      (importFields.inputs[1].right-importFields.inputs[1].left))<=1,
    JSON.stringify({width,importFields}));
  }
  assert.deepEqual(browser.errors,[]);
  console.log('Inventory record layout and direct return passed');
}finally{await browser.close();}
