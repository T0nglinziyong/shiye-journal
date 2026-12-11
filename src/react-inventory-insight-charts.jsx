import React from 'react';
import {formatPurchaseAmount} from './purchase-details.js';

const pieColors=['#58765c','#a8bba2','#d0ad91','#829d8b','#c6d2ba','#a47760','#708b74',
  '#dcc6aa','#6c858a','#b9c09b','#8e9e79','#bd9276','#6b7d69','#e0c6b7'];

function slicePath(start,end,cx=50,cy=50,radius=43){
  const point=angle=>[cx+radius*Math.sin(angle),cy-radius*Math.cos(angle)];
  const [x1,y1]=point(start),[x2,y2]=point(end);
  return `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${end-start>Math.PI?1:0} 1 ${x2} ${y2} Z`;
}

export function InventoryKindPie({items,selected,onSelect,unit='种素材',label='素材类型'}){
  const total=items.reduce((sum,item)=>sum+item.count,0);
  let angle=0;
  const sectors=items.map((item,index)=>{
    const start=angle;
    angle+=item.count/total*Math.PI*2;
    const middle=items.length===1?Math.PI/2:(start+angle)/2;
    return {item,index,start,end:angle,middle,side:Math.sin(middle)<0?'left':'right',
      targetY:110-72*Math.cos(middle),edgeX:150+65*Math.sin(middle),edgeY:110-65*Math.cos(middle),
      radialX:150+72*Math.sin(middle),radialY:110-72*Math.cos(middle)};
  });
  for(const side of ['left','right']){
    const group=sectors.filter(sector=>sector.side===side).sort((a,b)=>a.targetY-b.targetY);
    const gap=18;
    group.forEach((sector,index)=>{sector.labelY=Math.max(16,Math.min(204,sector.targetY),
      index?group[index-1].labelY+gap:16);});
    if(group.at(-1)?.labelY>204){
      group[group.length-1].labelY=204;
      for(let index=group.length-2;index>=0;index--)
        group[index].labelY=Math.min(group[index].labelY,group[index+1].labelY-gap);
    }
  }
  return <div className="inventory-kind-pie-layout">
    <svg className="inventory-kind-pie" viewBox="0 0 300 220" role="img" aria-label={`${label}比例`}>
      {sectors.map(({item,index,start,end})=><path key={item.id}
          d={items.length===1?'M 150 45 A 65 65 0 1 1 149.999 45 Z':slicePath(start,end,150,110,65)}
          fill={pieColors[index%pieColors.length]} stroke="#fffefa" strokeWidth="1.5"
          className="inventory-kind-slice" data-selected={selected===item.id?'true':undefined}
          onClick={event=>{onSelect(item.id);if(event.detail>0)event.currentTarget.blur();}}
          onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onSelect(item.id);}}}
          tabIndex="0" role="button" aria-label={`${item.name}，${item.count} ${unit}`} aria-pressed={selected===item.id}>
          <title>{item.name} · {item.count} {unit}</title>
        </path>)}
      <circle cx="150" cy="110" r="34" fill="#fffefa" pointerEvents="none"/>
      <text x="150" y="107" textAnchor="middle" className="inventory-kind-pie-total">{total}</text>
      <text x="150" y="119" textAnchor="middle" className="inventory-kind-pie-label">{unit}</text>
      {sectors.map(sector=>{
        const {item,index,side,edgeX,edgeY,radialX,radialY,labelY}=sector;
        const left=side==='left',lineEnd=left?76:224,labelX=left?68:232;
        const curveX=left?88:212;
        const shortened=[...item.name].slice(0,4).join('')+([...item.name].length>4?'…':'');
        return <g key={`label-${item.id}`} className="inventory-kind-callout" tabIndex="0"
          role="button" aria-label={`${item.name}，${item.count} ${unit}`}
          aria-pressed={selected===item.id}
          onClick={()=>onSelect(item.id)}
          onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onSelect(item.id);}}}>
          <title>{item.name} · {item.count} {unit}</title>
          <path d={`M ${edgeX} ${edgeY} L ${radialX} ${radialY} Q ${curveX} ${labelY} ${lineEnd} ${labelY}`}
            fill="none" stroke="#a8b6a7" strokeWidth="0.9" strokeLinecap="round"/>
          <path d={`M ${left?lineEnd-4:lineEnd} ${labelY} h 4`}
            stroke={pieColors[index%pieColors.length]} strokeWidth="2" strokeLinecap="round"/>
          <text x={labelX} y={labelY+3} textAnchor={left?'end':'start'}>
            {shortened}<tspan className="inventory-kind-callout-percent"> {Math.round(item.count/total*100)}%</tspan>
          </text>
        </g>;
      })}
    </svg>
  </div>;
}

