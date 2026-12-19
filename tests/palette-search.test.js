import test from 'node:test';
import assert from 'node:assert/strict';
import {extractScheme,paletteScorer,limitPalette} from '../src/palette-search.js';
import {lab} from '../src/inventory-colors.js';

const blue=[91,144,194],red=[223,40,52],white=[255,255,255];
const point=(rgb,w=1)=>({lab:lab(rgb),w});
test('blue search rejects purple flowers and isolated specks but keeps a white label',()=>{
  const rank=paletteScorer([{rgb:blue,w:1}]);
  assert.equal(rank([point([163,118,152])]),0);
  assert.equal(rank([point(blue,.012),point(white,.988)]),0);
  assert.ok(rank([point([128,149,215],.45),point(white,.55)])>0);
  assert.equal(rank([point([130,130,130])]),0);
});
test('changing area reverses the preferred combination and rewards both colours',()=>{
  for(const w of [.25,.75]){
    const rank=paletteScorer([{rgb:blue,w},{rgb:red,w:1-w}]);
    const correct=rank([point(blue,w),point(red,1-w)]);
    assert.ok(correct>rank([point(blue,1-w),point(red,w)]));
    assert.ok(correct>rank([point(blue)]));
    assert.ok(correct>rank([point(red)]));
  }
});
test('reference palette ignores transparent padding and measures visible area',()=>{
  const data=[...blue,255,...blue,255,...blue,255,...red,255,...white,0];
  assert.deepEqual(extractScheme(data),[{rgb:blue,w:.75},{rgb:red,w:.25}]);
  assert.deepEqual(extractScheme([...white,0]),[]);
});

test('photo and restored palettes are limited to six normalized colors',()=>{
  const rgb=[blue,red,white,[0,0,0],[255,255,0],[0,255,0],[255,0,255],[0,255,255]];
  const colors=rgb.map(rgb=>({rgb,w:1/8}));
  const saved=limitPalette({colors,choice:7});
  assert.equal(saved.choice,5);
  for(const result of [saved.colors,extractScheme(rgb.flatMap(c=>[...c,255]))]){
    assert.equal(result.length,6);
    assert.ok(Math.abs(result.reduce((sum,c)=>sum+c.w,0)-1)<1e-6);
  }
});
