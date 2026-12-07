import test from 'node:test';
import assert from 'node:assert/strict';
import {journalMatchPresentation,journalMatchResultWithOverrides,reconcileJournalMatch,reliableJournalMatch} from '../src/journal-match-policy.js';

test('colour or low-evidence retrieval cannot become an automatic located match',()=>{
 const polygon=[[10,10],[60,10],[60,70],[10,70]];
 assert.equal(reliableJournalMatch({polygon,geometryScore:7,inliers:20,inlierRatio:.2,sourceCoverage:.3}),false);
 assert.equal(reliableJournalMatch({polygon,geometryScore:20,inliers:20,inlierRatio:.6,sourceCoverage:.3}),true);
 const result={matches:[
  {assetId:'strong',polygon,geometryScore:20,score:3,inliers:20,inlierRatio:.6,sourceCoverage:.3},
  {assetId:'weak',polygon,geometryScore:5.5,score:4,inliers:9,inlierRatio:.37,sourceCoverage:.06},
  {assetId:'colour',score:.9,matchSource:'segment'},
  {assetId:'noise',polygon,geometryScore:3,score:5,inliers:5,inlierRatio:.4,sourceCoverage:.02}],
  textBoxes:[{bbox:[20,20,40,30],confidence:.9},{bbox:[80,80,100,95],confidence:.9}],
  regions:[{bbox:[25,25,35,35],regularShape:'circle'},
    {bbox:[120,120,140,140],regularShape:'circle'}]};
 const view=journalMatchPresentation(result,['strong','weak','colour','noise']);
 assert.deepEqual(view.reliable.map(item=>item.assetId),['strong']);
 assert.deepEqual(view.uncertain.map(item=>item.assetId),['weak']);
 assert.deepEqual(view.textBoxes.map(item=>item.bbox),[[80,80,100,95]]);
 assert.deepEqual(view.circles.map(item=>item.bbox),[[120,120,140,140]]);
});

test('same-shape candidate with a strong colour mismatch is not selected',()=>{
 const polygon=[[10,10],[60,10],[60,70],[10,70]];
 const base={polygon,geometryScore:20,inliers:20,inlierRatio:.6,sourceCoverage:.3};
 const result={matches:[
  {assetId:'correct',...base,colorDistance:5,colorMismatch:false},
  {assetId:'wrong-colour',...base,colorDistance:80,colorMismatch:true},
  {assetId:'less-accurate-colour',...base,colorDistance:25,colorMismatch:false}]};
 const shown=journalMatchPresentation(result,['correct','wrong-colour','less-accurate-colour']);
 assert.deepEqual(shown.reliable.map(item=>item.assetId),['correct']);
 assert.deepEqual(shown.uncertain,[]);
});

test('a smaller material on a larger card keeps its own located match',()=>{
 const base={geometryScore:20,inliers:20,inlierRatio:.6,sourceCoverage:.3,colorDistance:3};
 const result={matches:[
  {assetId:'card',...base,polygon:[[0,0],[100,0],[100,100],[0,100]]},
  {assetId:'sticker',...base,polygon:[[20,20],[50,20],[50,50],[20,50]]}]};
 assert.deepEqual(journalMatchPresentation(result,['card','sticker']).reliable
   .map(item=>item.assetId),['card','sticker']);
});

test('two distinct placements of one material remain visible and review-only geometry stays optional',()=>{
 const evidence={assetId:'same',geometryScore:20,inliers:20,inlierRatio:.6,
   sourceCoverage:.3,colorDistance:3};
 const left={...evidence,polygon:[[10,10],[60,10],[60,70],[10,70]]};
 const right={...evidence,polygon:[[110,10],[160,10],[160,70],[110,70]]};
 const review={...evidence,reviewOnly:true,geometryScore:2.5,inliers:6,
   sourceCoverage:.03,polygon:[[210,10],[260,10],[260,70],[210,70]]};
 const shown=journalMatchPresentation({matches:[left,right,review]},['same']);
 assert.equal(shown.reliable.length,2);
 assert.equal(shown.uncertain.length,1);
 assert.equal(shown.uncertain[0].reviewOnly,true);
 assert.equal(reliableJournalMatch(review),false);
 const merged=reconcileJournalMatch({width:300,height:100,matches:[left]},
   {width:300,height:100,matches:[right]},
   {selected:new Set(['same']),assetIds:['same']});
 assert.equal(merged.result.matches.length,2);
 assert.deepEqual([...merged.selected],['same']);
});

