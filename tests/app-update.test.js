import test from 'node:test';
import assert from 'node:assert/strict';
import {registerSafeUpdate} from '../src/app-update.js';

test('an open app discovers a new version and activates it only after a manual tap and local save',async()=>{
  const names=['navigator','location','document','window','setInterval'];
  const originals=new Map(names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
  const define=(name,value)=>Object.defineProperty(globalThis,name,{configurable:true,writable:true,value});
  const workerEvents=new Map(),registrationEvents=new Map(),serviceEvents=new Map();
  const statuses=[],readiness=[],messages=[];
  let interval,checks=0,saves=0,reloads=0,now=1000000;
  const oldNow=Date.now;
  const registration={waiting:null,installing:null,
    update:async()=>{checks++;},
    addEventListener:(type,handler)=>registrationEvents.set(type,handler)};
  const worker={state:'installing',addEventListener:(type,handler)=>workerEvents.set(type,handler),
    postMessage:message=>messages.push(message)};
  try{
    Date.now=()=>now;
    define('navigator',{serviceWorker:{controller:{},register:async()=>registration,
      addEventListener:(type,handler)=>serviceEvents.set(type,handler)}});
    define('location',{protocol:'https:',reload:()=>{reloads++;}});
    const documentState={baseURI:'https://shiye.example/',visibilityState:'visible',addEventListener:()=>{}};
    define('document',documentState);
    define('window',{addEventListener:()=>{}});
    define('setInterval',handler=>{interval=handler;return 1;});
    const updater=await registerSafeUpdate({flushLocal:async()=>{saves++;},
      onReady:ready=>readiness.push(ready),onStatus:status=>statuses.push(status)});
    assert.equal(checks,1,'check once on launch');
    assert.deepEqual(readiness,[],'no update control before a new worker is ready');
    now+=5*60*1000;documentState.visibilityState='hidden';interval();
    assert.equal(checks,1,'do not poll while the app is hidden');
    documentState.visibilityState='visible';interval();
    assert.equal(checks,2,'poll again when the open app is visible');
    registration.installing=worker;
    registrationEvents.get('updatefound')();
    worker.state='installed';registration.waiting=worker;
    workerEvents.get('statechange')();
    assert.deepEqual(readiness,[true]);
    now+=5*60*1000;interval();
    assert.equal(checks,2,'do not check again while a version waits');
    await updater.activate();
    assert.equal(saves,1);
    assert.deepEqual(messages,[{type:'SHIYE_ACTIVATE_UPDATE'}]);
    assert.ok(statuses.includes('正在确认本机保存…'));
    serviceEvents.get('controllerchange')();
    assert.equal(reloads,1);
    assert.equal(readiness.at(-1),false);
  }finally{
    Date.now=oldNow;
    for(const [name,descriptor] of originals){
      if(descriptor)Object.defineProperty(globalThis,name,descriptor);
      else delete globalThis[name];
    }
  }
});
