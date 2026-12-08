import {execFileSync} from 'node:child_process';

const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const mainSHA=git('rev-parse','refs/remotes/origin/main');
const devSHA=git('rev-parse','HEAD');
const mainInventory=git('show',`${mainSHA}:src/material-inventory.js`);
if(!mainInventory.includes('inventoryRecordTracking===true')||
  !mainInventory.includes('inventoryCountIndex(records)'))
  throw Error('The main branch cannot read record-based inventory yet');

for(const [branch,sha,url] of [
  ['main',mainSHA,'https://shiyejournal.vip/version.json'],
  ['dev',devSHA,'https://shiye-journal-dev-shiye-pg-test-d1gg723f7fb356ccc.webapps.tcloudbase.com/version.json']]){
  const response=await fetch(`${url}?inventory-migration=${sha}`,{
    headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error(`${branch} site version is unavailable`);
  const identity=await response.json();
  if(identity.branch!==branch||identity.commit!==sha)
    throw Error(`${branch} site is not serving its current inventory-compatible commit`);
}
console.log('Both deployed sites use the record-based inventory format.');
