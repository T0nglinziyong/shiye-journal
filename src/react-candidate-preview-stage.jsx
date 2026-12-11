import React,{useEffect,useRef,useState} from 'react';

const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

export function CandidatePreviewStage({src,alt,width,height,format}){
  const stageRef=useRef(null),pointers=useRef(new Map()),gesture=useRef(null),viewRef=useRef({zoom:1,x:0,y:0});
  const [view,setView]=useState(viewRef.current);
  const [ruler,setRuler]=useState({x:18,y:68,angle:0});
  const rulerRef=useRef(ruler),rulerGesture=useRef(null);
  const updateView=next=>{viewRef.current=next;setView(next);};
  const updateRuler=next=>{rulerRef.current=next;setRuler(next);};
  const zoomAt=(factor,clientX,clientY)=>{
    const box=stageRef.current?.getBoundingClientRect();if(!box)return;
    const old=viewRef.current,zoom=clamp(old.zoom*factor,1,6);
    const px=clientX-box.left-box.width/2,py=clientY-box.top-box.height/2;
    updateView({zoom,x:px-(px-old.x)*zoom/old.zoom,y:py-(py-old.y)*zoom/old.zoom});
  };
  useEffect(()=>{
    const stage=stageRef.current;if(!stage)return;
    const wheel=event=>{event.preventDefault();zoomAt(Math.exp(-event.deltaY*.002),event.clientX,event.clientY);};
    stage.addEventListener('wheel',wheel,{passive:false});
    return ()=>stage.removeEventListener('wheel',wheel);
  },[]);
  const onPointerDown=event=>{
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if(pointers.current.size===1)gesture.current={kind:'pan',view:viewRef.current,start:{x:event.clientX,y:event.clientY}};
    else if(pointers.current.size===2){
      const [a,b]=[...pointers.current.values()];
      gesture.current={kind:'pinch',distance:Math.hypot(a.x-b.x,a.y-b.y),center:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},view:viewRef.current};
    }
  };
  const onPointerMove=event=>{
    if(!pointers.current.has(event.pointerId))return;
    pointers.current.set(event.pointerId,{x:event.clientX,y:event.clientY});
    const current=gesture.current;
    if(pointers.current.size===1&&current?.kind==='pan'){
      updateView({...current.view,x:current.view.x+event.clientX-current.start.x,y:current.view.y+event.clientY-current.start.y});
    }else if(pointers.current.size===2&&current?.kind==='pinch'){
      const [a,b]=[...pointers.current.values()],distance=Math.hypot(a.x-b.x,a.y-b.y);
      const center={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
      const box=stageRef.current.getBoundingClientRect(),zoom=clamp(current.view.zoom*distance/current.distance,1,6);
      const px=current.center.x-box.left-box.width/2,py=current.center.y-box.top-box.height/2;
      updateView({zoom,x:center.x-current.center.x+px-(px-current.view.x)*zoom/current.view.zoom,
        y:center.y-current.center.y+py-(py-current.view.y)*zoom/current.view.zoom});
    }
  };
  const onPointerEnd=event=>{
    pointers.current.delete(event.pointerId);
    if(pointers.current.size===1){const point=[...pointers.current.values()][0];gesture.current={kind:'pan',view:viewRef.current,start:point};}
    else gesture.current=null;
  };
  const beginRuler=(event,kind)=>{
    event.preventDefault();event.stopPropagation();event.currentTarget.setPointerCapture(event.pointerId);
    const box=stageRef.current.getBoundingClientRect(),current=rulerRef.current;
    const origin={x:box.left+box.width*current.x/100,y:box.top+box.height*current.y/100};
    rulerGesture.current={kind,start:{x:event.clientX,y:event.clientY},ruler:current,origin,
      startAngle:Math.atan2(event.clientY-origin.y,event.clientX-origin.x)*180/Math.PI};
  };
  const moveRuler=event=>{
    const drag=rulerGesture.current;if(!drag)return;
    const box=stageRef.current.getBoundingClientRect();
    if(drag.kind==='move')updateRuler({...drag.ruler,
      x:clamp(drag.ruler.x+(event.clientX-drag.start.x)/box.width*100,2,96),
      y:clamp(drag.ruler.y+(event.clientY-drag.start.y)/box.height*100,2,96)});
    else updateRuler({...drag.ruler,angle:drag.ruler.angle+
      Math.atan2(event.clientY-drag.origin.y,event.clientX-drag.origin.x)*180/Math.PI-drag.startAngle});
  };
  return <div className="import-enlarge-main">
    <div ref={stageRef} className="import-enlarge-stage" aria-label="候选素材放大图，可拖动并双指缩放"
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd}>
      <div className="import-enlarge-image-layer" style={{transform:`translate(${view.x}px,${view.y}px) scale(${view.zoom})`}}>
        <img src={src} alt={alt} draggable="false"/></div>
      <div className="import-enlarge-ruler" style={{left:`${ruler.x}%`,top:`${ruler.y}%`,transform:`rotate(${ruler.angle}deg)`,
        '--ruler-x-step':`${clamp(120/(Number(width)||100)*10,3,20)}px`,
        '--ruler-y-step':`${clamp(60/(Number(height)||100)*10,3,20)}px`}}
        role="img" aria-label={`可拖动、可旋转的尺寸参考尺，当前旋转 ${Math.round(ruler.angle)} 度`}
        onPointerDown={event=>beginRuler(event,'move')} onPointerMove={moveRuler}
        onPointerUp={()=>rulerGesture.current=null} onPointerCancel={()=>rulerGesture.current=null}>
        <span className="import-ruler-horizontal">{format(Number(width)||100)} mm</span>
        <span className="import-ruler-vertical">{format(Number(height)||100)} mm</span>
        <button type="button" className="import-ruler-rotate" aria-label="拖动旋转标尺"
          onPointerDown={event=>beginRuler(event,'rotate')} onPointerMove={moveRuler}
          onPointerUp={()=>rulerGesture.current=null} onPointerCancel={()=>rulerGesture.current=null}>↻</button>
      </div>
    </div>
    <div className="import-enlarge-view-actions"><span>双指或滚轮缩放 · 拖动画面移动 · 拖动 ↻ 旋转标尺</span>
      <output>{Math.round(view.zoom*100)}%</output><button type="button" className="btn mini"
        onClick={()=>updateView({zoom:1,x:0,y:0})}>适合画面</button></div>
  </div>;
}
