import test from 'node:test';
import assert from 'node:assert/strict';
import {runWorkBatchAction} from '../src/workflow-ui.js';

test('an old draft notebook cannot be moved to Recently Deleted',async()=>{
  const original=globalThis.confirm;
  globalThis.confirm=()=>true;
  try{
    const selection={selected:new Set(['draft-book']),selectionMode:'work',showOnlySelected:false};
    let moved=[];
    const context={state:{projects:[{id:'draft-book',isDraft:true,isDraftNotebook:true}]},
      moveProjectsToTrash:async ids=>{moved=ids;}};
    await assert.rejects(runWorkBatchAction(context,selection,'delete'),/不能移到最近删除|无法移到最近删除/);
    assert.deepEqual(moved,[]);
    assert.equal(selection.selectionMode,'work');
    assert.equal(selection.selected.size,1);
  }finally{globalThis.confirm=original;}
});
