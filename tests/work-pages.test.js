import test from 'node:test';
import assert from 'node:assert/strict';
import {project} from '../src/domain.js';
import {workPageIDs,workPages,addWorkPage,moveWorkPage,removeWorkPage,
  compatibleWorkPageTarget,moveWorkPagesToWork} from '../src/work-pages.js';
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

test('selected pages move to a compatible work in source order while both works stay editable',()=>{
  const source=project('原作',{mode:'spread',ratio:'b6'}),target=project('目标',{mode:'spread',ratio:'b6'});
  const first=source.activeDraftID,second=addWorkPage(source).id,third=addWorkPage(source).id;
  source.draftHistorySnapshots[second].paperColor='#abcdef';
  assert.equal(compatibleWorkPageTarget(source,target),true);
  assert.deepEqual(moveWorkPagesToWork(source,target,[third,first]),[first,third]);
  assert.deepEqual(workPageIDs(source),[second]);
  assert.equal(source.activeDraftID,second);
  assert.deepEqual(workPageIDs(target),[target.drafts[0].id,first,third]);
  assert.equal(target.draftHistorySnapshots[first].id,first);
  assert.equal(source.draftHistorySnapshots[first],undefined);
  assert.equal(target.drafts[1].pageRatio,'b6');
});

test('cross-work page move rejects incompatible paper and moving every page',()=>{
  const source=project('原作',{mode:'single',ratio:'a5'});
  const spread=project('跨页',{mode:'spread',ratio:'a5'});
  const otherSize=project('不同尺寸',{mode:'single',ratio:'a4'});
  assert.equal(compatibleWorkPageTarget(source,spread),false);
  assert.equal(compatibleWorkPageTarget(source,otherSize),false);
  assert.throws(()=>moveWorkPagesToWork(source,spread,[source.activeDraftID]),/尺寸/);
  const same=project('同尺寸',{mode:'single',ratio:'a5'});
  assert.throws(()=>moveWorkPagesToWork(source,same,[source.activeDraftID]),/至少保留一页/);
  assert.equal(workPageIDs(source).length,1);
  assert.equal(workPageIDs(same).length,1);
});
