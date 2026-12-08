import test from 'node:test';
import assert from 'node:assert/strict';
import {hasVerifiedDevPush} from '../scripts/verify-dev-release-ci.mjs';

test('manual dev release accepts only a successful push check for its exact SHA',()=>{
  const sha='a'.repeat(40);
  const run={event:'push',head_branch:'dev',head_sha:sha,
    status:'completed',conclusion:'success'};
  assert.equal(hasVerifiedDevPush([run],sha),true);
  for(const change of [{head_sha:'b'.repeat(40)},{head_branch:'main'},
    {event:'workflow_dispatch'},{conclusion:'failure'},{status:'in_progress'}])
    assert.equal(hasVerifiedDevPush([{...run,...change}],sha),false);
  assert.equal(hasVerifiedDevPush(null,sha),false);
});
