import test from 'node:test';
import assert from 'node:assert/strict';
import {project} from '../src/domain.js';
import {workPageIDs,workPages,workLeafEntries,workVisiblePages,workLeafID,
  workOverviewPages,workOverviewGroups,
  addWorkPage,addWorkOverviewPage,moveWorkPage,moveWorkOverviewGroup,removeWorkPage,compatibleWorkPageTarget,
  moveWorkPagesToWork,removeWorkLeaves,spreadHasCrossPageContent,workLinkedPagePairs,
  makeWorkPagesEditableAsSpreads,makeWorkPagesEditableAsSingles,setWorkDisplayMode,
  splitMovedCrossPageObject,splitMovedLinkedFragment} from '../src/work-pages.js';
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

test('explicit display switch merges adjacent single scenes and preserves editable cross-page layers',()=>{
  const work=project('跨页编辑',{mode:'single',ratio:'a5'}),left=work.drafts[0];
  const right=addWorkPage(work),half=left.canvas.width;
  left.layers.push({id:'left-shape',type:'shape',kind:'rectangle',x:half-20,y:100,width:30,height:30,rotation:0});
  right.layers.push({id:'right-shape',type:'shape',kind:'rectangle',x:40,y:100,width:30,height:30,rotation:0});
  work.activeDraftID=right.id;
  makeWorkPagesEditableAsSpreads(work);work.pageDisplayMode='spread';
  assert.equal(workPageIDs(work).length,1);
  const merged=workPages(work)[0];
  assert.equal(merged.pageMode,'spread');
  assert.ok(work.drafts.every(page=>page.pageMode==='spread'),
    'the merged book does not retain a single-page draft');
  assert.equal(work.activeDraftID,merged.id);assert.equal(work.activeLeafSide,'right');
  assert.equal(merged.layers.find(node=>node.id==='right-shape').x,half+40);
  const imported=importNativeProjectDocument(createNativeProjectDocument(work),[]);
  assert.equal(Object.keys(imported.pageMergeSources).length,1);
  assert.equal(workPages(imported).length,1);
  makeWorkPagesEditableAsSingles(imported);
  assert.equal(workPages(imported).length,2);
  merged.layers.find(node=>node.id==='right-shape').x=half-10;
  assert.equal(spreadHasCrossPageContent(merged),true);
  makeWorkPagesEditableAsSingles(work);
  assert.equal(workPageIDs(work).length,2,'single mode owns two single-page scenes');
  assert.deepEqual(workPages(work).map(page=>page.pageMode),['single','single']);
  assert.deepEqual(workLinkedPagePairs(work),[[left.id,right.id]]);
  makeWorkPagesEditableAsSpreads(work);
  workPages(work)[0].layers.find(node=>node.id==='right-shape').x=half+40;
  makeWorkPagesEditableAsSingles(work);
  assert.deepEqual(workPageIDs(work),[left.id,right.id]);
  assert.equal(workPages(work)[1].layers.find(node=>node.id==='right-shape').x,40);
});

test('cross-page text, material, shape and group survive single/spread display round trips unchanged',()=>{
  const examples=[
    {id:'text',type:'text',x:0,y:120,width:130,height:48,rotation:0,text:'跨页文字',fontFamily:'serif'},
    {id:'material',type:'material',x:0,y:120,width:130,height:70,rotation:0,
      assetID:'sticker',cropRect:{x:0,y:0,width:1,height:1},opacity:.75},
    {id:'shape',type:'shape',kind:'ellipse',x:0,y:120,width:130,height:70,rotation:0,
      fill:'#aabbcc'},
    {id:'group',type:'group',localTransform:[1,0,0,1,0,120],
      layoutBox:{width:130,height:70},children:[
        {id:'group-text',type:'text',x:0,y:0,width:80,height:30,rotation:0,text:'组合文字'},
        {id:'group-shape',type:'shape',kind:'rectangle',x:15,y:0,width:70,height:45,rotation:0}
      ]}
  ];
  for(const example of examples){
    const work=project('跨页往返',{mode:'spread'}),page=work.drafts[0],seam=page.canvas.width/2;
    example.type==='group'?example.localTransform[4]=seam:example.x=seam;
    page.layers=[example];
    const original=structuredClone(page),originalIDs=workPageIDs(work);
    assert.equal(spreadHasCrossPageContent(page),true,example.type);
    makeWorkPagesEditableAsSingles(work);work.pageDisplayMode='single';
    assert.equal(workPageIDs(work).length,2,example.type);
    assert.deepEqual(workPages(work).map(item=>item.pageMode),['single','single'],example.type);
    assert.deepEqual(workLinkedPagePairs(work),[[...workPageIDs(work)]],example.type);
    makeWorkPagesEditableAsSpreads(work);work.pageDisplayMode='spread';
    assert.deepEqual(workPageIDs(work),originalIDs,example.type);
    assert.deepEqual(workPages(work)[0].layers,original.layers,example.type);
    assert.deepEqual(workPages(work)[0].canvas,original.canvas,example.type);
  }
});

