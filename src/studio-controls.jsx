import React from 'react';
import {iconMarkup} from './icons.js';
import {Unit} from './editor-studio.jsx';
import {inspectorPenStyles} from './editor-inspector-model.js';

export function Glyph({name}){
  return <span className="desk-icon" aria-hidden="true" dangerouslySetInnerHTML={{__html:iconMarkup(name)}}/>;
}
export function Choices({label,options,value,change}){
  return <div className="desk-options" role="group" aria-label={label}>{options.map(([key,name,icon])=>
    <button type="button" aria-pressed={value===key} key={key} onClick={()=>change(key)}>
      {icon?<Glyph name={icon}/>:null}{name}</button>)}</div>;
}
export function Slider({name,value,min=0,max=100,unit='%',step=1,change}){
  return <label className="desk-slider"><span>{name}</span>
    <input aria-label={name} type="range" min={min} max={max} step={step} value={value} onChange={e=>change(+e.target.value)}/>
    <output>{+Number(value).toFixed(2)} {unit}</output></label>;
}
const colors=['#232b29','#365947','#808e6f','#daa04f','#b85948','#daa7a8','#876694','#496e9a','#a5c6ca','#ffffff'];
export function Swatches({name='自定义颜色',value,change}){
  return <div className="desk-swatches">
    {colors.map(hex=><button type="button" key={hex} style={{backgroundColor:hex}} aria-label={'颜色 '+hex}
      aria-pressed={value?.toLowerCase()===hex} onClick={()=>change(hex)}/>)}
    <label title={name}><input type="color" aria-label={name} value={value} onChange={e=>change(e.target.value)}/></label>
  </div>;
}
const erasers=[['fine','精细','只修最上层命中的一笔，保留交叠的笔迹。'],
  ['standard','局部','擦掉经过的部分，保留笔迹两端。'],['brush','整笔','碰到笔迹时删除整条笔画。']];
export function EraserTypes({tools,setting}){
  const style=tools.fabricEraserStyle||'standard';
  return <>
    <div className="desk-samples">{erasers.map(([id,label])=>
      <button key={id} type="button" aria-label={label+'橡皮擦'} aria-pressed={style===id}
        onClick={()=>setting('fabricEraserStyle',id)}>
        <svg viewBox="0 0 92 38" fill="none" strokeLinecap="round">
          <path stroke="#dbaf73" strokeWidth="5" d={id==='fine'?'M12 27L79 10':id==='standard'?'M12 27L36 21M57 16L79 10':'M12 27L79 10'} opacity={id==='brush'?.2:1}/>
          <path stroke="currentColor" strokeWidth="3.5" d={id==='brush'?'M12 11Q24 6 36 13T79 27':'M12 11Q24 6 36 13M56 23Q68 31 79 27'} opacity={id==='brush'?.2:1}/>
          <circle cx="46" cy="19" r="9" stroke="currentColor" strokeDasharray={id==='brush'?'3 3':undefined}/>
          {id==='fine'?<circle cx="46" cy="19" r="1.8" fill="currentColor"/>:null}
        </svg>{label}</button>)}</div>
    <p className="desk-note">{erasers.find(e=>e[0]===style)?.[2]}</p>
    <Choices label="擦除范围" options={[[ 'all','全部笔迹'],['pen','仅画笔'],['marker','仅荧光笔']]}
      value={tools.fabricEraserScope||'all'} change={v=>setting('fabricEraserScope',v)}/>
  </>;
}

export function PenTypes({tools,setting,color}){
  return <div className="desk-samples">{[['pressure','钢笔'],['ballpoint','圆珠笔'],['brush','画笔']].map(([id,name],i)=>
    <button type="button" key={id} aria-pressed={(tools.fabricPenStyle||'pressure')===id}
      onClick={()=>setting('fabricPenStyle',id)}>
      <svg viewBox="0 0 92 38"><path d={i===1?'M10 26Q41 -3 46 19T82 10':
        'M8 29Q41 -9 48 17Q51 35 83 8Q48 46 43 21Q40 5 8 29Z'}
        fill={i===1?'none':color} stroke={color} strokeWidth={[.5,2.4,4][i]} strokeLinecap="round"/></svg>
      {name}</button>)}</div>;
}

