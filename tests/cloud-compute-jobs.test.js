import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createCanvas,loadImage} from 'canvas';
import {zlibSync} from 'fflate';
import {decodeSamMaskAlpha} from '../src/sam-mask-bits.js';

const userID='2111845279800434690';
const sourceID='11111111-1111-4111-8111-111111111111';
const jobID='22222222-2222-4222-8222-222222222222';

async function moduleUnderTest(inline=false){
  const result=await build({entryPoints:['src/cloud-compute-jobs.js'],bundle:true,write:false,
    define:{'import.meta.env':JSON.stringify({VITE_SHIYE_INLINE_RESULTS:String(inline)})},
    platform:'browser',format:'esm',plugins:[{name:'cloud-compute-mocks',setup(builder){
      builder.onResolve({filter:/\/(cloud-session|cloud-api-origin)\.js$/},args=>({path:args.path,namespace:'compute-mock'}));
      builder.onLoad({filter:/.*/,namespace:'compute-mock'},args=>({contents:args.path.includes('cloud-session')
        ?`export const cloudClient=()=>globalThis.__computeMock.client;
          export const cloudStorage=()=>globalThis.__computeMock.storage;
          export const requireCloudUser=async()=>({id:${JSON.stringify(userID)}});`
        :`export const cloudApiRequest=async(path)=>globalThis.__computeMock.jobHint?.(path)||{ok:true};`,loader:'js'}));
    }}]});
  return import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64')+'#'+crypto.randomUUID());
}

test('manual match box reuses the owner-scoped corrected page in CloudBase',async()=>{
  const calls=[];
  globalThis.__computeMock={storage:{from:()=>({
    copy:async(...args)=>{calls.push(['copy',...args]);return {data:{path:args[1]}};},
    upload:async()=>{throw Error('manual prompt must not upload from the phone');}
  })},client:{rpc:async(name,args)=>{calls.push(['rpc',name,args]);return {data:{id:args.p_id,status:'queued'}};}}};
  try{
    const {submitSegmentationJob}=await moduleUnderTest();
    const id=await submitSegmentationJob(null,{model:'sam2-small',kind:'material-segmentation',
      sourceJobId:sourceID,box:[10,20,100,120]});
    assert.match(id,/^[a-f0-9-]{36}$/);
    assert.equal(calls[0][0],'copy');
    assert.equal(calls[0][1],`${userID}/compute/${sourceID}/input.png`);
    assert.equal(calls[0][2],`${userID}/compute/${id}/input.png`);
    assert.equal(calls[1][1],'shiye_enqueue_compute_job_v1');
    assert.equal(calls[1][2].p_input_path,calls[0][2]);
    assert.equal(calls[1][2].p_parameters.copiedFrom,sourceID);
  }finally{delete globalThis.__computeMock;}
});

test('manual match box reuploads the local corrected page after scratch input expires',async()=>{
  const calls=[];
  globalThis.__computeMock={storage:{from:()=>({
    copy:async()=>({error:{message:'not found',status:404},status:404}),
    upload:async(...args)=>{calls.push(['upload',...args]);return {data:{path:args[0]}};}
  })},client:{rpc:async(name,args)=>{calls.push(['rpc',name,args]);return {data:{id:args.p_id,status:'queued'}};}}};
  try{
    const {submitSegmentationJob}=await moduleUnderTest();
    await submitSegmentationJob(null,{model:'sam2-small',kind:'material-segmentation',
      sourceJobId:sourceID,box:[10,20,100,120],
      recreateInput:async()=>new Blob(['rectified'],{type:'image/png'})});
    assert.equal(calls[0][0],'upload');
    assert.equal(calls[0][1].endsWith('/input.png'),true);
    assert.equal(calls[1][1],'shiye_enqueue_compute_job_v1');
  }finally{delete globalThis.__computeMock;}
});

