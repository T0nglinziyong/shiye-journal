import test from 'node:test';
import assert from 'node:assert/strict';
import {createMainNavigation,mainSection} from '../src/main-navigation.js';

test('nested library Back stays in library after visiting Matching',()=>{
  const nav=createMainNavigation();
  const series={route:'series',seriesID:'all',scrollY:320};
  const detail={route:'library',seriesID:'s1',scrollY:80};
  nav.record(series);
  nav.visit(series,'library');nav.record(detail);
  nav.visit(detail,'matching');nav.record({route:'matching'});
  assert.deepEqual(nav.last('library'),detail);
  assert.deepEqual(nav.back('library'),series);
  assert.equal(nav.back('library'),null);
});

test('asset detail returns to its series detail while other main tabs retain positions',()=>{
  const nav=createMainNavigation();
  const series={route:'library',seriesID:'s1'};
  nav.visit(series,'assetDetail');
  nav.record({route:'assetDetail',seriesID:'s1',detailAssetID:'a1'});
  nav.visit({route:'assetDetail',seriesID:'s1',detailAssetID:'a1'},'works');
  assert.deepEqual(nav.back('library'),series);
  assert.equal(mainSection('import','work'),'works');
  assert.equal(mainSection('import','material'),'library');
  assert.equal(mainSection('import','match'),'library');
  assert.equal(mainSection('data'),'data');
});

test('temporary work import never becomes the works tab location or Back target',()=>{
  const nav=createMainNavigation();
  const works={route:'works',scrollY:470};
  const sheet={route:'import',importStep:'match'};
  nav.record(works);
  nav.visit(works,'import',{importMode:'work'});
  nav.record(sheet,'work');
  assert.deepEqual(nav.last('works'),works);
  nav.visit(sheet,'matching',{importMode:'work'});
  nav.record({route:'matching'});
  assert.deepEqual(nav.last('works'),works);
  nav.visit(sheet,'works',{importMode:'work'});
  assert.equal(nav.back('works'),null);
});

test('repeated import visits do not revive an earlier asset detail on Back',()=>{
  const nav=createMainNavigation();
  const library={route:'library',seriesID:'all',scrollY:360};
  const detail={route:'assetDetail',detailAssetID:'a1',seriesID:'all'};
  nav.visit(library,'assetDetail');
  assert.deepEqual(nav.back('library'),library);
  nav.record(library);
  for(let i=0;i<3;i++){
    nav.visit(library,'import',{importMode:i%2?'match':'material'});
    nav.visit({route:'import'},'library',{back:true,replaceHistory:true,importMode:i%2?'match':'material'});
    nav.record(library);
  }
  assert.equal(nav.back('library'),null);
  nav.visit(detail,'import',{importMode:'material'});
  assert.equal(nav.back('library'),null);
});

test('same-route folders keep independent scroll and expanded rows when jumping back',()=>{
  const nav=createMainNavigation();
  const root={route:'series',scrollY:940,expandedGroups:['f']};
  nav.visit(root,'series',{nested:true});
  nav.visit({...root,locationID:'f',scrollY:200},'series',{nested:true});
  assert.equal(nav.returnTo('library',s=>s.locationID==='missing'),null);
  assert.deepEqual(nav.returnTo('library',s=>!s.locationID),root);
  assert.equal(nav.back('library'),null);
});