export function LassoOptions({state,onAction}){
  const filter=state.selectionFilter||{};
  return <>
    <Choices label="套选条件" value={state.selectionMode||'contain'}
      options={[[ 'contain','完整包含','marquee'],['intersect','相交即可','copy']]}
      change={mode=>onAction('fabric-selection-mode',mode)}/>
    <h4 className="desk-caption">可选对象</h4>
    <div className="desk-filters">{[['material','素材','material'],['shape','图形','shape'],['text','文字','text'],['ink','笔迹','pen']].map(([key,label,icon])=>{
      const active=filter[key]!==false&&!(key==='ink'&&filter.lockInk);
      return <button type="button" key={key} aria-pressed={active}
        onClick={()=>onAction('fabric-selection-filter',key,!active)}>
        <Glyph name={icon}/>{label}<i>{active?'✓':''}</i></button>;
    })}</div>
  </>;
}

export function TextFormat({text,change,more}){
  return <>
    <div className="desk-split">
      <div className="desk-format">{[['bold','粗体','B'],['italic','斜体','I'],['underline','下划线','U'],['strikethrough','删除线','S']].map(([key,name,glyph])=>
        <button type="button" aria-label={name} key={key} aria-pressed={!!text[key]} data-format={key}
          onClick={()=>change(key,!text[key])}>{glyph}</button>)}</div>
      <div className="desk-format">{[['left','左对齐'],['center','居中对齐'],['right','右对齐']].map(([key,name],i)=>
        <button type="button" key={key} aria-label={name} aria-pressed={key===(text.alignment||'left')} onClick={()=>change('alignment',key)}>
          <svg viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round">
            <path d={'M2 4h16 M'+(2+i*3)+' 8h10 M2 12h16 M'+(2+i*3)+' 16h10'}/></svg></button>)}</div>
    </div>
    <Swatches name="文字颜色" value={text.color||'#30463d'} change={v=>change('color',v)}/>
    <div className="desk-links"><button type="button" onClick={()=>more('text-style')}>描边与阴影</button>
      <button type="button" onClick={()=>more('lettering')}>艺术标题</button></div>
  </>;
}

export function QuickObject({entry,page,change,act}){
  if(!entry)return null;
  const item=entry.value,kind=entry.kind,mat=kind==='material',ink=kind==='ink';
  const angle=item.rotation||0,mm=page.physicalPageHeightMM/page.canvas.height;
  const rotate=delta=>change('inspector-rotation',delta===0?0:((angle+delta+540)%360)-180);
  const layer=operation=>act('fabric-layer-operation',{id:item.id,operation});
  return <div className="quick-object">
    {ink?<><div className="desk-ink">
      <select aria-label="笔迹样式" value={item.penStyle||'pressure'} onChange={e=>change('inspector-ink-style',e.target.value)}>
        {inspectorPenStyles.map(([key,label])=><option value={key} key={key}>{label}</option>)}</select>
      <Unit name="粗细" min={.1} max={30} value={item.width*mm} set={v=>change('inspector-ink-width-mm',v)}/></div>
      <Swatches name="笔迹颜色" value={item.color} change={v=>change('inspector-ink-color',v)}/></>:null}
    {mat||kind==='shape'||kind==='text'?<div className="desk-options">
      <button type="button" onClick={()=>rotate(-90)} aria-label="左转 90°"><Glyph name="rotate"/>左转</button>
      <button type="button" onClick={()=>rotate(0)}>回正</button>
      <button type="button" onClick={()=>rotate(90)} aria-label="右转 90°"><Glyph name="rotate"/>右转</button>
    </div>:null}
    {mat?<div className="desk-options">
      <button type="button" onClick={()=>change('inspector-flipped',!item.isFlippedHorizontally)}>左右镜像</button>
      <button type="button" onClick={()=>change('inspector-studio-vertical',true)}>上下镜像</button>
      {!item.tapeStrip?<button type="button" onClick={()=>change('inspector-material-reset-size',true)}>原尺寸</button>:null}
    </div>:null}
    <Slider name="不透明度" value={Math.round((item.opacity??1)*100)} change={v=>change('inspector-opacity',v/100)}/>
    <div className="desk-options">{[['up','上移','up'],['down','下移','down'],['lock','锁定','lock']].map(([op,name,icon])=>
      <button key={op} type="button" onClick={()=>layer(op)}><Glyph name={icon}/>{name}</button>)}</div>
  </div>;
}
