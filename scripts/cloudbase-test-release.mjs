import {createHash, createHmac} from 'node:crypto';

export const TEST_ENV = 'shiye-pg-test-d1gg723f7fb356ccc';
export const TEST_APP = 'shiye-journal-test';
export const TEST_REPO = 'https://github.com/T0nglinziyong/shiye-journal.git';
export const TEST_URL = 'https://shiye-journal-test-shiye-pg-test-d1gg723f7fb356ccc.webapps.tcloudbase.com';
export const PREVIEW_APP = 'shiye-journal-preview';
export const PREVIEW_URL = 'https://shiye-journal-preview-shiye-pg-test-d1gg723f7fb356ccc.webapps.tcloudbase.com';
export const DEV_APP = 'shiye-journal-dev';
export const DEV_URL = 'https://shiye-journal-dev-shiye-pg-test-d1gg723f7fb356ccc.webapps.tcloudbase.com';
export const SITE_TARGETS = Object.freeze({
  legacy:{envId:TEST_ENV,app:TEST_APP,branch:'test',url:TEST_URL,mode:null,deployPath:'/'},
  main:{envId:TEST_ENV,app:TEST_APP,branch:'main',url:'https://shiyejournal.vip',
    mode:'public',creationPreview:'1',previousBranch:'test',deployPath:'/'},
  preview:{envId:TEST_ENV,app:PREVIEW_APP,branch:'test',url:PREVIEW_URL,
    mode:'test',deployPath:'/test',
    previousBranch:'feat/public-signup-site-split'},
  dev:{envId:TEST_ENV,app:DEV_APP,branch:'dev',url:DEV_URL,
    mode:'public',creationPreview:'1',deployPath:'/dev'},
});
export function devReleaseTarget(mode) {
  if (!['internal','production-preview'].includes(mode))
    throw new Error('Dev release mode must be internal or production-preview.');
  return {...SITE_TARGETS.dev,creationPreview:'1'};
}
const HOST = 'tcb.tencentcloudapi.com';
const VERSION = '2018-06-08';
const RELEASE_KEYS = new Set(['Framework', 'NodeJsVersion', 'AppPath', 'BuildPath', 'StaticCmd', 'StaticEnv']);

const sha256 = value => createHash('sha256').update(value).digest('hex');
const hmac = (key, value) => createHmac('sha256', key).update(value).digest();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export function signCloudbaseRequest(action, body, secretId, secretKey, timestamp = Math.floor(Date.now() / 1000)) {
  const payload = JSON.stringify(body);
  const date = new Date(timestamp * 1000).toISOString().slice(0, 10);
  const scope = `${date}/tcb/tc3_request`;
  const canonical = `POST\n/\n\ncontent-type:application/json; charset=utf-8\nhost:${HOST}\n\ncontent-type;host\n${sha256(payload)}`;
  const toSign = `TC3-HMAC-SHA256\n${timestamp}\n${scope}\n${sha256(canonical)}`;
  const key = hmac(hmac(hmac(`TC3${secretKey}`, date), 'tcb'), 'tc3_request');
  const signature = createHmac('sha256', key).update(toSign).digest('hex');
  return {payload, headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Host': HOST,
    'X-TC-Action': action,
    'X-TC-Version': VERSION,
    'X-TC-Timestamp': String(timestamp),
    'Authorization': `TC3-HMAC-SHA256 Credential=${secretId}/${scope}, SignedHeaders=content-type;host, Signature=${signature}`,
  }};
}

