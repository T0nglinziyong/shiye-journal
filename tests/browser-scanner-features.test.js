import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import cvModule from '@techstark/opencv-js';
import {processVision} from '../src/opencv-worker.js';
import {clearScannerDraft,loadScannerDraft,saveScannerDraft} from '../src/scanner-drafts.js';

test('a tap selects the intended smaller paper instead of the largest paper',async()=>{
  const cv=await cvModule,width=320,height=240,pixels=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const index=(y*width+x)*4,
      paper=x>=12&&x<177&&y>=25&&y<215||x>=212&&x<297&&y>=65&&y<170;
    pixels[index]=pixels[index+1]=pixels[index+2]=paper?242:42;
    pixels[index+3]=255;
  }
  const base={pixels,width,height},
    largest=await processVision(cv,'scanner-live-quad',base),
    chosen=await processVision(cv,'scanner-live-quad',{
      ...base,focusPoint:{x:250/width,y:118/height}});
  assert.ok(largest&&chosen);
  assert.ok(largest[0].x<.1,JSON.stringify(largest));
  assert.ok(chosen[0].x>.6,JSON.stringify(chosen));
});

test('scanner drafts keep original photos in the correct account and preserve order',async()=>{
  const first={id:'one',file:new File(['one'],'one.jpg',{type:'image/jpeg'}),corners:null},
    second={id:'two',file:new File(['two'],'two.jpg',{type:'image/jpeg'}),corners:[
      {x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}]};
  await saveScannerDraft('account-a',[first,second]);
  assert.deepEqual(await loadScannerDraft('account-b'),[]);
  let draft=await loadScannerDraft('account-a');
  assert.deepEqual(draft.map(item=>item.name),['one.jpg','two.jpg']);
  assert.deepEqual(draft[1].corners,second.corners);
  await saveScannerDraft('account-a',[second]);
  draft=await loadScannerDraft('account-a');
  assert.deepEqual(draft.map(item=>item.id),['two']);
  await clearScannerDraft('account-a');
  assert.deepEqual(await loadScannerDraft('account-a'),[]);
});