test('distinctive low-texture region proposes only a manual inventory candidate',()=>{
 const result={width:1000,height:1000,matches:[],regions:[
  {bbox:[100,100,300,400],candidates:[{assetId:'blue-card',score:.82},{assetId:'gray-card',score:.64}]},
  {bbox:[500,100,700,400],candidates:[{assetId:'generic',score:.74},{assetId:'other',score:.73}]}]};
 const shown=journalMatchPresentation(result,['blue-card','gray-card','generic','other']);
 assert.deepEqual(shown.reliable,[]);
 assert.deepEqual(shown.uncertain.map(item=>item.assetId),['blue-card']);
 assert.equal(shown.uncertain[0].polygon,undefined);
});

test('a pale paper found by coarse colour retrieval stays unlocated and requires confirmation',()=>{
 const result={width:1280,height:960,matches:[{assetId:'blue-paper',score:.82}],regions:[
  {bbox:[640,320,960,640],searchKind:'colorTile',candidates:[
   {assetId:'blue-paper',score:.857},{assetId:'other',score:.669}]}]};
 const shown=journalMatchPresentation(result,['blue-paper','other']);
 assert.deepEqual(shown.reliable,[]);
 assert.deepEqual(shown.uncertain.map(item=>item.assetId),['blue-paper']);
 assert.equal(shown.uncertain[0].polygon,undefined);
 result.regions[0].candidates[0].score=.74;
 assert.equal(journalMatchPresentation(result,['blue-paper','other']).uncertain.length,0);
});

test('user-selected alternative replaces an ambiguous candidate without duplicating the source',()=>{
 const base={width:100,height:100,matches:[{assetId:'paper-a',score:.84}],regions:[
  {bbox:[10,10,80,80],searchKind:'colorTile',candidates:[
   {assetId:'paper-a',score:.84},{assetId:'paper-b',score:.81}]}]};
 const shown=journalMatchPresentation(base,['paper-a','paper-b']);
 assert.deepEqual(shown.uncertain.map(item=>item.assetId),['paper-a']);
 const replaced=journalMatchResultWithOverrides(base,{'paper-a':'paper-b'});
 assert.deepEqual(journalMatchPresentation(replaced,['paper-a','paper-b']).uncertain.map(item=>item.assetId),['paper-b']);
 assert.equal(base.matches[0].assetId,'paper-a');
});

test('local template evidence needs a strong score and a distinct location winner',()=>{
 const polygon=[[10,10],[60,10],[60,70],[10,70]];
 assert.equal(reliableJournalMatch({polygon,matchSource:'local-template',localConfidence:.99,localMargin:.05}),true);
 assert.equal(reliableJournalMatch({polygon,matchSource:'local-template',localConfidence:.88,localMargin:.5}),false);
 assert.equal(reliableJournalMatch({polygon,matchSource:'local-template',localConfidence:.99,localMargin:.002}),false);
 const view=journalMatchPresentation({matches:[
  {assetId:'strong',polygon,matchSource:'local-template',localConfidence:.99,localMargin:.05},
  {assetId:'review',polygon,matchSource:'local-template',localConfidence:.89,localMargin:.2}]},
 ['strong','review']);
 assert.deepEqual(view.reliable.map(item=>item.assetId),['strong']);
 assert.deepEqual(view.uncertain.map(item=>item.assetId),['review']);
});

