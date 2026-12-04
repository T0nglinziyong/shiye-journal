import test from 'node:test';
import assert from 'node:assert/strict';
import {runWorkBatchAction} from '../src/workflow-ui.js';

test('draft notebooks cannot enter the bulk delete path',async()=>{
  const selection={selected:new Set(['draft-book'])};
  const context={state:{projects:[{id:'draft-book',isDraft:true,isDraftNotebook:true}]},
    moveProjectsToTrash:()=>{throw Error('draft deletion reached storage');}};
  await assert.rejects(runWorkBatchAction(context,selection,'delete'),/草稿不能批量删除/);
  assert.deepEqual([...selection.selected],['draft-book']);
});
