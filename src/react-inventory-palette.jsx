import {referenceColors} from './palette-search.js';
import React,{useRef,useState} from 'react';
import {wheelRGB,hex} from './inventory-colors.js';

const schemes=[
  ['同色系',[0],'同一色相，变化明暗'],
  ['邻近色',[0,-30,30],'相邻 30°，过渡柔和'],
  ['类似色',[0,-60,60],'相隔 60°，增加层次'],
  ['三角配色',[0,-120,120],'相隔 120°，突出多种色彩'],
  ['分裂互补',[0,-150,150],'相隔 150°，平衡冷暖'],
  ['互补色',[0,180],'相对 180°，强调对比']
];
const shades=[.93,.855,.765,.665,.565,.465,.365];
const xy=(a,r)=>[110+r*Math.cos(a*Math.PI/180),110-r*Math.sin(a*Math.PI/180)];
const tiles=Array.from({length:24},(_,index)=>shades.map((_,tone)=>{
  const hue=index*15,inner=20+tone*12.5,outer=inner+12.5,a=hue-7.5,b=hue+7.5;
  return {hue,tone,d:`M${xy(a,inner)} L${xy(a,outer)} A${outer} ${outer} 0 0 0 ${xy(b,outer)} L${xy(b,inner)} A${inner} ${inner} 0 0 1 ${xy(a,inner)}Z`};
})).flat();

function coordinates(rgb){
  const [r,g,b]=rgb.map(n=>n/255),hi=Math.max(r,g,b),lo=Math.min(r,g,b),delta=hi-lo;
  const light=(hi+lo)/2;
  const h=delta?(hi===r?(g-b)/delta:hi===g?2+(b-r)/delta:4+(r-g)/delta)*60:0;
  return {hue:(Math.round(h)+360)%360,light:Math.round(light*100),
    saturation:delta?Math.round(delta/(1-Math.abs(2*light-1))*100):0};
}
const makeColor=({hue,light,saturation})=>wheelRGB(hue,light/100,saturation/100);
const initialColor={rgb:makeColor({hue:0,light:56,saturation:48}),w:1};
function generate(base,scheme){
  const offsets=scheme===0?[0,0,0]:schemes[scheme][1];
  return offsets.map((offset,i)=>({w:1/offsets.length,rgb:makeColor({...base,
    hue:(base.hue+offset+360)%360,light:scheme===0&&i?
      (i===1?base.light*.62:base.light+(100-base.light)*.48):base.light})}));
}

