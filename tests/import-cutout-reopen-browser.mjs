import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const b=await browserHarness('shiye-import-cutout-reopen',process.env.SHIYE_TEST_URL||'http://127.0.0.1:5199',
  async({command})=>command('Page.addScriptToEvaluateOnNewDocument',
    {source:`(${installUiCloudBase.toString()})(window);`}));
try{
  await b.wait('.series-grid');
  await b.click('.swift-tabs button:nth-child(2)','.asset-grid');
  await b.evaluate('window.scrollTo(0,500)');
  await b.click('[data-act="import"]','.import-nav');
  await b.sleep(800);
  assert.equal(await b.evaluate('window.scrollY'),0);
  await b.evaluate(`(async()=>{
    const canvas=document.createElement('canvas');canvas.width=900;canvas.height=1200;
    const context=canvas.getContext('2d');context.fillStyle='#343b41';context.fillRect(0,0,900,1200);
    context.fillStyle='#dedddf';context.fillRect(80,70,740,1050);
    for(const [x,y,color] of [[170,220,'#567bbc'],[450,530,'#84a782'],[170,810,'#a95542']]){
      context.fillStyle=color;context.fillRect(x,y,180,190);
    }
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    const transfer=new DataTransfer();transfer.items.add(new File([blob],'cutout.png',{type:'image/png'}));
    const input=document.querySelector('#file-input');input.files=transfer.files;input.dispatchEvent(new Event('change'));
  })()`);
  await b.wait('[data-import-check="0"]',90000);
  await b.click('[data-import-check="0"]','#cutout-canvas');
  await b.wait('#cutout-apply:not([disabled])',30000);
  const sample={fx:.5,fy:.5};
  await b.click('[data-repair="erase"]');
  const point=await b.evaluate(`(({fx,fy})=>{const r=document.querySelector('#cutout-canvas').getBoundingClientRect();
    return {x:r.left+r.width*fx,y:r.top+r.height*fy};})(${JSON.stringify(sample)})`);
  await b.command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...point});
  await b.command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,...point});
  const before=await b.evaluate(`(({fx,fy})=>{const c=document.querySelector('#cutout-canvas');
    return {width:c.width,height:c.height,alpha:c.getContext('2d').getImageData(c.width*fx|0,c.height*fy|0,1,1).data[3]};})(${JSON.stringify(sample)})`);
  assert.equal(before.alpha,0,JSON.stringify(before));
  await b.click('#cutout-apply');
  await b.wait('#modal:not([open])');
  await b.click('[data-import-check="0"]','#cutout-canvas');
  await b.wait('#cutout-apply:not([disabled])',30000);
  const after=await b.evaluate(`(({fx,fy})=>{const c=document.querySelector('#cutout-canvas');
    return {width:c.width,height:c.height,alpha:c.getContext('2d').getImageData(c.width*fx|0,c.height*fy|0,1,1).data[3]};})(${JSON.stringify(sample)})`);
  assert.equal(after.alpha,0,JSON.stringify({before,after}));
  assert.equal(after.width,before.width);
  assert.equal(after.height,before.height);
  assert.deepEqual(b.errors,[]);
}finally{await b.close();}
