import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {buildCloudBaseFunctions} from './build-cloudbase-functions.mjs';
import {signCloudbaseRequest,TEST_ENV} from './cloudbase-test-release.mjs';

const functions={dev:'shiye-api-preview',main:'shiye-api'};
const sleep=ms=>new Promise(done=>setTimeout(done,ms));

export function functionCodeRequest(site,zipBase64){
  if(!Object.hasOwn(functions,site))throw Error('Unknown function release site');
  if(!zipBase64)throw Error('Function ZIP is empty');
  return {EnvId:TEST_ENV,FunctionName:functions[site],Handler:'index.main',
    InstallDependency:'TRUE',Publish:'FALSE',CodeSource:'ZipFile',Code:{ZipFile:zipBase64}};
}

export async function deployFunction({site,sha,secretId,secretKey,fetchImpl=fetch,wait=sleep}){
  if(!Object.hasOwn(functions,site))throw Error('Unknown function release site');
  if(!/^[0-9a-f]{40}$/.test(sha))throw Error('Expected full reviewed commit SHA');
  if(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()!==sha)
    throw Error('Checkout does not match the reviewed commit SHA');
  if(!secretId?.trim()||!secretKey?.trim())throw Error('Missing scoped Tencent CAM deployment credentials');
  const api=async(action,body)=>{
    const request=signCloudbaseRequest(action,body,secretId.trim(),secretKey.trim());
    const response=await fetchImpl('https://tcb.tencentcloudapi.com/',
      {method:'POST',headers:request.headers,body:request.payload});
    const data=await response.json();
    if(!response.ok||data.Response?.Error)
      throw Error(`${action} failed: ${data.Response?.Error?.Code||response.status} ${data.Response?.Error?.Message||''}`);
    if(data.Response?.SCFErrorCode)throw Error(`${action} failed: ${data.Response.SCFErrorCode} ${data.Response.SCFErrorMsg||''}`);
    return data.Response;
  };
  const identity={EnvId:TEST_ENV,FunctionName:functions[site]};
  const before=await api('GetFunction',identity);
  if(before.FunctionName!==identity.FunctionName||before.Handler!=='index.main'||
    before.Type!=='Event'||before.Runtime!=='Nodejs20.19'||before.Status!=='Active')
    throw Error('Existing CloudBase function configuration differs from the reviewed deployment');
  const {directory}=await buildCloudBaseFunctions();
  const temp=await mkdtemp(join(tmpdir(),'shiye-function-'));
  let zipBase64;
  try{
    const zip=join(temp,'function.zip');
    execFileSync('zip',['-q','-r',zip,'.'],{cwd:join(directory,'functions',functions[site])});
    zipBase64=(await readFile(zip)).toString('base64');
  }finally{await rm(temp,{recursive:true,force:true});}
  await api('UpdateFunctionCode',functionCodeRequest(site,zipBase64));
  for(let attempt=0;attempt<45;attempt++){
    await wait(4000);
    const current=await api('GetFunction',identity);
    if(current.Status==='Active'&&current.CodeResult==='failed')throw Error('Updated function code failed validation');
    if(current.Status==='Active'&&current.ModTime!==before.ModTime){
      console.log(`${identity.FunctionName} deployed from ${sha}; status Active; modified ${current.ModTime}.`);
      return {name:identity.FunctionName,sha,modifiedAt:current.ModTime};
    }
  }
  throw Error(`${identity.FunctionName} did not become Active with updated code in time`);
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  deployFunction({site:process.env.SHIYE_RELEASE_SITE,sha:process.env.GITHUB_SHA,
    secretId:process.env.TCB_DEPLOY_SECRET_ID,secretKey:process.env.TCB_DEPLOY_SECRET_KEY})
    .catch(error=>{console.error(error.message);process.exitCode=1;});
}