export function InventoryPalette({total,initial,onSelect}){
  const [settings,setSettings]=useState(initial||{colors:[initialColor],choice:0,scheme:-1});
  const [fine,setFine]=useState(false);
  const [message,setMessage]=useState('');
  const input=useRef(null),drag=useRef(null),request=useRef(0);
  const {colors,choice,scheme}=settings,active=colors[choice];
  const tuning=settings.tuning||coordinates(active.rgb);
  const {hue,light,saturation}=tuning;
  function update(colors,choice,scheme=-1,jump=false,tuning=null){
    request.current++;
    setMessage('');
    const next={colors,choice,scheme,tuning};
    setSettings(next);
    onSelect({type:'palette',settings:next},jump);
  }
  function tune(change){
    const next={...tuning,...change};
    const edited=colors.map((c,i)=>i===choice?{...c,rgb:makeColor(next)}:c);
    update(scheme>=0&&choice===0?generate(next,scheme).map((c,i)=>({...c,w:colors[i].w})):edited,
      choice,choice===0?scheme:-1,false,next);
  }
  function resize(index,value){
    const other=colors.reduce((sum,c,i)=>i===index?sum:sum+c.w,0);
    update(colors.map((c,i)=>({...c,w:i===index?value:c.w/other*(1-value)})),choice,scheme,false,tuning);
  }
  function move(e){
    const start=drag.current;
    if(!start||start.id!==e.pointerId)return;
    const {index,base,width,x}=start,a=base[index].w,b=base[index+1].w;
    const min=Math.min(.025,(a+b)/3);
    const delta=Math.max(min-a,Math.min(b-min,(e.clientX-x)/width));
    update(base.map((c,i)=>({...c,w:c.w+(i===index?delta:i===index+1?-delta:0)})),choice,scheme,false,tuning);
  }
  async function upload(e){
    const file=e.target.files?.[0];e.target.value='';
    if(!file)return;
    const id=++request.current;
    setMessage('正在本机提取颜色…');
    try{
      const extracted=await referenceColors(file);
      if(id!==request.current)return;
      if(extracted.length)update(extracted,0);
      else setMessage('图片完全透明，请换一张图片。');
    }catch{if(id===request.current)setMessage('图片读取失败，请换一张图片。');}
  }
  return <section className="inventory-palette" aria-label="配色灵感">
    <div className="inventory-insight-heading"><h2>配色灵感</h2>
      <input ref={input} hidden type="file" accept="image/*" onChange={upload}/>
      <div className="palette-tools"><button aria-expanded={fine} onClick={()=>setFine(!fine)}>微调</button>
      <button className="palette-upload" onClick={()=>input.current.click()}>图片取色</button></div>
    </div>
    {message?<p role="status">{message}</p>:null}
    <div className="palette-layout">
      <div className="palette-picker">
        <svg className="palette-wheel" viewBox="0 0 220 220" role="group" aria-label="24 色相环，内浅外深">
          {tiles.map(({hue:h,tone:t,d})=><path key={h+'-'+t} d={d} fill={hex(wheelRGB(h,shades[t],(saturation||48)/100))}
            stroke="#fffefa" strokeOpacity=".22" strokeWidth=".28"
            onClick={()=>tune({hue:h,light:Math.round(shades[t]*100),saturation:saturation||48})}/>)}
          {colors.map(({rgb},i)=>{
            const c=coordinates(rgb),[x,y]=xy(c.hue,26+Math.min(75,Math.max(0,(93-c.light)*1.33)));
            return <g key={i} pointerEvents="none">
              <line x1="110" y1="110" x2={x} y2={y} stroke="#fff" strokeWidth="1.5" strokeDasharray="3 3"/>
              <circle cx={x} cy={y} r={i===choice?6:4} fill={hex(rgb)} stroke="#fff" strokeWidth="2.5"/>
              <circle cx={x} cy={y} r={i===choice?7.5:5.5} fill="none" stroke="#31493b" strokeWidth="1"/>
            </g>;
          })}
          <circle cx="110" cy="110" r="19.5" fill={hex(active.rgb)} stroke="white" strokeWidth="2"/>
        </svg>
      </div>
      <div className="palette-options">
        <div className="palette-schemes" role="group" aria-label="配色方式">
          {schemes.map(([name,,note],i)=><button title={note} key={name} aria-pressed={scheme===i}
            onClick={()=>update(generate(tuning,i),0,i,false,tuning)}>{name}</button>)}
        </div>
        {fine?<div className="palette-tuning">
          <label>色相<input type="range" min="0" max="359" value={hue} onChange={e=>tune({hue:+e.target.value})}/></label>
          <label>明度<input type="range" min="0" max="100" value={light} onChange={e=>tune({light:+e.target.value})}/></label>
          <label>饱和度<input type="range" min="0" max="100" value={saturation} onChange={e=>tune({saturation:+e.target.value})}/></label>
        </div>:null}
        <p>{colors.length>1?'点色块调色，拖动分界线调比重':'点色环选色，或点 ＋ 添加颜色'}</p>
        <div className="palette-samples">
          {colors.map(({rgb,w},i)=><button key={i} aria-pressed={choice===i} aria-label={'颜色 '+(i+1)+' '+hex(rgb)}
            style={{background:hex(rgb),flex:w}} onClick={()=>update(colors,i,scheme)}/>)}
          {colors.slice(1).map((_,i)=><span key={i} className="palette-grip" aria-hidden="true"
            style={{left:colors.slice(0,i+1).reduce((s,c)=>s+c.w,0)*100+'%'}}
            onPointerDown={e=>{
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current={id:e.pointerId,x:e.clientX,width:e.currentTarget.parentNode.clientWidth,index:i,base:colors};
            }} onPointerMove={move} onLostPointerCapture={()=>{drag.current=null;}}/>)}
        </div>
        <div className="palette-chips" role="group" aria-label="当前配色">
          {colors.map((c,i)=><button key={i} aria-label={'选择颜色 '+(i+1)} aria-pressed={choice===i}
            style={{background:hex(c.rgb)}} onClick={()=>update(colors,i,scheme)}/>)}
          {colors.length<8?<button aria-label="添加颜色" onClick={()=>update([...colors.map(c=>({...c,w:c.w*colors.length/(colors.length+1)})),
            {rgb:makeColor({...tuning,hue:(hue+45)%360,saturation:saturation||48,light:Math.max(20,Math.min(85,light))}),w:1/(colors.length+1)}],colors.length)}>＋</button>:null}
        </div>
        <div className="palette-edit">
          <label className="palette-code">{hex(active.rgb)}<input type="color" aria-label="自定义颜色" value={hex(active.rgb)}
            onChange={e=>update(colors.map((c,i)=>i===choice?{...c,rgb:e.target.value.slice(1).match(/../g).map(x=>parseInt(x,16))}:c),choice)}/></label>
          {colors.length>1?<><label>比重<input aria-label="选中颜色比重" type="range" min="1" max="95"
            value={Math.round(active.w*100)} onChange={e=>resize(choice,+e.target.value/100)}/></label>
            <button onClick={()=>update(colors.filter((_,i)=>i!==choice).map(c=>({...c,w:c.w/(1-active.w)})),Math.max(0,choice-1))}>移除</button></>:null}
        </div>
        <div className="palette-search">
          {colors.length>1?<button onClick={()=>update([{...active,w:1}],0)}>仅留此色</button>:null}
          <button onClick={()=>update(colors,choice,scheme,true,tuning)}>查看相近素材</button>
        </div>
      </div>
    </div>
    {!total?<p>添加素材后，即可按配色查找。</p>:null}
  </section>;
}
