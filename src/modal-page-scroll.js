import {onDialogClosed} from './dialog-lifecycle.js';

const locks=new WeakMap();

// Native dialog backdrops do not reliably stop the document scrolling on iOS.
// Freeze the page at its current position while allowing the dialog itself to
// handle its own gestures. Reopening the same dialog reuses the existing lock.
export function lockPageForDialog(dialog){
  if(locks.has(dialog))return;
  const root=document.documentElement,body=document.body,
    x=window.scrollX,y=window.scrollY,
    previous={rootOverflow:root.style.overflow,bodyPosition:body.style.position,
      bodyTop:body.style.top,bodyLeft:body.style.left,bodyWidth:body.style.width,
      bodyOverflow:body.style.overflow};
  root.style.overflow='hidden';
  body.style.position='fixed';body.style.top=`-${y}px`;
  body.style.left=`-${x}px`;body.style.width='100%';body.style.overflow='hidden';
  locks.set(dialog,true);
  onDialogClosed(dialog,()=>{
    if(!locks.has(dialog))return;
    root.style.overflow=previous.rootOverflow;
    body.style.position=previous.bodyPosition;body.style.top=previous.bodyTop;
    body.style.left=previous.bodyLeft;body.style.width=previous.bodyWidth;
    body.style.overflow=previous.bodyOverflow;
    locks.delete(dialog);
    window.scrollTo(x,y);
  });
}
