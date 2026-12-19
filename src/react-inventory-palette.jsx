import React,{useState} from 'react';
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

export function InventoryPalette({colors,total,initial,onSelect}){
  const [settings,setSettings]=useState(initial||{hue:30,tone:3,saturation:48,scheme:1,choice:0});
  const {hue,tone,saturation,scheme,choice}=settings;
  const [label,angles,note]=schemes[scheme];
  const palette=(scheme?angles:[0,0,0]).map((offset,i)=>{
    const h=(hue+offset+360)%360;
    const t=scheme?tone:(i===0?tone:i===1?(tone+2)%7:(tone+5)%7);
    const rgb=wheelRGB(h,shades[t],saturation/100);
    return {h,t,rgb,code:hex(rgb)};
  });
  function update(changes,jump=false){
    const next={...settings,...changes};
    setSettings(next);
    const rgb=changes.choice!=null?palette[next.choice].rgb:
      wheelRGB(next.hue,shades[next.tone],next.saturation/100);
    onSelect({type:'palette',rgb,settings:next},jump);
  }
  const pick=(h,t,jump=false)=>update({hue:h,tone:t,choice:0},jump);
  return <section className="inventory-palette" aria-label="配色灵感">
    <div className="inventory-insight-heading"><h2>配色灵感</h2>
      <span role="status">{colors.progress?'取色中 · ':''}{colors.entries.length} / {total} 种</span></div>
    <div className="palette-layout">
      <div className="palette-picker">
        <svg className="palette-wheel" viewBox="0 0 220 220" role="group" aria-label="24 色相环，内浅外深">
          {tiles.map(({hue:h,tone:t,d})=><path key={h+'-'+t} d={d} fill={hex(wheelRGB(h,shades[t],saturation/100))}
            stroke="#fffefa" strokeOpacity=".22" strokeWidth=".28" onClick={()=>pick(h,t,true)}/>)}
          {palette.map(({h,t},i)=>{
            const [x,y]=xy(h,26.25+t*12.5);
            return <g key={i} pointerEvents="none">
              <line x1="110" y1="110" x2={x} y2={y} stroke="#fff" strokeWidth="1.5" strokeDasharray="3 3"/>
              <circle cx={x} cy={y} r={i===choice?6:4} fill="none" stroke="#fff" strokeWidth="2.5"/>
              <circle cx={x} cy={y} r={i===choice?7.5:5.5} fill="none" stroke="#31493b" strokeWidth="1"/>
            </g>;
          })}
          <circle cx="110" cy="110" r="19.5" fill="#fffefa"/>
          <text x="110" y="114" textAnchor="middle" fontSize="11" fill="#355846">{hue}°</text>
        </svg>
        <div className="palette-tuning">
          <label>色相<input type="range" min="0" max="345" step="15" value={hue} onChange={e=>pick(+e.target.value,tone)}/></label>
          <label>明度<input type="range" min="0" max="6" value={6-tone} onChange={e=>pick(hue,6-e.target.value)}/></label>
          <label>饱和度<input type="range" min="0" max="100" value={saturation} onChange={e=>update({saturation:+e.target.value,choice:0})}/></label>
        </div>
      </div>
      <div className="palette-options">
        <div className="palette-schemes" role="group" aria-label="配色方式">
          {schemes.map(([name],i)=><button key={name} aria-pressed={label===name}
            onClick={()=>{update({scheme:i,choice:0});}}>{name}</button>)}
        </div>
        <p>{note}</p>
        <div className="palette-samples">{palette.map(({code},i)=>
          <button key={i} aria-pressed={choice===i} onClick={()=>{update({choice:i},true);}}>
            <i style={{background:code}}/>{code}</button>)}</div>
        <p>点色环或色卡，查看相近素材。</p>
      </div>
    </div>
    {!colors.progress&&colors.entries.length<total?<button className="btn mini" onClick={colors.scan}>重试未取色的素材</button>:null}
    {!total?<p>添加素材后，即可按配色查找。</p>:null}
  </section>;
}
