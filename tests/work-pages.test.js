import test from 'node:test';
import assert from 'node:assert/strict';
import {project} from '../src/domain.js';
import {workPageIDs,workPages,workLeafEntries,workVisiblePages,workLeafID,
  workOverviewPages,workOverviewGroups,
  addWorkPage,addWorkOverviewPage,moveWorkPage,moveWorkOverviewGroup,removeWorkPage,compatibleWorkPageTarget,
  moveWorkPagesToWork,removeWorkLeaves,spreadHasCrossPageContent,workLinkedPagePairs} from '../src/work-pages.js';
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
  assert.equal(second.pageMode,'single');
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

test('cross-work page move accepts the same paper size across display modes',()=>{
  const source=project('原作',{mode:'single',ratio:'a5'});
  const spread=project('跨页',{mode:'spread',ratio:'a5'});
  const otherSize=project('不同尺寸',{mode:'single',ratio:'a4'});
  assert.equal(compatibleWorkPageTarget(source,spread),true);
  assert.equal(compatibleWorkPageTarget(source,otherSize),false);
  assert.throws(()=>moveWorkPagesToWork(source,spread,[source.activeDraftID]),/至少保留一页/);
  const same=project('同尺寸',{mode:'single',ratio:'a5'});
  assert.throws(()=>moveWorkPagesToWork(source,same,[source.activeDraftID]),/至少保留一页/);
  assert.equal(workPageIDs(source).length,1);
  assert.equal(workPageIDs(same).length,1);
});

test('legacy spread exposes stable physical leaves without changing its scene',()=>{
  const work=project('跨页',{mode:'spread',ratio:'a4'}),page=work.drafts[0];
  page.layers=[{id:'bridge',type:'shape',x:page.canvas.width/2,y:100,width:80,height:40,rotation:0}];
  const before=structuredClone(page.layers);
  assert.deepEqual(workLeafEntries(work).map(leaf=>leaf.id),
    [workLeafID(page,'left'),workLeafID(page,'right')]);
  assert.equal(workVisiblePages(work).length,1);
  work.pageDisplayMode='single';
  assert.equal(workVisiblePages(work).length,2);
  assert.equal(spreadHasCrossPageContent(page),true);
  assert.deepEqual(workLinkedPagePairs(work),[[workLeafID(page,'left'),workLeafID(page,'right')]]);
  assert.deepEqual(workOverviewPages(work).map(view=>view.id),
    [workLeafID(page,'left'),workLeafID(page,'right')]);
  assert.equal(workOverviewGroups(work).length,1);
  assert.throws(()=>moveWorkPagesToWork(work,project('目标',{mode:'single'}),
    [workLeafID(page,'left')]),/同时选择/);
  assert.deepEqual(page.layers,before);
});

test('a linked spread keeps its two leaves together even after an odd preceding page',()=>{
  const work=project('跨页',{mode:'spread',ratio:'a4'}),linked=work.drafts[0];
  linked.layers=[{id:'bridge',type:'shape',x:linked.canvas.width/2,y:100,width:80,height:40,rotation:0}];
  const before=addWorkPage(work,{afterID:linked.id});
  moveWorkPage(work,before.id,0);
  assert.deepEqual(workVisiblePages(work).map(view=>view.leaves.map(leaf=>leaf.id)),[
    [before.id],[workLeafID(linked,'left'),workLeafID(linked,'right')]
  ]);
  assert.equal(workOverviewPages(work).length,3);
  assert.deepEqual(workOverviewGroups(work).map(group=>group.id),[before.id,linked.id]);
  const after=addWorkOverviewPage(work,workLeafID(linked,'left'));
  assert.deepEqual(workPageIDs(work),[before.id,linked.id,after.id]);
  const inserted=addWorkOverviewPage(work,workLeafID(linked,'right'),{before:true});
  assert.deepEqual(workPageIDs(work),[before.id,inserted.id,linked.id,after.id]);
  moveWorkOverviewGroup(work,linked.id,0);
  assert.deepEqual(workPageIDs(work),[linked.id,before.id,inserted.id,after.id]);
  assert.deepEqual(workOverviewGroups(work)[0].pages.map(page=>page.id),
    [workLeafID(linked,'left'),workLeafID(linked,'right')]);
  assert.equal(workLeafEntries(work).length,5,'the visual placeholder never becomes a stored page');
  assert.equal(linked.layers.length,1,'moving linked pages keeps one whole cross-page object');
  assert.equal(linked.layers[0].id,'bridge');
});

