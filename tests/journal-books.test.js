import test from 'node:test';
import assert from 'node:assert/strict';
import {createJournalBook,journalBookRecords,bookAcceptsProject,moveProjectToBook,reorderBookPage} from '../src/journal-books.js';
import {validateJournalMaterialResult} from '../src/cloud-compute-jobs.js';

const page=(id,mode='single',ratio='a5')=>({id,title:id,isDraft:false,
  activeDraftID:'page',drafts:[{id:'page',pageMode:mode,pageRatio:ratio}]});

test('book stores editable work IDs in an ordered, fixed-size collection',()=>{
  const first=createJournalBook({title:'旅行',pageMode:'single',pageRatio:'a5'},'one');
  const second=createJournalBook({title:'日常',pageMode:'single',pageRatio:'a5'},'two');
  const a=page('a'),b=page('b');
  assert.equal(bookAcceptsProject(first,a),true);
  assert.equal(bookAcceptsProject(first,page('same-size','single','custom:148x210')),true);
  assert.equal(bookAcceptsProject(first,page('wide','spread')),false);
  assert.throws(()=>moveProjectToBook([first],page('wide','spread'),first.id),/不一致/);
  const assigned=moveProjectToBook([first,second],a,first.id);
  assert.deepEqual(assigned.books[0].projectIDs,['a']);
  assert.equal(assigned.project.bookID,first.id);
  const withB=moveProjectToBook(assigned.books,b,first.id).books;
  assert.deepEqual(reorderBookPage(withB[0],'b',0).projectIDs,['b','a']);
  const moved=moveProjectToBook([...withB,second],assigned.project,second.id);
  assert.deepEqual(moved.books.map(book=>book.projectIDs),[['b'],['a']]);
  assert.equal(journalBookRecords([first,{id:'junk',kind:'journalBook'}]).length,1);
});

test('matcher accepts current GPU worker result including colour tiles and dense ink',()=>{
  const result={version:1,width:1200,height:800,pageColor:[250,249,245],
    matches:[{assetId:'paper',score:.64,matchSource:'colorTile'}],
    regions:[{bbox:[10,20,400,300],searchKind:'colorTile',candidates:[]}],
    textBoxes:[{bbox:[20,20,100,80],text:'手写',confidence:.9,
      vectorPaths:Array.from({length:320},()=>[[0,0],[.5,.5],[1,1]])}]};
  assert.equal(validateJournalMaterialResult(result),result);
  assert.throws(()=>validateJournalMaterialResult({...result,matches:[{assetId:'x',score:.5,matchSource:'unknown'}]}),/格式无效/);
});
