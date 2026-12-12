import assert from 'node:assert/strict';
import {test} from 'node:test';
import {makeReleaseRequest, releaseTest, SITE_TARGETS, devReleaseTarget, TEST_ENV} from '../scripts/cloudbase-test-release.mjs';

const sha = 'a'.repeat(40);
const current = {Status: 'SUCCESS', StaticConfig: {
  Framework: 'other', NodeJsVersion: '22', AppPath: '/', BuildPath: '',
  CodeSource: 'github', CodeRepo: 'T0nglinziyong/shiye-journal', CodeBranch: 'test',
  StaticCmd: {InstallCmd: 'npm ci', BuildCmd: 'npm run build', DeployCmd: 'tcb hosting deploy ./dist /'},
  StaticEnv: {Variables: [
    {Key: 'VITE_SHIYE_CLOUDBASE_ENV_ID', Value: TEST_ENV},
    {Key: 'VITE_SHIYE_CLOUDBASE_PUBLISHABLE_KEY', Value: 'public-key'},
    {Key: 'SHIYE_BUILD_SHA', Value: 'old'},
  ]},
  ZipFileUrl: 'should-not-copy',
}};

test('release reuses reviewed static config and pins exact source SHA', () => {
  const request = makeReleaseRequest(current, sha);
  assert.equal(request.Source.Ref, sha);
  assert.equal(request.Source.IsPrivate, true);
  assert.equal(request.StaticConfig.AppPath, '/');
  assert.equal(request.StaticConfig.StaticEnv.Variables.find(x => x.Key === 'SHIYE_BUILD_SHA').Value, sha);
  assert.equal(request.StaticConfig.ZipFileUrl, undefined);
  assert.equal(current.StaticConfig.StaticEnv.Variables[2].Value, 'old');
});

test('release stops when target or build config differs', () => {
  assert.throws(() => makeReleaseRequest({...current, StaticConfig: {...current.StaticConfig, AppPath: '/other'}}, sha));
  assert.throws(() => makeReleaseRequest({...current, StaticConfig: {...current.StaticConfig, CodeBranch: 'main'}}, sha));
  assert.throws(() => makeReleaseRequest({...current, StaticConfig: {...current.StaticConfig, CodeRepo: 'attacker/shiye-journal'}}, sha));
  assert.throws(() => makeReleaseRequest(current, 'short'));
});

