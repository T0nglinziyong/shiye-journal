const oauthNames={wechat:'微信',github:'GitHub',google:'Google',apple:'Apple',qq:'QQ'};

export function passwordIdentifier(value){
  const identifier=String(value||'').trim();
  if(!identifier)throw Error('请输入用户名、邮箱或手机号');
  if(identifier.includes('@'))return {email:identifier};
  if(/^\+?\d{7,15}$/.test(identifier))return {phone:identifier.startsWith('+')?identifier:`+86${identifier}`};
  return {username:identifier};
}

export function otpIdentifier(kind,value){
  const identifier=String(value||'').trim();
  if(kind==='email'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier))return {email:identifier};
  if(kind==='phone'&&/^(?:\+86)?1\d{10}$/.test(identifier))
    return {phone:identifier.startsWith('+')?identifier:`+86${identifier}`};
  throw Error(kind==='phone'?'请输入有效的中国大陆手机号':'请输入有效的邮箱');
}

export function configuredOAuthProviders(value){
  return [...new Set(String(value||'').split(',').map(item=>item.trim().toLowerCase()))]
    .filter(id=>/^[a-z][a-z0-9_-]{1,49}$/.test(id)).map(id=>({id,label:oauthNames[id]||id}));
}

export async function requestLoginOtp(auth,kind,value){
  const {data,error}=await auth.signInWithOtp({...otpIdentifier(kind,value),
    options:{shouldCreateUser:false}});
  if(error)throw Error(error.message||'验证码发送失败，请稍后重试');
  if(typeof data?.verifyOtp!=='function')throw Error('登录服务未返回验证码校验方法');
  return data.verifyOtp;
}

export async function verifyLoginOtp(verifyOtp,code){
  if(typeof verifyOtp!=='function')throw Error('请先发送验证码');
  const token=String(code||'').trim();
  if(!/^\d{4,8}$/.test(token))throw Error('请输入收到的验证码');
  const {error}=await verifyOtp({token});
  if(error)throw Error(error.message||'验证码错误或已过期');
}

export function signupUsername(value){
  const username=String(value||'').trim();
  if(!/^[a-z][a-z0-9_-]{5,24}$/.test(username))
    throw Error('用户名需为 6–25 位，以小写字母开头，只含小写字母、数字、- 或 _');
  return username;
}

function signupError(error){
  const details=String(error?.message||''),code=String(error?.code||'');
  if(/SignUpRequest\.Username|username.*(regex|pattern|invalid)/i.test(details))
    return Error('用户名需为 6–25 位，以小写字母开头，只含小写字母、数字、- 或 _');
  if(/username|user_name|用户名/i.test(details+' '+code)&&
    /already|exists|duplicate|taken|unique|已存在|重复|占用/i.test(details+' '+code))
    return Error('用户名已被使用，请换一个用户名');
  return Error(details||'注册失败，请稍后重试');
}

export const newPasswordHint='12–64 位，包含英文大写字母、小写字母、数字和特殊符号，不含空格';
export function validateNewPassword(password){
  const value=String(password||'');
  if(value.length<12||value.length>64||!/[a-z]/.test(value)||!/[A-Z]/.test(value)||
    !/\d/.test(value)||!/[!-/:-@[-`{-~]/.test(value)||/\s/.test(value))
    throw Error(`密码需为 ${newPasswordHint}`);
  return value;
}

export async function requestEmailSignup(auth,email,password,username){
  const identifier=otpIdentifier('email',email);
  validateNewPassword(password);
  const {data,error}=await auth.signUp({...identifier,password,username:signupUsername(username)});
  if(error)throw signupError(error);
  if(typeof data?.verifyOtp!=='function')throw Error('注册服务未返回验证码校验方法');
  return data.verifyOtp;
}

export async function confirmEmailSignup(verifyOtp,code){
  try{await verifyLoginOtp(verifyOtp,code);}catch(error){throw signupError(error);}
}

export async function requestIdentityBinding(auth,kind,value){
  const identifier=otpIdentifier(kind,value);
  const {data,error}=await auth.updateUser(identifier);
  if(error)throw Error(error.message||'发送绑定验证码失败');
  if(typeof data?.verifyOtp==='function')return {identifier,verifyOtp:data.verifyOtp};
  if(data?.user)return {identifier,complete:true};
  throw Error('登录服务未返回绑定验证码，请稍后重试');
}

export async function confirmIdentityBinding(challenge,code){
  if(typeof challenge?.verifyOtp!=='function')throw Error('请先发送绑定验证码');
  const token=String(code||'').trim();
  if(!/^\d{4,8}$/.test(token))throw Error('请输入收到的验证码');
  const {error}=await challenge.verifyOtp({...challenge.identifier,token});
  if(error)throw Error(error.message||'验证码错误或已过期');
}
