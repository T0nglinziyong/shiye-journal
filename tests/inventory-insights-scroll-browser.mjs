import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const assets=Array.from({length:48},(_,index)=>({
  id:`insight-asset-${index}`,title:`测试素材 ${index+1}`,
  kind:index<30?'paper':index<38?'sticker':index<43?'note':index<46?'photo':index===46?'card':'tape',
  kindDetail:`测试细分类别${index}`,
  reviewStatus:'ready',
  physicalWidthMM:30,physicalHeightMM:40,stockCount:1,
  contentTags:[`主题${index}`,`装饰${index%12}`],contentCategories:['plants'],
  staticPath:'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="30" height="40"%3E%3Crect width="30" height="40" fill="red"/%3E%3C/svg%3E',
}));
const at=new Date().toISOString();
const records=[
  {id:'inventory:insight-intake',kind:'inventoryRecord',direction:'intake',at,
    lines:[{assetId:'insight-asset-0',quantity:166}]},
  {id:'inventory:insight-outflow',kind:'inventoryRecord',direction:'outflow',at,
    lines:[{assetId:'insight-asset-1',quantity:16}]},
];
const browser=await browserHarness('shiye-inventory-insights-scroll',
  process.env.SHIYE_TEST_URL||'http://127.0.0.1:5185',async({command})=>{
    await command('Page.addScriptToEvaluateOnNewDocument',{
      source:`(${installUiCloudBase.toString()})(window,{assets:${JSON.stringify(assets)},meta:${JSON.stringify(records)}});`,
    });
  });
