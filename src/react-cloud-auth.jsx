import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {createPortal,flushSync} from 'react-dom';
import {StorageUsageDialog,PlatformHealthDialog,AdminStatisticsPage} from './react-admin-dialog.jsx';
import {requestIdentityBinding,confirmIdentityBinding,newPasswordHint,validateNewPassword} from './cloud-auth-methods.js';
const publicSite=import.meta.env?.VITE_SHIYE_SITE_MODE==='public';

let loginRoot;
function LoginGate({status,statusKind='info',statusRevision=0,visible,onLogin,onSendOtp,onVerifyOtp,onResetPassword,
  onConfirmReset,onSignup,onConfirmSignup,testSite=false,onOAuth,onLoginIntent,offerLogin,onShowLogin,
  oauthProviders=[],onRetry,retryReady=false}){
  const [busy,setBusy]=useState(false);
  const [mode,setMode]=useState('password');
  const [codeSent,setCodeSent]=useState(false);
  const [resetSent,setResetSent]=useState(false);
  const [signupSent,setSignupSent]=useState(false);
  const [fieldError,setFieldError]=useState(null);
  const [dismissedError,setDismissedError]=useState(false);
  useEffect(()=>setDismissedError(false),[statusRevision]);
  const selectMode=next=>{setMode(next);setCodeSent(false);setResetSent(false);setSignupSent(false);
    setFieldError(null);setDismissedError(false);};
  const serverErrorField=statusKind==='error'&&!dismissedError?
    /用户名或密码/.test(status)?null:/用户名/.test(status)?'username':/密码/.test(status)?'password':
      /邮箱|手机号/.test(status)?'identifier':/验证码/.test(status)?'code':null:null;
  const invalidField=fieldError?.name||serverErrorField;
  const fieldInvalid=name=>invalidField===name||undefined;
  const fieldMessage=name=>fieldError?.name===name?<span className="cloud-field-error" role="alert">{fieldError.message}</span>:null;
  const validationMessage=input=>{
    if(input.validity.valueMissing)return `请填写${{identifier:input.type==='email'?'邮箱':input.type==='tel'?'手机号':'账号',username:'用户名',password:'密码',code:'验证码'}[input.name]||'此项'}`;
    if(input.name==='username')return '用户名需为 6–25 位，以小写字母开头，只含小写字母、数字、- 或 _';
    if(input.type==='email')return '请输入有效的邮箱地址';
    if(input.name==='password'&&input.validity.tooShort)return `密码需为 ${newPasswordHint}`;
    return input.validationMessage||'请检查此处填写内容';
  };
  const showInvalid=event=>{
    event.preventDefault();
    const first=event.currentTarget.querySelector('input:invalid');
    if(!first)return;
    setFieldError({name:first.name,message:validationMessage(first)});
    first.focus();
  };
  const submit=async event=>{
    event.preventDefault();
    const form=event.currentTarget;
    setBusy(true);
    try{
      if(mode==='password'){
        await onLogin(form.elements.identifier.value,form.elements.password.value);
        form.elements.password.value='';
      }else if(mode==='signup'){
        if(signupSent){
          const confirmed=await onConfirmSignup(form.elements.identifier.value,form.elements.code.value,
            form.elements.username.value);
          if(confirmed===false)setSignupSent(false);
        }
        else setSignupSent(await onSignup(form.elements.identifier.value,form.elements.password.value,
          form.elements.username.value));
        if(form.elements.password)form.elements.password.value='';
      }else if(mode==='reset'){
        if(resetSent)await onConfirmReset(form.elements.identifier.value,
          form.elements.code.value,form.elements.password.value);
        else setResetSent(await onResetPassword(form.elements.identifier.value));
      }
      else if(codeSent)await onVerifyOtp(mode,form.elements.identifier.value,form.elements.code.value);
      else setCodeSent(await onSendOtp(mode,form.elements.identifier.value));
    }finally{setBusy(false);}
  };
  if(!visible)return <main className="cloud-opening" role="status" aria-live="polite">
    <div className="cloud-opening-content">
      <img className="cloud-opening-mark" src="/icon-512.png" alt=""/>
      <h1>拾页</h1>
      <p className="cloud-opening-tagline">把喜欢的素材，慢慢拾起来</p>
      <span className="cloud-opening-rule" aria-hidden="true"/>
      <p className="cloud-opening-status">{status||'正在打开你的素材库…'}</p>
      {retryReady?<button className="cloud-opening-retry" type="button" disabled={busy}
        onClick={async()=>{setBusy(true);try{await onRetry();}finally{setBusy(false);}}}>立即重试</button>:null}
      {offerLogin?<button type="button" className="cloud-opening-switch" onClick={onShowLogin}>使用其他账号登录</button>:null}
    </div>
  </main>;
  return <main className="cloud-login">
    <section className="panel"><h1>{mode==='signup'?'注册拾页':testSite?'登录拾页测试站':'登录拾页'}</h1>
      <p>{testSite?'测试站仅供已授权用户使用。':'注册后即可使用自己的素材库与服务器分割功能。'}</p>
      <form data-login hidden={!visible} onFocusCapture={onLoginIntent} onPointerDownCapture={onLoginIntent} onSubmit={submit} onInvalid={showInvalid}
        onInputCapture={()=>{onLoginIntent?.();setFieldError(null);setDismissedError(true);}}>
        {mode!=='signup'&&<div className="cloud-login-modes" role="tablist" aria-label="登录方式">
          {[['password','密码'],['email','邮箱验证码'],['phone','短信验证码']].map(([id,label])=><button
            key={id} type="button" role="tab" aria-selected={mode===id} disabled={busy}
            onClick={()=>selectMode(id)}>{label}</button>)}
        </div>}
        <label>{mode==='email'||mode==='reset'||mode==='signup'?'邮箱':mode==='phone'?'手机号':'用户名 / 邮箱 / 手机号'}
          <input name="identifier" type={mode==='email'||mode==='reset'||mode==='signup'?'email':mode==='phone'?'tel':'text'}
            autoComplete={mode==='phone'?'tel':mode==='email'||mode==='reset'||mode==='signup'?'email':'username'} required
            aria-invalid={fieldInvalid('identifier')}
            onChange={()=>{setCodeSent(false);setResetSent(false);setSignupSent(false);}}/>{fieldMessage('identifier')}</label>
        {mode==='signup'?<label>用户名（6–25 位，以小写字母开头，注册后不可更改）<input name="username" type="text" autoComplete="username"
          minLength="6" maxLength="25" pattern="[a-z][a-z0-9_-]{5,24}" required
          readOnly={signupSent} aria-invalid={fieldInvalid('username')}
          title="6–25 位，以小写字母开头，只含小写字母、数字、- 或 _"/>{fieldMessage('username')}</label>:null}
        {mode==='password'?<label>密码<input name="password" type="password"
          autoComplete="current-password" required aria-invalid={fieldInvalid('password')}/>{fieldMessage('password')}</label>:null}
        {(mode==='email'||mode==='phone')&&codeSent?<label>验证码<input name="code"
          inputMode="numeric" autoComplete="one-time-code" required aria-invalid={fieldInvalid('code')}/>{fieldMessage('code')}</label>:null}
        {mode==='reset'&&resetSent?<><label>邮件验证码<input name="code" inputMode="numeric"
          autoComplete="one-time-code" required aria-invalid={fieldInvalid('code')}/>{fieldMessage('code')}</label><label>新密码（{newPasswordHint}）
          <input name="password" type="password" minLength="12" maxLength="64" autoComplete="new-password" required
            aria-invalid={fieldInvalid('password')}/>{fieldMessage('password')}</label></>:null}
        {mode==='signup'&&!signupSent?<label>密码（{newPasswordHint}）<input name="password" type="password"
          minLength="12" maxLength="64" autoComplete="new-password" required aria-invalid={fieldInvalid('password')}/>{fieldMessage('password')}</label>:null}
        {mode==='signup'&&signupSent?<label>邮件验证码<input name="code" inputMode="numeric"
          autoComplete="one-time-code" required aria-invalid={fieldInvalid('code')}/>{fieldMessage('code')}</label>:null}
        <button className="btn primary" type="submit" disabled={busy}>
          {busy?'请稍候…':mode==='signup'?(signupSent?'验证并注册':'发送注册验证码'):
            mode==='reset'?(resetSent?'重置密码':'发送重置验证码'):
            mode==='password'?'登录':codeSent?'验证并登录':'发送验证码'}</button>
        {(mode==='email'||mode==='phone')&&codeSent?<button className="btn" type="button"
          disabled={busy} onClick={()=>setCodeSent(false)}>重新发送</button>:null}
        {mode==='password'?<button className="cloud-login-link" type="button" onClick={()=>selectMode('reset')}>忘记密码？</button>:null}
        {mode==='reset'?<button className="cloud-login-link" type="button" onClick={()=>selectMode('password')}>返回登录</button>:null}
        {mode==='signup'?<button className="cloud-login-link" type="button" onClick={()=>selectMode('password')}>返回登录</button>:null}
        {!testSite&&mode==='password'?<button className="cloud-login-link" type="button"
          onClick={()=>selectMode('signup')}>注册新账号</button>:null}
      </form>{!fieldError&&!(statusKind==='error'&&dismissedError)?<p key={statusKind==='error'?statusRevision:'status'}
        className={statusKind==='error'?'cloud-login-error':undefined}
        role={statusKind==='error'?'alert':'status'}>{status}</p>:null}
      {visible&&retryReady?<button className="cloud-login-link" type="button"
        disabled={busy} onClick={onRetry}>重新连接</button>:null}
      {visible&&oauthProviders.length?<div className="cloud-login-oauth"><p>其他已绑定的登录方式</p>
        {oauthProviders.map(provider=><button className="btn" type="button" key={provider.id}
          disabled={busy} onClick={()=>onOAuth(provider.id)}>{provider.label}登录</button>)}
      </div>:null}
    </section>
  </main>;
}
export function renderLoginGate(props){
  const host=document.querySelector('#auth-root');host.hidden=false;
  loginRoot??=createRoot(host);
  loginRoot.render(<LoginGate key={props.visible?'login':'opening'} {...props}/>);
}
export function clearLoginGate(){if(loginRoot)flushSync(()=>loginRoot.render(null));}

