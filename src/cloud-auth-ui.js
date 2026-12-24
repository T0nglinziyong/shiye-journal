import {cloudEnabled,cloudClient,prepareCloudClient,requireCloudUser} from './cloud-session.js';
import {createBackup} from './store.js';
import {checkAccountResetEpoch} from './account-reset-epoch.js';
import {eraseSiteAppData} from './account-data-wipe.js';
import {cloudApiRequest} from './cloud-api-origin.js';
import {cloudClearCache,cloudPendingLocalSummary,cloudResumeCache,
  cloudSetResetCleanupPending,cloudCloseCacheBeforeRemoteReset} from './cloud-store.js';
import {renderLoginGate,clearLoginGate} from './react-cloud-auth.jsx';
import {updateShell} from './react-shell.jsx';
import {passwordIdentifier,requestLoginOtp,verifyLoginOtp,requestEmailSignup,
  confirmEmailSignup,configuredOAuthProviders,validateNewPassword} from './cloud-auth-methods.js';
import {foregroundIsIdle,foregroundRecentlyActive} from './foreground-idle.js';
import {authStartupScreen,authRetryDelay} from './auth-startup-state.js';

const oauthProviders=configuredOAuthProviders(import.meta.env?.VITE_SHIYE_OAUTH_PROVIDERS);
const testSite=import.meta.env?.VITE_SHIYE_SITE_MODE==='test';

