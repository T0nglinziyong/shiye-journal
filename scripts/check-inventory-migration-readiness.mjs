import {execFileSync} from 'node:child_process';

const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const isInventoryCompatible=(sha)=>{
  let source;
  try{
    source=git('show',`${sha}:src/material-inventory.js`);
  }catch{
    throw Error(`Cannot inspect inventory implementation at deployed commit ${sha}`);
  }
  return source.includes('inventoryRecordTracking===true')&&
    source.includes('inventoryCountIndex(records)');
};

for(const [branch,url] of [
  ['main','https://shiyejournal.vip/version.json'],
  ['dev','https://shiye-journal-dev-shiye-pg-test-d1gg723f7fb356ccc.webapps.tcloudbase.com/version.json']]){
  const response=await fetch(`${url}?inventory-migration=${Date.now()}`,{
    headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error(`${branch} site version is unavailable`);
  const identity=await response.json();
  if(identity.branch!==branch||!(/^[0-9a-f]{40}$/).test(identity.commit))
    throw Error(`${branch} site has an invalid deployed version`);
  try{
    git('cat-file','-e',`${identity.commit}^{commit}`);
  }catch{
    git('fetch','--no-tags','--depth=1','origin',identity.commit);
  }
  if(!isInventoryCompatible(identity.commit))
    throw Error(`${branch} site cannot read record-based inventory (${identity.commit})`);
  console.log(`${branch} site supports record-based inventory at ${identity.commit}`);
}
console.log('Both deployed sites use the record-based inventory format.');