try{
  await browser.wait('.series-grid',8000);
  for(const [width,height] of [[320,700],[390,844],[768,1024],[1024,768]]){
    await browser.command('Emulation.setDeviceMetricsOverride',{
      width,height,deviceScaleFactor:1,mobile:width<700,
    });
    await browser.click('[data-route="data"]','.inventory-insight-results');
    const layout=await browser.evaluate(`(()=>{
      const rect=s=>document.querySelector(s).getBoundingClientRect();
      const panel=rect('.inventory-palette'),keywords=rect('.inventory-insight-keywords'),
        results=rect('.inventory-insight-results');
      const buttons=[...document.querySelectorAll('.palette-schemes button')].map(b=>b.getBoundingClientRect());
      const singleColumn=buttons.length===6&&buttons.every((b,i)=>b.left===buttons[0].left&&(!i||b.top>=buttons[i-1].bottom));
      const wheel=rect('.palette-wheel'),slider=rect('.palette-saturation input');
      const horizontal=slider.width>slider.height&&slider.top>=wheel.bottom;
      const sameSize=Math.abs(panel.width-keywords.width)<1&&panel.height===keywords.height;
      const placed=innerWidth>=700?panel.top===keywords.top&&panel.left>=keywords.right:panel.top>=keywords.bottom;
      const fullRow=results.left===keywords.left&&Math.abs(results.right-panel.right)<1&&results.top>=panel.bottom;
      return {singleColumn,horizontal,sameSize,placed,fullRow,
        fits:panel.right<=innerWidth&&panel.left>=0&&rect('.palette-weight').bottom<=panel.bottom};
    })()`);
    assert.ok(Object.values(layout).every(Boolean),JSON.stringify({width,layout}));
    await browser.click('[aria-label="素材类型显示方式"] button:first-child','.inventory-kind-callout');
    const smallPieLabels=await browser.evaluate(`(()=>[...document.querySelectorAll('.inventory-kind-callout')]
      .filter(node=>/照片|卡片|胶带/.test(node.textContent)).map(node=>({
        text:node.textContent,x:Number(node.querySelector('text').getAttribute('x')),
        y:Number(node.querySelector('text').getAttribute('y'))})))()`);
    assert.equal(smallPieLabels.length,3,JSON.stringify({width,smallPieLabels}));
    assert.ok(smallPieLabels.every(item=>item.x>150&&item.y<115),JSON.stringify({width,smallPieLabels}));
    const sectorPaths=await browser.evaluate(`[...document.querySelectorAll('.inventory-kind-slice')]
      .map(node=>({label:node.getAttribute('aria-label'),path:node.getAttribute('d')}))`);
    assert.deepEqual(sectorPaths.map(item=>Number(item.label.split('，')[1].split(' ')[0])),
      [30,8,5,3,1,1],JSON.stringify({width,sectorPaths}));
    assert.match(sectorPaths[0].path,/^M 170 110 L 170 31 A 79 79 0 1 0 /);
    const callouts=await browser.evaluate(`[...document.querySelectorAll('.inventory-kind-callout')]
      .map(node=>({line:node.querySelector('path').getAttribute('d'),
        text:node.querySelector('text').textContent,
        bounds:node.querySelector('text').getBoundingClientRect().toJSON()}))`);
    assert.ok(callouts.every(item=>item.line.split(' L ').length===3),JSON.stringify({width,callouts}));
    assert.ok(callouts.some(item=>item.text.includes('照片')),JSON.stringify({width,callouts}));
    const pieBounds=await browser.evaluate(`document.querySelector('.inventory-kind-pie').getBoundingClientRect().toJSON()`);
    assert.ok(callouts.every(item=>item.bounds.left>=pieBounds.left-1&&
      item.bounds.right<=pieBounds.right+1),JSON.stringify({width,pieBounds,callouts}));
    const pie=await browser.evaluate(`(()=>{const body=document.querySelector('[aria-label="素材与购买分布"] .inventory-insight-scroll');
      return {scrollHeight:body.scrollHeight,clientHeight:body.clientHeight};})()`);
    assert.ok(pie.scrollHeight<=pie.clientHeight+1,JSON.stringify({width,pie}));
    if(width===1024){
      const chain=await browser.evaluate(`(()=>{const panel=document.querySelector('[aria-label="素材与购买分布"] .inventory-insight-scroll');
        return {mode:getComputedStyle(panel).overscrollBehaviorY,rect:panel.getBoundingClientRect().toJSON()};})()`);
      assert.equal(chain.mode,'auto','A short card must let the page receive its scroll gesture');
      await browser.evaluate('window.scrollTo(0,0)');
      await browser.command('Input.dispatchMouseEvent',{type:'mouseWheel',
        x:chain.rect.left+chain.rect.width/2,y:chain.rect.top+Math.min(80,chain.rect.height/2),
        deltaX:0,deltaY:340});
      await browser.sleep(100);
      assert.ok(await browser.evaluate('window.scrollY')>0,'Wheel over a short card scrolls the page');
      const point=await browser.evaluate(`(()=>{const node=document.querySelector('[aria-label="素材类型显示方式"] button:nth-child(2)');
        node.scrollIntoView({block:'center'});const rect=node.getBoundingClientRect();
        return {x:rect.left+rect.width/2,y:rect.top+rect.height/2};})()`);
      await browser.command('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1});
      await browser.command('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1});
      const pointerFocus=await browser.evaluate(`(()=>{
        const node=document.querySelector('[aria-label="素材类型显示方式"] button:nth-child(2)');
        return {active:document.activeElement===node,visible:node.matches(':focus-visible'),
          outline:getComputedStyle(node).outlineStyle};})()`);
      assert.ok(pointerFocus.active&&!pointerFocus.visible&&pointerFocus.outline==='none',
        JSON.stringify(pointerFocus));
      await browser.click('[aria-label="素材类型显示方式"] button:first-child','.inventory-kind-callout');
    }
    await browser.evaluate(`document.querySelector('.inventory-kind-callout')
      .dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
    await browser.sleep(80);
    const before=await browser.evaluate(`(()=>{
      const cards=[...document.querySelectorAll('.inventory-insight-section:not(.inventory-palette)')];
      const list=document.querySelector('.inventory-insight-results .inventory-insight-scroll');
      return {heights:cards.map(card=>card.getBoundingClientRect().height),
        bodyHeights:cards.map(card=>card.querySelector('.inventory-insight-scroll').clientHeight),
        count:list.querySelectorAll('.inventory-insight-asset').length,
        overflow:list.scrollHeight>list.clientHeight,
        documentWidth:document.documentElement.scrollWidth};
    })()`);
    assert.equal(before.heights.length,4);
    if(width>=700)assert.ok(Math.abs(before.heights[0]-before.heights[1])<2&&
      Math.abs(before.heights[2]-before.heights[3])<2&&before.heights[0]<before.heights[2],
      JSON.stringify({width,before}));
    else assert.ok(before.heights.slice(0,2).every(value=>Math.abs(value-430)<1)&&
      before.heights[2]>before.heights[0]&&Math.abs(before.heights[3]-before.heights[2])<2,
      JSON.stringify({width,before}));
    assert.ok(before.bodyHeights.every(value=>value>0),JSON.stringify({width,before}));
    assert.ok(before.count>=24&&before.count<=assets.length,JSON.stringify({width,before}));
    assert.ok(before.overflow,JSON.stringify({width,before}));
    assert.ok(before.documentWidth<=width+1,JSON.stringify({width,before}));
    await browser.click('[aria-label="入库与使用显示方式"] button:nth-child(2)','.inventory-trend-list');
    assert.equal(await browser.evaluate('document.querySelectorAll(".inventory-trend-plot").length'),1);
    assert.equal(await browser.evaluate('document.querySelectorAll(".inventory-trend-plot polyline").length'),3);
    const axes=await browser.evaluate(`(()=>({
      vertical:[...document.querySelectorAll('.inventory-trend-y-axis')].map(axis=>
        [...axis.querySelectorAll('span')].map(node=>node.textContent)),
      values:[...document.querySelectorAll('.inventory-trend-point-label')].map(node=>node.textContent),
      horizontal:[...document.querySelectorAll('.inventory-trend-axis span')].map(node=>({
        label:node.textContent,left:parseFloat(node.style.left)})),
    }))()`);
    assert.deepEqual(axes.vertical[0],['200','100','0']);
    assert.deepEqual(axes.vertical[1],['20','10','0']);
    assert.deepEqual(axes.vertical[2],['¥1.00','¥0.50','¥0.00']);
    assert.equal(axes.values.length,3);
    assert.equal(axes.horizontal.length,5,JSON.stringify({width,axes}));
    const intervals=axes.horizontal.slice(1).map((tick,index)=>tick.left-axes.horizontal[index].left);
    assert.ok(intervals.every(value=>Math.abs(value-intervals[0])<.01),JSON.stringify({width,axes}));
    const trendSpace=await browser.evaluate(`(()=>{
      const card=document.querySelector('.inventory-insight-trend');
      const plot=card.querySelector('.inventory-trend-plot').getBoundingClientRect();
      const key=card.querySelector('.inventory-activity-key').getBoundingClientRect();
      return {plotHeight:plot.height,plotToKey:key.top-plot.bottom,
        keyToBottom:card.getBoundingClientRect().bottom-key.bottom};
    })()`);
    assert.ok(trendSpace.plotHeight>150&&trendSpace.plotToKey<45&&
      trendSpace.keyToBottom<35,JSON.stringify({width,trendSpace}));
    const trend=await browser.evaluate(`(()=>{const body=document.querySelector('[aria-label="库存与开销趋势"] .inventory-insight-scroll');
      return {scrollHeight:body.scrollHeight,clientHeight:body.clientHeight};})()`);
    assert.ok(trend.scrollHeight<=trend.clientHeight+1,JSON.stringify({width,trend}));
    await browser.evaluate(`(()=>{const select=document.querySelector('[aria-label="选择素材与购买分类"]');
      select.value='content';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await browser.wait('.inventory-kind-pie-layout');
    assert.ok(await browser.evaluate('document.querySelector(".inventory-kind-pie-label").textContent.includes("分类")'));
    await browser.evaluate(`(()=>{const select=document.querySelector('[aria-label="选择素材与购买分类"]');
      select.value='kind';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await browser.click('[aria-label="入库与使用显示方式"] button:first-child','.inventory-calendar-grid');
    const calendar=await browser.evaluate(`(()=>{const body=document.querySelector('.inventory-insight-activity-calendar .inventory-insight-scroll');
      return {scrollHeight:body.scrollHeight,clientHeight:body.clientHeight};})()`);
    assert.ok(calendar.scrollHeight<=calendar.clientHeight+1,JSON.stringify({width,calendar}));
    await browser.click('[aria-label="入库与使用显示方式"] button:nth-child(3)','.inventory-activity-chart');
    if(before.count<assets.length){
      await browser.evaluate(`(()=>{const list=document.querySelector('.inventory-insight-results .inventory-insight-scroll');
        list.scrollTop=list.scrollHeight;list.dispatchEvent(new Event('scroll',{bubbles:true}));})()`);
      await browser.wait(`.inventory-insight-asset:nth-child(${before.count+1})`);
    }
    const after=await browser.evaluate(`(()=>({
      height:document.querySelector('.inventory-insight-results').getBoundingClientRect().height,
      count:document.querySelectorAll('.inventory-insight-asset').length,
    }))()`);
    assert.equal(after.count,assets.length,JSON.stringify({width,before,after}));
    assert.ok(Math.abs(after.height-before.heights[3])<1,JSON.stringify({width,before,after}));
    await browser.click('[aria-label="关键词显示方式"] button:first-child','.inventory-keyword-cloud');
    await browser.wait('.inventory-keyword-svg');
    await browser.evaluate(`document.querySelector('.inventory-keyword-svg .inventory-keyword-word:first-child')
      .dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
    const cloudSpace=await browser.evaluate(`(()=>{const card=document.querySelector('.inventory-insight-keywords');
      const scroll=card.querySelector('.inventory-insight-scroll');
      const cloud=card.querySelector('.inventory-keyword-cloud');
      const selection=card.querySelector('.inventory-keyword-selection');
      return {cloudWidth:cloud.getBoundingClientRect().width,cloudHeight:cloud.getBoundingClientRect().height,
        scrollHeight:scroll.scrollHeight,clientHeight:scroll.clientHeight,
        selectionBottom:selection?.getBoundingClientRect().bottom,
        scrollBottom:scroll.getBoundingClientRect().bottom,
        cardBottom:card.getBoundingClientRect().bottom,
        resultsHeight:document.querySelector('.inventory-insight-results').getBoundingClientRect().height,
        keywordsHeight:card.getBoundingClientRect().height,
        overscroll:getComputedStyle(scroll).overscrollBehaviorY};})()`);
    assert.ok(cloudSpace.cloudHeight>=cloudSpace.clientHeight-70&&cloudSpace.cloudHeight<=cloudSpace.clientHeight,
      JSON.stringify({width,cloudSpace}));
    assert.ok(cloudSpace.scrollHeight<=cloudSpace.clientHeight+2,JSON.stringify({width,cloudSpace}));
    assert.ok(cloudSpace.selectionBottom<=cloudSpace.scrollBottom+2,JSON.stringify({width,cloudSpace}));
    assert.ok(cloudSpace.cardBottom-cloudSpace.scrollBottom<30,JSON.stringify({width,cloudSpace}));
    if(width>=700)assert.ok(Math.abs(cloudSpace.resultsHeight-cloudSpace.keywordsHeight)<=2,
      JSON.stringify({width,cloudSpace}));
    assert.equal(cloudSpace.overscroll,'auto');
    await browser.evaluate(`document.querySelector('.inventory-keyword-svg .inventory-keyword-word:first-child')
      .dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
    await browser.click('[aria-label="关键词显示方式"] button:nth-child(2)','.inventory-keyword-ranking');
    await browser.click('[aria-label="素材类型显示方式"] button:nth-child(2)','.inventory-kind-list');
    const lists=await browser.evaluate(`(()=>({
      keyword:document.querySelector('.inventory-keyword-ranking').closest('.inventory-insight-scroll')?.clientHeight,
      kind:document.querySelector('.inventory-kind-list').closest('.inventory-insight-scroll')?.clientHeight,
    }))()`);
    assert.ok(lists.keyword>0&&lists.kind>0,JSON.stringify({width,lists}));
  }
  await browser.click('[aria-label="关键词显示方式"] button:first-child','.inventory-keyword-cloud');
  await browser.wait('.inventory-keyword-svg');
  const cloud=await browser.evaluate(`(()=>{const svg=document.querySelector('.inventory-keyword-svg');
    const bounds=svg?.querySelector('g')?.getBBox();
    return {width:svg.clientWidth,height:svg.clientHeight,viewBox:svg?.getAttribute('viewBox'),vertical:!!svg?.querySelector('text[transform*="rotate(90"]'),
      aspect:bounds?.width/bounds?.height,centerX:bounds?.x+bounds?.width/2,
      centerY:bounds?.y+bounds?.height/2};})()`);
  const [,,cloudWidth,cloudHeight]=cloud.viewBox?.split(' ').map(Number)||[];
  assert.ok(cloudWidth===cloud.width&&cloudHeight===cloud.height,JSON.stringify(cloud));
  assert.ok(cloud.vertical,'The word cloud should include some vertical keywords');
  assert.ok(Math.abs(cloud.aspect/(cloudWidth/cloudHeight)-1)<.3,JSON.stringify(cloud));
  assert.ok(Math.abs(cloud.centerX)<cloudWidth*.12&&Math.abs(cloud.centerY)<cloudHeight*.12,
    `The word cloud should stay centered: ${JSON.stringify(cloud)}`);
  await browser.click('[aria-label="入库与使用显示方式"] button:first-child','.inventory-activity-calendar');
  const calendarSpacing=await browser.evaluate(`(()=>{const card=document.querySelector('.inventory-activity-calendar');
    const caption=card.querySelector('.inventory-insight-caption').getBoundingClientRect();
    const nav=card.querySelector('.inventory-calendar-nav').getBoundingClientRect();
    const grid=card.querySelector('.inventory-calendar-grid').getBoundingClientRect();
    const legend=document.querySelector('.inventory-activity-key').getBoundingClientRect();
    const viewport=card.closest('.inventory-insight-scroll').getBoundingClientRect();
    const previous=card.querySelector('.inventory-calendar-nav button:first-child').getBoundingClientRect();
    const next=card.querySelector('.inventory-calendar-nav button:last-child').getBoundingClientRect();
    const weekdays=card.querySelectorAll('.inventory-calendar-weekday');
    const monday=weekdays[0].getBoundingClientRect(),sunday=weekdays[6].getBoundingClientRect();
    return {captionToNav:nav.top-caption.bottom,navToGrid:grid.top-nav.bottom,
      legendToBottom:viewport.bottom-legend.bottom,
      leftOffset:Math.abs(previous.left+previous.width/2-monday.left-monday.width/2),
      rightOffset:Math.abs(next.left+next.width/2-sunday.left-sunday.width/2)};})()`);
  assert.ok(calendarSpacing.captionToNav>=10&&calendarSpacing.navToGrid>=10,
    JSON.stringify(calendarSpacing));
  assert.ok(calendarSpacing.legendToBottom<20,JSON.stringify(calendarSpacing));
  assert.ok(calendarSpacing.leftOffset<2&&calendarSpacing.rightOffset<2,JSON.stringify(calendarSpacing));
  const calendarMarks=await browser.evaluate(`(()=>{const cell=[...document.querySelectorAll('.inventory-calendar-grid button')]
    .find(button=>button.querySelector('.inventory-calendar-marks .intake'));
    return {intake:cell?.querySelector('.intake')?.style.width,
      outflow:cell?.querySelector('.outflow')?.style.width,
      marks:cell?.querySelector('.inventory-calendar-marks')?.getBoundingClientRect().height,
      picker:!!document.querySelector('.inventory-calendar-nav select[aria-label="选择年月"]')};})()`);
  assert.ok(Math.abs(parseFloat(calendarMarks.intake)-50)<.1&&
    Math.abs(parseFloat(calendarMarks.outflow)-50)<.1,JSON.stringify(calendarMarks));
  assert.ok(calendarMarks.marks<=5&&calendarMarks.picker,JSON.stringify(calendarMarks));
  await browser.click('[aria-label="入库与使用显示方式"] button:nth-child(3)','.inventory-activity-chart');
  await browser.click('.inventory-activity-month:last-child .intake');
  assert.equal(await browser.evaluate('document.querySelector(".inventory-insight-results h2").textContent.includes("入库")'),true);
  assert.equal(await browser.evaluate('document.querySelectorAll(".inventory-insight-asset").length'),1);
  assert.equal(await browser.evaluate('document.querySelector(".inventory-insight-asset-name").textContent'),'测试素材 1');
  await browser.click('.inventory-activity-month:last-child .outflow');
  assert.equal(await browser.evaluate('document.querySelector(".inventory-insight-asset-name").textContent'),'测试素材 2');
  await browser.click('.inventory-activity-month:last-child .inventory-activity-date');
  assert.equal(await browser.evaluate('document.querySelectorAll(".inventory-insight-asset").length'),2);
  const dataPosition=await browser.evaluate('scrollY');
  await browser.click('.inventory-insight-asset:first-child','.detail-columns');
  await browser.click('[data-act="detail-back"]','div:not([inert]) > .inventory-data-page');
  await browser.sleep(200);
  assert.ok(Math.abs(await browser.evaluate('scrollY')-dataPosition)<12,
    'Returning from an insight material restores the data page position');
  assert.equal(await browser.evaluate('document.querySelectorAll(".inventory-insight-asset").length'),2,
    'Returning from a material preserves the data filter');
  assert.ok(await browser.evaluate('!!document.querySelector(".inventory-kind-list")'),
    'Returning from a material preserves the insight display mode');
  await browser.click('.inventory-activity-month:last-child .inventory-activity-date');
  await browser.wait('.inventory-insight-asset:nth-child(24)');
  const resultScroll=await browser.evaluate(`(()=>{const list=document.querySelector('.inventory-insight-results .inventory-insight-scroll');
    list.scrollTop=120;list.dispatchEvent(new Event('scroll',{bubbles:true}));return list.scrollTop;})()`);
  assert.ok(resultScroll>0);
  await browser.click('.inventory-insight-asset:first-child','.detail-columns');
  await browser.click('[data-act="detail-back"]','div:not([inert]) > .inventory-data-page');
  await browser.sleep(100);
  assert.ok(Math.abs(await browser.evaluate('document.querySelector(".inventory-insight-results .inventory-insight-scroll").scrollTop')-resultScroll)<12,
    'Returning from a material restores the scroll position inside the results panel');
  await browser.click('.inventory-insight-asset:first-child','.detail-columns');
  await browser.evaluate('history.back()');
  await browser.wait('div:not([inert]) > .inventory-data-page');
  assert.ok(Math.abs(await browser.evaluate('document.querySelector(".inventory-insight-results .inventory-insight-scroll").scrollTop')-resultScroll)<12,
    'Browser Back also restores the data results position');
  await browser.evaluate(`(()=>{const picker=document.querySelector('[aria-label="选择素材与购买分类"]');
    picker.value='detail';picker.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await browser.click('[aria-label="素材类型显示方式"] button:first-child','.inventory-kind-pie');
  const densePie=await browser.evaluate(`(()=>{const svg=document.querySelector('.inventory-kind-pie');
    const labels=[...svg.querySelectorAll('.inventory-kind-callout text')];
    const bounds=svg.getBoundingClientRect();
    return {height:Number(svg.getAttribute('viewBox').split(' ')[3]),
      labels:labels.map(node=>({text:node.textContent,box:node.getBoundingClientRect().toJSON()})),
      bounds:bounds.toJSON()};})()`);
  assert.equal(densePie.labels.length,48);
  assert.ok(densePie.height>220);
  assert.ok(densePie.labels.some(item=>item.text.startsWith('测试细分…')));
  assert.ok(densePie.labels.every(item=>item.box.left>=densePie.bounds.left-1&&
    item.box.right<=densePie.bounds.right+1),JSON.stringify(densePie));
  await browser.evaluate(`(()=>{const picker=document.querySelector('[aria-label="选择素材与购买分类"]');
    picker.value='color';picker.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await browser.wait('.inventory-kind-slice[aria-label^="红，48"]');
  assert.equal(await browser.evaluate('document.querySelectorAll(".palette-wheel path").length'),168);
  await browser.click('.palette-schemes button:nth-child(6)');
  await browser.click('.palette-samples button:nth-child(2)');
  assert.ok(await browser.evaluate(`(()=>{
    const selected=document.querySelector('.palette-samples button:nth-child(2)');
    return selected.matches('[aria-pressed=true]')&&getComputedStyle(selected).boxShadow.split('inset').length===3&&
      getComputedStyle(selected,'::after').content==='none';
  })()`));
  await browser.wait('.inventory-insight-results .palette-target');
  assert.equal(await browser.evaluate('document.querySelector(".inventory-insight-results h2").textContent'),'相近素材');
  assert.equal(await browser.evaluate('document.querySelectorAll(".palette-samples button").length'),2);
  await browser.evaluate(`document.querySelector('.inventory-kind-slice[aria-label^="红，48"]').dispatchEvent(new MouseEvent("click",{bubbles:true}))`);
  assert.equal(await browser.evaluate('document.querySelector(".inventory-insight-results h2").textContent'),'红');
  for(const target of ['.inventory-insight-results h2','.palette-samples button']){
    if(target.includes('palette'))await browser.click(target);
    await browser.wait('.inventory-insight-asset:nth-child(24)');
    await browser.sleep(500);
    const pos=await browser.evaluate(`(()=>{
      const page=document.querySelector('.inventory-data-page');
      page.dataset.returnTest='same';
      const list=page.querySelector('.inventory-insight-results .inventory-insight-scroll');
      list.scrollTop=210;
      return [list.scrollTop,scrollY];
    })()`);
    assert.ok(pos[0]>0);
    await browser.click('.inventory-insight-asset:nth-child(10)','.detail-columns');
    assert.ok(await browser.evaluate('!!document.querySelector("[inert] .inventory-data-page[data-return-test=same]")'));
    await browser.evaluate(`(()=>{
      window.returnFrames=[];
      function tick(){
        const page=document.querySelector('.inventory-data-page');
        if(!page||!page.isConnected)window.returnFrames.push(-1);
        else if(!page.closest('[inert]'))window.returnFrames.push(page.querySelectorAll('.inventory-insight-asset').length);
        if(window.returnFrames.length<6)requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    })()`);
    await browser.click('[data-act="detail-back"]','div:not([inert]) > .inventory-data-page');
    await browser.sleep(300);
    const restored=await browser.evaluate(`(()=>{
      const page=document.querySelector('.inventory-data-page');
      return [page.querySelector('.inventory-insight-results .inventory-insight-scroll').scrollTop,scrollY,page.dataset.returnTest];
    })()`);
    assert.equal(restored[2],'same');
    assert.ok(await browser.evaluate('window.returnFrames.every(n=>n>0)'));
    assert.ok(Math.abs(restored[0]-pos[0])<3&&Math.abs(restored[1]-pos[1])<12,JSON.stringify({pos,restored}));
  }
  await browser.command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  const weightHeight=()=>browser.evaluate('document.querySelector(".palette-weight").offsetHeight');
  const reserved=await weightHeight();
  for(let i=2;i<6;i++)await browser.click('.palette-chips [aria-label="添加颜色"]');
  assert.equal(await browser.evaluate('document.querySelectorAll(".palette-samples button").length'),6);
  assert.ok(await browser.evaluate(`(()=>{
    const edit=document.querySelector('.palette-edit'),bounds=edit.getBoundingClientRect();
    return !edit.querySelector('[aria-label="添加颜色"]')&&edit.scrollWidth<=edit.clientWidth&&
      [...edit.querySelectorAll('.palette-code,button')].every(node=>{
        const box=node.getBoundingClientRect();
        return box.top>=bounds.top&&box.bottom<=bounds.bottom;
      });
  })()`));
  await browser.evaluate(`(async()=>{
    const canvas=document.createElement('canvas');canvas.width=100;canvas.height=50;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#5b90c2';ctx.fillRect(0,0,75,50);
    ctx.fillStyle='#df2834';ctx.fillRect(75,0,25,50);
    const file=new File([await new Promise(done=>canvas.toBlob(done))],'palette.png',{type:'image/png'});
    const transfer=new DataTransfer();transfer.items.add(file);
    const input=document.querySelector('.inventory-palette input[type=file]');
    input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  })()`);
  await browser.wait('.palette-samples [aria-label="颜色 1 #5B90C2"]');
  const ratio=()=>browser.evaluate(`document.querySelector('.palette-samples button').getBoundingClientRect().width/
    document.querySelector('.palette-samples').getBoundingClientRect().width`);
  assert.ok(Math.abs(await ratio()-.75)<.01);
  assert.equal(await browser.evaluate('document.querySelectorAll(".palette-grip,.palette-search").length'),0);
  assert.ok(await browser.evaluate(`[...document.querySelectorAll('.palette-samples button')].every(b=>
    getComputedStyle(b).backgroundImage==='none'&&getComputedStyle(b).backgroundColor!=='rgba(0, 0, 0, 0)')`));
  await browser.evaluate('document.querySelector(".palette-weight input[type=range]").scrollIntoView({block:"center",behavior:"instant"})');
  await browser.sleep(200);
  const track=await browser.evaluate(`(()=>{
    const input=document.querySelector('.palette-weight input[type=range]'),b=input.getBoundingClientRect();
    return {x:b.x,y:b.y+b.height/2,w:b.width,
      protected:[input,input.closest('label'),document.querySelector('.palette-saturation')].every(n=>getComputedStyle(n).userSelect==='none')};
  })()`);
  assert.ok(track.protected);
  const mouse=(type,fraction)=>browser.command('Input.dispatchMouseEvent',{type,
    x:track.x+track.w*fraction,y:track.y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
  const startingRatio=await ratio();
  for(const start of [.14,.75]){
    await mouse('mousePressed',start);
    await browser.sleep(600);
    assert.equal(await ratio(),startingRatio);
    await mouse('mouseMoved',.54);
    await mouse('mouseReleased',.54);
    if(start===.14)assert.equal(await ratio(),startingRatio);
    else assert.ok(await ratio()<.6);
  }
  const beforeKey=await ratio();
  for(const type of ['keyDown','keyUp'])await browser.command('Input.dispatchKeyEvent',{
    type,key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
  assert.ok(await ratio()>beforeKey);
  await browser.command('Emulation.setTouchEmulationEnabled',{enabled:true});
  const touch=(type,fraction)=>browser.command('Input.dispatchTouchEvent',{type,
    touchPoints:type==='touchEnd'?[]:[{x:track.x+track.w*fraction,y:track.y}]});
  const beforeTouch=await ratio();
  for(const start of [.12,beforeTouch]){
    await touch('touchStart',start);
    await browser.sleep(600);
    assert.equal(await ratio(),beforeTouch);
    await touch('touchMove',.4);
    await touch('touchMove',.32);
    await touch('touchEnd');
    if(start===.12)assert.equal(await ratio(),beforeTouch);
  }
  await browser.sleep(200);
  assert.equal(await browser.evaluate('getSelection().toString()'),'');
  assert.ok(await ratio()<.5);
  assert.ok(await browser.evaluate('document.documentElement.scrollWidth<=391'));
  await browser.click('.palette-samples button:nth-child(2)');
  await browser.click('.palette-edit > button');
  assert.equal(await browser.evaluate('document.querySelectorAll(".palette-samples button").length'),1);
  assert.equal(await weightHeight(),reserved);
  assert.ok(reserved>0);
  assert.equal(await browser.evaluate('document.querySelector(".palette-weight input")'),null);
  await browser.wait('.inventory-insight-results .inventory-insight-empty');
  assert.equal(await browser.evaluate('document.querySelectorAll(".inventory-insight-asset").length'),0);
  assert.deepEqual(browser.errors,[]);
  console.log('Inventory insight cards fit responsive clouds while their lists scroll');
}catch(error){
  console.error(await browser.evaluate('({url:location.href,text:document.body.innerText.slice(0,700)})'));
  console.error(browser.errors);
  throw error;
}finally{await browser.close();}
