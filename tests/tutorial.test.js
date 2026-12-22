import test from 'node:test';
import assert from 'node:assert/strict';
import {completionID,tutorialStatus,saveCompletion} from '../src/tutorial/host.js';
import {locations,book} from '../src/tutorial/sample.js';

test('new and existing accounts require the full interactive tutorial, not the former cards',()=>{
  const storage={getItem:key=>key==='shiye-onboarding-v1:old'?'1':null};
  assert.equal(tutorialStatus('new',[],storage),'required');
  assert.equal(tutorialStatus('old',[{id:'app-ui-preferences'}],storage),'required');
  assert.equal(tutorialStatus('old',[{id:completionID,completed:false}],storage),'required');
  assert.equal(tutorialStatus('browser',[],storage),'inactive');
});
test('one isolated receipt, retryable offline and recognized on a different device',async()=>{
  const rows=[],values=new Map();
  const storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
  await assert.rejects(saveCompletion('old',async()=>{throw Error('offline');},storage));
  assert.equal(tutorialStatus('old',[],storage),'pending');
  assert.equal(tutorialStatus('other',[],storage),'required');
  await saveCompletion('old',async(store,row)=>{assert.equal(store,'meta');rows.push(row);},storage);
  assert.equal(rows.length,1);
  assert.deepEqual(Object.keys(rows[0]).sort(),['completed','id','updatedAt']);
  assert.equal(tutorialStatus('old',rows,{getItem:()=>null}),'complete');
});
test('five locations on the corrected spread include two uses of the tape',()=>{
  assert.equal(locations.length,5);
  assert.equal(locations.filter(r=>r[4]===2).length,2);
  for(const [x,y,w,h] of locations)assert.ok(x>=0&&y>=0&&x+w<=book.width&&y+h<=book.height);
});
