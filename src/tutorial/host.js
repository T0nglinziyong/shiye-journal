// A separate record survives preference edits, including edits from older clients.
export const completionID='interactive-onboarding-v1';
export function tutorialStatus(account,meta,storage){
  if(!account||account==='browser')return 'inactive';
  if(meta?.some(row=>row.id===completionID&&row.completed===true))return 'complete';
  try{if((storage||window.localStorage).getItem(completionID+':'+account)==='1')return 'pending';}catch{}
  return 'required';
}
export function saveCompletion(account,put,storage){
  // Keep the local receipt even when the network drops as the lesson ends.
  try{(storage||window.localStorage).setItem(completionID+':'+account,'1');}catch{}
  return put('meta',{id:completionID,completed:true,updatedAt:new Date().toISOString()});
}

let active;
export function closeTutorial(){active?.close();}
export function openTutorial({required=false,onComplete,onExit}){
  if(active)return;
  // Reuse the real routes in their own window. Demo data never enters the
  // authenticated app's store, router, image cache or inventory.
  const modal=document.createElement('dialog');
  const frame=document.createElement('iframe');
  modal.id='interactive-tutorial';
  modal.setAttribute('aria-label','拾页使用指南');
  frame.title='拾页使用指南';
  const status=document.createElement('div');
  status.textContent='正在打开教程…';
  const reload=document.createElement('button');
  reload.className='btn';reload.textContent='重新加载';
  reload.onclick=()=>location.reload();
  modal.append(status,frame);
  let finished=false;
  const timeout=setTimeout(()=>{status.textContent='教程加载超时，请检查网络。';status.append(reload);},15000);
  function close(){
    clearTimeout(timeout);
    window.removeEventListener('message',receive);
    modal.close();modal.remove();active=null;
  }
  function receive(e){
    if(e.source!==frame.contentWindow||e.origin!==location.origin||e.data?.type!=='shiye-tutorial')return;
    const action=e.data.action;
    if(action==='ready'){clearTimeout(timeout);status.remove();return;}
    if((action==='complete'||action==='exited')&&!finished){
      finished=true;
      if(action==='complete')onComplete();
      return;
    }
    if(required&&!finished)return;
    if(action==='settings'||action==='leave'){close();onExit(action);}
  }
  active={close};
  modal.oncancel=e=>e.preventDefault();
  window.addEventListener('message',receive);
  frame.src='./tutorial.html?mode='+(required?'required':'replay');
  document.body.append(modal);
  modal.showModal();
}
