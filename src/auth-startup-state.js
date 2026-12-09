export function authStartupScreen(error){
  return error?.status===401||error?.status===403?'login':'connection';
}

export function authRetryDelay(attempt,random=Math.random()){
  const base=[2000,5000,10000,20000,30000][Math.min(Math.max(0,attempt-1),4)];
  return Math.round(base*(0.8+Math.max(0,Math.min(1,random))*0.4));
}
