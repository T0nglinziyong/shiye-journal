import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {analyzeTape,materialProcessingSource,prepareImprint,MATERIAL_POSTPROCESS_VERSION} from './material-postprocess.js';
import {tapeDimensions} from './tape-strip.js';
import {tapeFlatCanvas} from './tape-flat-crop.js';
import {detectTapeRepeat} from './tape-repeat-detection.js';
import {useUnsavedInput} from './unsaved-inputs.js';
import {clamp,round,frame,turn,dragBox,full} from './postprocess/editor-geometry.js';
import './material-postprocess.css';

const paths={
 close:'M5 5L19 19M5 19L19 5',next:'M4 12H20M13 5L20 12L13 19',
 check:'M4 12l5 5 11-11',rotate:'M20 10a8 8 0 1 0-2 8M20 4v6h-6',
 spark:'M9 3Q10 11 17 12Q10 13 9 21Q8 13 2 12Q8 11 9 3M19 2v6m-3-3h6',
 drag:'M2 12h20M6 8l-4 4 4 4m12-8 4 4-4 4',mirror:'M3 6l6-3v18l-6-3zM21 6l-6-3v18l6-3zM12 2v20',
 drop:'M5 15L16 4q4-3 5 2L9 19l-6 2zM11 6l7 7'
};
function Icon({name}){return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>;}
function canvasOf(image,max){
 const c=document.createElement('canvas'),s=Math.min(1,max/Math.max(image.width,image.height));
 c.width=Math.max(1,Math.round(image.width*s));c.height=Math.max(1,Math.round(image.height*s));
 c.getContext('2d').drawImage(image,0,0,c.width,c.height);return c;
}
function pointer(event,onMove){
 if(!event.isPrimary||event.button!==0)return;
 const el=event.currentTarget,{clientX:x,clientY:y,pointerId:id}=event;
 el.setPointerCapture(id);
 el.onpointermove=e=>{if(e.pointerId===id)onMove(e.clientX-x,e.clientY-y,e);};
 el.onlostpointercapture=()=>{el.onpointermove=null;};
}
function useViewport(ref){
 useLayoutEffect(()=>{
   const el=ref.current,v=window.visualViewport;
   const fit=()=>{
     const h=v?.height||innerHeight,w=v?.width||innerWidth;
     Object.assign(el.style,{width:w+'px',height:h+'px',left:(v?.offsetLeft||0)+'px',top:(v?.offsetTop||0)+'px'});
     el.dataset.compact=h<735?'yes':'no';el.dataset.short=h<510?'yes':'no';
     if(el.contains(document.activeElement)&&document.activeElement.matches('input[type=text]'))
       requestAnimationFrame(()=>document.activeElement?.scrollIntoView({block:'nearest'}));
   };
   el.showModal();fit();
   v?.addEventListener('resize',fit);v?.addEventListener('scroll',fit);window.addEventListener('resize',fit);
   return ()=>{el.close();window.removeEventListener('resize',fit);
     v?.removeEventListener('resize',fit);v?.removeEventListener('scroll',fit);};
 },[ref]);
}
function NumberField({label,value,min,max,onChange,unit='mm',step=.1}){
 const [draft,set]=useState(null);
 const apply=x=>onChange(round(clamp(x,min,max)));
 function done(e){
   const raw=e.target.value.trim().replace(',','.');
   if(raw&&Number.isFinite(+raw))apply(+raw);
   set(null);
 }
 return <div className="mp-number">
   <button title={'左右拖动调整'+label} aria-label={'拖动调整'+label}
    onPointerDown={e=>pointer(e,dx=>apply(value+Math.round(dx/3)*step))}
    onKeyDown={e=>{if(['ArrowLeft','ArrowRight'].includes(e.key))apply(value+(e.key==='ArrowRight'?step:-step));}}>
     <Icon name="drag"/>{label}</button>
   <input aria-label={label} inputMode="decimal" type="text" enterKeyHint="done" value={draft??String(round(value))}
    onFocus={e=>e.target.select()} onBlur={done} onChange={e=>set(e.target.value)}
    onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}}}/>
   <small>{unit}</small>
 </div>;
}
function Track({label,value,min,max,onChange}){
 return <div className="mp-track"><span>{label}</span><input type="range" aria-label={label+'滑杆'} min={min} max={max} step="1" value={value} onChange={e=>onChange(+e.target.value)}/>
  <NumberField {...{label,value,min,max,onChange}} step={1} unit="%"/></div>;
}
function Bitmap({image}){
 const ref=useRef(null);
 useLayoutEffect(()=>{if(!image)return;const el=ref.current;el.width=image.width;el.height=image.height;el.getContext('2d').drawImage(image,0,0);},[image]);
 return image?<canvas ref={ref}/>:null;
}

