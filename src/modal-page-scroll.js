import {onDialogClosed} from './dialog-lifecycle.js';

const owners=new Set();
// Native dialogs, portal backdrops and focus traps share one saved viewport.
export function lockPageForPanel(node){
  acquire(node);
  return ()=>release(node);
}
let previous=null;
let observer=null;

function acquire(owner){
  if(owners.has(owner))return;
  if(!owners.size){
    const root=document.documentElement,body=document.body;
    previous={x:window.scrollX,y:window.scrollY,rootOverflow:root.style.overflow,
      bodyPosition:body.style.position,bodyTop:body.style.top,bodyLeft:body.style.left,
      bodyWidth:body.style.width,bodyOverflow:body.style.overflow};
    root.style.overflow='hidden';
    body.style.position='fixed';body.style.top=`-${previous.y}px`;
    body.style.left=`-${previous.x}px`;body.style.width='100%';body.style.overflow='hidden';
  }
  owners.add(owner);
}

function release(owner){
  if(!owners.delete(owner)||owners.size||!previous)return;
  const root=document.documentElement,body=document.body,saved=previous;
  previous=null;
  root.style.overflow=saved.rootOverflow;
  body.style.position=saved.bodyPosition;body.style.top=saved.bodyTop;
  body.style.left=saved.bodyLeft;body.style.width=saved.bodyWidth;
  body.style.overflow=saved.bodyOverflow;
  window.scrollTo(saved.x,saved.y);
}

export function lockPageForDialog(dialog){
  if(owners.has(dialog))return;
  acquire(dialog);
  onDialogClosed(dialog,()=>release(dialog));
}

export function observeModalPageScroll(){
  if(observer)return;
  const selector='dialog[open],.cloud-admin-backdrop:not([hidden]),.import-leave-dialog:not([hidden]),.creative-live-view:not([hidden])';
  const visible=node=>node.isConnected&&!node.closest('[hidden]')&&
    (!node.matches('dialog')||node.open)&&node.getClientRects().length>0&&
    getComputedStyle(node).visibility!=='hidden';
  const sync=()=>{
    // Acquire replacements first, so swapping dialogs never unlocks between them.
    for(const node of document.querySelectorAll(selector))if(!owners.has(node)&&visible(node))acquire(node);
    for(const node of owners)if(!visible(node))release(node);
  };
  window.addEventListener('pageshow',sync);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync();});
  observer=new MutationObserver(sync);
  observer.observe(document.body,{subtree:true,childList:true,attributes:true,
    attributeFilter:['open','hidden']});
  sync();
}
