// Native range controls seek to a track press. Own pointer drags only, keeping
// native keyboard, accessibility, step rounding and input/change listeners.
export function installRangeDrag(doc){
  const isRange=e=>e.target.matches?.('input[type=range]');
  const view=doc.defaultView;
  const preventSeek=e=>e.preventDefault();
  let drag=null;
  function start(e){
    if(!isRange(e)||e.target.disabled||e.button!==0)return;
    e.preventDefault();
    // Keep non-passive touch handling local to the control, off page scrolls.
    if(e.pointerType==='touch')e.target.addEventListener('touchstart',preventSeek,{passive:false,once:true});
    if(drag||!e.isPrimary)return;
    const input=e.target,rect=input.getBoundingClientRect(),style=view.getComputedStyle(input);
    const min=Number(input.min),max=input.max===''?100:Number(input.max);
    const value=input.valueAsNumber;
    const thumb=parseFloat(style.getPropertyValue('--range-thumb'))||16;
    const left=rect.left+parseFloat(style.paddingLeft)+parseFloat(style.borderLeftWidth)+thumb/2;
    const span=rect.right-parseFloat(style.paddingRight)-parseFloat(style.borderRightWidth)-thumb/2-left;
    if(!(max>min&&span>0))return;
    const direction=style.direction==='rtl'?-1:1;
    const fraction=(value-min)/(max-min);
    const center=left+span*(direction===1?fraction:1-fraction);
    if(Math.abs(e.clientX-center)>thumb/2+(e.pointerType==='touch'?6:1))return;
    input.setPointerCapture(e.pointerId);
    drag={input,id:e.pointerId,x:e.clientX,value,scale:direction*(max-min)/span,moved:false};
    input.focus({preventScroll:true});
  }
  function move(e){
    if(!drag||drag.id!==e.pointerId)return;
    const {input,x,value,scale}=drag;
    if(!input.isConnected||input.disabled){drag=null;return;}
    const dx=e.clientX-x;
    if(!drag.moved&&Math.abs(dx)<3)return;
    drag.moved=true;
    const before=input.value;
    // valueAsNumber preserves native clamping and lets React see the change.
    input.valueAsNumber=value+dx*scale;
    if(input.value!==before)input.dispatchEvent(new view.Event('input',{bubbles:true}));
  }
  function finish(e){
    if(!drag||e.type!=='blur'&&e.pointerId!==drag.id)return;
    const {input,value,moved}=drag;
    drag=null;
    if(moved&&input.valueAsNumber!==value)input.dispatchEvent(new view.Event('change',{bubbles:true}));
  }
  doc.addEventListener('pointerdown',start,true);
  doc.addEventListener('pointermove',move,true);
  for(const event of ['pointerup','pointercancel','lostpointercapture'])doc.addEventListener(event,finish,true);
  view.addEventListener('blur',finish);
  doc.addEventListener('contextmenu',e=>{if(isRange(e))e.preventDefault();},true);
}
