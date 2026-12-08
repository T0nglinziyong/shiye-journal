import {pathToFileURL} from 'node:url';

export function hasVerifiedDevPush(runs,sha){
  return Array.isArray(runs)&&runs.some(run=>run.event==='push'&&
    run.head_branch==='dev'&&run.head_sha===sha&&
    run.status==='completed'&&run.conclusion==='success');
}

async function main(){
  const token=process.env.GITHUB_TOKEN;
  const repository=process.env.VERIFIED_REPOSITORY;
  const sha=process.env.VERIFIED_SHA;
  if(!token||!/^[-\w.]+\/[-\w.]+$/.test(repository||'')||
    !/^[0-9a-f]{40}$/.test(sha||''))throw Error('Missing verified deployment identity');
  const url=new URL(`https://api.github.com/repos/${repository}/actions/workflows/verify.yml/runs`);
  url.search=new URLSearchParams({event:'push',branch:'dev',head_sha:sha,per_page:'20'});
  const response=await fetch(url,{headers:{Accept:'application/vnd.github+json',
    Authorization:`Bearer ${token}`,'X-GitHub-Api-Version':'2022-11-28'},
  signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error(`Cannot verify existing push CI: HTTP ${response.status}`);
  const data=await response.json();
  if(!hasVerifiedDevPush(data.workflow_runs,sha))
    throw Error(`Dev commit ${sha} has no successful push CI; wait for it before publishing`);
  console.log(`Reusing successful push CI for ${sha}`);
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  await main();