export async function startCloudSession(onReady){
  if(!cloudEnabled){
    document.querySelector('#app').hidden=true;
    renderLoginGate({visible:false,screen:'connection',retryReady:false,
      status:'网站配置暂不可用',onLogin:async()=>{}});
    return;
  }
  const app=document.querySelector('#app');app.hidden=true;
  let client;
  const gate={visible:false,screen:'connection',status:'正在打开你的素材库…',statusKind:'info',statusRevision:0,retryReady:false};
  let otpChallenge=null,resetChallenge=null,signupChallenge=null;
  let stopResetWatch=()=>{};
  let retryTimer=null,retryAttempt=0,connecting=null,connected=false;
  const showGate=patch=>{const next={...patch};
    if(Object.hasOwn(next,'status')){
      next.statusKind=next.error?'error':'info';
      if(next.error)next.statusRevision=gate.statusRevision+1;
    }
    delete next.error;
    Object.assign(gate,next);renderLoginGate({...gate,
    onLogin:login,onSendOtp:sendOtp,onVerifyOtp:verifyOtp,onResetPassword:resetPassword,
    onConfirmReset:confirmReset,onSignup:signup,onConfirmSignup:confirmSignup,testSite,
    onOAuth:oauthLogin,onLoginIntent,onShowLogin:onLoginIntent,oauthProviders,onRetry:retry});};
  const clearRetry=()=>{clearTimeout(retryTimer);retryTimer=null;};
  const stopRetry=()=>{clearRetry();window.removeEventListener('online',retryOnResume);
    window.removeEventListener('pageshow',retryOnResume);
    window.removeEventListener('focus',retryOnResume);
    document.removeEventListener('visibilitychange',retryOnResume);};
  const maxAutoRetries=3;
  function scheduleRetry(){
    if(connected||retryTimer||retryAttempt>=maxAutoRetries||document.hidden||navigator.onLine===false)return;
    retryTimer=setTimeout(()=>{
      retryTimer=null;
      if(document.hidden||navigator.onLine===false)return;
      void connect();
    },authRetryDelay(++retryAttempt));
  }
  function retryOnResume(event){
    if(connected||gate.screen!=='connection'||document.hidden||navigator.onLine===false)return;
    if(event.type==='online'||event.persisted||event.type==='visibilitychange')retryAttempt=0;
    if(retryAttempt>=maxAutoRetries)return;
    clearRetry();void connect();
  }
  window.addEventListener('online',retryOnResume);
  window.addEventListener('pageshow',retryOnResume);
  window.addEventListener('focus',retryOnResume);
  document.addEventListener('visibilitychange',retryOnResume);
  async function sessionState(){
    if(!client)return 'unknown';
    let timer;
    try{
      const result=await Promise.race([client.auth.getSession(),new Promise(resolve=>{
        timer=setTimeout(()=>resolve(null),5000);
      })]);
      if(result?.error||!result?.data)return 'unknown';
      return result.data?.session?'present':'absent';
    }catch{return 'unknown';}
    finally{clearTimeout(timer);}
  }
  let generation=0,renewing=null;
  // Only the SDK owns credentials. A refresh mutates its session, so let it
  // settle before starting a different login on the same client.
  async function verifyIdentity(session,current){
    const verify=()=>requireCloudUser({withAccount:true});
    try{return await verify();}
    catch(error){
      if(!current()||(error.status!==401&&error.remoteStatus!==401))throw error;
      if(session==='unknown')session=await sessionState();
      if(!current()||session!=='present'||!client.auth.refreshSession){
        if(session==='unknown')throw Object.assign(Error('会话核对未完成'),{status:503});
        throw error;
      }
      renewing??=client.auth.refreshSession().finally(()=>{renewing=null;});
      const result=await renewing;
      if(result?.error||!result?.data?.session){
        const denied=result?.error?.status===401||result?.error?.code==='invalid_grant';
        throw Object.assign(Error('登录续期未完成'),{status:denied?401:503});
      }
      if(current())return verify();
    }
  }
  function onLoginIntent(){
    if((!gate.visible&&!gate.offerLogin)||gate.screen!=='connection')return;
    // Once a user starts typing, a late response must not open the old account.
    generation++;connecting=null;clearRetry();
    showGate({screen:'login',visible:true,offerLogin:false,retryReady:false,status:''});
  }
  async function ensureClient(){
    if(renewing)await renewing.catch(()=>{});
    if(client)return;
    await prepareCloudClient();
    client=cloudClient();
  }
  function connect(afterSignIn=false){
    if(connecting)return connecting;
    clearRetry();
    if(afterSignIn)retryAttempt=0;
    let session=afterSignIn?'present':'unknown';
    const id=++generation;
    const current=()=>id===generation;
    const loginForm=()=>showGate({screen:'login',visible:true,retryReady:false,status:'请登录以继续使用拾页。'});
    showGate({screen:'connection',offerLogin:false,visible:!afterSignIn&&gate.visible,
      status:'正在恢复登录状态…',retryReady:false});
    // Slow SDK loading and session checks must not block the login form.
    const fallback=setTimeout(()=>{
      if(current()&&!gate.visible){
        if(session==='present')showGate({status:'正在恢复上次登录，无需重新输入密码。',offerLogin:true});
        else showGate({visible:true,status:'正在恢复登录状态，也可以直接登录。'});
      }
    },800);
    connecting=(async()=>{
      try{
        await ensureClient();
        if(!current())return false;
        if(!afterSignIn){
          session=await sessionState();
          if(!current())return false;
          if(session==='absent'){loginForm();return false;}
        }
        const identity=await verifyIdentity(session,current);
        if(!current())return false;
        clearTimeout(fallback);
        showGate({visible:false,offerLogin:false,status:'正在核对账号权限…'});
        await enter(identity);
        connected=true;stopRetry();
        return true;
      }catch(error){
        if(!current())return false;
        if(authStartupScreen(error)==='login'){
          if(error.status===401)loginForm();
          else showGate({screen:'login',visible:true,retryReady:false,status:error.message||'账号暂不可用',error:true});
        }else{
          const remember=session==='present'&&!gate.visible;
          showGate({screen:'connection',visible:!remember,offerLogin:remember,retryReady:true,status:navigator.onLine===false?
            '网络已断开，联网后会自动重试。':retryAttempt>=maxAutoRetries?
            '暂时无法恢复登录，请重新连接或直接登录。':remember?'正在重试恢复上次登录…':'正在重试，也可以直接登录。'});
          scheduleRetry();
        }
        return false;
      }finally{clearTimeout(fallback);if(current())connecting=null;}
    })();
    return connecting;
  }
  async function retry(){retryAttempt=0;await connect();}
  async function login(username,password){
    onLoginIntent();
    showGate({status:'正在验证账号…'});
    let signedIn=false;
    try{
      await ensureClient();
      const {error}=await client.auth.signInWithPassword({...passwordIdentifier(username),password});
      if(error){
        if(error.code==='invalid_credentials')throw Error('用户名或密码不正确');
        throw Error(error.message||'登录服务暂时不可用，请稍后重试');
      }
      signedIn=true;
      await connect(true);
    }catch(error){
      showGate({screen:signedIn?'connection':'login',visible:!signedIn,retryReady:signedIn,
        status:error.message||'登录失败，请检查网络',error:true});
    }
  }
  async function sendOtp(kind,value){
    onLoginIntent();
    otpChallenge=null;
    showGate({status:'正在发送验证码…'});
    try{
      await ensureClient();
      const verify=await requestLoginOtp(client.auth,kind,value);
      otpChallenge={kind,value:value.trim(),verify};
      showGate({status:'验证码已发送，请输入收到的验证码。'});
      return true;
    }catch(error){showGate({status:error.message||'验证码发送失败',error:true});return false;}
  }
  async function verifyOtp(kind,value,code){
    showGate({status:'正在验证验证码…'});
    let signedIn=false;
    try{
      if(!otpChallenge||otpChallenge.kind!==kind||otpChallenge.value!==value.trim())
        throw Error('登录信息已变化，请重新发送验证码');
      await verifyLoginOtp(otpChallenge.verify,code);
      otpChallenge=null;signedIn=true;
      await connect(true);
    }catch(error){showGate({screen:signedIn?'connection':'login',visible:!signedIn,retryReady:signedIn,
      status:error.message||'验证码登录失败',error:true});}
  }
  async function signup(email,password,username){
    onLoginIntent();
    if(testSite)return false;
    signupChallenge=null;
    showGate({status:'正在发送注册验证码…'});
    try{
      await ensureClient();
      const verify=await requestEmailSignup(client.auth,email,password,username);
      signupChallenge={email:email.trim(),username:username.trim(),verify};
      showGate({status:'注册验证码已发送，请查收邮件。'});
      return true;
    }catch(error){showGate({status:error.message||'注册失败',error:true});return false;}
  }
  async function confirmSignup(email,code,username){
    showGate({status:'正在创建账号…'});
    try{
      if(!signupChallenge||signupChallenge.email!==email.trim()||
        signupChallenge.username!==username.trim())throw Error('请重新获取注册验证码');
      await confirmEmailSignup(signupChallenge.verify,code);
      signupChallenge=null;
      return await connect(true);
    }catch(error){showGate({screen:'login',visible:true,retryReady:false,
      status:error.message||'注册验证失败',error:true});
      if(error.message?.startsWith('用户名需为')){
        signupChallenge=null;
        return false;
      }
    }
  }
  async function resetPassword(email){
    onLoginIntent();
    resetChallenge=null;
    showGate({status:'正在发送密码重置邮件…'});
    try{
      await ensureClient();
      const {data,error}=await client.auth.resetPasswordForEmail(email.trim());
      if(error)throw error;
      if(typeof data?.updateUser!=='function')throw Error('登录服务未返回密码重置方法');
      resetChallenge={email:email.trim(),update:data.updateUser};
      showGate({status:'重置验证码已发送，请输入验证码和新密码。'});
      return true;
    }catch(error){showGate({status:error.message||'重置邮件发送失败',error:true});return false;}
  }
  async function confirmReset(email,nonce,password){
    showGate({status:'正在更新密码…'});
    try{
      if(!resetChallenge||resetChallenge.email!==email.trim())throw Error('请重新发送重置验证码');
      validateNewPassword(password);
      const {error}=await resetChallenge.update({nonce:nonce.trim(),password});
      if(error)throw error;
      resetChallenge=null;
      showGate({status:'密码已更新，正在打开资料…'});
      await connect(true);
    }catch(error){showGate({visible:true,status:error.message||'密码重置失败',error:true});}
  }
  async function oauthLogin(provider){
    onLoginIntent();
    if(!oauthProviders.some(item=>item.id===provider))return;
    showGate({status:'正在前往第三方登录…'});
    try{
      await ensureClient();
      const {error}=await client.auth.signInWithOAuth({provider,
        options:{redirectTo:location.origin+location.pathname}});
      if(error)throw error;
    }catch(error){showGate({visible:true,status:error.message||'第三方登录暂不可用',error:true});}
  }
  showGate({});
  async function enter({user,account}){
    stopResetWatch();
    if(testSite){
      const access=await cloudApiRequest('/api/test-access',{method:'GET'});
      if(access.status===403)throw Object.assign(Error('此账号没有测试站访问权限，请使用正式站。'),{status:403});
      if(!access.ok)throw Error('暂时无法核对测试站权限，请重试连接');
    }
    const wipeOldLocalData=async()=>{
      window.dispatchEvent(new Event('shiye-account-reset-detected'));
      await cloudCloseCacheBeforeRemoteReset();
      const outcome=await eraseSiteAppData({preserveAuthentication:true});
      if(outcome.errors.length)throw Error('云端已清空，但本设备还有数据未能删除；请关闭其他拾页标签页并重试：'+
        outcome.errors.join('；'));
    };
    const preflight=()=>checkAccountResetEpoch({
      client,userId:user.id,storage:localStorage,erase:wipeOldLocalData,
      onProgress:message=>showGate({status:message})
    });
    showGate({status:'正在检查账号资料…'});
    const initialReset=await preflight();
    if(initialReset.wiped){location.reload();return;}
    cloudSetResetCleanupPending(initialReset.pending,initialReset.resetId);
    let checkingReset=false;
    const checkChangedEpoch=async()=>{
      if(checkingReset)return;
      checkingReset=true;
      try{
        const outcome=await preflight();
        if(outcome.wiped){location.reload();return;}
        cloudSetResetCleanupPending(outcome.pending,outcome.resetId);
      }catch(error){console.warn('跨设备清空核查未完成；旧同步仍已暂停',error?.message);}
      finally{checkingReset=false;}
    };
    window.addEventListener('shiye-account-epoch-changed',checkChangedEpoch);
    stopResetWatch=()=>window.removeEventListener('shiye-account-epoch-changed',checkChangedEpoch);
    let shown=false;
    const showApp=()=>{if(shown)return;shown=true;clearLoginGate();
      document.querySelector('#auth-root').hidden=true;app.hidden=false;};
    showGate({status:'正在打开本机资料…'});
    await onReady(user,{afterAccountReset:!!initialReset.resetId,onFirstView:showApp});
    showApp();
    if(initialReset.pending&&initialReset.resetId){
      const noticeKey='shiye-gc-notice-v1:'+user.id+':'+initialReset.resetId;
      let previouslyNotified=false;
      try{previouslyNotified=localStorage.getItem(noticeKey)==='1';}catch{}
      if(!previouslyNotified){
        updateShell({resetNotice:{message:'账号已重置，可正常使用。旧图片会在后台逐批回收，不影响新作品。'}});
        setTimeout(()=>updateShell({resetNotice:null}),6500);
        try{localStorage.setItem(noticeKey,'1');}catch{}
      }
    }
    // One bounded batch per idle window. The server chooses paths and Storage
    // RLS rechecks them; no large object scan runs on the browser main thread.
    const gcStamp='shiye-last-gc-check:'+user.id;
    const dayMs=24*60*60*1000;
    let gcBusy=false,gcTimer,gcResetPending=initialReset.pending;
    let lastGC=0;try{lastGC=Number(localStorage.getItem(gcStamp))||0;}catch{}
    let nextGCAt=gcResetPending?0:lastGC+dayMs;
    const queueGC=(delay=3000)=>{
      if(gcBusy||gcTimer)return;
      gcTimer=setTimeout(()=>{gcTimer=null;void runGC()},
        Math.max(delay,nextGCAt-Date.now()));
    };
    const runGC=async()=>{
      if(gcBusy||!foregroundRecentlyActive())return;
      if(!foregroundIsIdle(1800)){queueGC(10000);return;}
      gcBusy=true;
      let retryMs=dayMs;
      try{
        const response=await cloudApiRequest('/api/account-gc',{method:'POST',body:'{}'});
        if(!response.ok)throw Error('云端图片回收服务暂不可用');
        const result=await response.json();
        lastGC=Date.now();
        try{localStorage.setItem(gcStamp,String(lastGC));}catch{}
        gcResetPending=!result.resetComplete&&gcResetPending;
        cloudSetResetCleanupPending(gcResetPending,initialReset.resetId);
        // Continue only when this batch was full. A pending reset alone must
        // not cause a database request every ten seconds for days.
        retryMs=result.more?10000:dayMs;
      }catch(error){retryMs=60000;console.warn('云端图片回收待下次访问重试',error?.message);}
      finally{gcBusy=false;nextGCAt=Date.now()+retryMs;
        if(retryMs<dayMs)queueGC(retryMs);}
    };
    if(nextGCAt<=Date.now())queueGC(5000);
    const onActivity=()=>queueGC();
    window.addEventListener('focus',onActivity);
    document.addEventListener('visibilitychange',onActivity);
    for(const event of ['pointerup','keydown','scroll'])
      document.addEventListener(event,onActivity,{capture:true,passive:true});
    const onPageHide=()=>{clearTimeout(gcTimer);gcTimer=null;};
    const stopGC=()=>{
      clearTimeout(gcTimer);gcTimer=null;
      window.removeEventListener('focus',onActivity);
      document.removeEventListener('visibilitychange',onActivity);
      for(const event of ['pointerup','keydown','scroll'])
        document.removeEventListener(event,onActivity,true);
      window.removeEventListener('pageshow',onActivity);
      window.removeEventListener('pagehide',onPageHide);
    };
    window.addEventListener('pageshow',onActivity);
    // A page restored from Safari's back-forward cache must keep its account
    // reset listener and resume the GC clock. Only release the pending timer.
    window.addEventListener('pagehide',onPageHide);
    const priorStop=stopResetWatch;
    stopResetWatch=()=>{priorStop();stopGC();};
    const logout=async()=>{
      try{
        const detail={tasks:[]};
        window.dispatchEvent(new CustomEvent('shiye-flush-before-logout',{detail}));
        await Promise.all(detail.tasks);
      }catch{alert('本机暂存失败，修改还在当前页面；请先解决后再退出');return;}
      let pending;
      try{pending=await cloudPendingLocalSummary();}
      catch{alert('无法检查本机待同步资料，请先重试');return;}
      const count=pending.projects+pending.imports;
      if(count&&!confirm(`本机还有 ${count} 项待同步修改。退出登录会保留这些原稿；下次用同一账号登录后继续上传。确定退出吗？`))return;
      try{await cloudClearCache();}
      catch{alert('本机私人缓存清理失败，请重试退出');return;}
      let result;
      try{result=await client.auth.signOut();}
      catch{cloudResumeCache();alert('退出失败，请检查网络');return;}
      if(result?.error){cloudResumeCache();alert('退出失败，请检查网络');return;}
      location.reload();
    };
    const backup=async()=>{
      try{
        const blob=await createBackup({browserOnly:true}),url=URL.createObjectURL(blob),
          link=document.createElement('a');
        link.href=url;link.download='拾页本机旧资料.shiyepwa';link.click();
        setTimeout(()=>URL.revokeObjectURL(url),60000);
      }catch(error){alert('旧资料导出失败：'+error.message);}
    };
    updateShell({account:{username:account.username,isAdmin:account.is_admin===true,
      userID:user.id,client,oauthProviders,onLogout:logout,onOldBackup:backup}});
    client.auth.onAuthStateChange(event=>{
      if(event==='SIGNED_OUT'){
        app.hidden=true;void cloudClearCache().catch(console.warn).finally(()=>location.reload());
      }
    });
  }
  await connect();
}