export function makeReleaseRequest(version, sha, target=SITE_TARGETS.legacy) {
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error('Expected a full branch SHA.');
  if (version.Status !== 'SUCCESS' || !version.StaticConfig) throw new Error('Latest CloudBase version is not a successful static app.');
  const current = version.StaticConfig;
  if (current.AppPath !== target.deployPath || current.CodeSource !== 'github' ||
      ![target.branch,target.previousBranch].includes(current.CodeBranch)) {
    throw new Error(`Existing app path or GitHub source differs from the reviewed deployment: AppPath=${current.AppPath}, CodeSource=${current.CodeSource}, CodeBranch=${current.CodeBranch}.`);
  }
  const repo = String(current.CodeRepo || '').replace(/^https:\/\/github\.com\//i, '').replace(/\.git$/i, '');
  if (repo !== 'T0nglinziyong/shiye-journal') throw new Error('Unexpected source repository.');
  const config = Object.fromEntries(Object.entries(current).filter(([key]) => RELEASE_KEYS.has(key)));
  if (!['', '.', './', './dist', 'dist', undefined, null].includes(config.BuildPath)) throw new Error('Unexpected build path.');
  if (config.StaticCmd?.InstallCmd !== 'npm ci' || config.StaticCmd?.BuildCmd !== 'npm run build' ||
      config.StaticCmd?.DeployCmd !== `tcb hosting deploy ./dist ${target.deployPath}`) {
    throw new Error('Existing build commands differ from the reviewed deployment.');
  }
  const variables = config.StaticEnv?.Variables;
  if (!Array.isArray(variables)) throw new Error('Existing CloudBase build variables are unavailable.');
  const env = new Map(variables.map(item => [item.Key, item.Value]));
  for (const key of ['VITE_SHIYE_CLOUDBASE_ENV_ID', 'VITE_SHIYE_CLOUDBASE_PUBLISHABLE_KEY']) {
    if (!env.get(key)) throw new Error(`Required build variable ${key} is missing.`);
  }
  if (env.get('VITE_SHIYE_CLOUDBASE_ENV_ID') !== target.envId) throw new Error('Build points at another CloudBase environment.');
  if (target.mode) env.set('VITE_SHIYE_SITE_MODE',target.mode);
  env.set('VITE_SHIYE_CLOUDBASE_FUNCTION_NAME',
    ['test','dev'].includes(target.branch)?'shiye-api-preview':'shiye-api');
  env.set('VITE_SHIYE_ENABLE_CREATION_PREVIEW',target.creationPreview||'0');
  env.set('VITE_SHIYE_ENABLE_MATERIAL_PROCESSING',['dev','main'].includes(target.branch)?'1':'0');
  env.set('SHIYE_BUILD_SHA', sha);
  env.set('SHIYE_BUILD_BRANCH', target.branch);
  config.StaticEnv = {Variables: [...env].map(([Key, Value]) => ({Key, Value}))};
  config.CodeSource = 'github';
  config.CodeRepo = current.CodeRepo;
  config.CodeBranch = target.branch;
  return {
    EnvId: target.envId, ServiceName: target.app, DeployType: 'static-hosting', BuildType: 'GIT',
    StaticConfig: config,
    Source: {Type: 'git', Repo: TEST_REPO, Ref: sha, Channel: 'github', IsPrivate: true},
    ClientToken: `shiye-${target.branch}-${target.app}-${sha}`,
  };
}

export async function releaseTest({sha, secretId, secretKey, target=SITE_TARGETS.legacy,
  fetchImpl = fetch, wait = sleep}) {
  secretId = secretId?.trim();
  secretKey = secretKey?.trim();
  if (!secretId || !secretKey) throw new Error('Missing scoped Tencent CAM deployment credentials.');
  if (/[^\x21-\x7e]/.test(secretId) || /[^\x21-\x7e]/.test(secretKey)) {
    throw new Error('Tencent CAM deployment credentials contain invalid characters.');
  }
  async function api(action, body) {
    const request = signCloudbaseRequest(action, body, secretId, secretKey);
    const response = await fetchImpl(`https://${HOST}/`, {method: 'POST', headers: request.headers, body: request.payload});
    const data = await response.json();
    if (!response.ok || data.Response?.Error) {
      const error = data.Response?.Error;
      throw new Error(`${action} failed: ${error?.Code || response.status} ${error?.Message || ''}`);
    }
    return data.Response;
  }
  const lookup = {EnvId: target.envId, ServiceName: target.app, DeployType: 'static-hosting'};
  const previous = await api('DescribeCloudAppVersion', lookup);
  const request = makeReleaseRequest(previous, sha, target);
  const created = await api('CreateCloudApp', request);
  if (!created.VersionName || !created.BuildId) throw new Error('CloudBase did not return a build identity.');
  console.log(`CloudBase build ${created.VersionName} started for ${sha}.`);
  for (let attempt = 0; attempt < 120; attempt++) {
    await wait(5000);
    const build = await api('DescribeCloudAppVersion', {...lookup, VersionName: created.VersionName});
    if (build.Status === 'FAILED' || build.Status === 'CANCELLED') throw new Error(`CloudBase build ${created.VersionName}: ${build.Status}`);
    if (build.Status !== 'SUCCESS') continue;
    for (const siteUrl of [target.originUrl,target.url].filter(Boolean)) {
      let visible=false;
      for (let check = 0; check < 36; check++) {
        const response = await fetchImpl(`${siteUrl}/version.json?release=${sha}&attempt=${check}`, {headers: {'Cache-Control': 'no-cache'}});
        if (response.ok) {
          const identity = await response.json();
          if (identity.commit === sha && identity.branch === target.branch) {visible=true;break;}
        }
        await wait(5000);
      }
      if(!visible)throw new Error(`CloudBase build succeeded but ${siteUrl} did not serve ${sha}.`);
    }
    console.log(`CloudBase ${target.branch} site verified at ${sha}.`);
    return {versionName: created.VersionName, sha};
  }
  throw new Error(`CloudBase build ${created.VersionName} timed out.`);
}

if (process.argv[1] && new URL(`file://${process.argv[1]}`).href === import.meta.url) {
  const site=process.env.SHIYE_RELEASE_SITE||'legacy';
  const target=site==='dev'?devReleaseTarget(process.env.SHIYE_DEV_MODE||'internal'):SITE_TARGETS[site];
  if(!target)throw Error('Unknown release site');
  releaseTest({sha: process.env.GITHUB_SHA, secretId: process.env.TCB_DEPLOY_SECRET_ID,
    secretKey: process.env.TCB_DEPLOY_SECRET_KEY,target}).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