test('hybrid method uses the existing guarded small-model job with an explicit algorithm',async()=>{
  const calls=[];
  globalThis.__computeMock={storage:{from:()=>({
    upload:async(...args)=>{calls.push(['upload',...args]);return {data:{path:args[0]}};}
  })},client:{rpc:async(name,args)=>{calls.push(['rpc',name,args]);return {data:{id:args.p_id,status:'queued'}};}}};
  try{
    const {submitSegmentationJob}=await moduleUnderTest();
    await submitSegmentationJob(new Blob(['page'],{type:'image/png'}),{model:'fastsam-sam2-small'});
    assert.equal(calls[1][2].p_model,'sam2-small');
    assert.equal(calls[1][2].p_parameters.algorithm,'fastsam-sam2');
  }finally{delete globalThis.__computeMock;}
});

test('hand-drawn matching boxes reach the compute job without changing automatic match mode',async()=>{
  const calls=[];
  globalThis.__computeMock={storage:{from:()=>({
    upload:async(...args)=>{calls.push(['upload',...args]);return {data:{path:args[0]}};}
  })},client:{rpc:async(name,args)=>{calls.push(['rpc',name,args]);return {data:{id:args.p_id,status:'queued'}};}}};
  try{
    const {submitJournalMaterialMatch}=await moduleUnderTest();
    await submitJournalMaterialMatch(new Blob(['page'],{type:'image/png'}),
      {manualBoxes:[[10,20,100,120],[120,30,240,180]]});
    assert.deepEqual(calls[1][2].p_parameters,{manualBoxes:[[10,20,100,120],[120,30,240,180]]});
  }finally{delete globalThis.__computeMock;}
});

test('a previously matched page can submit only its manual regions',async()=>{
  const calls=[];
  globalThis.__computeMock={storage:{from:()=>({
    upload:async(...args)=>{calls.push(['upload',...args]);return {data:{path:args[0]}};}
  })},client:{rpc:async(name,args)=>{calls.push(['rpc',name,args]);return {data:{id:args.p_id,status:'queued'}};}}};
  try{
    const {submitJournalMaterialMatch}=await moduleUnderTest();
    await submitJournalMaterialMatch(new Blob(['page'],{type:'image/png'}),
      {manualBoxes:[[10,20,100,120]],manualOnly:true});
    assert.deepEqual(calls[1][2].p_parameters,
      {manualBoxes:[[10,20,100,120]],manualOnly:true});
    await assert.rejects(submitJournalMaterialMatch(new Blob(['page'],{type:'image/png'}),
      {manualOnly:true}),/手动匹配模式无效/);
  }finally{delete globalThis.__computeMock;}
});

test('material match can reuse the already corrected source without reuploading or reusing its segmentation',async()=>{
  const calls=[];
  globalThis.__computeMock={storage:{from:()=>({
    copy:async(...args)=>{calls.push(['copy',...args]);return {data:{path:args[1]}};},
    upload:async()=>{throw Error('corrected source should be copied');}
  })},client:{rpc:async(name,args)=>{calls.push(['rpc',name,args]);return {data:{id:args.p_id,status:'queued'}};}}};
  try{
    const {submitJournalMaterialMatch}=await moduleUnderTest();
    await submitJournalMaterialMatch(null,{sourceJobId:sourceID});
    assert.equal(calls[0][0],'copy');
    assert.equal(calls[0][1],`${userID}/compute/${sourceID}/input.png`);
    assert.deepEqual(calls[1][2].p_parameters,{copiedFrom:sourceID});
  }finally{delete globalThis.__computeMock;}
});

