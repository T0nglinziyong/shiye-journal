import test from 'node:test';
import assert from 'node:assert/strict';
import {associateJournalMatches,classifyJournalCandidates,journalPageAnnotations} from '../src/journal-import-match.js';

test('SIFT geometry and SAM region share normalized corrected-page coordinates',()=>{
  const candidates=[{region:{x:.1,y:.2,w:.3,h:.4}},{region:{x:.6,y:.2,w:.2,h:.3}}];
  const result={width:1000,height:500,matches:[
    {assetId:'paper',score:9,suggested:true,polygon:[[100,100],[400,100],[400,300],[100,300]]}],
  regions:[{bbox:[600,100,800,250],candidates:[{assetId:'gray',score:.7}]}]};
  assert.deepEqual(associateJournalMatches(candidates,result).map(link=>
    [link.candidateIndex,link.assetId,link.suggested]),
  [[0,'paper',true],[1,'gray',false]]);
});

test('one segmented object is not assigned to two library materials',()=>{
  const candidates=[{region:{x:.2,y:.2,w:.3,h:.3}}];
  const result={width:100,height:100,matches:[
    {assetId:'a',score:10,suggested:true,polygon:[[20,20],[50,20],[50,50],[20,50]]},
    {assetId:'b',score:5,suggested:false,polygon:[[20,20],[50,20],[50,50],[20,50]]}],
  regions:[]};
  assert.deepEqual(associateJournalMatches(candidates,result).map(link=>link.assetId),['a']);
});

test('library pieces, OCR writing and circular marks stay out of new-material candidates',()=>{
  const candidates=[
    {region:{x:.1,y:.1,w:.2,h:.2},selected:true},
    {region:{x:.42,y:.12,w:.12,h:.03},selected:true},
    {region:{x:.68,y:.2,w:.04,h:.04},selected:true},
    {region:{x:.75,y:.5,w:.1,h:.14},selected:true},
    {region:{x:.751,y:.502,w:.098,h:.138},selected:true}
  ];
  const result={width:1000,height:1000,
    textBoxes:[{bbox:[420,120,540,150],text:'晴天',confidence:.85}],
    regions:[{bbox:[680,200,720,240],regularShape:'circle',rgbMedian:[140,160,180]}]};
  assert.deepEqual(classifyJournalCandidates(candidates,result,{0:'library-id'}),
    ['matched','text','shape','new','fragment']);
  const remaining=candidates.map((candidate,index)=>({...candidate,
    selected:index===0||index===3}));
  const annotations=journalPageAnnotations(remaining,result);
  assert.equal(annotations.texts.length,1);
  assert.equal(annotations.shapes.length,1);
});

test('a matched full source masks its printed words, while a colored underline becomes a shape',()=>{
  const candidates=[{region:{x:.1,y:.1,w:.06,h:.03},selected:true,matchedAssetId:'card'}];
  const result={width:1000,height:1000,pageColor:[240,240,236],
    matches:[{assetId:'card',polygon:[[100,100],[400,100],[400,360],[100,360]]}],
    textBoxes:[
      {bbox:[150,180,330,215],text:'印刷字',confidence:.95,vectorPaths:[[[0,0],[1,0],[1,1]]]},
      {bbox:[600,500,850,540],text:'手写字',confidence:.86,vectorPaths:[[[0,0],[1,0],[1,1]]]}],
    regions:[{bbox:[600,510,850,535],rgbMedian:[230,220,125],regularShape:null}]};
  const annotations=journalPageAnnotations(candidates,result);
  assert.deepEqual(annotations.texts.map(item=>item.text),['手写字']);
  assert.deepEqual(annotations.shapes.map(item=>item.kind),['highlight']);
});
