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
  await b.click('[data-act="detail-edit"]','#asset-title');
  const previewBefore=await b.evaluate('(()=>{const r=document.querySelector(".asset-size-preview").getBoundingClientRect();return {top:r.top,width:r.width,height:r.height};})()');
  await b.click('.asset-editor-tabs button:nth-child(2)');
  await b.wait('.material-size-ruler');
  const previewAfter=await b.evaluate('(()=>{const r=document.querySelector(".asset-size-preview").getBoundingClientRect();return {top:r.top,width:r.width,height:r.height};})()');
  assert.deepEqual(previewAfter,previewBefore,'The cover does not jump when switching to dimensions');
  const imageFit=await b.evaluate(`(()=>{const art=document.querySelector('.asset-size-preview-art'),
    image=art.querySelector('img'),box=art.getBoundingClientRect(),picture=image.getBoundingClientRect(),
    style=getComputedStyle(image);return {loaded:image.complete&&image.naturalWidth===240,
      sameTop:Math.abs(box.top-picture.top)<1,sameBottom:Math.abs(box.bottom-picture.bottom)<1,
      fit:style.objectFit,position:style.objectPosition};})()`);
  assert.ok(imageFit.loaded&&imageFit.sameTop&&imageFit.sameBottom&&imageFit.fit==='contain'&&
    imageFit.position==='50% 50%',JSON.stringify(imageFit));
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
  await b.evaluate(`(()=>{const input=document.querySelector('#asset-rotation');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'45');
    input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  assert.equal(await b.evaluate('document.querySelector(".asset-size-preview-art").style.transform'),'rotate(45deg)');
  for(const [width,height] of [[1440,900],[390,844]]){
    await b.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<700});
    const shot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    await writeFile(`${output}/${width}x${height}.png`,Buffer.from(shot.data,'base64'));
  }
  console.log('Material size ruler browser verification passed:',output);
}finally{await b.close();}
