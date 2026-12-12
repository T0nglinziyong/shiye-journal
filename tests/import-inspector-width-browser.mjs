import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const b=await browserHarness('shiye-inspector-width',process.env.SHIYE_TEST_URL||'http://127.0.0.1:4173',
  async({command})=>command('Page.addScriptToEvaluateOnNewDocument',
    {source:`(${installUiCloudBase.toString()})(window);`}));
try{
  await b.wait('.series-grid');
  await b.click('.swift-tabs button:nth-child(2)','.asset-grid');
  await b.click('[data-act="import"]','.import-nav');
  await b.evaluate(`(async()=>{const canvas=document.createElement('canvas');canvas.width=800;canvas.height=1000;
    const context=canvas.getContext('2d');context.fillStyle='#f0eee9';context.fillRect(0,0,800,1000);
    context.fillStyle='#50684c';context.fillRect(120,160,200,200);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    const transfer=new DataTransfer();transfer.items.add(new File([blob],'width.png',{type:'image/png'}));
    const input=document.querySelector('#file-input');input.files=transfer.files;input.dispatchEvent(new Event('change'));
  })()`);
  await b.wait('.import-inspector .inspector-scroll',90000);
  await b.wait('.import-candidate-tile',90000);
  for(const width of [320,375,390,768,1024]){
    await b.command('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:width<800});
    const metrics=await b.evaluate(`(()=>{const panel=document.querySelector('.import-inspector'),r=panel.getBoundingClientRect(),root=document.querySelector('.import-inspect');
      const bad=[...panel.querySelectorAll('*')].map(el=>({el,rect:el.getBoundingClientRect()}))
        .filter(({el,rect})=>getComputedStyle(el).position!=='absolute'&&rect.width&&rect.right>r.right+2)
        .map(({el,rect})=>({tag:el.tagName,cls:el.className,over:Math.round(rect.right-r.right),width:Math.round(rect.width)}));
      const scrollers=[root,...root.querySelectorAll('*')].filter(el=>el.scrollWidth>el.clientWidth+2)
        .map(el=>({tag:el.tagName,cls:String(el.className).slice(0,60),scroll:el.scrollWidth,client:el.clientWidth}));
      const size=document.querySelector('.import-custom-size');
      const fields=[...size.querySelectorAll('.import-paper-size-field')].map(el=>{
        const rect=el.getBoundingClientRect();return {x:rect.x,y:rect.y,width:rect.width,scroll:el.scrollWidth,
          children:[...el.children].map(child=>({tag:child.tagName,width:child.getBoundingClientRect().width,scroll:child.scrollWidth}))};});
      const actions=[...document.querySelectorAll('.import-photo-add button')].map(el=>el.getBoundingClientRect());
      const heading=document.querySelector('.import-paper-size-heading'),lock=document.querySelector('.import-paper-size-lock');
      return {viewport:innerWidth,panel:Math.round(r.width),scroll:panel.scrollWidth,document:document.documentElement.scrollWidth,bad:bad.slice(0,12),scrollers:scrollers.slice(0,12),
        actions:actions.map(rect=>({left:rect.left,right:rect.right,width:rect.width})),rootRight:root.getBoundingClientRect().right,
        headingChildren:[...heading.children].map(el=>el.getBoundingClientRect().top),
        lock:{label:lock.getBoundingClientRect().left,check:lock.querySelector('input').getBoundingClientRect().left},
        size:{width:size.clientWidth,scroll:size.scrollWidth,fields}};})()`);
    assert.ok(metrics.scroll<=metrics.panel+2,JSON.stringify(metrics));
    assert.ok(metrics.size.scroll<=metrics.size.width+2,JSON.stringify(metrics));
    assert.ok(metrics.size.fields[1].y>metrics.size.fields[0].y,JSON.stringify(metrics));
    assert.ok(metrics.size.fields.every(field=>field.scroll<=field.width+2),JSON.stringify(metrics));
    assert.equal(await b.evaluate('document.querySelectorAll(".import-photo-add button").length'),2);
    assert.ok(metrics.actions.every(rect=>rect.right<=metrics.rootRight+2&&rect.width>60),JSON.stringify(metrics));
    assert.ok(Math.abs(metrics.headingChildren[0]-metrics.headingChildren[1])<10,JSON.stringify(metrics));
    assert.ok(metrics.lock.check>metrics.lock.label+20,JSON.stringify(metrics));
    assert.deepEqual(metrics.bad,[],JSON.stringify(metrics));
    assert.equal(await b.evaluate('getComputedStyle(document.querySelector(".inspector-scroll")).overflowX'),'hidden');
    assert.equal(await b.evaluate('document.querySelector(".inspector-scroll").scrollLeft'),0);
  }
  assert.deepEqual(b.errors,[]);
}finally{await b.close();}
