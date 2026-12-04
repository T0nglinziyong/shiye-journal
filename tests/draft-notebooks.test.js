import test from 'node:test';
import assert from 'node:assert/strict';
import {missingDraftNotebooks} from '../src/draft-notebooks.js';
import {paperPresets} from '../src/paper-sizes.js';
import {addWorkPage,moveWorkPagesToWork,workPageIDs} from '../src/work-pages.js';
import {project} from '../src/domain.js';
import {editorExitDecision} from '../src/editor-exit-policy.js';

test('each supported size and page mode has one stable draft notebook',async()=>{
  const books=await missingDraftNotebooks('account-a',[]);
  assert.equal(books.length,paperPresets.length*2);
  assert.equal(new Set(books.map(book=>book.id)).size,books.length);
  assert.ok(books.every(book=>book.isDraft&&book.isDraftNotebook&&workPageIDs(book).length===1));
  assert.equal((await missingDraftNotebooks('account-a',books)).length,0);
  const same=await missingDraftNotebooks('account-a',books.slice(1));
  assert.equal(same.length,1);
  assert.equal(same[0].id,books[0].id);
});

test('draft notebook survives exit and can move its created page to a compatible work',async()=>{
  const [book]=(await missingDraftNotebooks('account-a',[]))
    .filter(row=>row.draftNotebookKey==='a4:single');
  const added=addWorkPage(book,{afterID:book.activeDraftID});
  added.layers.push({id:'shape-1',type:'shape',kind:'rectangle',x:10,y:10,
    width:20,height:20,rotation:0,zIndex:1});
  assert.deepEqual(editorExitDecision(book,'editor-done'),
    {isDraft:true,tab:'draft',publish:false,discard:false});
  const target=project('自己的手帐本',{ratio:'a4',mode:'single'});
  target.isDraft=false;
  moveWorkPagesToWork(book,target,[added.id]);
  assert.equal(workPageIDs(book).length,1);
  assert.equal(workPageIDs(target).length,2);
  assert.ok(target.drafts.some(page=>page.id===added.id));
});
