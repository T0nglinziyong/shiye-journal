import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';

const browser=await browserHarness('shiye-auth-form-test',
  process.env.SHIYE_TEST_URL||'http://127.0.0.1:5173');
const {evaluate,wait}=browser;
try{
  await evaluate(`(async()=>{await import('/src/cloud.css');
    const {renderLoginGate}=await import('/src/react-cloud-auth.jsx');
    globalThis.showTestGate=renderLoginGate;
    renderLoginGate({visible:true,status:'',statusKind:'info',onLogin:async()=>{},
      onSignup:async()=>false,onSwitchAccount:()=>{}});})()`);
  await wait('.cloud-login');
  await evaluate(`[...document.querySelectorAll('.cloud-login-link')]
    .find(button=>button.textContent==='注册新账号').click()`);
  await wait('.cloud-login input[name=username]');
  await evaluate(`(()=>{const input=document.querySelector('.cloud-login input[name=identifier]');
    const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
    setter.call(input,'person@example.com');input.dispatchEvent(new Event('input',{bubbles:true}));
    const username=document.querySelector('.cloud-login input[name=username]');
    setter.call(username,'jewelry');username.dispatchEvent(new Event('input',{bubbles:true}));
    document.querySelector('.cloud-login form').requestSubmit();})()`);
  await wait('.cloud-field-error');
  const invalid=await evaluate(`(()=>{const input=document.querySelector('.cloud-login input[name=password]');
    const message=document.querySelector('.cloud-login label:has(input[name=password]) .cloud-field-error');
    return {invalid:input.getAttribute('aria-invalid'),focused:document.activeElement===input,
      message:message?.textContent,color:message&&getComputedStyle(message).color,
      animation:getComputedStyle(input).animationName};})()`);
  assert.equal(invalid.invalid,'true');
  assert.equal(invalid.focused,true);
  assert.equal(invalid.message,'请填写密码');
  assert.equal(invalid.color,'rgb(170, 51, 47)');
  assert.equal(invalid.animation,'cloud-auth-field-nudge');

  await evaluate(`(()=>{const input=document.querySelector('.cloud-login input[name=username]');
    const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
    setter.call(input,'jewelry');input.dispatchEvent(new Event('input',{bubbles:true}));
    showTestGate({visible:true,status:'用户名已被使用',statusKind:'error',statusRevision:1,
      onLogin:async()=>{},onSignup:async()=>false,onSwitchAccount:()=>{}});})()`);
  await wait('.cloud-login-error');
  const serverError=await evaluate(`(()=>{const message=document.querySelector('.cloud-login-error');
    return {text:message.textContent,color:getComputedStyle(message).color,
      animation:getComputedStyle(message).animationName,
      usernameInvalid:document.querySelector('input[name=username]').getAttribute('aria-invalid')};})()`);
  assert.equal(serverError.text,'用户名已被使用');
  assert.equal(serverError.color,'rgb(170, 51, 47)');
  assert.equal(serverError.animation,'cloud-auth-error-in');
  assert.equal(serverError.usernameInvalid,'true');
  assert.deepEqual(browser.errors,[]);
  console.log('Auth form browser verification passed');
}finally{await browser.close();}