test('durable compute enqueue does not wait for the best-effort wake hint',async()=>{
  let releaseHint,hintStarted=false;
  const hint=new Promise(resolve=>{releaseHint=resolve;});
  globalThis.__computeMock={storage:{from:()=>({upload:async()=>({data:{}})})},
    client:{rpc:async()=>({data:{status:'queued'}})},
    jobHint:()=>{hintStarted=true;return hint;}};
  try{
    const {submitSegmentationJob}=await moduleUnderTest();
    const job=await submitSegmentationJob(new Blob(['page'],{type:'image/png'}),
      {model:'fastsam-sam2-small'});
    assert.match(job,/^[a-f0-9-]{36}$/);
    assert.equal(hintStarted,true);
  }finally{releaseHint({ok:true});delete globalThis.__computeMock;}
});

test('completed SAM masks download in bounded parallel order',async()=>{
  const canvas=createCanvas(2,2),ctx=canvas.getContext('2d');
  ctx.fillStyle='rgba(255,0,0,1)';ctx.fillRect(0,0,2,2);
  const png=canvas.toBuffer('image/png');
  const objects=Array.from({length:8},(_,i)=>({file:`material-${String(i+1).padStart(3,'0')}.png`,
    bbox_xyxy:[0,0,2,2],area:4}));
  const manifest=new Blob([JSON.stringify({version:1,width:2,height:2,model:'sam2-small',objects})]);
  let active=0,peak=0;
  const old={window:globalThis.window,document:globalThis.document,
    createImageBitmap:globalThis.createImageBitmap};
  globalThis.window={addEventListener(){},removeEventListener(){}};
  globalThis.document={addEventListener(){},removeEventListener(){},createElement:()=>createCanvas(1,1)};
  globalThis.createImageBitmap=async blob=>loadImage(Buffer.from(await blob.arrayBuffer()));
  globalThis.__computeMock={storage:{from:()=>({download:async path=>{
    if(path.endsWith('/result.json'))return {data:manifest};
    active++;peak=Math.max(peak,active);
    await new Promise(resolve=>setTimeout(resolve,25));
    active--;return {data:new Blob([png])};
  }})},client:{from:()=>({select:()=>({eq:()=>({single:async()=>({data:{id:jobID,status:'completed',
    result_path:`${userID}/compute/${jobID}/result.json`}})})})})}};
  try{
    const {waitForSegmentationJob}=await moduleUnderTest();
    const regions=await waitForSegmentationJob(jobID);
    assert.equal(peak,4);
    assert.equal(regions.length,8);
    assert.ok(regions.every(region=>region.mask.alpha.length===4&&region.mask.alpha[0]===255));
  }finally{
    delete globalThis.__computeMock;
    for(const [key,value] of Object.entries(old)){
      if(value===undefined)delete globalThis[key];else globalThis[key]=value;
    }
  }
});

