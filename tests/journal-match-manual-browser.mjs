// Run with a Vite preview on SHIYE_TEST_URL. The browser exercises correction,
// box drawing, compute submission, mask display, and manual candidate review.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {browserHarness} from './browser-harness.mjs';

const fixture=await build({entryPoints:['tests/fixtures/ui-cloudbase-harness.mjs'],bundle:true,
  platform:'browser',format:'iife',globalName:'ShiyeUiFixture',write:false});
const asset={id:'manual-paper',blobId:'manual-paper',title:'黄色纸片',kind:'paper',
  staticPath:'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="50" height="50"%3E%3Crect width="50" height="50" fill="%23eacb92"/%3E%3C/svg%3E',
  reviewStatus:'ready',physicalWidthMM:50,physicalHeightMM:50,tags:[],supply:{quantity:1}};
const autoAsset={...asset,id:'auto-paper',blobId:'auto-paper',title:'原先识别的纸片'};
const injection=fixture.outputFiles[0].text+`
const nativeBlobFetch=window.fetch.bind(window);
ShiyeUiFixture.installUiCloudBase(window,{assets:${JSON.stringify([asset,autoAsset])}});
{
  const cloud=window.__SHIYE_UI_CLOUD__,original=cloud.client.rpc.bind(cloud.client);
  const fixtureFetch=window.fetch;
  window.fetch=(input,options)=>String(input).startsWith('blob:')?
    nativeBlobFetch(input,options):fixtureFetch(input,options);
  cloud.client.rpc=async(name,args)=>{
    if(name==='shiye_material_feature_missing_ids_v1')return {data:[],error:null};
    if(name==='shiye_enqueue_compute_job_v1'&&args.p_kind==='journal-material-match'){
      cloud.state.jobRequests.push(args);
      const source=cloud.state.objects.get(args.p_input_path);
      const bitmap=await createImageBitmap(source),width=bitmap.width,height=bitmap.height;
      bitmap.close();
      const boxes=args.p_parameters.manualBoxes||[];
      const matches=boxes.map((box,index)=>({assetId:'manual-paper',score:.01,
        manualSuggestion:true,manualIndex:index,matchSource:'segment',
        polygon:[[box[0],box[1]],[box[2],box[1]],[box[2],box[3]],[box[0],box[3]]],
        maskContours:[[[box[0],box[1]],[box[2],box[1]],[box[2],box[3]],[box[0],box[3]]]]}));
      if(!boxes.length)matches.push({assetId:'auto-paper',score:.95,
        polygon:[[width*.7,height*.15],[width*.9,height*.15],
          [width*.9,height*.4],[width*.7,height*.4]],
        inliers:20,inlierRatio:.7,sourceCoverage:.3,geometryScore:20});
      const resultPath=args.p_input_path.replace(/input\\.png$/,'result.json');
      cloud.state.objects.set(resultPath,new Blob([JSON.stringify({version:1,width,height,
        matches,regions:[],textBoxes:[]})],{type:'application/json'}));
      cloud.state.jobs.set(args.p_id,{id:args.p_id,status:'completed',
        result_path:resultPath,error_code:null});
      return {data:{id:args.p_id,status:'completed'},error:null};
    }
    return original(name,args);
  };
}`;
const browser=await browserHarness('shiye-journal-match-manual',
  process.env.SHIYE_TEST_URL||'http://127.0.0.1:5175',
  async({command})=>command('Page.addScriptToEvaluateOnNewDocument',{source:injection}));