test('a legacy pair automatically unlinks when no object crosses the seam',()=>{
  const work=project('可拆双页',{mode:'spread',ratio:'a5'}),page=work.drafts[0];
  page.layers=[{id:'bridge',type:'shape',x:page.canvas.width/2,y:40,width:30,height:20,rotation:0}];
  assert.equal(workOverviewGroups(work).length,1);
  page.layers=[];
  assert.equal(workOverviewGroups(work).length,2);
  moveWorkOverviewGroup(work,workLeafID(page,'right'),0);
  assert.equal(workPages(work).length,2);
  assert.equal(workPages(work)[0].pageMode,'single');
});

test('independent spread leaves can move alone with right-hand coordinates translated',()=>{
  const source=project('原作',{mode:'spread',ratio:'a4'}),target=project('目标',{mode:'single',ratio:'a4'});
  const page=source.drafts[0],half=page.canvas.width/2;
  page.layers=[
    {id:'left-object',type:'shape',x:half/2,y:100,width:30,height:20,rotation:0},
    {id:'right-object',type:'shape',x:half+50,y:100,width:30,height:20,rotation:0}
  ];
  const right=workLeafID(page,'right');
  assert.equal(spreadHasCrossPageContent(page),false);
  assert.deepEqual(workLinkedPagePairs(source),[]);
  const moved=moveWorkPagesToWork(source,target,[right]);
  assert.equal(moved.length,1);
  assert.equal(workPageIDs(source).length,1);
  assert.equal(source.drafts.find(d=>d.id===page.id).layers[0].id,'left-object');
  const destination=target.drafts.find(d=>d.id===moved[0]);
  assert.equal(destination.pageMode,'single');
  assert.equal(destination.layers[0].id,'right-object');
  assert.equal(destination.layers[0].x,50);
});

test('a spanning scene moves as a pair without changing its object coordinates',()=>{
  const source=project('原作',{mode:'spread',ratio:'a5'}),target=project('目标',{mode:'single',ratio:'a5'});
  const page=source.drafts[0],seam=page.canvas.width/2;
  page.layers=[{id:'crossing',type:'shape',x:seam,y:100,width:90,height:50,rotation:0}];
  addWorkPage(source);
  const ids=[workLeafID(page,'left'),workLeafID(page,'right')];
  const moved=moveWorkPagesToWork(source,target,ids);
  assert.deepEqual(moved,[page.id]);
  assert.deepEqual(workPageIDs(source),[source.activeDraftID]);
  assert.equal(target.drafts.find(d=>d.id===page.id).layers[0].x,seam);
  assert.equal(workLeafEntries(target).filter(leaf=>leaf.draftID===page.id).length,2);
});

test('a rejected spanning selection does not partially split another spread',()=>{
  const source=project('原作',{mode:'spread',ratio:'a5'}),target=project('目标',{mode:'single',ratio:'a5'});
  const first=source.drafts[0],second=structuredClone(first);
  second.id='second-spread';second.layers=[{id:'crossing',type:'shape',x:second.canvas.width/2,
    y:100,width:90,height:50,rotation:0}];
  source.drafts.push(second);source.pageDraftIDs=[first.id,second.id];
  const selection=[workLeafID(first,'left'),workLeafID(second,'left')];
  assert.throws(()=>moveWorkPagesToWork(source,target,selection),/同时选择/);
  assert.deepEqual(workPageIDs(source),[first.id,second.id]);
  assert.equal(first.pageMode,'spread');
  assert.throws(()=>removeWorkLeaves(source,selection),/同时选择/);
  assert.deepEqual(workPageIDs(source),[first.id,second.id]);
});
