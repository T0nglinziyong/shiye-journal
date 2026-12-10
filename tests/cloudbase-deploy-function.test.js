import test from 'node:test';
import assert from 'node:assert/strict';
import {functionCodeRequest} from '../scripts/cloudbase-deploy-function.mjs';

test('CloudBase function release only updates the selected existing function code',()=>{
  const dev=functionCodeRequest('dev','eGlw');
  const main=functionCodeRequest('main','eGlw');
  assert.equal(dev.FunctionName,'shiye-api-preview');
  assert.equal(main.FunctionName,'shiye-api');
  assert.equal(dev.Code.ZipFile,'eGlw');
  assert.equal(dev.CodeSource,'ZipFile');
  assert.equal(dev.Handler,'index.main');
  assert.equal(dev.InstallDependency,'TRUE');
  assert.equal(dev.Publish,'FALSE');
  assert.throws(()=>functionCodeRequest('test','eGlw'));
  assert.throws(()=>functionCodeRequest('dev',''));
});
