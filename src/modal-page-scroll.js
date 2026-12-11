import {onDialogClosed} from './dialog-lifecycle.js';

const owners=new Set();
const observedOwner=Symbol('visible modal');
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
  const selector='dialog[open],.cloud-admin-backdrop:not([hidden]),.shell-add-backdrop:not([hidden]),.import-leave-dialog:not([hidden]),.creative-live-view:not([hidden])';
  const sync=()=>{
    if(document.querySelector(selector))acquire(observedOwner);
    else release(observedOwner);
  };
  observer=new MutationObserver(sync);
  observer.observe(document.body,{subtree:true,childList:true,attributes:true,
    attributeFilter:['open','hidden']});
  sync();
}
