import test from 'node:test';
import assert from 'node:assert/strict';
import {journalMatchPresentation,reliableJournalMatch} from '../src/journal-match-policy.js';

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

test('distinctive low-texture region proposes only a manual inventory candidate',()=>{
 const result={width:1000,height:1000,matches:[],regions:[
  {bbox:[100,100,300,400],candidates:[{assetId:'blue-card',score:.82},{assetId:'gray-card',score:.64}]},
  {bbox:[500,100,700,400],candidates:[{assetId:'generic',score:.74},{assetId:'other',score:.73}]}]};
 const shown=journalMatchPresentation(result,['blue-card','gray-card','generic','other']);
 assert.deepEqual(shown.reliable,[]);
 assert.deepEqual(shown.uncertain.map(item=>item.assetId),['blue-card']);
 assert.equal(shown.uncertain[0].polygon,undefined);
});