test('independent text, material, shape and group keep their geometry after spread/single conversion',()=>{
  const work=project('独立页面往返',{mode:'single'}),left=work.drafts[0],right=addWorkPage(work);
  const half=left.canvas.width;
  left.layers=[{id:'left-text',type:'text',x:50,y:80,width:90,height:30,rotation:0,text:'左页'}];
  right.layers=[
    {id:'right-text',type:'text',x:50,y:80,width:90,height:30,rotation:0,text:'右页'},
    {id:'right-material',type:'material',x:70,y:160,width:75,height:65,rotation:0,
      assetID:'sticker',generationBaseline:{x:70,y:160,width:75,height:65}},
    {id:'right-shape',type:'shape',kind:'rectangle',x:120,y:240,width:65,height:45,rotation:0},
    {id:'right-group',type:'group',localTransform:[1,0,0,1,130,320],
      layoutBox:{width:80,height:50},children:[
        {id:'right-group-child',type:'shape',kind:'ellipse',x:0,y:0,width:45,height:30,rotation:0}
      ]}
  ];
  const originalLeft=structuredClone(left.layers),originalRight=structuredClone(right.layers);
  makeWorkPagesEditableAsSpreads(work);work.pageDisplayMode='spread';
  assert.equal(workPages(work).length,1);
  assert.equal(workPages(work)[0].layers.find(node=>node.id==='right-material').x,half+70);
  makeWorkPagesEditableAsSingles(work);work.pageDisplayMode='single';
  assert.deepEqual(workPages(work).map(page=>page.layers),[originalLeft,originalRight]);
});

test('linked single pages survive native save, move as one unit and restore their group',()=>{
  const work=project('跨页组合',{mode:'spread'}),spread=work.drafts[0],seam=spread.canvas.width/2;
  spread.layers=[{id:'bridge-group',type:'group',localTransform:[1,0,0,1,seam,120],
    layoutBox:{width:100,height:70},children:[
      {id:'bridge-child',type:'shape',kind:'rectangle',x:0,y:0,width:60,height:40,rotation:0}
    ]}];
  const blank=addWorkPage(work,{afterID:spread.id});
  makeWorkPagesEditableAsSingles(work);work.pageDisplayMode='single';
  assert.deepEqual(workPages(work).map(page=>page.pageMode),['single','single','single']);
  const linked=workLinkedPagePairs(work)[0];
  assert.deepEqual(linked,[spread.id,workPageIDs(work)[1]]);
  assert.throws(()=>moveWorkPage(work,linked[0],2),/一起移动/);
  moveWorkOverviewGroup(work,linked[0],1);
  assert.deepEqual(workPageIDs(work),[blank.id,...linked]);
  const imported=importNativeProjectDocument(createNativeProjectDocument(work),[]);
  assert.equal(workLinkedPagePairs(imported).length,1);
  makeWorkPagesEditableAsSpreads(imported);imported.pageDisplayMode='spread';
  const restored=workPages(imported).find(page=>page.layers.some(node=>node.type==='group'));
  assert.ok(restored);
  assert.equal(restored.layers[0].children.length,1);
  assert.equal(restored.layers[0].children[0].type,'shape');
});

test('moving one linked single-page shape creates two independent pieces after confirmation',()=>{
  const work=project('跨页移动',{mode:'spread'}),spread=work.drafts[0],seam=spread.canvas.width/2;
  spread.layers=[{id:'bridge',type:'shape',kind:'rectangle',x:seam,y:100,
    width:80,height:30,rotation:0,zIndex:1}];
  makeWorkPagesEditableAsSingles(work);work.pageDisplayMode='single';
  const left=workPages(work)[0],before=structuredClone(left),after=structuredClone(left);
  after.layers[0].x-=25;
  const result=splitMovedLinkedFragment(work,before,after,'bridge');
  assert.ok(result);
  assert.equal(result.ownerID,left.id);
  assert.equal(result.left.layers.length,1);
  assert.equal(result.right.layers.length,1);
  work.drafts=work.drafts.map(page=>page.id===result.left.id?result.left:
    page.id===result.right.id?result.right:page);
  assert.deepEqual(workLinkedPagePairs(work),[]);
  makeWorkPagesEditableAsSpreads(work);
  assert.equal(workPages(work)[0].layers.length,2);
});