test('each hand-drawn box keeps one review candidate without automatic stock selection',()=>{
 const polygon=[[10,10],[60,10],[60,70],[10,70]];
 const result={width:100,height:100,matches:Array.from({length:6},(_,manualIndex)=>({
   assetId:'same-material',score:.1,manualSuggestion:true,manualIndex,polygon,
   maskContours:[[[10,10],[60,10],[60,70],[10,70]]]})),regions:[]};
 const shown=journalMatchPresentation(result,['same-material']);
 assert.equal(shown.reliable.length,0);
 assert.deepEqual(shown.uncertain.map(item=>item.manualIndex),[0,1,2,3,4,5]);
 assert.equal(reliableJournalMatch(result.matches[0]),false);
});

test('box refinement preserves earlier locations and user choices while replacing the old box suggestion',()=>{
 const polygon=[[10,10],[60,10],[60,70],[10,70]];
 const old={width:100,height:100,pageColor:[240,230,220],matches:[
   {assetId:'found',polygon,geometryScore:20,inliers:20,inlierRatio:.6,sourceCoverage:.3},
   {assetId:'declined',polygon:[[65,10],[95,10],[95,40],[65,40]],
     geometryScore:20,inliers:20,inlierRatio:.6,sourceCoverage:.3},
   {assetId:'old-box',manualSuggestion:true,manualIndex:0,polygon}],
   regions:[{bbox:[10,10,60,70],searchKind:'segment'}]};
 const fresh={width:100,height:100,matches:[
   {assetId:'new-box',manualSuggestion:true,manualIndex:0,polygon},
   {assetId:'new-auto',polygon:[[65,50],[95,50],[95,80],[65,80]],
     geometryScore:20,inliers:20,inlierRatio:.6,sourceCoverage:.3}],regions:[]};
 const next=reconcileJournalMatch(old,fresh,{selected:new Set(['found','old-box','added']),
   inventorySelected:new Set(['found','old-box']),addedAssetIds:new Set(['added']),
   assetIds:['found','declined','old-box','new-box','new-auto','added']});
 assert.deepEqual(next.result.matches.map(item=>item.assetId),
   ['new-box','new-auto','found','declined']);
 assert.equal(next.result.matches.find(item=>item.assetId==='found').superseded,true);
 assert.deepEqual([...next.selected].sort(),['added','new-auto','old-box']);
 assert.deepEqual([...next.inventorySelected].sort(),['new-auto','old-box']);
 assert.deepEqual([...next.addedAssetIds].sort(),['added','old-box']);
 assert.equal(next.result.regions.length,1);
 assert.deepEqual(next.result.pageColor,[240,230,220]);
});

test('new server winner replaces an old asset at the same position after box refinement',()=>{
 const first={width:200,height:100,matches:[
   {assetId:'old',polygon:[[10,10],[60,10],[60,70],[10,70]],
     geometryScore:20,inliers:20,inlierRatio:.6,sourceCoverage:.3},
   {assetId:'same',polygon:[[110,10],[160,10],[160,70],[110,70]],
     geometryScore:20,inliers:20,inlierRatio:.6,sourceCoverage:.3}]};
 const next={width:200,height:100,matches:[
   {assetId:'new',manualSuggestion:true,manualIndex:0,
     polygon:[[11,10],[61,10],[61,70],[11,70]]}]};
 const reconciled=reconcileJournalMatch(first,next,{selected:new Set(['old','same']),
   inventorySelected:new Set(['old','same']),assetIds:['old','new','same']});
 assert.deepEqual(reconciled.result.matches.map(item=>item.assetId),['new','old','same']);
 assert.equal(reconciled.result.matches[1].superseded,true);
 assert.deepEqual(journalMatchPresentation(reconciled.result,['old','new','same']).uncertain
   .map(item=>item.assetId),['new']);
 assert.deepEqual([...reconciled.selected],['same']);
 assert.deepEqual([...reconciled.inventorySelected],['same']);
});
