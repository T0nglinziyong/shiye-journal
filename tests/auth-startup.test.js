import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {authStartupScreen,authRetryDelay} from '../src/auth-startup-state.js';

test('only an absent or forbidden account opens the login form',()=>{
  assert.equal(authStartupScreen({status:401}),'login');
  assert.equal(authStartupScreen({status:403}),'login');
  assert.equal(authStartupScreen({status:503}),'connection');
  assert.equal(authRetryDelay(1,0),1600);
  assert.equal(authRetryDelay(9,1),36000);
});

const mocks={
  './cloud-session.js':`export const cloudEnabled=true;
    export const cloudClient=()=>globalThis.__authFixture.client;
    export async function prepareCloudClient(){globalThis.__authFixture.prepares++;}
    export const requireCloudUser=()=>globalThis.__authFixture.requireUser();`,
  './store.js':`export const createBackup=async()=>new Blob();`,
  './account-reset-epoch.js':`export const checkAccountResetEpoch=async()=>({pending:false,resetId:null,wiped:false});`,
  './account-data-wipe.js':`export const eraseSiteAppData=async()=>({errors:[]});`,
  './cloud-api-origin.js':`export const cloudApiRequest=async()=>({ok:true,json:async()=>({more:false,resetComplete:true})});`,
  './cloud-store.js':`export const cloudClearCache=async()=>{};
    export const cloudPendingLocalSummary=async()=>({projects:0,imports:0});
    export const cloudResumeCache=()=>{};
    export const cloudSetResetCleanupPending=()=>{};
    export const cloudCloseCacheBeforeRemoteReset=async()=>{};`,
  './react-cloud-auth.jsx':`export const renderLoginGate=props=>{globalThis.__authFixture.gate=props;};
    export const clearLoginGate=()=>{};`,
  './react-shell.jsx':`export const updateShell=()=>{};`,
  './cloud-auth-methods.js':`export const passwordIdentifier=value=>({email:value});
    export const requestLoginOtp=async()=>{};
    export const verifyLoginOtp=async()=>{};
    export const requestEmailSignup=async()=>{};
    export const confirmEmailSignup=async()=>{};
    export const configuredOAuthProviders=()=>[];
    export const validateNewPassword=()=>{};`,
  './foreground-idle.js':`export const foregroundIsIdle=()=>false;
    export const foregroundRecentlyActive=()=>false;`
};
const entry=fileURLToPath(new URL('../src/cloud-auth-ui.js',import.meta.url));
const result=await build({entryPoints:[entry],bundle:true,write:false,format:'esm',platform:'node',
  define:{'import.meta.env':'{}'},plugins:[{name:'auth-fixtures',setup(builder){
    builder.onResolve({filter:/^\.\//},args=>args.importer===entry&&mocks[args.path]?
      {path:args.path,namespace:'auth-fixtures'}:null);
    builder.onLoad({filter:/.*/,namespace:'auth-fixtures'},args=>({contents:mocks[args.path],loader:'js'}));
  }}]});
const module=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));

function fixture(requireUser,getSession=async()=>({data:{session:null}})){
  const app={hidden:false},authRoot={hidden:false};
  globalThis.window=new EventTarget();
  globalThis.document=new EventTarget();
  document.hidden=false;
  document.querySelector=selector=>selector==='#app'?app:authRoot;
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{onLine:true}});
  globalThis.localStorage={getItem:key=>key.startsWith('shiye-last-gc-check:')?String(Date.now()):null,
    setItem:()=>{}};
  globalThis.location={reload:()=>{}};
  const state={app,authRoot,prepares:0,gate:null,requireUser,
    client:{auth:{getSession,onAuthStateChange:()=>{},signOut:async()=>({})}}};
  globalThis.__authFixture=state;
  return state;
}

test('a temporary verification failure stays on the opening screen and reconnects on network recovery',async()=>{
  let calls=0,ready=0;
  const state=fixture(async()=>{
    calls++;
    if(calls===1)throw Object.assign(Error('temporary'),{status:503});
    return {user:{id:'owner'},account:{username:'owner',is_admin:false}};
  });
  await module.startCloudSession(async(_user,{onFirstView})=>{ready++;onFirstView();});
  assert.equal(state.gate.screen,'connection');
  assert.equal(state.gate.visible,false);
  assert.equal(state.app.hidden,true);
  window.dispatchEvent(new Event('online'));
  await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(calls,2);
  assert.equal(ready,1);
  assert.equal(state.app.hidden,false);
  assert.equal(state.authRoot.hidden,true);
});

test('confirmed missing session opens login without reading private data',async()=>{
  let ready=0;
  const state=fixture(async()=>{throw Object.assign(Error('signed out'),{status:401});});
  await module.startCloudSession(async()=>{ready++;});
  assert.equal(state.gate.screen,'login');
  assert.equal(state.gate.visible,true);
  assert.equal(state.app.hidden,true);
  assert.equal(ready,0);
});

test('a failed session lookup preserves the opening screen and permits manual retry',async()=>{
  let calls=0;
  const state=fixture(async()=>{
    calls++;
    if(calls===1)throw Object.assign(Error('unconfirmed session'),{status:401});
    return {user:{id:'owner'},account:{username:'owner',is_admin:false}};
  },async()=>{throw Error('network unavailable');});
  await module.startCloudSession(async(_user,{onFirstView})=>onFirstView());
  assert.equal(state.gate.screen,'connection');
  assert.equal(state.gate.retryReady,true);
  await state.gate.onRetry();
  assert.equal(calls,2);
  assert.equal(state.app.hidden,false);
});
