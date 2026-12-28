import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,readFile,writeFile,symlink,rename,rm,access,readlink} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {compatibleCreativeResources,computeHotfixPaths} from '../compute-server/resource-compat.mjs';

const exec=promisify(execFile),repo=fileURLToPath(new URL('../',import.meta.url));
const base=process.env.SHIYE_RELEASE_ROOT;
if(!base)throw Error('缺少 SHIYE_RELEASE_ROOT');
const channel=process.env.SHIYE_RELEASE_CHANNEL||'main';
if(!['main','dev'].includes(channel))throw Error('未知的计算服务发布通道');
const appURL=channel==='dev'?
  'https://shiye-journal-dev-shiye-pg-test-d1gg723f7fb356ccc.webapps.tcloudbase.com':
  'https://shiyejournal.vip';
const historyBranch=channel;
const requireFine=Boolean(process.env.SHIYE_FINE_WEIGHTS)&&process.env.SHIYE_FAST_SPLIT!=='0';
await mkdir(base,{recursive:true});
const lock=join(base,'.sync-lock');
try{await mkdir(lock);}catch(e){if(e.code==='EEXIST')process.exit(0);throw e;}
let drained=false,previous=null,switched=false;
const run=(command,args,cwd=repo)=>exec(command,args,{cwd,maxBuffer:2*1024*1024});
try{
 const response=await fetch(`${appURL}/version.json`,{cache:'no-store',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('无法核对 App 发布版本');
 const {commit}=await response.json();if(!/^[a-f0-9]{40}$/.test(commit))throw Error('App 版本无效');
 const statusPath=process.env.SHIYE_RUNTIME_STATUS;
 const status=async()=>{const s=JSON.parse(await readFile(statusPath,'utf8'));if(Date.now()-s.updatedAt>10000)throw Error('计算服务状态过期');return s;};
 const current=await status();
 const activeCommit=(await run('git',['rev-parse','HEAD'],current.root)).stdout.trim();
 let compatibleComputeHotfix=false;
 if(activeCommit!==commit){
  try{
   await run('git',['merge-base','--is-ancestor',commit,activeCommit],current.root);
   const files=(await run('git',['diff','--name-only',`${commit}..${activeCommit}`],current.root)).stdout.trim().split('\n').filter(Boolean);
   const computeOnly=files.length>0&&files.every(file=>computeHotfixPaths.has(file));
   if(computeOnly){
    const local=JSON.parse(await readFile(join(current.root,'public/creation-resources.json'),'utf8'));
    const remote=await fetch(`${appURL}/creation-resources.json`,{cache:'no-store',signal:AbortSignal.timeout(15000)});
    compatibleComputeHotfix=remote.ok&&compatibleCreativeResources(local,await remote.json());
   }
  }catch{/* An unverified hotfix must follow the regular App release. */}
 }
 if(activeCommit===commit||compatibleComputeHotfix){
  if(requireFine&&!(current.readyFineLanes>=1))throw Error('当前细分内核未就绪，请检查计算服务配置');
  console.log(compatibleComputeHotfix?'计算服务热修复与 App 资源一致，保留当前版本':'计算服务器与 App 已是同一版本');
  process.exitCode=0;
 }
 else{
  await run('git',['fetch','origin',historyBranch]);
  await run('git',['merge-base','--is-ancestor',commit,`origin/${historyBranch}`]);
  const release=join(base,commit);
  try{await access(release);}catch{await run('git',['worktree','add','--detach',release,commit]);}
  if(requireFine){
    const samRoot=process.env.SHIYE_SAM_ROOT||resolve(release,'../sam2.1-local');
    await run(join(samRoot,'.venv/bin/python'),['compute-server/build_fine.py'],release);
  }
  await run('npm',['ci'],release);
  await run(process.execPath,['scripts/build-offline-runtime.mjs'],release);
  const local=JSON.parse(await readFile(join(release,'public/creation-resources.json'),'utf8'));
  const remote=await fetch(`${appURL}/creation-resources.json`,{cache:'no-store',signal:AbortSignal.timeout(15000)});
  if(!remote.ok||(await remote.json()).version!==local.version)throw Error('App 与计算资源指纹不一致，未切换');
  await run(process.execPath,['--input-type=module','-e',"await (await import('./creative-agent/runtime/skills.mjs')).loadCreationSkills(); await (await import('./src/offline-node-preview.mjs')).loadOfflineCanvas();"],release);
  await run('systemctl',['--user','kill','--kill-whom=main','--signal=SIGUSR1','shiye-compute.service']);drained=true;
  const until=Date.now()+660000;
  for(;;){const s=await status();if(s.draining&&!s.busy)break;if(Date.now()>until)throw Error('计算任务尚未结束，保留当前版本');await delay(2000);}
  const link=join(base,'current'),temp=link+'.next';previous=await readlink(link);await rm(temp,{force:true});await symlink(release,temp);await rename(temp,link);switched=true;
  await run('systemctl',['--user','restart','shiye-compute.service']);
  const healthDeadline=Date.now()+90000;
  for(;;){await delay(1000);const s=await status();if(s.root===release&&!s.draining&&s.pid!==current.pid&&s.readySamLanes>=1&&(!requireFine||s.readyFineLanes>=1))break;if(Date.now()>healthDeadline)throw Error('新版本常驻分割模型未就绪');}
  drained=false;switched=false;
  await writeFile(join(base,'release.json'),JSON.stringify({channel,commit,resourceVersion:local.version,updatedAt:new Date().toISOString()}));
  console.log(`已同步 ${channel} App 发布版本：${commit}`);
 }
}finally{
 if(switched&&previous){const link=join(base,'current'),temp=link+'.rollback';await rm(temp,{force:true});await symlink(previous,temp);await rename(temp,link);}
 if(drained)await run('systemctl',['--user','restart','shiye-compute.service']);
 await rm(lock,{recursive:true,force:true});
}
