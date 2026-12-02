import test from 'node:test';
import assert from 'node:assert/strict';
import {passwordIdentifier,otpIdentifier,configuredOAuthProviders,
  requestLoginOtp,verifyLoginOtp,requestIdentityBinding,signupUsername,
  confirmIdentityBinding,requestEmailSignup,confirmEmailSignup} from '../src/cloud-auth-methods.js';
import {validateNewPassword} from '../src/cloud-auth-methods.js';

test('password login preserves username case and classifies bound identifiers',()=>{
  assert.deepEqual(passwordIdentifier(' Xlfsth601802 '),{username:'Xlfsth601802'});
  assert.deepEqual(passwordIdentifier(' A@Example.com '),{email:'A@Example.com'});
  assert.deepEqual(passwordIdentifier('13800138000'),{phone:'+8613800138000'});
});

test('OTP login refuses account creation and uses the returned challenge',async()=>{
  let request,verified;
  const auth={signInWithOtp:async value=>{
    request=value;
    return {data:{verifyOtp:async code=>{verified=code;return {data:{user:{id:'invited'}}};}}};
  }};
  const challenge=await requestLoginOtp(auth,'email',' invited@example.com ');
  assert.deepEqual(request,{email:'invited@example.com',options:{shouldCreateUser:false}});
  await verifyLoginOtp(challenge,'123456');
  assert.deepEqual(verified,{token:'123456'});
  assert.deepEqual(otpIdentifier('phone','13800138000'),{phone:'+8613800138000'});
  assert.throws(()=>otpIdentifier('phone','abc'),/手机号/);
});

test('email registration verifies a new account with a password',async()=>{
  let request,confirmed;
  const auth={signUp:async value=>{
    request=value;
    return {data:{verifyOtp:async code=>{confirmed=code;return {data:{user:{id:'new'}}};}}};
  }};
  await assert.rejects(()=>requestEmailSignup(auth,'new@example.com','short'),/12–64 位/);
  await assert.rejects(()=>requestEmailSignup(auth,'new@example.com','Strong-password12!','bad name'),/用户名/);
  await assert.rejects(()=>requestEmailSignup(auth,'new@example.com','twelve-characters','journal_01'),/大写字母/);
  const verify=await requestEmailSignup(auth,' new@example.com ','Strong-password12!',' journal_01 ');
  assert.deepEqual(request,{email:'new@example.com',password:'Strong-password12!',username:'journal_01'});
  await confirmEmailSignup(verify,'123456');
  assert.deepEqual(confirmed,{token:'123456'});
  assert.equal(signupUsername(' reader-2 '),'reader-2');
  assert.equal(signupUsername('ellis1'),'ellis1');
  assert.throws(()=>signupUsername('ellis'),/6–25 位/);
  assert.throws(()=>signupUsername('Reader-2'),/小写字母/);
});

test('new password checks the documented effective length and character classes',()=>{
  assert.equal(validateNewPassword('Strong-password12!'),'Strong-password12!');
  assert.throws(()=>validateNewPassword('Aa1!'.repeat(17)),/12–64 位/);
  assert.throws(()=>validateNewPassword('Strongpassword12 '),/特殊符号/);
  assert.throws(()=>validateNewPassword('Strongpassword12! '),/不含空格/);
});

test('duplicate usernames have a specific registration error',async()=>{
  const auth={signUp:async()=>({error:{code:'user_already_exists',message:'username already exists'}})};
  await assert.rejects(()=>requestEmailSignup(auth,'new@example.com','Strong-password12!','journal_01'),
    /用户名已被使用/);
});

test('registration translates server username pattern errors after verification',async()=>{
  const auth={signUp:async()=>({data:{verifyOtp:async()=>({error:{message:
    'invalid SignUpRequest.Username: value does not match regex pattern "^[a-z][0-9a-z_-]{5,24}$"'}})}})};
  const verify=await requestEmailSignup(auth,'new@example.com','Strong-password12!','ellis1');
  await assert.rejects(()=>confirmEmailSignup(verify,'123456'),/用户名需为 6–25 位/);
});

test('only configured OAuth providers are displayed',()=>{
  assert.deepEqual(configuredOAuthProviders('wechat,github,custom-id,wechat,!invalid'),[
    {id:'wechat',label:'微信'},{id:'github',label:'GitHub'},
    {id:'custom-id',label:'custom-id'}]);
});

test('binding keeps the invited session and verifies the exact identity',async()=>{
  let request,verified;
  const auth={updateUser:async value=>{
    request=value;
    return {data:{verifyOtp:async params=>{verified=params;return {data:{user:{id:'invited'}}};}}};
  }};
  const challenge=await requestIdentityBinding(auth,'phone','13800138000');
  assert.deepEqual(request,{phone:'+8613800138000'});
  await confirmIdentityBinding(challenge,'123456');
  assert.deepEqual(verified,{phone:'+8613800138000',token:'123456'});
  await assert.rejects(()=>confirmIdentityBinding(challenge,'abc'),/验证码/);
  await assert.rejects(()=>requestIdentityBinding(auth,'email','invalid'),/邮箱/);
});
