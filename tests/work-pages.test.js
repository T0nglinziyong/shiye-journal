import test from 'node:test';
import assert from 'node:assert/strict';
import {project} from '../src/domain.js';
import {workPageIDs,workPages,workLeafEntries,workVisiblePages,workOverviewPages,
  addWorkPage,addWorkOverviewPage,moveWorkPage,moveWorkOverviewGroup,removeWorkPage,
  compatibleWorkPageTarget,moveWorkPagesToWork,setWorkDisplayMode,normalizeWorkPageFormat} from '../src/work-pages.js';
import {copyMatchingPageToNotebook} from '../src/matching-canvas.js';
import {createNativeProjectDocument,importNativeProjectDocument} from '../src/native-project-package.js';

test('a notebook has one immutable page format and every page is a complete scene',()=>{
  for(const mode of ['single','spread']){
    const work=project('固定规格',{mode,ratio:'a5'});
    const first=work.drafts[0],second=addWorkPage(work);
    assert.equal(work.bookPageMode,mode);
    assert.equal(second.pageMode,mode);
    assert.equal(second.canvas.width,first.canvas.width);
    assert.deepEqual(workLeafEntries(work).map(entry=>entry.id),workPageIDs(work));
    assert.equal(workVisiblePages(work).length,2);
    assert.equal(workOverviewPages(work).length,2);
    assert.throws(()=>setWorkDisplayMode(work,mode==='single'?'spread':'single'),/不可更改/);
    assert.equal(setWorkDisplayMode(work,mode),false);
  }
});

test('spread pages move and insert as whole scenes without changing object positions',()=>{
  const work=project('双页',{mode:'spread',ratio:'a4'}),first=work.drafts[0];
  const seam=first.canvas.width/2;
  first.layers=[{id:'crossing',type:'shape',x:seam,y:100,width:80,height:40,rotation:0}];
  const added=addWorkOverviewPage(work,first.id);
  assert.equal(added.pageMode,'spread');
  assert.equal(added.virtualRight,undefined);
  moveWorkOverviewGroup(work,added.id,0);
  assert.deepEqual(workPageIDs(work),[added.id,first.id]);
  assert.equal(first.layers[0].x,seam);
  removeWorkPage(work,added.id);
  assert.deepEqual(workPageIDs(work),[first.id]);
  assert.equal(first.layers[0].id,'crossing');
  assert.throws(()=>removeWorkPage(work,first.id),/至少保留一页/);
});

test('a mixed legacy notebook becomes uniform spreads without splitting its objects',()=>{
  const work=project('旧手帐',{mode:'single',ratio:'a5'}),first=work.drafts[0];
  const second=addWorkPage(work),singleWidth=first.canvas.width;
  second.canvas.width*=2;second.pageMode='spread';
  second.layers=[{id:'crossing',type:'shape',x:singleWidth,y:100,width:80,height:40}];
  assert.equal(normalizeWorkPageFormat(work),true);
  assert.equal(work.bookPageMode,'spread');
  assert.deepEqual(workPages(work).map(page=>page.canvas.width),[singleWidth*2,singleWidth*2]);
  assert.equal(second.layers[0].id,'crossing');
  assert.equal(second.layers[0].x,singleWidth);
  assert.equal(normalizeWorkPageFormat(work),false);
});

test('a page moves between notebooks only when paper and single/spread mode match',()=>{
  const source=project('来源',{mode:'spread',ratio:'b6'});
  const target=project('目标',{mode:'spread',ratio:'b6'});
  const wrongMode=project('单页',{mode:'single',ratio:'b6'});
  const wrongSize=project('A4',{mode:'spread',ratio:'a4'});
  const first=source.activeDraftID,second=addWorkPage(source).id;
  assert.equal(compatibleWorkPageTarget(source,target),true);
  assert.equal(compatibleWorkPageTarget(source,wrongMode),false);
  assert.equal(compatibleWorkPageTarget(source,wrongSize),false);
  assert.deepEqual(moveWorkPagesToWork(source,target,[first]),[first]);
  assert.deepEqual(workPageIDs(source),[second]);
  assert.deepEqual(workPageIDs(target),[target.drafts[0].id,first]);
  assert.equal(workPages(target)[1].pageMode,'spread');
  assert.throws(()=>moveWorkPagesToWork(source,target,[second]),/至少保留一页/);
});

test('matching copies a whole scene and keeps the temporary source unchanged',()=>{
  const source=project('搭配临时页',{mode:'spread',ratio:'a5'}).drafts[0];
  source.layers=[
    {id:'shape-a',type:'shape',kind:'rectangle',x:60,y:60,width:40,height:20},
    {id:'shape-b',type:'shape',kind:'rectangle',x:100,y:60,width:40,height:20,
      layoutConstraint:{place:{reference:'node:shape-a'}}}
  ];
  const target=project('手帐',{mode:'spread',ratio:'a5'});
  target.isDraft=false;
  const copied=copyMatchingPageToNotebook(target,source,{replaceFirst:true});
  assert.equal(workPages(target).length,1);
  assert.equal(copied.layers.length,2);
  assert.notEqual(copied.layers[0].id,source.layers[0].id);
  assert.equal(copied.layers[1].layoutConstraint.place.reference,'node:'+copied.layers[0].id);
  assert.equal(source.layers[0].id,'shape-a');
  assert.equal(source.layers[1].layoutConstraint.place.reference,'node:shape-a');
  const again=copyMatchingPageToNotebook(target,source);
  assert.equal(workPages(target).length,2);
  assert.notEqual(again.id,copied.id);
  assert.deepEqual(workPages(target).map(page=>page.pageMode),['spread','spread']);
});

test('editable package preserves fixed page order and remaps page IDs',()=>{
  const work=project('三页',{mode:'single'}),first=work.activeDraftID;
  const second=addWorkPage(work).id,third=addWorkPage(work).id;
  moveWorkPage(work,third,0);
  const restored=importNativeProjectDocument(createNativeProjectDocument(work),[]);
  assert.equal(workPageIDs(restored).length,3);
  assert.deepEqual(workPageIDs(restored),[third,first,second].map(id=>
    restored.drafts[work.drafts.findIndex(page=>page.id===id)].id));
  assert.ok(!workPageIDs(restored).includes(first));
});
