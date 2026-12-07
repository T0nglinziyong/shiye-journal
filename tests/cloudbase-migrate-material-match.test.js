import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {splitSql} from '../scripts/cloudbase-migrate-material-match.mjs';

test('material match migrations split into one function and two grant statements',async()=>{
  for(const name of ['020-material-match-shortlist.sql','021-manual-material-match.sql']){
    const source=await readFile(new URL(`../deploy/cloudbase/${name}`,import.meta.url),'utf8');
    const statements=splitSql(source);
    assert.equal(statements.length,3,name);
    assert.match(statements[0],/create or replace function/i);
    assert.match(statements[1],/revoke all on function/i);
    assert.match(statements[2],/grant execute on function/i);
  }
});
