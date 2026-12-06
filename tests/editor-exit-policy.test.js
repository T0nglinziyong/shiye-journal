import test from 'node:test';
import assert from 'node:assert/strict';
import {editorExitDecision} from '../src/editor-exit-policy.js';
import {workInTab} from '../src/work-collections.js';

test('leaving or completing a notebook keeps it in the notebook catalog',()=>{
  for(const action of ['back-works','editor-done']){
    const decision=editorExitDecision({id:'new-book',isDraft:false,drafts:[{layers:[]}]},action);
    assert.deepEqual(decision,{isDraft:false,tab:'all',publish:false,discard:false});
    assert.equal(workInTab({id:'new-book',isDraft:false},decision.tab),true);
  }
});

test('a newly created blank notebook is preserved',()=>{
  const blank={id:'blank',isDraft:false,drafts:[{layers:[],items:[],strokes:[],textBlocks:[]}]};
  assert.equal(editorExitDecision(blank,'back-works').discard,false);
});