test('packed SAM result restores transparent holes without per-object downloads',async()=>{
  const extraSplitSources=Array.from({length:21},()=>({bbox_xyxy:[0,0,1,1],area:1,
    maskBits:Buffer.from([0x01]).toString('base64')}));
  const manifest=new Blob([JSON.stringify({version:2,width:4,height:2,model:'fastsam-sam2-small',detector:'shiye-whole-b-test',
    densePaperPanels:Array.from({length:192},()=>extraSplitSources[0]),
    objects:[{bbox_xyxy:[0,0,4,2],area:7,deferSplitSources:true,autoFine:false,contourBox:[.5,.5,1,1,2,.93],contourArea:8,
      contourDelta:Buffer.from(zlibSync(Uint8Array.from([0,0,0,0,255,0,0,0]))).toString('base64'),maskBits:Buffer.from([0xef]).toString('base64'),
      subregions:[{bbox_xyxy:[0,0,2,2],area:4,maskBits:Buffer.from([0x0f]).toString('base64'),
        subregions:[{bbox_xyxy:[0,0,1,1],area:1,maskBits:Buffer.from([0x01]).toString('base64')}]},
        ...extraSplitSources],
      orientation:{source:'ocr',degrees:-90,confidence:.94}}],
    backgrounds:[{bbox_xyxy:[0,0,4,2],area:8,carrierModel:'sam2-auto',maskBits:Buffer.from([0xff]).toString('base64')}]})]);
  let downloads=0;
  const old={window:globalThis.window,document:globalThis.document};
  globalThis.window={addEventListener(){},removeEventListener(){}};
  globalThis.document={addEventListener(){},removeEventListener(){}};
  globalThis.__computeMock={storage:{from:()=>({download:async path=>{
    downloads++;assert.ok(path.endsWith('/result.json'));return {data:manifest};
  }})},client:{from:()=>({select:()=>({eq:()=>({single:async()=>({data:{id:jobID,status:'completed',
    result_path:`${userID}/compute/${jobID}/result.json`}})})})})}};
  try{
    const {waitForSegmentationJob}=await moduleUnderTest();
    const regions=await waitForSegmentationJob(jobID);
    assert.equal(downloads,1);
    assert.deepEqual([...regions[0].mask.alpha],[255,255,255,255,0,255,255,255]);
    assert.equal(regions[0].serverContour,true);
    assert.equal(regions[0].smartContour.mask.alpha[4],255);
    assert.equal(regions[0].smartContour.orientedBox.rotation,2);
    assert.deepEqual(regions[0].orientationProposal,{source:'ocr',degrees:-90,confidence:.94});
    assert.equal(regions[0].splitSources[0].splitSources[0].pixels,1);
    assert.equal(regions[0].splitSources.length,22);
    assert.equal(regions[0].deferSplitSources,true);
    assert.equal(regions[0].autoFine,false);
    assert.equal(regions.paperPanels.length,192);
    assert.equal(regions.paperPanels[191].pixels,1);
    assert.equal(regions[0].splitSources[0].autoFine,undefined);
    assert.deepEqual([...regions.backgrounds[0].mask.alpha],Array(8).fill(255));
    assert.equal(regions.backgrounds[0].carrierModel,'sam2-auto');
  }finally{
    delete globalThis.__computeMock;
    for(const [key,value] of Object.entries(old)){
      if(value===undefined)delete globalThis[key];else globalThis[key]=value;
    }
  }
});

test('packed SAM soft alpha retains subpixel edges and enclosed holes',()=>{
 const input=Uint8Array.from([0,65,194,255,255,0,255,255]);
 const encoded=Buffer.from(zlibSync(input)).toString('base64');
 assert.deepEqual([...decodeSamMaskAlpha(encoded,4,2)],[...input]);
 assert.throws(()=>decodeSamMaskAlpha(encoded,5,2),/长度/);
});

test('burst upload and match share one prepare, MQTT preempts waiting without an initial database read',async()=>{
  const events=[],before={window:globalThis.window,document:globalThis.document};
  globalThis.window=new EventTarget();globalThis.document=new EventTarget();
  let reads=0,release;
  const pending=new Promise(resolve=>{release=resolve;});
  globalThis.__computeMock={jobHint:path=>{events.push(path);return pending;},
    storage:{from:()=>({upload:async()=>{events.push('upload');return {data:{}};},
      download:async()=>({data:new Blob([JSON.stringify({version:1,width:20,height:20,matches:[]})])})})},
    client:{rpc:async()=>({data:{status:'queued'}}),from:()=>({select:()=>({eq:(_,id)=>({single:async()=>{
      reads++;return {data:{id,status:'completed',result_path:`${userID}/compute/${id}/result.json`}};}})})})}};
  try{
    const api=await moduleUnderTest();
    const page=new Blob(['photo'],{type:'image/png'});
    await api.submitSegmentationJob(page,{model:'sam2-small'});
    const id=await api.submitJournalMaterialMatch(page);
    assert.deepEqual(events,['/api/job-prepare','upload','/api/job-submit','upload','/api/job-submit']);
    const result=api.waitForJournalMaterialMatch(id);
    assert.equal(reads,0);
    window.dispatchEvent(new CustomEvent('shiye-compute-job-notice',{detail:{jobId:id}}));
    assert.deepEqual((await result).matches,[]);
    assert.equal(reads,1);
  }finally{release({ok:true});delete globalThis.__computeMock;Object.assign(globalThis,before);}
});

