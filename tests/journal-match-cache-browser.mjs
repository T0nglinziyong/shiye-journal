// Run with Vite on SHIYE_TEST_URL. Two corrected photos should each submit
// once; switching between them must reuse both completed match results.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {browserHarness} from './browser-harness.mjs';

const fixture=await build({entryPoints:['tests/fixtures/ui-cloudbase-harness.mjs'],
  bundle:true,platform:'browser',format:'iife',globalName:'ShiyeUiFixture',write:false});
const asset={id:'cached-paper',blobId:'cached-paper',title:'纸片',kind:'paper',
  staticPath:'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="50" height="50"%3E%3Crect width="50" height="50" fill="%23eacb92"/%3E%3C/svg%3E',
  reviewStatus:'ready',physicalWidthMM:50,physicalHeightMM:50,tags:[],supply:{quantity:1}};
const injection=fixture.outputFiles[0].text+`
const nativeBlobFetch=window.fetch.bind(window);
ShiyeUiFixture.installUiCloudBase(window,{assets:${JSON.stringify([asset])}});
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
      const resultPath=args.p_input_path.replace(/input\\.png$/,'result.json');
      cloud.state.objects.set(resultPath,new Blob([JSON.stringify({version:1,width,height,
        matches:[],regions:[],textBoxes:[]})],{type:'application/json'}));
      cloud.state.jobs.set(args.p_id,{id:args.p_id,status:'completed',
        result_path:resultPath,error_code:null});
      return {data:{id:args.p_id,status:'completed'},error:null};
    }
    return original(name,args);
  };
}`;
const browser=await browserHarness('shiye-journal-match-cache',
  process.env.SHIYE_TEST_URL||'http://127.0.0.1:5175',
  async({command})=>command('Page.addScriptToEvaluateOnNewDocument',{source:injection}));
const {evaluate,wait,click,sleep,errors}=browser;
try{
  await wait('.series-grid');
  await click('.swift-tabs button:nth-child(2)','.asset-grid');
  await click('[data-act="match-materials"]','.import-nav');
  await evaluate(`(async()=>{
    const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=850;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#352c29';ctx.fillRect(0,0,1200,850);
    ctx.fillStyle='#fbf8f0';ctx.fillRect(70,70,1060,710);
    ctx.fillStyle='#d9b56e';ctx.fillRect(350,260,270,230);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    const files=new DataTransfer();
    files.items.add(new File([blob],'first.png',{type:'image/png'}));
    files.items.add(new File([blob],'second.png',{type:'image/png'}));
    const input=document.querySelector('#file-input');input.files=files.files;
    input.dispatchEvent(new Event('change'));
  })()`);
  await wait('.import-match-inspect',60000);
  const count=()=>evaluate(`window.__SHIYE_UI_CLOUD__.state.jobRequests
    .filter(item=>item.p_kind==='journal-material-match').length`);
  for(let tries=0;tries<400&&await count()<2;tries++)await sleep(100);
  assert.equal(await count(),2,'both photos should match in parallel with inspection');
  await click('.queue-item[data-id="1"]');
  await wait('.queue-item[data-id="1"].active');
  await click('.queue-item[data-id="0"]');
  await wait('.queue-item[data-id="0"].active');
  await sleep(600);
  assert.equal(await count(),2,'revisiting a corrected photo must not submit a new database job');
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