test('moving one visible half of a cross-page shape splits it only after the move is committed',()=>{
  const work=project('单页裁片',{mode:'spread'}),page=work.drafts[0],seam=page.canvas.width/2;
  page.layers=[{id:'bridge',type:'shape',kind:'rectangle',x:seam,y:100,
    width:80,height:30,rotation:0,zIndex:1}];
  const before=structuredClone(page),after=structuredClone(page);
  after.layers[0].x-=25;
  const result=splitMovedCrossPageObject(before,after,'bridge','left');
  assert.ok(result);
  assert.equal(before.layers.length,1,'the source remains intact for cancellation');
  assert.equal(result.draft.layers.length,2);
  work.drafts[0]=result.draft;
  makeWorkPagesEditableAsSingles(work);
  assert.equal(workPages(work).length,2);
  const left=workPages(work)[0].layers[0],right=workPages(work)[1].layers[0];
  assert.equal(left.x,seam-25);assert.equal(right.x,0);
});

test('cross-page material split keeps both physical fragments and makes the leaves independent',()=>{
  const work=project('素材跨页',{mode:'spread'}),page=work.drafts[0],seam=page.canvas.width/2;
  const asset={id:'paper',physicalWidthMM:100,physicalHeightMM:80};
  const before=structuredClone(page);
  before.layers=[{id:'material',type:'material',assetID:'paper',x:seam,y:180,
    width:180,height:120,rotation:0,zIndex:1,cropRect:null,materialMask:null}];
  const after=structuredClone(before);after.layers[0].x-=20;
  const result=splitMovedCrossPageObject(before,after,'material','left',[asset]);
  assert.ok(result);assert.equal(result.draft.layers.length,2);
  work.drafts[0]=result.draft;
  makeWorkPagesEditableAsSingles(work);
  assert.equal(workPages(work).length,2);
  assert.equal(workPages(work).flatMap(item=>item.layers).filter(node=>node.type==='material').length,2);
});

test('moving a linked material beyond the page edge still splits at the full page seam',()=>{
  const work=project('页外跨页素材',{mode:'spread'}),page=work.drafts[0],seam=page.canvas.width/2;
  const asset={id:'outside',physicalWidthMM:100,physicalHeightMM:80};
  page.layers=[{id:'outside-material',type:'material',assetID:asset.id,x:seam,
    y:page.canvas.height+200,width:180,height:120,rotation:0,zIndex:1}];
  makeWorkPagesEditableAsSingles(work);work.pageDisplayMode='single';
  const left=workPages(work)[0],before=structuredClone(left),after=structuredClone(left);
  after.layers[0].x-=20;
  const cut=splitMovedLinkedFragment(work,before,after,'outside-material',[asset]);
  assert.ok(cut);
  assert.equal(cut.left.layers.length,1);
  assert.equal(cut.right.layers.length,1);
  assert.ok(!cut.left.layers[0].pageBridge&&!cut.right.layers[0].pageBridge);
});

test('a transparent cross-page material with visible pixels on one leaf moves without a false cut',()=>{
  const work=project('透明素材',{mode:'spread'}),page=work.drafts[0],seam=page.canvas.width/2;
  const asset={id:'one-sided',physicalWidthMM:100,physicalHeightMM:80,
    sourceSilhouette:[[[[0,0],[.4,0],[.4,1],[0,1]]]]};
  page.layers=[{id:'one-sided-material',type:'material',assetID:asset.id,x:seam,
    y:180,width:180,height:120,rotation:0,zIndex:1}];
  makeWorkPagesEditableAsSingles(work);work.pageDisplayMode='single';
  const left=workPages(work)[0],before=structuredClone(left),after=structuredClone(left);
  after.layers[0].x-=20;
  const cut=splitMovedLinkedFragment(work,before,after,'one-sided-material',[asset]);
  assert.ok(cut);
  assert.equal(cut.left.layers.length,1);
  assert.equal(cut.right.layers.length,0);
  assert.equal(cut.left.layers[0].x,seam-20);
  assert.equal(cut.left.layers[0].pageBridge,undefined);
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
  makeWorkPagesEditableAsSingles(target);target.pageDisplayMode='single';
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

test('an edited cross-page fragment releases the pair without losing either object',()=>{
  const work=project('跨页片段',{mode:'spread',ratio:'a5'}),page=work.drafts[0];
  page.layers=[{id:'whole',type:'shape',kind:'rectangle',x:page.canvas.width/2,y:80,
    width:100,height:40,rotation:0}];
  makeWorkPagesEditableAsSingles(work);work.pageDisplayMode='single';
  assert.equal(workLinkedPagePairs(work).length,1);
  workPages(work)[0].layers[0].x-=40;
  assert.deepEqual(workLinkedPagePairs(work),[]);
  makeWorkPagesEditableAsSpreads(work);work.pageDisplayMode='spread';
  assert.equal(workPages(work)[0].layers.length,2);
  assert.ok(workPages(work)[0].layers.every(node=>!node.pageBridge));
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
  assert.deepEqual(workPages(target).map(item=>item.pageMode),['single','single','single']);
  assert.equal(workLinkedPagePairs(target).length,1);
  assert.equal(workLeafEntries(target).filter(leaf=>
    workLinkedPagePairs(target)[0].includes(leaf.draftID)).length,2);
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