function CropStage({image,box,onChange,tape,pick,onSample,resetKey}){
 const ref=useRef(null),[size,setSize]=useState([300,208]);
 const [zoom,Z]=useState(1),[pan,P]=useState([0,0]);
 const contacts=useRef(new Map()),pinch=useRef(null);
 useLayoutEffect(()=>{const el=ref.current,ro=new ResizeObserver(()=>setSize([el.clientWidth,el.clientHeight]));
   ro.observe(el);return ()=>ro.disconnect();},[]);
 useEffect(()=>{P([0,0]);Z(1);},[resetKey]);
 const [w,h]=size,f=frame(image,box),scale=Math.max(.0001,Math.min((w-44)/image.width,(h-38)/image.height))*zoom;
 const cx=w/2+pan[0],cy=h/2+pan[1],x=cx+f.x*scale,y=cy+f.y*scale;
 function start(e){
   if(e.target.closest('button:not([data-edge])'))return;
   if(e.pointerType==='touch'){
     contacts.current.set(e.pointerId,[e.clientX,e.clientY]);
     ref.current.setPointerCapture(e.pointerId);
     if(contacts.current.size===2){
       ref.current.onpointermove=null;
       const points=[...contacts.current.values()],rect=ref.current.getBoundingClientRect();
       const mid=[(points[0][0]+points[1][0])/2-rect.left,(points[0][1]+points[1][1])/2-rect.top];
       pinch.current={mid,distance:Math.hypot(points[0][0]-points[1][0],points[0][1]-points[1][1]),zoom,pan};
       return;
     }
     if(contacts.current.size>2)return;
   }
   const rect=ref.current.getBoundingClientRect(),key=e.target.closest('[data-edge]')?.dataset.edge;
   if(pick){onSample((e.clientX-rect.left-cx)/scale+image.width/2,(e.clientY-rect.top-cy)/scale+image.height/2);return;}
   const angle=ev=>Math.atan2(ev.clientY-rect.top-y,ev.clientX-rect.left-x),a=angle(e);
   pointer(e,(dx,dy,m)=>{
    if(contacts.current.size>1)return;
    if(!key){P([clamp(pan[0]+dx,-image.width*scale/2,image.width*scale/2),clamp(pan[1]+dy,-image.height*scale/2,image.height*scale/2)]);return;}
    if(key==='rotate'){
     const rad=box.rad+Math.atan2(Math.sin(a-angle(m)),Math.cos(a-angle(m)));
     onChange(turn(image,box,rad));return;
    }
    onChange(dragBox(image,box,key,dx/scale,dy/scale));
   });
 }
 function move(e){
   if(!contacts.current.has(e.pointerId))return;
   contacts.current.set(e.pointerId,[e.clientX,e.clientY]);
   if(!pinch.current||contacts.current.size!==2)return;
   const points=[...contacts.current.values()],rect=ref.current.getBoundingClientRect();
   const mid=[(points[0][0]+points[1][0])/2-rect.left,(points[0][1]+points[1][1])/2-rect.top];
   const distance=Math.hypot(points[0][0]-points[1][0],points[0][1]-points[1][1]);
   const origin=pinch.current,ratio=clamp(origin.zoom*distance/Math.max(1,origin.distance),.5,6)/origin.zoom;
   Z(origin.zoom*ratio);
   P([mid[0]-w/2-(origin.mid[0]-w/2-origin.pan[0])*ratio,
     mid[1]-h/2-(origin.mid[1]-h/2-origin.pan[1])*ratio]);
 }
 function end(e){
   contacts.current.delete(e.pointerId);
   if(contacts.current.size<2){pinch.current=null;ref.current.onpointermove=null;}
 }
 const knobX=x-Math.sin(box.rad)*(f.height*scale/2+33);
 const knobY=y-Math.cos(box.rad)*(f.height*scale/2+33);
 const inset=knobX<18||knobX>w-18||knobY<18||knobY>h-18;
 const fit=()=>{Z(1);P([0,0]);};
 return <div className="mp-stage mp-grid" ref={ref} onPointerDown={start} onPointerMove={move}
   onPointerUp={end} onPointerCancel={end} data-pick={!!pick}>
  <div className="mp-source" style={{width:image.width*scale,height:image.height*scale,left:cx,top:cy}}><Bitmap image={image}/></div>
  {!pick&&<div className="mp-box" data-edge="move" style={{left:x,top:y,width:f.width*scale,height:f.height*scale,transform:'translate(-50%,-50%) rotate('+(-box.rad)+'rad)'}}>
   {['lt','rt','lb','rb','l','r','t','b'].map(k=><i key={k} data-edge={k} className={'mp-dot mp-'+k} style={{left:k.includes('l')?0:k.includes('r')?'100%':'50%',top:k.includes('t')?0:k.includes('b')?'100%':'50%',display:k.length===1&&(k==='l'||k==='r'?f.height:f.width)*scale<80?'none':''}}/>)}
   {tape&&<button className="mp-rotate" data-inset={inset} data-edge="rotate" aria-label="旋转选框" onKeyDown={e=>{if(e.key.startsWith('Arrow'))onChange(turn(image,box,box.rad+(e.key==='ArrowLeft'?1:-1)*Math.PI/1800));}}><Icon name="rotate"/></button>}
  </div>}
  <div className="mp-zoom"><button onClick={fit} aria-label="适合画面">{Math.round(zoom*100)}%</button></div>
  {tape&&<span className="mp-angle" title="左右拖动微调角度" onPointerDown={e=>{e.stopPropagation();pointer(e,dx=>onChange(turn(image,box,box.rad-dx*Math.PI/3600)));}}>{round(Math.atan2(-Math.sin(box.rad),Math.cos(box.rad))*180/Math.PI)}°</span>}
 </div>;
}