test('verified upload and repeated prepare share one wake, completed hint overlaps a single status read',async()=>{
  const before={window:globalThis.window,document:globalThis.document};
  globalThis.window=new EventTarget();globalThis.document=new EventTarget();
  const events=[],downloads=[];
  let reads=0,release;
  const pending=new Promise(resolve=>{release=resolve;});
  const webp=new Blob(['lossless'],{type:'image/webp'});
  globalThis.__computeMock={jobHint:path=>{events.push(path);return {ok:true};},
    storage:{from:()=>({upload:async(path,blob,options)=>{
      assert.equal(blob,webp);assert.equal(options.contentType,'image/webp');return {data:{path}};
    },download:async path=>{
      downloads.push(path);
      return {data:new Blob([JSON.stringify({version:2,width:2,height:2,objects:[
        {bbox_xyxy:[0,0,2,2],area:4,maskBits:'Dw=='}]})])};
    }})},client:{rpc:async()=>({data:{status:'queued'}}),from:()=>({select:()=>({eq:(_,id)=>({single:async()=>{
      reads++;await pending;return {data:{id,status:'completed',result_path:userID+'/compute/'+id+'/result.json'}};
    }})})})}};
  try{
    const api=await moduleUnderTest();
    api.prepareCompute();api.prepareCompute();assert.equal(reads,0);
    const id=await api.submitSegmentationJob(new Blob(['png'],{type:'image/png'}),
      {model:'fastsam-sam2-small',encodePage:async()=>webp});
    assert.deepEqual(events,['/api/job-prepare','/api/job-submit']);
    let done=false;
    const task=api.waitForSegmentationJob(id).then(result=>{done=true;return result;});
    const notify=jobId=>window.dispatchEvent(new CustomEvent('shiye-compute-job-notice',
      {detail:{jobId,completed:true,path:'untrusted'}}));
    notify(jobID);notify(id);notify(id);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(done,false);assert.equal(reads,1);
    assert.deepEqual(downloads,[userID+'/compute/'+id+'/result.json']);
    release();assert.equal((await task).length,1);
    assert.equal(downloads.length,1);
  }finally{release();delete globalThis.__computeMock;Object.assign(globalThis,before);}
});

test('completion hint never overrides the authenticated path and a failed prefetch can retry',async()=>{
  const before={window:globalThis.window,document:globalThis.document};
  globalThis.window=new EventTarget();globalThis.document=new EventTarget();
  let owner='foreign',downloads=0;
  globalThis.__computeMock={storage:{from:()=>({upload:async()=>({data:{}}),download:async path=>{
    assert.ok(path.startsWith(userID+'/compute/'));
    if(++downloads<=2)return {error:{status:404}};
    return {data:new Blob([JSON.stringify({version:1,width:20,height:20,matches:[]})])};
  }})},client:{rpc:async()=>({data:{status:'queued'}}),from:()=>({select:()=>({eq:(_,id)=>({single:async()=>
    ({data:{id,status:'completed',result_path:owner+'/compute/'+id+'/result.json'}})})})})}};
  try{
    const api=await moduleUnderTest();
    async function run(){
      const jobId=await api.submitJournalMaterialMatch(new Blob(['photo'],{type:'image/png'}));
      const result=api.waitForJournalMaterialMatch(jobId);
      window.dispatchEvent(new CustomEvent('shiye-compute-job-notice',{detail:{jobId,completed:true}}));
      return result;
    }
    await assert.rejects(run(),/路径与当前账号不匹配/);
    assert.equal(downloads,1);
    owner=userID;
    assert.deepEqual((await run()).matches,[]);assert.equal(downloads,3);
  }finally{delete globalThis.__computeMock;Object.assign(globalThis,before);}
});

