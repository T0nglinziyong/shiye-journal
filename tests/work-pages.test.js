import test from 'node:test';
import assert from 'node:assert/strict';
import {project} from '../src/domain.js';
import {workPageIDs,workPages,workLeafEntries,workVisiblePages,workLeafID,
  workOverviewPages,workOverviewGroups,
  addWorkPage,addWorkOverviewPage,moveWorkPage,moveWorkOverviewGroup,removeWorkPage,compatibleWorkPageTarget,
  moveWorkPagesToWork,removeWorkLeaves,spreadHasCrossPageContent,workLinkedPagePairs,
  makeWorkPagesEditableAsSpreads,setWorkDisplayMode,rememberWorkLinkedPairs} from '../src/work-pages.js';
import {createNativeProjectDocument,importNativeProjectDocument} from '../src/native-project-package.js';

test('an existing work starts with its active version as one page',()=>{
  const work=project('旧作品');
  const historical=structuredClone(work.drafts[0]);historical.id='older-version';
  work.drafts.unshift(historical);
  assert.deepEqual(workPageIDs(work),[work.activeDraftID]);
});

test('one work owns multiple editable pages without changing their physical size',()=>{
  const work=project('多页作品',{mode:'single',ratio:'a5'}),first=work.drafts[0];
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

test('adding a physical page after the left leaf keeps the spread editor canonical',()=>{
  const work=project('加页',{mode:'spread',ratio:'a5'});
  const firstID=work.drafts[0].id;
  for(let count=3;count<=9;count++){
    const anchor=workLeafID(workPages(work).at(-1),'left');
    addWorkPage(work,{afterID:anchor});
    setWorkDisplayMode(work,'spread');
    assert.equal(workLeafEntries(work).length,count);
    assert.ok(workPages(work).every(page=>page.pageMode==='spread'));
    assert.equal(workVisiblePages(work).flatMap(view=>view.leaves).length,count);
  }
  assert.ok(workPages(work).some(page=>page.id===firstID));
});

test('matching can append a full spread without overwriting a trailing virtual leaf',()=>{
  const work=project('搭配草稿',{mode:'single',ratio:'a5'});
  addWorkPage(work);addWorkPage(work);
  const original=workLeafEntries(work).map(leaf=>leaf.id);
  assert.equal(setWorkDisplayMode(work,'spread'),true);
  const last=workPageIDs(work).at(-1);
  assert.equal(workPages(work).at(-1).virtualRight,true);
  const appended=addWorkPage(work,{afterID:last,fillVirtualRight:false});
  assert.equal(appended.id!==last,true);
  appended.virtualRight=false;
  assert.equal(work.pageDisplayMode,'spread');
  assert.ok(workPages(work).every(page=>page.pageMode==='spread'));
  assert.equal(workLeafEntries(work).length,original.length+2);
  assert.equal(setWorkDisplayMode(work,'spread'),false,'reopening the active mode is fast');
});

test('single view keeps a native spread and one editable object across both leaves',()=>{
  const examples=[
    {id:'text',type:'text',x:0,y:120,width:130,height:48,rotation:0,text:'跨页文字'},
    {id:'material',type:'material',x:0,y:120,width:130,height:70,rotation:0,assetID:'sticker'},
    {id:'shape',type:'shape',kind:'ellipse',x:0,y:120,width:130,height:70,rotation:0},
    {id:'group',type:'group',localTransform:[1,0,0,1,0,120],layoutBox:{width:130,height:70},
      children:[{id:'child',type:'shape',kind:'rectangle',x:0,y:0,width:60,height:40}]}
  ];
  for(const original of examples){
    const work=project('跨页往返',{mode:'spread'}),page=work.drafts[0],seam=page.canvas.width/2;
    const node=structuredClone(original);
    if(node.type==='group')node.localTransform[4]=seam;else node.x=seam;
    page.layers=[node];const id=page.id;
    assert.equal(setWorkDisplayMode(work,'single'),true);
    assert.equal(workVisiblePages(work).length,2);
    assert.deepEqual(workPageIDs(work),[id]);
    assert.equal(workLinkedPagePairs(work).length,1);
    const active=workPages(work)[0].layers[0];
    if(active.type==='group')active.localTransform[4]+=25;else active.x+=25;
    assert.equal(setWorkDisplayMode(work,'spread'),true);
    assert.equal(workPages(work)[0].layers.length,1);
    assert.deepEqual(workPages(work)[0].layers[0],active);
    assert.equal(setWorkDisplayMode(work,'single'),true);
    assert.equal(workPages(work)[0].layers.length,1);
  }
});

test('independent single scenes merge once and single view retains their shared scene',()=>{
  const work=project('独立页面往返',{mode:'single'}),left=work.drafts[0],right=addWorkPage(work);
  right.layers=[{id:'right-text',type:'text',x:50,y:80,width:90,height:30,rotation:0,text:'右页'}];
  const half=left.canvas.width;
  setWorkDisplayMode(work,'spread');
  assert.equal(workPages(work).length,1);
  assert.equal(workPages(work)[0].layers[0].x,half+50);
  setWorkDisplayMode(work,'single');
  assert.equal(workPages(work).length,1);
  assert.equal(workPages(work)[0].layers[0].x,half+50);
  assert.equal(workVisiblePages(work).length,2);
});

test('filling a virtual right leaf materializes it in the same spread',()=>{
  const work=project('原位加页',{mode:'single'});
  setWorkDisplayMode(work,'spread');
  const page=workPages(work)[0],id=page.id;
  assert.equal(page.virtualRight,true);
  assert.equal(workLeafEntries(work).length,1);
  const added=addWorkPage(work,{afterID:workLeafID(page,'left')});
  assert.equal(added.id,id);
  assert.equal(added.virtualRight,false);
  assert.equal(workLeafEntries(work).length,2);
  assert.equal(workPageIDs(work).length,1);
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
  const source=project('原作',{mode:'single',ratio:'b6'}),target=project('目标',{mode:'single',ratio:'b6'});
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

test('spread mode keeps native spread drafts after adding and removing an odd page',()=>{
  const work=project('奇数页',{mode:'single',ratio:'a5'});
  addWorkPage(work);
  makeWorkPagesEditableAsSpreads(work);work.pageDisplayMode='spread';
  const added=addWorkPage(work,{afterID:work.activeDraftID});
  assert.equal(added.pageMode,'spread');
  assert.equal(workLeafEntries(work).length,3);
  assert.ok(workPages(work).every(page=>page.pageMode==='spread'));
  assert.ok(work.drafts.every(page=>page.pageMode==='spread'));
  removeWorkPage(work,workLeafID(added,'left'));
  assert.equal(workLeafEntries(work).length,2);
  assert.ok(workPages(work).every(page=>page.pageMode==='spread'));
});

test('cross-work move appends to an odd target without mixing page scene types',()=>{
  const source=project('来源',{mode:'single',ratio:'a5'});
  const moved=addWorkPage(source);
  const target=project('目标',{mode:'spread',ratio:'a5'});
  setWorkDisplayMode(target,'single');
  makeWorkPagesEditableAsSpreads(target);target.pageDisplayMode='spread';
  assert.equal(workLeafEntries(target).length,2);
  const single=workLeafID(target.drafts[0],'right');
  removeWorkPage(target,single);
  assert.equal(workLeafEntries(target).length,1);
  moveWorkPagesToWork(source,target,[moved.id]);
  assert.equal(workLeafEntries(target).length,2);
  assert.ok(workPages(source).every(page=>page.pageMode==='single'));
  assert.ok(workPages(target).every(page=>page.pageMode==='spread'));
  assert.ok(target.drafts.every(page=>page.pageMode==='spread'));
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
    [workLeafID(before,'left')],[workLeafID(linked,'left'),workLeafID(linked,'right')]
  ]);
  assert.equal(workOverviewPages(work).length,3);
  assert.deepEqual(workOverviewGroups(work).map(group=>group.id),[before.id,linked.id]);
  const after=addWorkOverviewPage(work,workLeafID(linked,'left'));
  assert.deepEqual(workPageIDs(work),[before.id,linked.id,after.id]);
  const inserted=addWorkOverviewPage(work,workLeafID(linked,'right'),{before:true});
  assert.deepEqual(workPageIDs(work),[before.id,inserted.id,linked.id,after.id]);
  moveWorkOverviewGroup(work,linked.id,0);
  assert.equal(workPageIDs(work)[0],linked.id);
  assert.deepEqual(workPages(work).map(page=>page.pageMode),
    workPages(work).map(()=>'spread'));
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
  assert.equal(workLeafEntries(work).length,2);
  assert.deepEqual(workPages(work).map(item=>item.pageMode),['spread']);
});

test('paper styling and a masked object confined to one leaf do not bind two pages',()=>{
  const work=project('独立页面',{mode:'spread',ratio:'a5'}),page=work.drafts[0];
  page.paperBackground={kind:'image',assetID:'paper'};
  page.layers=[{id:'local-mask',type:'shape',kind:'rectangle',x:80,y:80,
    width:60,height:40,rotation:0,vectorMask:{outer:[[0,0],[1,0],[1,1],[0,1]]}}];
  assert.equal(spreadHasCrossPageContent(page),false);
  assert.deepEqual(workLinkedPagePairs(work),[]);
});

test('cross-page pair stays linked in single browsing until the next spread switch',()=>{
  const work=project('跨页对象',{mode:'spread',ratio:'a5'}),page=work.drafts[0];
  page.layers=[{id:'whole',type:'shape',kind:'rectangle',x:page.canvas.width/2,y:80,
    width:100,height:40,rotation:0}];
  setWorkDisplayMode(work,'single');
  assert.equal(workLinkedPagePairs(work).length,1);
  page.layers[0].x=80;
  assert.equal(workLinkedPagePairs(work).length,1);
  assert.equal(workOverviewGroups(work).length,1);
  assert.equal(page.layers.length,1);
  setWorkDisplayMode(work,'spread');
  assert.deepEqual(workLinkedPagePairs(work),[]);
  assert.equal(page.layers.length,1);
});

test('a new crossing made while browsing singly is remembered after it moves off the seam',()=>{
  const work=project('新跨页',{mode:'spread',ratio:'a5'}),page=work.drafts[0];
  setWorkDisplayMode(work,'single');
  page.layers=[{id:'new-bridge',type:'shape',kind:'rectangle',x:page.canvas.width/2,
    y:80,width:90,height:40,rotation:0}];
  rememberWorkLinkedPairs(work);
  page.layers[0].x=80;
  assert.equal(workLinkedPagePairs(work).length,1);
  setWorkDisplayMode(work,'spread');
  assert.deepEqual(workLinkedPagePairs(work),[]);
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

test('a spanning scene moves as two linked native pages and restores on spread switch',()=>{
  const source=project('原作',{mode:'spread',ratio:'a5'}),target=project('目标',{mode:'single',ratio:'a5'});
  const page=source.drafts[0],seam=page.canvas.width/2;
  page.layers=[{id:'crossing',type:'shape',x:seam,y:100,width:90,height:50,rotation:0}];
  addWorkPage(source);
  const ids=[workLeafID(page,'left'),workLeafID(page,'right')];
  const moved=moveWorkPagesToWork(source,target,ids);
  assert.deepEqual(moved,[page.id]);
  assert.deepEqual(workPageIDs(source),[source.activeDraftID]);
  assert.deepEqual(workPages(source).map(item=>item.pageMode),['spread']);
  assert.deepEqual(workPages(target).map(item=>item.pageMode),['single','spread']);
  assert.equal(workLinkedPagePairs(target).length,1);
  assert.equal(workLeafEntries(target).filter(leaf=>
    workLinkedPagePairs(target)[0].includes(leaf.id)).length,2);
  makeWorkPagesEditableAsSpreads(target);target.pageDisplayMode='spread';
  assert.equal(workPages(target).find(d=>d.id===page.id).layers[0].x,seam);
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
