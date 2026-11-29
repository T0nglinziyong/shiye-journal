import test from 'node:test';
import assert from 'node:assert/strict';
import {associateJournalMatches} from '../src/journal-import-match.js';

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