function Strip({image,period,show=true}){
 const ref=useRef(null),offset=useRef(0);
 useLayoutEffect(()=>{
  const el=ref.current,canvas=el.firstChild;
  function paint(){
   const w=canvas.width=Math.max(1,el.clientWidth*2),h=canvas.height=Math.max(1,el.clientHeight*2);
   const g=canvas.getContext('2d'),s=Math.min(.78*h/image.height,period?w*.67/((period[1]-period[0])*image.width):Infinity);
   const y=(h-image.height*s)/2;
   if(!period){
     const width=s*image.width,x=(w-width)*clamp(.5-offset.current/Math.max(1,width-w),0,1);
     g.drawImage(image,width<w?(w-width)/2:x,y,width,image.height*s);return;
   }
   const a=period[0]*image.width,b=period[1]*image.width,d=Math.max(2,(b-a)*s);
   let left=(w/2-d/2+offset.current)%d;if(left>0)left-=d;
   for(let x=left;x<w;x+=d)g.drawImage(image,a,0,b-a,image.height,Math.round(x),y,Math.round(x+d)-Math.round(x),image.height*s);
   if(show)for(let x=left;x<w;x+=d){
     g.strokeStyle='#406849';g.lineWidth=2;g.setLineDash([5,4]);g.beginPath();g.moveTo(x,10);g.lineTo(x,h-10);g.stroke();
     g.fillStyle='#406849';for(const edge of [1,-1]){const top=edge===1?8:h-8;g.beginPath();g.moveTo(x-7,top);g.lineTo(x+7,top);g.lineTo(x,top+edge*12);g.fill();}
   }
  }
  const ro=new ResizeObserver(paint);ro.observe(el);paint();
  el.onpointerdown=e=>{const old=offset.current;pointer(e,dx=>{const limit=Math.max(0,.78*canvas.height*image.width/image.height-canvas.width)/2;
   offset.current=period?old+dx*2:clamp(old+dx*2,-limit,limit);paint();});};
  return ()=>{ro.disconnect();el.onpointerdown=null;};
 },[image,period,show]);
 return <div className="mp-strip mp-grid" ref={ref}><canvas/></div>;
}
function Cycle({image,length,start,end,change}){
 const [mark,M]=useState(true),[zoom,Z]=useState(end-start<length*.86),[notice,N]=useState('');
 const gap=Math.min(length,Math.max(.01,Math.ceil(100*length/image.width)/100));
 const [windowRange,W]=useState(null);
 const span=windowRange?.span??(zoom?Math.min(length,Math.max(end-start+length*.12,length*.42)):length);
 const left=windowRange?.left??clamp((start+end-span)/2,0,length-span);
 const x=val=>(val-left)*100/span+'%';
 function down(e){
  const delta=span/(e.currentTarget.clientWidth-28),edge=e.target.dataset.end;
  const el=e.currentTarget;
  W({span,left});el.addEventListener('lostpointercapture',()=>W(null),{once:true});
  pointer(e,dx=>{
   const d=round(dx*delta);
   if(edge==='a')change({start:round(clamp(start+d,0,end-gap))});
   else if(edge==='b')change({end:round(clamp(end+d,start+gap,length))});
   else{const a=clamp(d,-start,length-end);change({start:round(start+a),end:round(end+a)});}
  });
 }
 function detect(){
   const hit=detectTapeRepeat(image.getContext('2d').getImageData(0,0,image.width,image.height).data,image.width,image.height,'x');
   if(!hit){N('未找到稳定循环，请手动调整。');return;}
   const period=round(hit.periodPx/image.width*length),a=Math.min(start,length-period);
   if(period<gap){N('循环过短，请手动调整。');return;}
   change({start:round(a),end:round(a+period)});N('已选取建议周期，请检查接缝。');
 }
 return <>
  <div className="mp-group">
   <div className="mp-row"><h3>选取一个循环</h3><button className="mp-soft" onClick={detect}><Icon name="spark"/>自动识别</button></div>
   <div className="mp-select mp-grid" onPointerDown={down}>
    <div className="mp-scale"/>
    <div className="mp-band" style={{'--ratio':image.width/image.height}}><div style={{width:length/span*100+'%',left:-left/span*100+'%'}}><Bitmap image={image}/></div>
     <div className="mp-region" style={{left:x(start),width:(end-start)*100/span+'%'}}>
      <i data-end="a"/><i data-end="b"/>
     </div>
    </div>
    <div className="mp-ticks">{[0,1,2,3,4].map(i=><span key={i}>{round(left+i*span/4)}</span>)}</div>
   </div>
   <div className="mp-ends"><NumberField label="起点" value={start} min={0} max={end-gap} onChange={start=>change({start})}/>
    <Icon name="next"/><NumberField label="终点" value={end} min={start+gap} max={length} onChange={end=>change({end})}/></div>
   <div className="mp-row"><small>拖动两端或点数字输入</small><button onClick={()=>Z(!zoom)}>{zoom?'查看全段':'放大选区'}</button></div>
  </div>
  <div className="mp-group">
   <div className="mp-row"><h3>连续预览</h3><button className="mp-switch" aria-pressed={mark} onClick={()=>M(!mark)}>标记接缝<i/></button></div>
   <Strip image={image} period={[start/length,end/length]} show={mark}/>
   <small role="status">{notice||'左右拖动，检查接缝处的图案是否连贯。'}</small>
  </div>
 </>;
}
const modes={auto:'自动识别',dark:'深色图案',light:'浅色图案',color:'按颜色区分',sample:'手动取色',alpha:'使用透明通道'};
const colors=['#ad493a','#282320','#885f47','#426950','#395d85','#76547a'];
function StampFinish({stamp,change,result,reason}){
 return <>
 <div className="mp-group">
  <div className="mp-row"><h3>印迹预览</h3></div>
  <div className="mp-print mp-grid">{result?<Bitmap image={result.canvas}/>:<small>{reason}</small>}</div>
  <div className="mp-row"><small>{result?'图案占比 '+Math.round(result.coverage*100)+'%':'请返回上一步检查选区'}</small>
   <button className="mp-switch" aria-pressed={stamp.mirror} onClick={()=>change({mirror:!stamp.mirror})}><Icon name="mirror"/>镜像<i/></button></div>
 </div>
 <div className="mp-group">
  <div className="mp-row"><h3>印泥颜色</h3><small>{stamp.color.toUpperCase()}</small></div>
  <div className="mp-colors">{colors.map(c=><button key={c} aria-label={'印泥 '+c} aria-pressed={stamp.color===c} style={{background:c}} onClick={()=>change({color:c})}>{stamp.color===c&&<Icon name="check"/>}</button>)}
    <label><Icon name="drop"/><input type="color" aria-label="自定义印泥" value={stamp.color} onChange={e=>change({color:e.target.value})}/></label></div>
  <Track label="印泥浓淡" min={10} max={100} value={Math.round(stamp.opacity*100)} onChange={v=>change({opacity:Math.round(v)/100})}/>
  {stamp.mode!=='alpha'&&<Track label="底纹抑制" min={3} max={45} value={Math.round(stamp.threshold*100)} onChange={v=>change({threshold:Math.round(v)/100})}/>}
 </div></>;
}
function initial(image,asset,isTape){
 if(!isTape)return {mode:['imprint','seal.imprint'].includes(asset.kindDetail)?'alpha':'auto',crop:full,mirror:false,threshold:.16,opacity:1,color:colors[0],...asset.imprintProcessing?.params};
 const axis=asset.tapeAxis||(asset.physicalWidthMM&&asset.physicalHeightMM?(Number(asset.physicalWidthMM)>=Number(asset.physicalHeightMM)?'x':'y'):(image.width>=image.height?'x':'y'));
 let length=+asset.tapeEffectiveLengthMM;
 if(!(length>0))try{length=tapeDimensions({...asset,tapeAxis:axis}).lengthMM;}catch{length=0;}
 let crop=asset.tapeFlatCrop,rad=asset.tapeStraightenRad??(axis==='y'?-Math.PI/2:0);
 if(!crop){try{const a=analyzeTape(image,axis,null,{maxSize:1440});if(a){crop=a.crop;rad=a.rotationRad;}}catch{}}
 else if(asset.tapeStraightenRad==null&&axis==='y')crop={left:crop.top,top:1-crop.right,right:crop.bottom,bottom:1-crop.left};
 let start=Number(asset.tapeRepeatStartMM||0),end=Number(asset.tapeRepeatEndMM??(start+Number(asset.tapeRepeatPeriodMM)));
 if(!(round(end)>round(start)&&start>=0&&end<=length)){start=0;end=length;}
 return {axis,crop:crop||full,rad,length:round(length),start:round(start),end:round(end)};
}
function repeatLength(value,length){
 const ratio=length/(value.length||length);
 const start=round(value.start*ratio),end=round(value.end*ratio);
 return end>start?{length,start,end}:{length,start:0,end:length};
}
function getColor(image,x,y){
 if(x<0||y<0||x>=image.width||y>=image.height)return null;
 const sx=clamp(Math.floor(x)-2,0,Math.max(0,image.width-5)),
   sy=clamp(Math.floor(y)-2,0,Math.max(0,image.height-5));
 const data=image.getContext('2d').getImageData(sx,sy,Math.min(5,image.width),Math.min(5,image.height)).data;
 const rgb=[[],[],[]];for(let i=0;i<data.length;i+=4)if(data[i+3]>=128)rgb.forEach((a,k)=>a.push(data[i+k]));
 return rgb[0].length?rgb.map(a=>a.sort((x,y)=>x-y)[a.length>>1]):null;
}
export function MaterialPostprocessDialog({asset,source,onClose,onSave,initialStep=0}){
 const dialog=useRef(null),body=useRef(null),revision=useRef(materialProcessingSource(asset)),base=useRef(null),raw=useRef(null);
 const tape=asset.kind==='tape',steps=tape?['校正范围','循环设置']:['提取图案','调整印迹'];
 const [image,I]=useState(null),[params,S]=useState(null),[step,T]=useState(initialStep),[pick,K]=useState(null);
 const [key,R]=useState(0),[busy,B]=useState(false),[error,E]=useState(''),[preview,V]=useState({});
 useViewport(dialog);
 const dirty=JSON.stringify(params)!==JSON.stringify(base.current);
 useUnsavedInput('素材处理',dirty);
 function change(p){S(old=>({...old,...p}));E('');}
 function close(){if(!busy&&(!dirty||window.confirm('放弃本次调整？')))onClose();}
 useEffect(()=>{
   let active=true;const src=new Image();src.src=source;
   src.decode().then(()=>{
    if(!active)return;
    raw.current=src;const img=canvasOf(src,tape?1440:720);
    base.current=initial(img,asset,tape);I(img);S(base.current);
   }).catch(()=>{if(active)E('素材原图无法解码');});
   return ()=>{active=false;};
 },[source]);
 const flat=useMemo(()=>image&&tape?tapeFlatCanvas(image,'x',params.crop,{maxSize:1440,fillEdges:false,rotationRad:params.rad})?.canvas:null,[image,tape,params?.rad,params?.crop]);
 useEffect(()=>{
  if(!image||tape)return;
  const id=setTimeout(()=>{
   try{const result=prepareImprint(image,params);V({params,result,reason:result?'':'请收紧范围或手动取色'});}
   catch(e){V({params,reason:e.message});}
  },65);return ()=>clearTimeout(id);
 },[params,image,tape]);
 const {result,reason}=preview;
 const ready=!!image&&(tape?!!flat&&params.length>0&&params.end>params.start:!!result&&preview.params===params);
 function sample(x,y){
   const c=getColor(image,x,y);if(!c){E('透明区域不能取色');return;}
   change({[pick]:c});K(pick==='backgroundRGB'&&!params.inkRGB?'inkRGB':null);
 }
 function auto(){
  try{const r=analyzeTape(image,params.axis,null,{maxSize:1440});
   if(!r?.angleReliable){E('未识别到稳定长边，请拖动选框。');return;}
   change({crop:r.crop,rad:r.rotationRad});R(key+1);
  }catch(e){E(e.message);}
 }
 function go(i){T(i);K(null);E('');body.current.scrollTop=0;}
 async function save(){
  if(!ready||busy)return;
  B(true);E('');
  try{
   const meta={version:MATERIAL_POSTPROCESS_VERSION,source:revision.current,confirmed:true,confirmedAt:new Date().toISOString()};
   if(tape){
    const {axis,rad,crop,length,start,end}=params;
    if(!(length>0&&start>=0&&end>start&&end<=length))throw Error('请检查循环区间');
    const g=flat.getContext('2d'),test=g.getImageData(0,0,flat.width,flat.height).data;
    if(!test.some((v,i)=>i%4===3&&v>32))throw Error('选区没有图案，请重新校正');
    await onSave({type:'tape',source:meta.source,value:{tapeAxis:axis,tapeStraightenRad:rad,tapeFlatCrop:crop,
      tapeEffectiveLengthMM:length,tapeRepeatMode:'repeatablePattern',tapeRepeatStartMM:start,
      tapeRepeatEndMM:end,tapeRepeatPeriodMM:round(end-start),tapeProcessing:meta}});
   }else{
    const out=prepareImprint(raw.current,params);if(!out)throw Error('原图未提取到印迹，请调整范围');
    const blob=await new Promise((resolve,reject)=>out.canvas.toBlob(v=>v?.size?resolve(v):reject(Error('生成印迹失败')),'image/png'));
    await onSave({type:'imprint',source:meta.source,blob,value:{...meta,params,coverage:out.coverage,mode:out.mode,contentBounds:out.contentBounds}});
   }
   onClose();
  }catch(e){E(e.message||'保存失败');B(false);}
 }
 const reset=()=>{S(base.current);K(null);E('');R(key+1);};
 return <dialog className="material-postprocess-v4" ref={dialog} onCancel={e=>{e.preventDefault();close();}} aria-label={tape?'胶带处理':'印章处理'}>
  <section className="mp-panel" aria-busy={busy}>
   <header className="mp-head"><button className="material-dialog-cancel" aria-label="取消" onClick={close}>取消</button><h2>{tape?'胶带处理':'印章处理'}</h2><button disabled={busy} onClick={reset}>重置</button></header>
   <nav className="mp-steps">{steps.map((label,i)=><button key={label} disabled={busy||(!step&&!!i&&!ready)} aria-pressed={step===i} onClick={()=>go(i)}><b>{i+1}</b>{label}</button>)}</nav>
   <div className="mp-body" ref={body} inert={busy}>
    {!image?<p>{error||'正在读取素材…'}</p>:<div className="mp-page" key={step}>
     {step===0?<>
      <div className="mp-group">
       <div className="mp-row"><h3>{tape?'调整胶带边缘':'选取图案范围'}</h3>
        {tape?<button className="mp-soft" onClick={auto}><Icon name="spark"/>自动校正</button>:
        <select aria-label="图案识别" value={params.mode} onChange={e=>{const mode=e.target.value;change({mode});K(mode==='sample'?'backgroundRGB':null);}}>
          {Object.entries(modes).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>}
       </div>
       <CropStage image={image} box={{crop:params.crop,rad:params.rad||0}} onChange={b=>change(tape?b:{crop:b.crop})} tape={tape} pick={pick} onSample={sample} resetKey={key}/>
       <div className="mp-row"><small>{pick?'在原图上点选'+(pick==='inkRGB'?'图案色':'底色'):tape?'拖动框内移动，拖圆柄旋转':'拖动四角，避开印章外沿'}</small>
         {tape?<button onClick={()=>{change({...turn(image,params,params.rad+Math.PI),start:round(params.length-params.end),end:round(params.length-params.start)});R(key+1);}}><Icon name="rotate"/>调转 180°</button>:
          <button onClick={()=>{K(null);change({crop:full});R(key+1);}}>选取全图</button>}
       </div>
       {!tape&&params.mode==='sample'&&<div className="mp-picks">{['backgroundRGB','inkRGB'].map((k,i)=><button aria-pressed={pick===k} key={k} onClick={()=>K(pick===k?null:k)}><i style={{background:params[k]?'rgb('+params[k].join(',')+')':'transparent'}}/>{i?'点选图案色':'点选底色'}</button>)}</div>}
      </div>
      {tape?<div className="mp-group"><div className="mp-row"><h3>校正预览</h3><small>{params.length?'左右滑动检查边缘':'请填写下方有效长度'}</small></div>
       <Strip image={flat}/><NumberField label="有效长度" value={params.length} min={.1} max={99999} onChange={v=>change(repeatLength(params,v))}/>
      </div>:<div className="mp-group"><div className="mp-row"><h3>提取预览</h3><small>{result?modes[result.mode]+' · 占比 '+Math.round(result.coverage*100)+'%':''}</small></div>
       <div className="mp-mini mp-grid">{result?<Bitmap image={result.canvas}/>:<small>{reason||'正在识别…'}</small>}</div>
       {params.mode!=='alpha'&&<Track label="底纹抑制" min={3} max={45} value={Math.round(params.threshold*100)} onChange={v=>change({threshold:Math.round(v)/100})}/>}
      </div>}
     </>:tape?<Cycle image={flat} {...params} change={change}/>:<StampFinish stamp={params} {...{change,result,reason}}/>}
    </div>}
   </div>
   {error&&image&&<div className="mp-error" role="alert">{error}</div>}
   <footer className="mp-foot">
    {step?<button className="mp-prev" disabled={busy} onClick={()=>go(0)}>上一步</button>:<button disabled={busy} onClick={close}>取消</button>}
    {step===1&&tape&&params&&<small>循环 {round(params.end-params.start)} mm</small>}
    <button className="mp-primary" disabled={busy||!ready} onClick={()=>step?save():go(1)}>{busy?'保存中…':step?<><Icon name="check"/>{tape?'保存循环':'保存印迹'}</>:<>下一步<Icon name="next"/></>}</button>
   </footer>
  </section>
 </dialog>;
}
