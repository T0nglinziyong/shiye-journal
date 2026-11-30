import test from 'node:test';
import assert from 'node:assert/strict';
import {project} from '../src/domain.js';
import {workPageIDs,workPages,addWorkPage,moveWorkPage,removeWorkPage} from '../src/work-pages.js';
import {createNativeProjectDocument,importNativeProjectDocument} from '../src/native-project-package.js';

test('an existing work starts with its active version as one page',()=>{
  const work=project('旧作品');
  const historical=structuredClone(work.drafts[0]);historical.id='older-version';
  work.drafts.unshift(historical);
  assert.deepEqual(workPageIDs(work),[work.activeDraftID]);
});

test('one work owns multiple editable pages without changing their physical size',()=>{
  const work=project('多页作品',{mode:'spread',ratio:'a5'}),first=work.drafts[0];
  first.paperColor='#ededdd';
  const second=addWorkPage(work);
  assert.equal(work.id.length>0,true);
  assert.equal(workPages(work).length,2);
  assert.equal(second.pageMode,'spread');
  assert.equal(second.pageRatio,'a5');
  assert.equal(second.paperColor,first.paperColor);
  moveWorkPage(work,second.id,0);
  assert.deepEqual(workPageIDs(work),[second.id,first.id]);
  removeWorkPage(work,second.id);
  assert.deepEqual(workPageIDs(work),[first.id]);
  assert.equal(work.activeDraftID,first.id);
  assert.throws(()=>removeWorkPage(work,first.id),/至少保留一页/);
});

test('duplicating a page gives each scene node a new identity',()=>{
  const work=project('复制页'),first=work.drafts[0];
  first.layers=[{id:'original',type:'shape',children:[{id:'child',type:'shape'}]}];
  const copy=addWorkPage(work,{duplicate:true});
  assert.equal(copy.layers.length,1);
  assert.notEqual(copy.layers[0].id,first.layers[0].id);
  assert.notEqual(copy.layers[0].children[0].id,first.layers[0].children[0].id);
});

test('editable JSON keeps page order and remaps page IDs on import',()=>{
  const work=project('三页作品');const first=work.activeDraftID;
  const second=addWorkPage(work).id,third=addWorkPage(work).id;
  moveWorkPage(work,third,0);
  const imported=importNativeProjectDocument(createNativeProjectDocument(work),[]);
  assert.equal(workPageIDs(imported).length,3);
  assert.deepEqual(workPageIDs(imported),[third,first,second].map(id=>{
    const originalIndex=work.drafts.findIndex(page=>page.id===id);
    return imported.drafts[originalIndex].id;
  }));
  assert.ok(!workPageIDs(imported).includes(first));
});
