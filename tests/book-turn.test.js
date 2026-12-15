import test from 'node:test';
import assert from 'node:assert/strict';
import {turningLeaves} from '../src/book-turn.js';
test('resting spreads are flat and rapid turns never wrap through a cover',()=>{
  for(const n of [1,2,8,100]){
    for(let i=0;i<n;i++)assert.deepEqual(turningLeaves(i,n),{left:i,right:i,leaves:[]});
    for(const i of [0,n-1])assert.deepEqual(turningLeaves(i,n,1),turningLeaves(i,n));
  }
});
test('fast sweeps can show several leaves on both sides, slow ones track one leaf',()=>{
  const slow=turningLeaves(3.5,8),fast=turningLeaves(3.5,8,1);
  assert.equal(slow.leaves.length,1);
  assert.ok(fast.leaves.length>=3);
  assert.ok(fast.leaves.some(l=>l.side===1&&l.reach>.1));
  assert.ok(fast.leaves.some(l=>l.side===-1&&l.reach>.1));
});
test('reversing direction uses the same visible pages in symmetric order',()=>{
  for(let k=0;k<=700;k++){
    const x=k/100,fan=.9;
    const a=turningLeaves(x,8,fan),b=turningLeaves(7-x,8,fan);
    assert.equal(a.left,7-b.right);assert.equal(a.right,7-b.left);
    assert.equal(a.leaves.length,a.right-a.left);
    a.leaves.forEach(({face,reach},i)=>{
      assert.ok(face>=a.left&&face<=a.right);
      assert.ok(reach>=0&&reach<=1);
      if(i)assert.ok(reach<=a.leaves[i-1].reach);
    });
  }
});
