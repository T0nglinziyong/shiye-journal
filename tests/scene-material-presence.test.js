import test from 'node:test';
import assert from 'node:assert/strict';
import {matchingStandbyVisible,materialTouchesPaper,reconcileMatchingMaterialPresence} from '../src/scene-material-presence.js';

test('single-page dimmed half is a standby region of the same scene',()=>{
  const material={id:'m',type:'material',assetID:'a',x:150,y:50,width:40,height:40};
  const page={canvas:{width:100,height:100},layers:[material]};
  const assets=[{id:'a'}];
  assert.equal(materialTouchesPaper(page,material,assets[0]),false);
  assert.equal(reconcileMatchingMaterialPresence(page,assets),true);
  assert.equal(material.isParked,true);
  assert.equal(material.x,150,'parking must not move the scene object');
  material.x=118;
  assert.equal(reconcileMatchingMaterialPresence(page,assets),true);
  assert.equal(material.isParked,false,'even a visible sliver on paper makes it used');
  material.x=150;
  assert.equal(reconcileMatchingMaterialPresence(page,assets),true);
  assert.equal(material.isParked,true,'returning to the dimmed half restores standby');
});

test('transparent material bounds outside paper do not count as visible pixels',()=>{
  const material={id:'m',type:'material',assetID:'a',x:110,y:50,width:40,height:40};
  const page={canvas:{width:100,height:100},layers:[material]};
  assert.equal(materialTouchesPaper(page,material,{id:'a',visibleBounds:{x:.5,y:0,width:.5,height:1}}),false);
  assert.equal(materialTouchesPaper(page,material,{id:'a',visibleBounds:{x:0,y:0,width:.5,height:1}}),true);
});

test('discarded fragments stay in the tray while off-page pieces can be dragged back',()=>{
  const piece={id:'part',type:'material',assetID:'a',splitParentId:'original',
    x:50,y:50,width:30,height:30,isParked:true};
  const page={canvas:{width:100,height:100},layers:[piece]};
  assert.equal(reconcileMatchingMaterialPresence(page,[{id:'a'}]),false);
  assert.equal(matchingStandbyVisible(page,piece),false);
  piece.x=150;
  assert.equal(matchingStandbyVisible(page,piece),true);
  piece.cutHiddenByMask=true;
  assert.equal(matchingStandbyVisible(page,piece),false);
});