test('legacy and manual segmentation uploads retain the PNG input',async()=>{
  const page=new Blob(['page'],{type:'image/png'});
  let uploads=0;
  globalThis.__computeMock={storage:{from:()=>({upload:async(path,blob,{contentType})=>{
    uploads++;assert.equal(blob,page);assert.equal(contentType,'image/png');return {data:{path}};
  }})},client:{rpc:async()=>({data:{status:'queued'}})}};
  try{
    const api=await moduleUnderTest();
    const encodePage=()=>assert.fail('encoder should be skipped');
    await api.submitSegmentationJob(page,{model:'sam2-small',encodePage});
    await api.submitSegmentationJob(page,{model:'fastsam-sam2-small',kind:'material-segmentation',
      box:[0,0,10,10],encodePage});
    assert.equal(uploads,2);
  }finally{delete globalThis.__computeMock;}
});

test('inline results are authorized by the job row and active session, never by MQTT',async()=>{
  const before={window:globalThis.window,document:globalThis.document};
  globalThis.window=new EventTarget();globalThis.document=new EventTarget();
  const page={version:2,width:2,height:2,objects:[{bbox_xyxy:[0,0,2,2],area:4,maskBits:'Dw=='}]};
  let current=userID,reads=0,downloads=0,parameters,missing=false;
  const row={user_id:userID,status:'completed',result_inline:JSON.stringify(page),result_path:null};
  globalThis.__computeMock={
    storage:{from:()=>({upload:async path=>({data:{path}}),download:async()=>{
      downloads++;return {data:new Blob([JSON.stringify(page)])};
    }})},
    client:{
      auth:{getSession:async()=>({data:{session:{user:{id:current}}}})},
      rpc:async(name,args)=>{parameters=args.p_parameters;return {data:{status:'queued'}};},
      from:()=>({select:columns=>({eq:(_,id)=>({single:async()=>{
        reads++;
        if(missing&&columns.includes('result_inline'))return {error:{code:'42703'}};
        return {data:{id,...row}};
      }})})})
    }};
  try{
    const api=await moduleUnderTest(true);
    const id=await api.submitSegmentationJob(new Blob(['png'],{type:'image/png'}),{model:'fastsam-sam2-small'});
    assert.equal(parameters.inlineResult,true);
    const task=api.waitForSegmentationJob(id);
    const notify=jobId=>window.dispatchEvent(new CustomEvent('shiye-compute-job-notice',
      {detail:{jobId,completed:true,result_inline:'bad',path:'untrusted'}}));
    notify(sourceID);notify(id);notify(id);
    assert.deepEqual([...(await task)[0].mask.alpha],[255,255,255,255]);
    assert.equal(reads,1);
    const match={version:1,width:2,height:2,matches:[]};
    row.result_inline=JSON.stringify(match);
    assert.deepEqual(await api.waitForJournalMaterialMatch(jobID),match);
    current='10000000002';
    await assert.rejects(api.waitForSegmentationJob(jobID),/当前账号/);
    current=userID;
    row.id=sourceID;
    await assert.rejects(api.waitForSegmentationJob(jobID),/任务编号/);
    delete row.id;
    row.result_inline='蓝'.repeat(22000);
    await assert.rejects(api.waitForSegmentationJob(jobID),/格式无效/);
    row.result_path=userID+'/compute/'+jobID+'/result.json';
    row.result_inline=JSON.stringify(page);
    await assert.rejects(api.waitForSegmentationJob(jobID),/格式无效/);
    assert.equal(downloads,0);
    delete row.result_inline;
    assert.equal((await api.waitForSegmentationJob(jobID)).length,1);
    missing=true;
    assert.equal((await api.waitForSegmentationJob(jobID)).length,1);
    assert.equal(downloads,2);
  }finally{delete globalThis.__computeMock;Object.assign(globalThis,before);}
});