function AuthDialog({title,onClose,children,footer}){
  useEffect(()=>{
    const escape=event=>{if(event.key==='Escape')onClose();};
    document.addEventListener('keydown',escape);
    return ()=>document.removeEventListener('keydown',escape);
  },[onClose]);
  return createPortal(<div className="cloud-admin-backdrop"
    onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}>
    <section className={`cloud-password-panel ${publicSite?'cloud-account-panel':''}`} role="dialog" aria-modal="true" aria-label={title}>
      <h2>{title}</h2><div className="cloud-account-panel-body">{children}</div>{footer}
    </section>
  </div>,document.body);
}
function PasswordDialog({client,onClose,inline=false}){
  const [status,setStatus]=useState(''),[busy,setBusy]=useState(false);
  const submit=async event=>{
    event.preventDefault();const form=event.currentTarget;
    const old=form.elements.old.value,next=form.elements.next.value,
      confirmation=form.elements.confirm.value;
    if(next!==confirmation){setStatus('两次输入的新密码不一致');return;}
    if(next===old){setStatus('新密码不能与当前密码相同');return;}
    try{validateNewPassword(next);}catch(error){setStatus(error.message);return;}
    setBusy(true);setStatus('正在核对当前密码…');
    try{
      const changed=await client.auth.resetPasswordForOld({old_password:old,new_password:next});
      if(changed.error)throw changed.error;
      form.reset();setStatus('密码已更新');setTimeout(onClose,900);
    }catch(error){setStatus(error.message||'修改失败，请稍后重试');}
    finally{setBusy(false);}
  };
  const content=<form onSubmit={submit}>
    <label>当前密码<input name="old" type="password" autoComplete="current-password" required autoFocus/></label>
    <label>新密码（{newPasswordHint}）<input name="next" type="password" autoComplete="new-password" minLength="12" maxLength="64" required/></label>
    <label>确认新密码<input name="confirm" type="password" autoComplete="new-password" minLength="12" maxLength="64" required/></label>
    <p role="status">{status}</p><div className="cloud-dialog-actions">
      {!inline?<button type="button" className="btn" onClick={onClose}>取消</button>:null}
      <button type="submit" className="btn primary" disabled={busy}>更新密码</button>
    </div>
  </form>;
  return inline?content:<AuthDialog title="修改密码" onClose={onClose}>{content}</AuthDialog>;
}
function AccountIdentityDialog({account,onClose,inline=false}){
  const [user,setUser]=useState(null),[status,setStatus]=useState('正在读取登录身份…');
  const [mode,setMode]=useState(null),[challenge,setChallenge]=useState(null);
  const [busy,setBusy]=useState(false);
  const auth=account.client.auth;
  const refresh=async()=>{
    const {data,error}=await auth.getUser();
    if(error)throw error;
    setUser(data?.user||null);
  };
  useEffect(()=>{let alive=true;
    void auth.getUser().then(({data,error})=>{
      if(!alive)return;
      if(error)throw error;
      setUser(data?.user||null);setStatus('');
    }).catch(error=>{if(alive)setStatus(error.message||'身份资料暂不可用');});
    return ()=>{alive=false;};
  },[auth]);
  const providers=(Array.isArray(user?.app_metadata?.providers)?user.app_metadata.providers:[])
    .filter(provider=>!['cloudbase','email','phone','password'].includes(provider));
  const chooseMode=next=>{setMode(next);setChallenge(null);setStatus('');};
  const bind=async event=>{
    event.preventDefault();
    const form=event.currentTarget;
    setBusy(true);setStatus(challenge?'正在验证…':'正在发送验证码…');
    try{
      if(challenge){
        await confirmIdentityBinding(challenge,form.elements.code.value);
        await refresh();setChallenge(null);setMode(null);setStatus('绑定成功，可以使用此方式登录。');
      }else{
        const next=await requestIdentityBinding(auth,mode,form.elements.identifier.value);
        if(next.complete){
          await refresh();setMode(null);setStatus('绑定成功，可以使用此方式登录。');
        }else{setChallenge(next);setStatus('验证码已发送，请输入收到的验证码。');}
      }
    }catch(error){setStatus(error.message||'绑定失败，请稍后重试');}
    finally{setBusy(false);}
  };
  const link=async provider=>{
    setBusy(true);setStatus('正在连接第三方身份…');
    try{
      const {error}=await auth.linkIdentity({provider});
      if(error)throw error;
      await refresh();setStatus('第三方身份已绑定。');
    }catch(error){setStatus(error.message||'第三方身份绑定失败');}
    finally{setBusy(false);}
  };
  const content=<>
    <div className="cloud-identity-intro"><span className="cloud-account-avatar" aria-hidden="true">{account.username?.slice(0,1).toLocaleUpperCase()||'拾'}</span>
      <div><strong>{account.username}</strong><small>管理可以登录此账号的方式</small></div></div>
    {user?<>
      <div className="cloud-identity-row"><span><small>电子邮箱</small><strong>{user.email||'未绑定'}</strong></span>
        <button className="btn" type="button" disabled={busy} onClick={()=>chooseMode('email')}>{user.email?'更换':'绑定'}</button></div>
      <div className="cloud-identity-row"><span><small>手机号</small><strong>{user.phone||'未绑定'}</strong></span>
        <button className="btn" type="button" disabled={busy} onClick={()=>chooseMode('phone')}>{user.phone?'更换':'绑定'}</button></div>
      {providers.length||account.oauthProviders?.length?<p>其他登录方式：{providers.length?providers.join('、'):'尚未绑定'}</p>:null}
      {account.oauthProviders?.filter(provider=>!providers.includes(provider.id)).map(provider=><button
        key={provider.id} className="btn" type="button" disabled={busy}
        onClick={()=>void link(provider.id)}>绑定{provider.label}</button>)}
      <p className="cloud-identity-hint">绑定邮箱或手机号后，也可以使用验证码登录此账号。</p>
    </>:null}
    {mode?<form className="cloud-identity-form" onSubmit={bind}>
      <label>{mode==='email'?'新邮箱':'新手机号'}<input name="identifier"
        type={mode==='email'?'email':'tel'} autoComplete={mode==='email'?'email':'tel'}
        disabled={busy||!!challenge} required onChange={()=>setChallenge(null)}/></label>
      {challenge?<label>验证码<input name="code" inputMode="numeric"
        autoComplete="one-time-code" disabled={busy} required/></label>:null}
      <div className="cloud-dialog-actions">{!inline?<button className="btn" type="button"
        disabled={busy} onClick={()=>chooseMode(null)}>取消</button>:null}
        <button className="btn primary" type="submit" disabled={busy}>{challenge?'验证并绑定':'发送验证码'}</button></div>
    </form>:null}
    <p role="status">{status}</p>
    {!inline?<div className="cloud-dialog-actions"><button className="btn" type="button" onClick={onClose}>关闭</button></div>:null}
  </>;
  return inline?content:<AuthDialog title="账号与登录方式" onClose={onClose}>{content}</AuthDialog>;
}
export function CloudAccountMenu({account}){
  const [open,setOpen]=useState(false),[dialog,setDialog]=useState(null),host=useRef(null);
  useEffect(()=>{
    if(!open)return;
    const outside=event=>{if(!host.current?.contains(event.target))setOpen(false);};
    const escape=event=>{if(event.key==='Escape')setOpen(false);};
    document.addEventListener('pointerdown',outside);
    document.addEventListener('keydown',escape);
    return ()=>{document.removeEventListener('pointerdown',outside);
      document.removeEventListener('keydown',escape);};
  },[open]);
  const choose=callback=>{setOpen(false);callback();};
  if(publicSite)return <div className="cloud-account cloud-account-public" ref={host}>
    <button type="button" className="cloud-account-trigger" aria-label={`账号：${account.username}`}
      onClick={()=>setDialog('overview')}><span className="cloud-account-avatar" aria-hidden="true">{account.username?.slice(0,1).toLocaleUpperCase()||'拾'}</span><span className="cloud-account-trigger-name">{account.username}</span></button>
    {dialog==='admin'?<AdminStatisticsPage onClose={()=>setDialog('overview')}/>:dialog?<AuthDialog title={dialog==='overview'?'我的账号':dialog==='identity'?'登录与绑定':
      dialog==='storage'?'资料概览':'修改密码'} onClose={()=>setDialog(null)}
      footer={<div className="cloud-account-footer"><button type="button" className="btn"
        onClick={()=>setDialog(dialog==='overview'?null:'overview')}>{dialog==='overview'?'关闭':'返回'}</button>
        {dialog==='overview'?<button type="button" className="btn" data-logout
          onClick={()=>{setDialog(null);account.onLogout();}}>退出登录</button>:null}</div>}>
      {dialog==='overview'?<>
      <div className="cloud-identity-intro"><span className="cloud-account-avatar" aria-hidden="true">{account.username?.slice(0,1).toLocaleUpperCase()||'拾'}</span>
        <div><strong>{account.username}</strong><small>你的素材和设置会随账号同步</small></div></div>
      <div className="cloud-account-options">
        <button type="button" onClick={()=>setDialog('identity')}><span><strong>登录与绑定</strong><small>邮箱、手机号和其他登录方式</small></span><b aria-hidden="true">›</b></button>
        <button type="button" onClick={()=>setDialog('storage')}><span><strong>资料概览</strong><small>查看素材、图片与云端文件用量</small></span><b aria-hidden="true">›</b></button>
        <button type="button" onClick={()=>setDialog('password')}><span><strong>修改密码</strong><small>更新当前账号的登录密码</small></span><b aria-hidden="true">›</b></button>
        {account.username==='lzy'?<button type="button" onClick={()=>setDialog('admin')}><span><strong>管理员统计</strong><small>查看各账号素材与库存汇总</small></span><b aria-hidden="true">›</b></button>:null}
      </div></>:dialog==='password'?<PasswordDialog client={account.client} onClose={()=>setDialog('overview')} inline/>:
        dialog==='identity'?<AccountIdentityDialog account={account} onClose={()=>setDialog('overview')} inline/>:
        <StorageUsageDialog onClose={()=>setDialog('overview')} inline/>}
    </AuthDialog>:null}
  </div>;
  return <div className="cloud-account" ref={host}>
    <button type="button" className="btn mini" aria-expanded={open}
      aria-controls="cloud-account-menu" onClick={()=>setOpen(value=>!value)}>账号</button>
    <div id="cloud-account-menu" className="cloud-account-menu" hidden={!open}>
      <small data-account-name="">{account.username} · 私人云端资料</small>
      <button type="button" className="btn" onClick={()=>choose(()=>setDialog('identity'))}>账号与登录方式</button>
      <button type="button" className="btn" data-storage-usage
        onClick={()=>choose(()=>setDialog('storage'))}>我的存储用量</button>
      <button type="button" className="btn" data-platform-health
        onClick={()=>choose(()=>setDialog('health'))}>CloudBase 服务状态</button>
      {account.username==='lzy'?<button type="button" className="btn" data-admin-statistics
        onClick={()=>choose(()=>setDialog('admin'))}>管理员统计</button>:null}
      <button type="button" className="btn" data-change-password
        onClick={()=>choose(()=>setDialog('password'))}>修改密码</button>
      <button type="button" className="btn" data-old-backup
        onClick={()=>choose(account.onOldBackup)}>导出本机旧资料</button>
      <button type="button" className="btn" data-logout
        onClick={()=>choose(account.onLogout)}>退出登录</button>
    </div>
    {dialog==='password'?<PasswordDialog client={account.client} onClose={()=>setDialog(null)}/>:null}
    {dialog==='identity'?<AccountIdentityDialog account={account} onClose={()=>setDialog(null)}/>:null}
    
    
    {dialog==='storage'?<StorageUsageDialog onClose={()=>setDialog(null)}/>:null}
    {dialog==='health'?<PlatformHealthDialog onClose={()=>setDialog(null)}/>:null}
    {dialog==='admin'?<AdminStatisticsPage onClose={()=>setDialog(null)}/>:null}
  </div>;
}