export function InventoryActivityTrends({buckets,selected,onSelect}){
  const rows=[['intake','累计入库','#688463',value=>`${value} 件`],
    ['outflow','累计使用','#c5a185',value=>`${value} 件`],
    ['spendCents','累计开销','#698e96',formatPurchaseAmount]];
  return <div className="inventory-trend-list">{rows.map(([key,label,color,format])=>{
    let running=0;
    const values=buckets.map(bucket=>(running+=bucket[key]||0));
    const max=Math.max(1,...values);
    const points=values.map((value,index)=>[buckets.length===1?50:index/(buckets.length-1)*100,
      92-value/max*76]);
    return <div className="inventory-trend" key={key}>
      <div className="inventory-trend-heading"><span style={{color}}>{label}</span><strong>{format(running)}</strong></div>
      <div className="inventory-trend-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d="M 0 92 H 100" stroke="#e5ebe2" strokeWidth="1"/>
          {points.length?<polyline points={points.map(point=>point.join(',')).join(' ')}
            fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke"/>:null}
        </svg>
        <div className="inventory-trend-targets">{buckets.map((bucket,index)=><button key={bucket.key}
          type="button" aria-pressed={selected===bucket.key} aria-label={`${bucket.label}${label} ${format(values[index])}，查看该期素材`}
          onClick={()=>onSelect(bucket.key)} title={`${bucket.label} · ${format(values[index])}`}/>)}</div>
      </div>
    </div>;
  })}{buckets.length?<div className="inventory-trend-axis"><span>{buckets[0].label}</span>
    <span>{buckets[Math.floor((buckets.length-1)/2)].label}</span><span>{buckets.at(-1).label}</span></div>:null}</div>;
}

const monthKey=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}`;
const dayKey=date=>`${monthKey(date)}-${String(date.getDate()).padStart(2,'0')}`;

export function InventoryActivityCalendar({activity,selected,onSelect,requestedMonth='',onMonthChange=()=>{}}){
  const months=activity.months;
  const month=months.includes(requestedMonth)?requestedMonth:months.at(-1);
  const index=months.indexOf(month);
  if(!month)return null;
  const [year,number]=month.split('-').map(Number);
  const monthTotals=activity.buckets.find(bucket=>bucket.key===`m-${month}`);
  const first=new Date(year,number-1,1);
  const offset=(first.getDay()+6)%7;
  const count=new Date(year,number,0).getDate();
  const cells=[...Array(offset).fill(null),...Array.from({length:count},(_,i)=>new Date(year,number-1,i+1))];
  const max=Math.max(1,...[...activity.days.values()]
    .filter(day=>day.key.startsWith(month+'-')).map(day=>Math.max(day.intake,day.outflow)));
  const maxSpend=Math.max(1,...[...activity.days.values()]
    .filter(day=>day.key.startsWith(month+'-')).map(day=>day.spendCents||0));
  return <div className="inventory-activity-calendar">
    <p className="inventory-insight-caption">入库 {monthTotals?.intake||0} 件 · 使用 {monthTotals?.outflow||0} 件 · 开销 {formatPurchaseAmount(monthTotals?.spendCents||0)}</p>
    <div className="inventory-calendar-nav">
      <button type="button" disabled={index<=0} onClick={()=>onMonthChange(months[index-1])} aria-label="上个月">‹</button>
      <strong>{year} 年 {number} 月</strong>
      <button type="button" disabled={index>=months.length-1} onClick={()=>onMonthChange(months[index+1])} aria-label="下个月">›</button>
    </div>
    <div className="inventory-calendar-grid">
      {['一','二','三','四','五','六','日'].map(day=><span key={day} className="inventory-calendar-weekday">{day}</span>)}
      {cells.map((date,i)=>{
        if(!date)return <span key={`pad-${i}`} className="inventory-calendar-pad"/>;
        const key=dayKey(date),data=activity.days.get(key),hasData=!!data;
        return <button key={key} type="button" disabled={!hasData}
          aria-pressed={selected===key} aria-label={`${number}月${date.getDate()}日：入库 ${data?.intake||0} 件，使用 ${data?.outflow||0} 件，开销 ${formatPurchaseAmount(data?.spendCents||0)}`}
          onClick={()=>onSelect(key)}>
          <span>{date.getDate()}</span>
          {hasData?<span className="inventory-calendar-marks" aria-hidden="true">
            {data.intake?<i className="intake" style={{width:`${Math.max(12,data.intake/max*100)}%`}}/>:null}
            {data.outflow?<i className="outflow" style={{width:`${Math.max(12,data.outflow/max*100)}%`}}/>:null}
            {data.spendCents?<i className="spend" style={{width:`${Math.max(12,data.spendCents/maxSpend*100)}%`}}/>:null}
          </span>:null}
        </button>;
      })}
    </div>
  </div>;
}