test('matching preserves manual coordinates, reuses the original input and only encodes on upload',async()=>{
  const png=new Blob(['corrected-png'],{type:'image/png'}),webp=new Blob(['webp'],{type:'image/webp'});
  const uploads=[],jobs=[];let copies=0,encodes=0,expired=false;
  globalThis.__computeMock={storage:{from:()=>({
    copy:async()=>{copies++;return expired?{error:{status:404,message:'expired'}}:{data:{}};},
    upload:async(...args)=>{uploads.push(args);return {data:{}};}
  })},client:{rpc:async(name,args)=>{jobs.push(args);return {data:{status:'queued'}};}}};
  try{
    const api=await moduleUnderTest(true);
    const opts={expectedUserID:userID,encodePage:async()=>{encodes++;return webp;}};
    await api.submitJournalMaterialMatch(png,opts);
    assert.equal(uploads[0][1],webp);assert.equal(uploads[0][2].contentType,'image/webp');
    assert.equal(jobs[0].p_parameters.inlineResult,true);
    const manual={...opts,sourceJobId:sourceID,manualOnly:true,manualBoxes:[[456,356,1533,1101]]};
    await api.submitJournalMaterialMatch(png,manual);
    assert.equal(encodes,1);assert.equal(uploads.length,1);
    assert.equal(jobs[1].p_parameters.copiedFrom,sourceID);
    expired=true;
    await api.submitJournalMaterialMatch(png,manual);
    assert.equal(copies,2);assert.equal(encodes,2);
    assert.equal(uploads[1][1],webp);assert.equal(jobs[2].p_parameters.copiedFrom,undefined);
    assert.deepEqual(jobs[2].p_parameters.manualBoxes,manual.manualBoxes);
    await assert.rejects(api.submitJournalMaterialMatch(png,{...opts,expectedUserID:'changed'}),/账号已切换/);
    assert.equal(uploads.length,2);assert.equal(jobs.length,3);
  }finally{delete globalThis.__computeMock;}
});

test('very dense fine layer keeps legacy prefix, bounds count and decoded pixels',async()=>{
 const p={bbox_xyxy:[0,0,1,1],area:1,maskBits:Buffer.from([1]).toString('base64')};
 const body={version:2,width:100,height:100,model:'fastsam-sam2-small',objects:[p],
  densePaperPanels:Array(250).fill(p),extendedFinePanels:Array(750).fill(p)};
 const old={window:globalThis.window,document:globalThis.document};
 globalThis.window={addEventListener(){},removeEventListener(){}};
 globalThis.document={addEventListener(){},removeEventListener(){}};
 globalThis.__computeMock={storage:{from:()=>({download:async()=>({data:new Blob([JSON.stringify(body)])})})},
  client:{from:()=>({select:()=>({eq:()=>({single:async()=>({data:{id:jobID,status:'completed',
   result_path:`${userID}/compute/${jobID}/result.json`}})})})})}};
 try{
  const {waitForSegmentationJob}=await moduleUnderTest();
  const result=await waitForSegmentationJob(jobID);
  assert.equal(result.paperPanels.length,1000);
  assert.equal(result.length,1);
  body.extendedFinePanels.push(p);
  await assert.rejects(waitForSegmentationJob(jobID),/扩展细分/);
  body.extendedFinePanels=[{...p,subregions:[p]}];
  await assert.rejects(waitForSegmentationJob(jobID),/扩展细分/);
  body.extendedFinePanels=[p];
  body.densePaperPanels.pop();
  await assert.rejects(waitForSegmentationJob(jobID),/扩展细分/);
 }finally{
  delete globalThis.__computeMock;
  for(const [key,value] of Object.entries(old)){
   if(value===undefined)delete globalThis[key];else globalThis[key]=value;
  }
 }
});
