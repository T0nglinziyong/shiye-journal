import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {browserHarness} from './browser-harness.mjs';
import {installUiCloudBase} from './fixtures/ui-cloudbase-harness.mjs';

const output='/tmp/shiye-focused-cutout-review';await mkdir(output,{recursive:true});
const b=await browserHarness('shiye-focused-cutout-review',process.env.SHIYE_TEST_URL||'http://127.0.0.1:4173',
  async({command})=>command('Page.addScriptToEvaluateOnNewDocument',
    {source:`(${installUiCloudBase.toString()})(window);
      localStorage.setItem('shiye-ui-preferences-v1',JSON.stringify({recognition:'sam2-small',recognitionPixels:900}));`}));
try{
  await b.wait('.series-grid');await b.click('.swift-tabs button:nth-child(2)','.asset-grid');
  await b.click('[data-act="import"]','.import-nav');
  await b.evaluate(`(async()=>{const canvas=document.createElement('canvas');canvas.width=800;canvas.height=1000;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#dfdfd8';ctx.fillRect(0,0,800,1000);
    for(const [x,y,color] of [[90,100,'#b66b51'],[410,170,'#6683aa'],[180,560,'#83a889']]){
      ctx.fillStyle=color;ctx.fillRect(x,y,180,180);}
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    const transfer=new DataTransfer();transfer.items.add(new File([blob],'抠图验收.png',{type:'image/png'}));
    const input=document.querySelector('#file-input');input.files=transfer.files;input.dispatchEvent(new Event('change'));
  })()`);
  await b.wait('.import-review-candidate',90000);
  for(const [width,height] of [[1440,900],[768,1024],[390,844],[320,700]]){
    await b.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<700});
    await b.evaluate('window.scrollTo(0,180)');
    const previousScroll=await b.evaluate('window.scrollY');
    await b.click('.import-review-candidate','#cutout-canvas');
    await b.wait('#cutout-apply:not([disabled])',30000);
    const layout=await b.evaluate(`(()=>{const dialog=document.querySelector('.cutout-v2').getBoundingClientRect(),
      head=document.querySelector('.cutout-v2-head').getBoundingClientRect(),
      workspace=document.querySelector('.cutout-v2-workspace').getBoundingClientRect(),
      canvasbar=document.querySelector('.cutout-v2-canvasbar').getBoundingClientRect(),
      tools=document.querySelector('.cutout-v2-tools').getBoundingClientRect(),
      preview=document.querySelector('.cutout-v2-preview').getBoundingClientRect();
      return {height:dialog.height,headBottom:head.bottom,workspaceTop:workspace.top,
        previewHeight:preview.height,workspaceRight:workspace.right,workspaceBottom:workspace.bottom,
        canvasbarLeft:canvasbar.left,canvasbarBottom:canvasbar.bottom,
        toolsLeft:tools.left,toolsTop:tools.top};})()`);
    assert.ok(layout.height<=height*.8,JSON.stringify(layout));
    assert.ok(layout.headBottom<=layout.workspaceTop+1,JSON.stringify(layout));
    assert.ok(layout.previewHeight>layout.height*.45,JSON.stringify(layout));
    if(width>=700){
      assert.ok(layout.workspaceRight<=layout.canvasbarLeft+1,JSON.stringify(layout));
      assert.ok(layout.canvasbarBottom<=layout.toolsTop+1,JSON.stringify(layout));
    }else{
      assert.ok(layout.canvasbarBottom<=layout.workspaceTop+1,JSON.stringify(layout));
      assert.ok(layout.workspaceBottom<=layout.toolsTop+1,JSON.stringify(layout));
    }
    assert.equal(await b.evaluate('document.querySelector("#modal").matches(":modal")'),true);
    assert.equal(await b.evaluate('getComputedStyle(document.body).position'),'fixed',
      'The page behind the cutout dialog must be frozen on mobile and desktop');
    assert.equal(await b.evaluate('document.querySelectorAll(".cutout-v2-size-fields,.cutout-measure-guide,.cutout-v2-advanced").length'),0);
    assert.deepEqual(await b.evaluate('[...document.querySelectorAll(".cutout-v2-toolrow button")].map(el=>el.textContent)'),['移动','补回','擦除']);
    const controls=await b.evaluate(`(()=>{const bar=document.querySelector('.cutout-v2-canvasbar').getBoundingClientRect();
      const box=selector=>{const rect=document.querySelector(selector).getBoundingClientRect();
        return {left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom,width:rect.width};};
      return {bar:{left:bar.left,right:bar.right,top:bar.top,bottom:bar.bottom},
        compare:box('.cutout-v2-compare-actions'),zoom:box('.cutout-v2-zoom-actions'),
        undo:box('#cutout-undo'),apply:box('#cutout-apply'),tools:[...document.querySelectorAll('.cutout-v2-toolrow button')].map(el=>{
          const rect=el.getBoundingClientRect();return {left:rect.left,right:rect.right,top:rect.top,width:rect.width};})};})()`);
    assert.ok(controls.undo.left>=controls.bar.left&&controls.undo.right<=controls.bar.right+1,
      JSON.stringify({width,controls}));
    assert.ok(controls.undo.width>=48&&controls.apply.width>=64,JSON.stringify({width,controls}));
    assert.ok(controls.tools.every(tool=>Math.abs(tool.top-controls.tools[0].top)<=1&&
      Math.abs(tool.width-controls.tools[0].width)<=1),JSON.stringify({width,controls}));
    if(width>=700){
      assert.ok(controls.compare.bottom<=controls.zoom.top+1,JSON.stringify({width,controls}));
      assert.ok(controls.zoom.width>=controls.bar.right-controls.bar.left-30,
        JSON.stringify({width,controls}));
    }
    assert.equal(await b.evaluate('document.querySelector("[data-repair=move]").getAttribute("aria-pressed")'),'true');
    assert.ok(await b.evaluate('document.querySelector("#compare-initial").previousElementSibling.textContent.includes("显示背景")'));
    assert.equal(await b.evaluate('getComputedStyle(document.querySelector("#compare-initial")).userSelect'),'none');
    const center=await b.evaluate('(()=>{const r=document.querySelector(".cutout-v2-preview").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
    const initialLeft=await b.evaluate('document.querySelector("#cutout-canvas").getBoundingClientRect().left');
    await b.command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...center});
    await b.command('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:center.x+36,y:center.y+20});
    await b.command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,x:center.x+36,y:center.y+20});
    assert.ok((await b.evaluate('document.querySelector("#cutout-canvas").getBoundingClientRect().left'))-initialLeft>20,
      'Dragging the object directly moves the canvas before a brush is selected');
    const box=await b.evaluate('(()=>{const r=document.querySelector(".cutout-v2-preview").getBoundingClientRect();return {x:r.left+r.width*.9,y:r.top+r.height*.8};})()');
    const before=await b.evaluate('document.querySelector("#cutout-canvas").getBoundingClientRect().left');
    await b.command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...box});
    await b.command('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:box.x-40,y:box.y-25});
    await b.command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,x:box.x-40,y:box.y-25});
    assert.ok(Math.abs((await b.evaluate('document.querySelector("#cutout-canvas").getBoundingClientRect().left'))-before)>20,
      'Dragging on transparent space should move the canvas');
    await b.command('Input.dispatchMouseEvent',{type:'mouseWheel',x:box.x,y:box.y,deltaY:-240,deltaX:0});
    assert.ok(Number((await b.evaluate('document.querySelector("#cutout-zoom-value").textContent')).replace('%',''))>100);
    await b.click('#cutout-zoom-value');
    if(width<700){
      const center=await b.evaluate('(()=>{const r=document.querySelector(".cutout-v2-preview").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
      const points=spread=>[{x:center.x-spread,y:center.y,id:1},{x:center.x+spread,y:center.y,id:2}];
      await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points(35)});
      await b.command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points(75)});
      await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      assert.ok(Number((await b.evaluate('document.querySelector("#cutout-zoom-value").textContent')).replace('%',''))>130,
        'Two-finger pinch should zoom the canvas');
      await b.click('#cutout-zoom-value');
      await b.click('[data-repair="erase"]');
      assert.equal(await b.evaluate('[...document.querySelectorAll(".cutout-v2-toolrow button[aria-pressed=true]")].length'),1);
      const brushCanvasLeft=await b.evaluate('document.querySelector("#cutout-canvas").getBoundingClientRect().left');
      const brushZoom=await b.evaluate('document.querySelector("#cutout-zoom-value").textContent');
      await b.command('Input.dispatchMouseEvent',{type:'mouseWheel',x:center.x,y:center.y,deltaY:-220,deltaX:0});
      assert.equal(await b.evaluate('document.querySelector("#cutout-zoom-value").textContent'),brushZoom,
        'Brush mode must not zoom the canvas');
      const brush=await b.evaluate(`(()=>{const r=document.querySelector('#cutout-canvas').getBoundingClientRect();
        return {start:r.left+r.width*.4,end:r.left+r.width*.6,y:r.top+r.height*.5};})()`);
      const alpha=()=>b.evaluate(`(()=>{const c=document.querySelector('#cutout-canvas'),r=c.getBoundingClientRect(),
        data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        return [.44,.5,.56].map(f=>{const x=Math.floor(c.width*f),y=Math.floor(c.height*.5);
          return data[(y*c.width+x)*4+3];});})()`);
      const beforeBrush=await alpha();
      await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:brush.start,y:brush.y,id:3}]});
      for(let i=1;i<=10;i++)await b.command('Input.dispatchTouchEvent',{type:'touchMove',
        touchPoints:[{x:brush.start+(brush.end-brush.start)*i/10,y:brush.y,id:3}]});
      await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      const afterBrush=await alpha();
      assert.equal(await b.evaluate('document.querySelector("#cutout-canvas").getBoundingClientRect().left'),brushCanvasLeft,
        'Brush strokes must not pan the canvas');
      assert.ok(afterBrush.every((value,i)=>value<beforeBrush[i]),
        `Touch drag must erase continuously, not just one dot: ${beforeBrush} → ${afterBrush}`);
      await b.click('#cutout-rerecognize');
      await b.wait('#cutout-suggestion-accept',30000);
      assert.deepEqual(await b.evaluate('[...document.querySelectorAll(".cutout-v2-suggestion button")].map(button=>button.textContent)'),['取消','采用']);
      const suggestionLayout=await b.evaluate(`(()=>{const [cancel,adopt]=document.querySelectorAll('.cutout-v2-suggestion button'),
        c=cancel.getBoundingClientRect(),a=adopt.getBoundingClientRect(),d=document.querySelector('#modal').getBoundingClientRect();
        return {sameRow:Math.abs(c.top-a.top)<2,withinDialog:c.left>=d.left&&a.right<=d.right&&a.bottom<=d.bottom};})()`);
      assert.ok(suggestionLayout.sameRow&&suggestionLayout.withinDialog,
        'Adopt and cancel must stay aligned inside the dialog');
      const suggestionShot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
      await writeFile(`${output}/refine-${width}x${height}.png`,Buffer.from(suggestionShot.data,'base64'));
      assert.equal(await b.evaluate(`(()=>{const cloud=window.__SHIYE_UI_CLOUD__;
        const job=cloud.state.jobRequests.at(-1);
        return job.p_kind==='material-segmentation'&&job.p_model==='sam2-small'&&
          job.p_parameters.refineMask===true&&
          cloud.state.objects.has(job.p_input_path.replace('input.png','mask.png'));})()`),true,
        'A painted mask must be uploaded and refined by SAM2');
      assert.equal(await b.evaluate(`(async()=>{const cloud=window.__SHIYE_UI_CLOUD__,job=cloud.state.jobRequests.at(-1),
        input=await createImageBitmap(cloud.state.objects.get(job.p_input_path)),
        mask=await createImageBitmap(cloud.state.objects.get(job.p_input_path.replace('input.png','mask.png')));
        const aligned=input.width===mask.width&&input.height===mask.height;
        input.close();mask.close();return aligned;})()`),true,
        'SAM2 must receive the complete candidate frame and a mask in that frame');
      assert.equal(await b.evaluate('document.querySelector("#cutout-note")?.textContent.includes("分割模型须经云端")||false'),false);
      const suggested=await alpha();
      assert.ok(suggested.every((value,i)=>value<beforeBrush[i]),
        `Refinement must preserve manually erased areas: ${beforeBrush} → ${suggested}`);
      await b.click('#cutout-suggestion-reject');
      assert.deepEqual(await alpha(),afterBrush,'Cancelling SAM2 refinement restores the painted mask');
    }
    if(width>=700){
      await b.click('#cutout-rerecognize');
      await b.wait('#cutout-suggestion-accept',30000);
      const controls=await b.evaluate(`(()=>{const buttons=[...document.querySelectorAll('.cutout-v2-suggestion button')],
        boxes=buttons.map(button=>button.getBoundingClientRect()),dialog=document.querySelector('#modal').getBoundingClientRect();
        return {labels:buttons.map(button=>button.textContent),sameRow:Math.abs(boxes[0].top-boxes[1].top)<2,
          withinDialog:boxes[0].left>=dialog.left&&boxes[1].right<=dialog.right&&boxes[1].bottom<=dialog.bottom};})()`);
      assert.deepEqual(controls.labels,['取消','采用']);
      assert.ok(controls.sameRow&&controls.withinDialog,JSON.stringify(controls));
      const suggestionShot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
      await writeFile(`${output}/refine-${width}x${height}.png`,Buffer.from(suggestionShot.data,'base64'));
      await b.click('#cutout-suggestion-reject');
    }
    const shot=await b.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    await writeFile(`${output}/${width}x${height}.png`,Buffer.from(shot.data,'base64'));
    await b.click('#cutout-cancel');
    await b.wait('body:not([style*="position: fixed"])');
    assert.notEqual(await b.evaluate('getComputedStyle(document.body).position'),'fixed',
      'Closing the cutout dialog restores page scrolling');
    assert.ok(Math.abs((await b.evaluate('window.scrollY'))-previousScroll)<2,
      'Closing the cutout dialog restores the previous page position');
  }
  await b.evaluate(`(()=>{const select=document.querySelector('#paper-size');select.value='custom';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  assert.equal(await b.evaluate('document.querySelector("#import-paper-width").value'),'0');
  assert.ok(await b.evaluate('[...document.querySelectorAll(".candidate-choice small")].some(node=>node.textContent.includes("尺寸待检查"))'));
  const beforeRerun=await b.evaluate('window.__SHIYE_UI_CLOUD__.state.jobRequests.length');
  for(const [axis,value] of [['width','180'],['height','240']]){
    await b.evaluate(`(()=>{const input=document.querySelector('#import-paper-${axis}');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'${value}');
      input.dispatchEvent(new Event('input',{bubbles:true}));input.blur();})()`);
  }
  assert.equal(await b.evaluate('window.__SHIYE_UI_CLOUD__.state.jobRequests.length'),beforeRerun,
    'Changing paper dimensions alone must not rerun segmentation');
  assert.equal(await b.evaluate('document.querySelector(".import-paper-number span").textContent'),'mm');
  assert.ok(await b.evaluate('!!document.querySelector(".import-paper-rerun:not([disabled])")'));
  console.log('Focused cutout dialog browser verification passed:',output);
}finally{await b.close();}
