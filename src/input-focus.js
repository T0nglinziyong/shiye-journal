// WebKit can paint keyboard focus on the first control chosen by showModal(),
// even when the dialog opened from a tap. Keep actual focus and selection
// intact, and distinguish pointer feedback from keyboard navigation.
export function installInputFocus(doc){
  const root=doc.documentElement;
  // Readers trap keyboard events at window capture before they reach document.
  const events=doc.defaultView||doc;
  function pointer(){
    if(!root.hasAttribute('data-pointer-input'))root.setAttribute('data-pointer-input','');
  }
  function keyboard(e){
    if(!['Shift','Alt','Meta','Control','CapsLock'].includes(e.key))root.removeAttribute('data-pointer-input');
  }
  events.addEventListener('pointerdown',pointer,{capture:true,passive:true});
  events.addEventListener('keydown',keyboard,true);
  return ()=>{
    events.removeEventListener('pointerdown',pointer,true);
    events.removeEventListener('keydown',keyboard,true);
    root.removeAttribute('data-pointer-input');
  };
}

export function showDialog(dialog){
  dialog.showModal();
  const doc=dialog.ownerDocument;
  if(doc.documentElement.hasAttribute('data-pointer-input')&&
    doc.activeElement?.matches('button:not([autofocus]),[role="button"]:not([autofocus])')&&
    dialog.contains(doc.activeElement))dialog.focus({preventScroll:true});
}
