import test from 'node:test';
import assert from 'node:assert/strict';
import {OUTSIDE,catalogIndex,scopedAssets,storedSeriesID,libraryIndex,folderCountLabel,folderSamples,folderRecords,editFolder,moveGroups,removalPlan,resolveLibrarySelection,saveHierarchy} from '../src/library-hierarchy.js';
import {changeTrash} from '../src/trash-actions.js';
import {validateRestoredRecords} from '../src/backup-integrity.js';
import {beginSelection,syncSelectionScope,reconcileSelectedRecords} from '../src/library-selection-model.js';
const root='library-folder:r',child='library-folder:c';
const folder=(id,folderID=null)=>({id,kind:'libraryFolder',title:id,folderID});
function fixture(){
  return {folders:[folder(root),folder(child,root)],series:[{id:'s',title:'花笺',folderID:child},{id:'other',title:'无上级'}],
    assets:[{id:'a',seriesID:'s'},{id:'b',seriesID:'s'},{id:'hidden',seriesID:'s',isProjectInternal:true},
      {id:'loose'}].map(a=>({...a,staticPath:'/sample.png'})),trash:[],projects:[],blobs:[]};
}
const db={transaction:async(names,fn)=>fn({objectStore:name=>{
  assert.ok(names.includes(name));return {put:row=>assert.ok(row.id),delete:id=>assert.ok(id)};
}})};
test('selection follows the current account, deduplicates descendants and distinguishes explicit picks',()=>{
  const state=fixture(),idx=libraryIndex(state),sel={selected:new Set()};
  assert.equal(idx.parent.get('other'),null);
  beginSelection(sel,'library');sel.selected=new Set([root,child,'s']);
  syncSelectionScope(sel,'library');syncSelectionScope(sel,'series');
  const result=resolveLibrarySelection(idx,sel.selected);
  assert.deepEqual([...result.included],['a','b']);assert.equal(result.mixed,false);
  assert.deepEqual(result.roots.map(x=>x.id),[root]);
  sel.selected.add('a');
  const mixed=resolveLibrarySelection(idx,sel.selected);
  assert.equal(mixed.included.size,2);assert.equal(mixed.mixed,true);
  assert.ok(reconcileSelectedRecords(sel,{...state,folders:[]}));assert.deepEqual([...sel.selected],['s','a']);
  syncSelectionScope(sel,'works');assert.equal(sel.selected.size,0);
});
test('folder moves reject cycles, missing destinations and duplicate names',()=>{
  const state=fixture(),idx=libraryIndex(state);
  assert.throws(()=>moveGroups(idx,[state.folders[0]],child),/自身/);
  assert.throws(()=>moveGroups(idx,[state.folders[1]],'s'),/目标文件夹/);
  assert.throws(()=>editFolder(idx,{title:' '+root}),/同名/);
  assert.equal(moveGroups(idx,[state.series[0]],null)[0].folderID,null);
  const corrupt=libraryIndex({folders:[folder(child,root),folder(root,child)]});
  assert.equal(corrupt.children.get(null).length,1);
  const f=editFolder(idx,{title:'  新建  ',folderID:child});
  assert.equal(f.title,'新建');assert.deepEqual(folderRecords([{},f]),[f]);
});
test('delete and restore nested groups in one transaction, preserving assets and valid ZIP references',async()=>{
  const state=fixture(),idx=libraryIndex(state);
  const changes=removalPlan(idx,[state.folders[0],state.series[0]]);
  await saveHierarchy(db,state,changes);
  assert.equal(state.folders[0].folderID,null);
  assert.equal(state.assets.length,4);
  assert.ok(state.assets.every(a=>!a.seriesID));
  validateRestoredRecords({...state,meta:state.folders});
  state.assets[1].seriesID='other';
  await changeTrash({db,state,recover:true,ids:state.trash.map(r=>r.id)});
  assert.deepEqual(libraryIndex(state).path('s'),[root,child,'s']);
  assert.equal(state.assets[0].seriesID,'s');assert.equal(state.assets[1].seriesID,'other');
  assert.equal(state.trash.length,0);
});
test('failed writes leave the live hierarchy intact, orphaned asset restores are unassigned',async()=>{
  const state=fixture(),before=structuredClone(state);
  await assert.rejects(saveHierarchy({transaction:async()=>{throw Error('offline failure');}},state,
    removalPlan(libraryIndex(state),state.folders)));
  assert.deepEqual(state,before);
  state.trash.push({id:'t',kind:'asset',item:{id:'c',seriesID:'gone'}});
  await changeTrash({db,state,recover:true,ids:['t']});
  assert.equal(state.assets.at(-1).seriesID,null);
});
test('recover a trashed material before restoring its series',async()=>{
  const state=fixture();
  state.trash.push({id:'old',kind:'asset',item:{...state.assets[2],isProjectInternal:false}});
  await saveHierarchy(db,state,removalPlan(libraryIndex(state),[state.series[0]]));
  await changeTrash({db,state,recover:true,ids:['old']});
  assert.equal(state.assets[2].seriesID,null);
  assert.equal(state.assets[2].isProjectInternal,false);
  await changeTrash({db,state,recover:true,ids:state.trash.map(t=>t.id)});
  assert.equal(state.assets[2].seriesID,'s');
});