test('separate release targets pin their branch, app and site mode',()=>{
  const previewConfig={...current,StaticConfig:{...current.StaticConfig,
    AppPath:'/test',
    StaticCmd:{...current.StaticConfig.StaticCmd,DeployCmd:'tcb hosting deploy ./dist /test'}}};
  const preview=makeReleaseRequest(previewConfig,sha,SITE_TARGETS.preview);
  assert.equal(preview.ServiceName,'shiye-journal-preview');
  assert.equal(preview.StaticConfig.CodeBranch,'test');
  assert.equal(preview.StaticConfig.AppPath,'/test');
  assert.equal(preview.StaticConfig.StaticCmd.DeployCmd,'tcb hosting deploy ./dist /test');
  assert.equal(preview.StaticConfig.StaticEnv.Variables.find(x=>x.Key==='VITE_SHIYE_SITE_MODE').Value,'test');
  assert.equal(preview.StaticConfig.StaticEnv.Variables.find(x=>x.Key==='VITE_SHIYE_CLOUDBASE_FUNCTION_NAME').Value,'shiye-api-preview');
  assert.equal(SITE_TARGETS.preview.url.endsWith('.webapps.tcloudbase.com'),true);
  assert.equal(SITE_TARGETS.preview.originUrl,undefined);
  assert.equal(makeReleaseRequest({...previewConfig,StaticConfig:{...previewConfig.StaticConfig,
    CodeBranch:'feat/public-signup-site-split'}},sha,SITE_TARGETS.preview).StaticConfig.CodeBranch,'test');
  assert.throws(()=>makeReleaseRequest(current,sha,SITE_TARGETS.preview));
  assert.throws(()=>makeReleaseRequest({...previewConfig,StaticConfig:{...previewConfig.StaticConfig,AppPath:'./'}},sha,SITE_TARGETS.preview));
  assert.throws(()=>makeReleaseRequest(previewConfig,sha,SITE_TARGETS.main));
  const production=makeReleaseRequest(current,sha,SITE_TARGETS.main);
  assert.equal(production.ServiceName,'shiye-journal-test');
  assert.equal(production.StaticConfig.CodeBranch,'main');
  assert.equal(production.StaticConfig.StaticEnv.Variables.find(x=>x.Key==='VITE_SHIYE_SITE_MODE').Value,'public');
  assert.equal(production.StaticConfig.StaticEnv.Variables.find(x=>x.Key==='VITE_SHIYE_CLOUDBASE_FUNCTION_NAME').Value,'shiye-api');
  assert.equal(production.StaticConfig.StaticEnv.Variables.find(x=>x.Key==='VITE_SHIYE_ENABLE_CREATION_PREVIEW').Value,'1');
  assert.equal(production.StaticConfig.StaticEnv.Variables.find(x=>x.Key==='VITE_SHIYE_ENABLE_MATERIAL_PROCESSING').Value,'0');
  assert.throws(()=>makeReleaseRequest({...current,StaticConfig:{...current.StaticConfig,
    CodeBranch:'unreviewed'}},sha,SITE_TARGETS.main));
  const devConfig={...current,StaticConfig:{...current.StaticConfig,
    AppPath:'/dev', CodeBranch:'dev',
    StaticCmd:{...current.StaticConfig.StaticCmd,DeployCmd:'tcb hosting deploy ./dist /dev'}}};
  const dev=makeReleaseRequest(devConfig,sha,SITE_TARGETS.dev);
  assert.equal(dev.ServiceName,'shiye-journal-dev');
  assert.equal(dev.StaticConfig.CodeBranch,'dev');
  assert.equal(dev.StaticConfig.AppPath,'/dev');
  assert.equal(dev.StaticConfig.StaticEnv.Variables.find(x=>x.Key==='VITE_SHIYE_SITE_MODE').Value,'public');
  assert.equal(dev.StaticConfig.StaticEnv.Variables.find(x=>x.Key==='VITE_SHIYE_CLOUDBASE_FUNCTION_NAME').Value,'shiye-api-preview');
  assert.equal(dev.StaticConfig.StaticEnv.Variables.find(x=>x.Key==='VITE_SHIYE_ENABLE_CREATION_PREVIEW').Value,'1');
  assert.equal(dev.StaticConfig.StaticEnv.Variables.find(x=>x.Key==='VITE_SHIYE_ENABLE_MATERIAL_PROCESSING').Value,'1');
  const publicPreview=makeReleaseRequest(devConfig,sha,devReleaseTarget('production-preview'));
  assert.equal(publicPreview.StaticConfig.StaticEnv.Variables.find(x=>x.Key==='VITE_SHIYE_SITE_MODE').Value,'public');
  assert.equal(publicPreview.StaticConfig.StaticEnv.Variables.find(x=>x.Key==='VITE_SHIYE_ENABLE_CREATION_PREVIEW').Value,'1');
  assert.throws(()=>devReleaseTarget('unknown'));
  assert.equal(SITE_TARGETS.dev.url.endsWith('.webapps.tcloudbase.com'),true);
  assert.throws(()=>makeReleaseRequest(previewConfig,sha,SITE_TARGETS.dev));
});

test('release verifies live identity before reporting success', async () => {
  const actions = [];
  const fetchImpl = async (url, options) => {
    if (url.includes('version.json')) return {ok: true, json: async () => ({commit: sha, branch: 'test'})};
    const action = options.headers['X-TC-Action'];
    assert.match(options.headers.Authorization, /Credential=test-id\//);
    assert.doesNotMatch(options.headers.Authorization, /[\r\n]/);
    actions.push(action);
    if (action === 'CreateCloudApp') {
      const body = JSON.parse(options.body);
      assert.equal(body.Source.Ref, sha);
      return {ok: true, json: async () => ({Response: {VersionName: 'shiye-journal-test-025', BuildId: '25'}})};
    }
    return {ok: true, json: async () => ({Response: current})};
  };
  const result = await releaseTest({sha, secretId: 'test-id\n', secretKey: 'test-key\n', fetchImpl, wait: async () => {}});
  assert.equal(result.sha, sha);
  assert.deepEqual(actions, ['DescribeCloudAppVersion', 'CreateCloudApp', 'DescribeCloudAppVersion']);
});
