import test from 'node:test';
import assert from 'node:assert/strict';
import {missingDraftNotebooks,draftNotebookForSize,mergeDraftNotebookPages,
  appendMatchingDraftPage} from '../src/draft-notebooks.js';
import {paperPresets} from '../src/paper-sizes.js';
import {addWorkPage,moveWorkPagesToWork,workPageIDs,workPages,workLeafEntries,
  workDisplayMode} from '../src/work-pages.js';
import {project} from '../src/domain.js';
import {editorExitDecision} from '../src/editor-exit-policy.js';

test('each supported size has one stable draft notebook with a display choice',async()=>{
  const books=await missingDraftNotebooks('account-a',[]);
  assert.equal(books.length,paperPresets.length);
  assert.equal(new Set(books.map(book=>book.id)).size,books.length);
  assert.ok(books.every(book=>book.isDraft&&book.isDraftNotebook&&workPageIDs(book).length===1));
  assert.equal((await missingDraftNotebooks('account-a',books)).length,0);
  const same=await missingDraftNotebooks('account-a',books.slice(1));
  assert.equal(same.length,1);
  assert.equal(same[0].id,books[0].id);
  assert.equal(draftNotebookForSize(books,'a4')?.draftNotebookKey,'a4:pages');
});

test('draft notebook survives exit and can move its created page to a compatible work',async()=>{
  const [book]=(await missingDraftNotebooks('account-a',[]))
    .filter(row=>row.draftNotebookKey==='a4:pages');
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

test('legacy single and spread draft pages merge without changing their scenes',()=>{
  const primary=project('A4单页手帐本',{ratio:'a4',mode:'single'});
  primary.isDraftNotebook=true;primary.draftNotebookKey='a4:single';
  const legacy=project('A4双页手帐本',{ratio:'a4',mode:'spread'});
  legacy.isDraftNotebook=true;legacy.draftNotebookKey='a4:spread';
  const spread=legacy.drafts[0],width=spread.canvas.width;
  spread.layers=[{id:'crossing',type:'shape',x:width/2,y:100,width:80,height:30}];
  assert.equal(mergeDraftNotebookPages(primary,legacy),1);
  assert.equal(legacy.mergedDraftNotebookInto,primary.id);
  assert.equal(primary.drafts[1].canvas.width,width);
  assert.equal(primary.drafts[1].layers[0].id,'crossing');
  assert.equal(mergeDraftNotebookPages(primary,legacy),0);
});

test('matching opens its chosen display mode and never retains a virtual overlay on a real spread',()=>{
  const notebook=project('A5手帐本',{ratio:'a5',mode:'single'});
  addWorkPage(notebook);addWorkPage(notebook);
  const spreadSource=project('搭配',{ratio:'a5',mode:'spread'}).drafts[0];
  spreadSource.layers=[{id:'spanning-image',type:'shape',kind:'rectangle',x:spreadSource.canvas.width/2,
    y:100,width:100,height:70,rotation:0}];
  const spread=appendMatchingDraftPage(notebook,spreadSource);
  assert.equal(workDisplayMode(notebook),'spread');
  assert.equal(spread.pageMode,'spread');
  assert.equal(spread.virtualRight,undefined);
  assert.equal(notebook.activeLeafSide,'left');
  assert.equal(workLeafEntries(notebook).length,5);
  assert.ok(workPages(notebook).every(page=>page.pageMode==='spread'));
  const singleSource=project('搭配',{ratio:'a5',mode:'single'}).drafts[0];
  const single=appendMatchingDraftPage(notebook,singleSource);
  assert.equal(workDisplayMode(notebook),'single');
  assert.equal(single.pageMode,'single');
  assert.equal(notebook.activeLeafSide,'page');
  assert.ok(workPages(notebook).some(page=>page.id===spread.id&&page.pageMode==='spread'),
    'the cross-page composition remains one shared scene in single view');
  assert.equal(workLeafEntries(notebook).length,6);
});

test('matching does not append a two-page composition beyond the notebook limit',()=>{
  const notebook=project('满页草稿',{ratio:'a5',mode:'single'});
  for(let index=1;index<99;index++)addWorkPage(notebook);
  const spread=project('搭配',{ratio:'a5',mode:'spread'}).drafts[0];
  assert.throws(()=>appendMatchingDraftPage(notebook,spread),/最多 100 页/);
  assert.equal(workLeafEntries(notebook).length,99);
  assert.equal(workDisplayMode(notebook),'single');
});