test('folder covers balance nested series, respect preferred assets and retain their layout',()=>{
  const state=fixture();
  state.series[0].coverAssetIDs=['hidden','b'];
  state.series[1].folderID=root;
  state.assets[3].seriesID='other';
  const index=libraryIndex(state),samples=folderSamples(index);
  assert.deepEqual(samples.get(root).map(x=>x.series.id),['other','s']);
  assert.deepEqual(samples.get(child)[0].assets.map(x=>x.id),['a','b']);
  const item=editFolder(index,{id:child,title:' 花园 ',introduction:' 手记 ',coverLayout:'single'});
  assert.equal(item.introduction,'手记');
  state.folders[1]=item;
  const next=editFolder(libraryIndex(state),{id:child,title:'新花园'});
  assert.equal(next.coverLayout,'single');
  assert.equal(next.folderID,root);
  assert.equal(editFolder(index,{title:'新建'}).coverLayout,'auto');
});
test('folder subtitles hide empty categories',()=>{
  assert.deepEqual([[0,0],[0,2],[3,0],[3,2]].map(args=>folderCountLabel(...args)),
    ['0 个系列','2 个系列','3 个文件夹','3 个文件夹，2 个系列']);
});
test('unassigned series projects loose materials once without changing their stored ownership',()=>{
  const state=fixture();
  state.outsideSettings={title:'忽略',introduction:'等归类',coverLayout:'grid'};
  state.assets.push({id:'missing',seriesID:'removed'},{id:'private',hidden:true});
  const index=catalogIndex(state),outside=index.groups.get(OUTSIDE);
  assert.equal(outside.title,'未归入系列素材');
  assert.equal(outside.introduction,'等归类');
  assert.equal(outside.coverLayout,'grid');
  assert.equal(index.children.get(null).filter(g=>g.id===OUTSIDE).length,1);
  assert.equal(index.members.has(null),false);
  assert.equal(index.parent.get('missing'),OUTSIDE);
  assert.equal(state.assets.at(-2).seriesID,'removed');
  assert.deepEqual(scopedAssets(index,null).map(a=>a.id),['a','b','loose','missing']);
  assert.deepEqual(scopedAssets(index,root).map(a=>a.id),['a','b']);
  assert.deepEqual(scopedAssets(index,'s').map(a=>a.id),['a','b']);
  assert.deepEqual(scopedAssets(index,OUTSIDE).map(a=>a.id),['loose','missing']);
  assert.deepEqual([...resolveLibrarySelection(index,new Set([OUTSIDE])).included],['loose','missing']);
  assert.throws(()=>moveGroups(index,[outside],root),/不能移动/);
  assert.throws(()=>removalPlan(index,[outside]),/不能删除/);
  assert.equal(storedSeriesID(OUTSIDE),null);
  assert.equal(storedSeriesID('s'),'s');
  state.assets[3].seriesID='s';state.assets[4].seriesID='s';
  assert.ok(!catalogIndex(state).children.get(null).some(g=>g.id===OUTSIDE));
  assert.equal(state.series.length,2);
});