const {command,evaluate,wait,click,sleep,errors}=browser;
try{
  await wait('.series-grid');
  await click('[data-view=flat]','.asset-grid');
  await click('[data-act="match-materials"]','.import-nav');
  await evaluate(`(async()=>{
    const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=850;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#342b25';ctx.fillRect(0,0,1200,850);
    ctx.fillStyle='#fbf9f2';ctx.fillRect(80,70,1040,710);
    ctx.fillStyle='#dbb66f';ctx.fillRect(370,280,280,220);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    const files=new DataTransfer();files.items.add(new File([blob],'paper.png',{type:'image/png'}));
    const input=document.querySelector('#file-input');input.files=files.files;
    input.dispatchEvent(new Event('change'));
  })()`);
  await wait('.import-match-inspect',60000);
  for(let attempt=0;attempt<300;attempt++){
    if(await evaluate('!!document.querySelector("[data-act=manual-import-box]:not([disabled])")'))break;
    await sleep(100);
  }
  await wait('.match-candidate-grid .match-candidate-choice',30000);
  assert.ok(await evaluate('document.querySelector(".match-candidate-grid").textContent.includes("原先识别的纸片")'));
  assert.equal(await evaluate('document.querySelector(".import-inspector>h2").textContent'),'检查识别结果');
  await click(".match-candidate-choice .import-review-candidate","dialog.match-asset-detail[open]");
  assert.ok(await evaluate('document.querySelector(".match-asset-detail .match-detail-meta").textContent.includes("素材库")'));
  for(const width of [390,768,1280]){
    await command('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:width<700});
    for(const view of ['last','first']){
      await click('.match-detail-switch button:'+view+'-child');
      await sleep(100);
      const layout=await evaluate(`(()=>{
        const dialog=document.querySelector('.match-asset-detail'),meta=dialog.querySelector('.match-detail-meta');
        const picture=dialog.querySelector('.match-detail-photos > '+('${view}'==='last'?'svg':'img'));
        const p=picture.getBoundingClientRect(),m=meta.getBoundingClientRect();
        if(meta.querySelector('.detail-tags')||parseFloat(getComputedStyle(meta.firstElementChild).fontSize)<16)return [];
        return [p.width>0&&p.height>0,${width}<700?p.bottom<=m.top:p.right<=m.left,
          dialog.scrollWidth<=dialog.clientWidth,['余量','累计入库','累计消耗'].every(label=>meta.textContent.includes(label)),meta.textContent.includes('素材类型')&&meta.lastElementChild.matches('.detail-inventory-stats')];
      })()`);
      assert.deepEqual(layout,[true,true,true,true,true]);
    }
  }
  await command('Emulation.clearDeviceMetricsOverride');
  await click(".match-asset-detail header button");
  await click('.match-candidate-grid .match-candidate-choice .import-candidate-tile');
  assert.ok(await evaluate('!document.querySelector(".match-candidate-grid .match-candidate-choice .import-candidate-tile").classList.contains("selected")'));
  await click('[data-act="manual-import-box"]','.multi-box-editor');
  assert.ok(await evaluate('!!document.querySelector(".journal-inspection-overlay .reliable")'),
    'existing recognized positions stay visible while drawing a new box');
  assert.ok(await evaluate('document.querySelector(".match-candidate-grid").textContent.includes("原先识别的纸片")'),
    'existing recognized material choices stay visible while editing');
  const overlay=await evaluate('document.querySelector(".multi-box-editor").getBoundingClientRect().toJSON()');
  const start={x:overlay.x+overlay.width*.31,y:overlay.y+overlay.height*.32};
  const end={x:overlay.x+overlay.width*.54,y:overlay.y+overlay.height*.59};
  await command('Input.dispatchMouseEvent',{type:'mousePressed',x:start.x,y:start.y,button:'left',clickCount:1});
  await command('Input.dispatchMouseEvent',{type:'mouseMoved',x:end.x,y:end.y,button:'left',buttons:1});
  await command('Input.dispatchMouseEvent',{type:'mouseReleased',x:end.x,y:end.y,button:'left',clickCount:1});
  await click('.import-photo-tools button.primary');
  for(let attempt=0;attempt<300;attempt++){
    if(await evaluate('!!document.querySelector(".journal-inspection-overlay polygon.uncertain")'))break;
    await sleep(100);
  }
  assert.equal(await evaluate('window.__SHIYE_UI_CLOUD__.state.jobRequests.length'),2);
  assert.deepEqual(await evaluate('window.__SHIYE_UI_CLOUD__.state.jobRequests[1].p_parameters.manualBoxes.length'),1);
  assert.equal(await evaluate('window.__SHIYE_UI_CLOUD__.state.jobRequests[1].p_parameters.manualOnly'),true);
  assert.ok(await evaluate(`!document.querySelector(".journal-inspection-overlay path") &&
    [...document.querySelectorAll(".journal-inspection-overlay polygon")].every(p=>getComputedStyle(p).fill==="none")`));
  assert.ok(await evaluate('!!document.querySelector(".journal-inspection-overlay polygon.uncertain")'));
  assert.ok(await evaluate('document.querySelector(".match-candidate-grid").textContent.includes("框 1 · 待人工确认")'));
  assert.ok(await evaluate('document.querySelector(".match-candidate-grid").textContent.includes("原先识别的纸片")'));
  assert.ok(await evaluate('!([...document.querySelectorAll(".match-candidate-grid .match-candidate-choice")].find(item=>item.textContent.includes("原先识别的纸片"))?.querySelector(".import-candidate-tile").classList.contains("selected"))'));
  assert.ok(await evaluate('!document.querySelector(".match-candidate-grid .selected")'));
  assert.ok(await evaluate('[...document.querySelectorAll(".import-primary-tools button")].some(button=>button.textContent==="区域编辑"&&button.disabled)'));
  for(const [width,height] of [[390,844],[1024,768],[1440,900]]){
    await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<700});
    await sleep(60);
    assert.ok(await evaluate('document.documentElement.scrollWidth-innerWidth<=1'));
  }
  assert.deepEqual(errors,[]);
  console.log('Manual matching browser flow and responsive mask preview passed');
}catch(error){
  console.error('browser state',await evaluate('({url:location.href,text:document.body.innerText.slice(0,800)})').catch(()=>null),
    errors,browser.consoleMessages);
  throw error;
}finally{await browser.close();}
