import test from 'node:test';
import assert from 'node:assert/strict';
import {migrationPendingConflicts} from '../src/migration-outbox-guard.js';
const target=[{store:'projects',id:'legacy'},{store:'trash',id:'trash-old',original:{item:{id:'trashed-old'}}}];
const pending=id=>({record:{id},serial:1,baseRevision:1});
const batch=(id,ops)=>({record:{id,operations:ops}});
test('unrelated pending phone projects and batches do not block older account data conversion',()=>{
 const conflicts=migrationPendingConflicts(target,{
   projects:[pending('fresh')],
   imports:[batch('batch',[{store:'projects',action:'put',item:{id:'newer'}}])],
   quarantined:[pending('different-quarantined')]
 });
 assert.deepEqual(conflicts,[]);
});
test('same project, deleted-work restoration, tombstone or unknown records still block migration',()=>{
 const conflicts=migrationPendingConflicts(target,{
  projects:[pending('legacy')],
  quarantined:[pending('trashed-old')],
  imports:[batch('marker',[{store:'meta',action:'put',item:{id:'tombstone:projects:legacy'}}]),
    batch('restore',[{store:'trash',action:'put',item:{id:'other-trash',item:{id:'legacy'}}}])]
 });
 assert.equal(conflicts.length,4);
 assert.equal(migrationPendingConflicts(target,{imports:[batch('clear',[{store:'projects',action:'clear'}])]}).length,1);
 assert.equal(migrationPendingConflicts(target,{quarantined:[{record:{}}]}).length,1);
});
