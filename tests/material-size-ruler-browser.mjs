import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const output='/tmp/shiye-size-ruler';await mkdir(output,{recursive:true});
const square='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><circle cx="120" cy="120" r="114" fill="#ba9b55"/></svg>');
const at=new Date().toISOString();
const asset={id:'size-ruler-asset',title:'尺寸验收素材',staticPath:square,
  kind:'paper',role:'background',reviewStatus:'ready',usageStatus:'unused',tags:[],
  physicalWidthMM:null,physicalHeightMM:null,createdAt:at,updatedAt:at};
const b=await browserHarness('shiye-size-ruler',process.env.SHIYE_TEST_URL||'http://127.0.0.1:5175',
  async({command})=>command('Page.addScriptToEvaluateOnNewDocument',
    {source:`(${installUiCloudBase.toString()})(window,{assets:${JSON.stringify([asset])}});`}));
try{
  await b.wait('.series-grid');
  await b.click('.swift-tabs button:nth-child(2)','.asset-grid');
  await b.click('[data-act="detail"][data-id="size-ruler-asset"]','.detail-columns');
  await b.evaluate(`(()=>{document.body.insertAdjacentHTML('beforeend','<div id="scroll-spacer" style="height:1200px"></div>');window.scrollTo(0,240);})()`);
  const savedScroll=await b.evaluate('window.scrollY');
  assert.ok(savedScroll>0);
  await b.click('[data-act="detail-edit"]','#asset-title');
  assert.equal(await b.evaluate('getComputedStyle(document.body).position'),'fixed');
  const previewBefore=await b.evaluate('(()=>{const r=document.querySelector(".asset-size-preview").getBoundingClientRect();return {top:r.top,width:r.width,height:r.height};})()');
  await b.evaluate('document.querySelector(".material-editor-controls").scrollTop=160');
  assert.ok(await b.evaluate('document.querySelector(".material-editor-controls").scrollTop')>0);
  await b.click('.asset-editor-tabs button:nth-child(2)');
  await b.wait('.material-size-ruler');
  assert.equal(await b.evaluate('document.querySelector(".material-editor-controls").scrollTop'),0);
  assert.deepEqual(await b.evaluate(`[...document.querySelectorAll('.material-size-number>span')].map(node=>node.textContent)`),['mm','mm','°']);
  await b.wait('.asset-size-preview-art[style*="width:"]');
  const previewAfter=await b.evaluate('(()=>{const r=document.querySelector(".asset-size-preview").getBoundingClientRect();return {top:r.top,width:r.width,height:r.height};})()');
  assert.deepEqual(previewAfter,previewBefore,'The cover does not jump when switching to dimensions');
  const imageFit=await b.evaluate(`(()=>{const panel=document.querySelector('.asset-size-preview'),
    art=document.querySelector('.asset-size-preview-art'),image=art.querySelector('img'),
    p=panel.getBoundingClientRect(),a=art.getBoundingClientRect();return {
      loaded:image.complete&&image.naturalWidth===240,
      centered:Math.abs(a.left+a.width/2-p.left-p.width/2)<2&&Math.abs(a.top+a.height/2-p.top-p.height/2)<2,
      visibleSmallerThanSource:a.width<image.getBoundingClientRect().width,
      imageWidth:image.getBoundingClientRect().width,artWidth:a.width};})()`);
  assert.ok(imageFit.loaded&&imageFit.centered&&imageFit.visibleSmallerThanSource,JSON.stringify(imageFit));
  await b.evaluate(`(()=>{const slider=document.querySelector('.material-size-ruler input[type=range]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(slider,'120');
    slider.dispatchEvent(new Event('input',{bubbles:true}));
    slider.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  const fields=await b.evaluate(`({width:document.querySelector('#asset-width').value,
    height:document.querySelector('#asset-height').value,
    overflow:document.documentElement.scrollWidth-innerWidth})`);
  assert.equal(fields.width,'120');assert.equal(fields.height,'120');assert.ok(fields.overflow<=1);
  assert.ok(await b.evaluate('document.querySelector(".asset-size-ruler-x").textContent.includes("120 mm")'));
  assert.ok(await b.evaluate('document.querySelector(".asset-size-ruler-y").textContent.includes("120 mm")'));
  const ruler=await b.evaluate(`(()=>{const art=document.querySelector('.asset-size-preview-art').getBoundingClientRect(),
    x=document.querySelector('.asset-size-ruler-x'),y=document.querySelector('.asset-size-ruler-y'),
    xr=x.getBoundingClientRect(),yr=y.getBoundingClientRect();return {
      xAligned:Math.abs(xr.left-art.left)<2&&Math.abs(xr.right-art.right)<2,
      yAligned:Math.abs(yr.top-art.top)<2&&Math.abs(yr.bottom-art.bottom)<2,
      tick:Number.parseFloat(x.style.getPropertyValue('--size-x-tick')),
      millimetersPerTick:Number.parseFloat(x.style.getPropertyValue('--size-x-tick'))*120/art.width};})()`);
  assert.ok(ruler.xAligned&&ruler.yAligned&&ruler.tick>=12&&
    Math.abs(ruler.millimetersPerTick-10)<.1,
    JSON.stringify(ruler));
  await b.evaluate(`(()=>{const input=document.querySelector('#asset-rotation');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'45');
    input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  assert.ok((await b.evaluate('document.querySelector(".asset-size-preview-art").style.transform')).includes('rotate(45deg)'));
  await b.click('.asset-editor-tabs button:nth-child(3)');
  await b.evaluate('document.querySelector(".material-editor-controls").scrollTop=100');
  await b.click('.asset-editor-tabs button:nth-child(2)');
  assert.equal(await b.evaluate('document.querySelector(".material-editor-controls").scrollTop'),0);
  for(const [width,height] of [[1440,900],[390,844]]){
    await b.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<700});
    const shot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    await writeFile(`${output}/${width}x${height}.png`,Buffer.from(shot.data,'base64'));
  }
  await b.click('#asset-dialog-close');
  await b.wait('body:not([style*="position: fixed"])');
  assert.ok(Math.abs((await b.evaluate('window.scrollY'))-savedScroll)<2);
  await b.click('.cloud-account button[aria-controls="cloud-account-menu"]');
  await b.click('#cloud-account-menu button:first-of-type','[aria-label="账号与登录方式"]');
  assert.equal(await b.evaluate('getComputedStyle(document.body).position'),'fixed');
  await b.click('[aria-label="账号与登录方式"] .cloud-dialog-actions button');
  await b.wait('body:not([style*="position: fixed"])');
  assert.ok(Math.abs((await b.evaluate('window.scrollY'))-savedScroll)<2);
  console.log('Material size ruler browser verification passed:',output);
}finally{await b.close();}
