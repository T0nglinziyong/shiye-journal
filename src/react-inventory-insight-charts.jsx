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
  // Rotate the sectors so the labels are shared between both sides of the chart.
  // Keeping their circular order also keeps connector lines from crossing.
  const rotation=Array.from({length:72},(_,step)=>step*Math.PI/36).reduce((best,current)=>{
    let angle=current,left=0,right=0,top=0;
    for(const item of items){
      const middle=angle+item.count/total*Math.PI;
      if(Math.sin(middle)<0)left++;else right++;
      if(Math.cos(middle)>.65)top++;
      angle+=item.count/total*Math.PI*2;
    }
    const cost=Math.abs(left-right)*5+Math.max(0,top-2)*3;
    return cost<best.cost?{angle:current,cost}:best;
  },{angle:0,cost:Infinity}).angle;
  let angle=rotation;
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
    const gap=22;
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
        const elbowX=left?90:210;
        const shortened=[...item.name].slice(0,4).join('')+([...item.name].length>4?'…':'');
        return <g key={`label-${item.id}`} className="inventory-kind-callout" tabIndex="0"
          role="button" aria-label={`${item.name}，${item.count} ${unit}`}
          aria-pressed={selected===item.id}
          onClick={()=>onSelect(item.id)}
          onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onSelect(item.id);}}}>
          <title>{item.name} · {item.count} {unit}</title>
          <path d={`M ${edgeX} ${edgeY} L ${radialX} ${radialY} L ${elbowX} ${labelY} L ${lineEnd} ${labelY}`}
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
  const firstTime=new Date(buckets[0]?.start||0).getTime();
  const lastTime=new Date(buckets.at(-1)?.start||0).getTime();
  const duration=Math.max(1,lastTime-firstTime);
  const xAt=bucket=>10+88*(new Date(bucket.start).getTime()-firstTime)/duration;
  const xPositions=buckets.map(xAt);
  const tickCount=buckets.length>1?5:1;
  const ticks=Array.from({length:tickCount},(_,index)=>{
    const fraction=tickCount===1?0:index/(tickCount-1);
    const date=new Date(firstTime+(lastTime-firstTime)*fraction);
    return {x:10+88*fraction,label:lastTime-firstTime>90*86400000?
      `${String(date.getFullYear()).slice(2)}/${date.getMonth()+1}`:
      `${date.getMonth()+1}/${date.getDate()}`};
  });
  const series=rows.map(([key,label,color,format])=>{
    let running=0;
    const values=buckets.map(bucket=>(running+=bucket[key]||0));
    const max=Math.max(1,...values);
    return {key,label,color,format,values,running,max,
      points:values.map((value,index)=>[xPositions[index],
        92-value/max*76])};
  });
  return <div className="inventory-trend-list">
    <div className="inventory-trend-heading">{series.map(row=><span key={row.key}>
      <i style={{background:row.color}}/>{row.label} <strong>{row.format(row.running)}</strong>
    </span>)}</div>
    <p className="inventory-trend-scale">各指标按自身峰值显示趋势</p>
    <div className="inventory-trend-plot">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {[16,54].map(y=><path key={y} d={`M 10 ${y} H 98`} stroke="#e5ebe2" strokeWidth="1" vectorEffect="non-scaling-stroke"/>)}
        <path d="M 10 12 V 92 H 98" fill="none" stroke="#9eae9c" strokeWidth="1.2" vectorEffect="non-scaling-stroke"/>
        {ticks.map((tick,index)=><path key={index} d={`M ${tick.x} 92 V 95`} stroke="#9eae9c"
          strokeWidth="1" vectorEffect="non-scaling-stroke"/>)}
        {series.map(row=>row.points.length?<polyline key={row.key}
          points={row.points.map(point=>point.join(',')).join(' ')}
          fill="none" stroke={row.color} strokeWidth="2" vectorEffect="non-scaling-stroke"/>:null)}
      </svg>
      <div className="inventory-trend-y-axis" aria-hidden="true"><span>100%</span><span>50%</span><span>0%</span></div>
      <div className="inventory-trend-targets">{buckets.map((bucket,index)=>{
        const left=index? (xPositions[index-1]+xPositions[index])/2:10;
        const right=index<buckets.length-1?(xPositions[index]+xPositions[index+1])/2:98;
        return <button key={bucket.key} style={{left:`${left}%`,width:`${right-left}%`}}
        type="button" aria-pressed={selected===bucket.key}
        aria-label={`${bucket.label}有变动的素材，${series.map(row=>`${row.label} ${row.format(row.values[index])}`).join('，')}`}
        onClick={()=>onSelect(bucket.key)} title={`${bucket.label} · 查看该期素材`}/>;})}</div>
    </div>
    {buckets.length?<div className="inventory-trend-axis" aria-label="时间刻度">{ticks.map((tick,index)=><span
      key={index} style={{left:`${tick.x}%`}} data-edge={index===0?'start':index===ticks.length-1?'end':undefined}>{tick.label}</span>)}</div>:null}
  </div>;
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
  const maxCount=Math.max(1,...[...activity.days.values()]
    .filter(day=>day.key.startsWith(month+'-')).map(day=>Math.max(day.intake,day.outflow)));
  const maxSpend=Math.max(1,...[...activity.days.values()]
    .filter(day=>day.key.startsWith(month+'-')).map(day=>day.spendCents||0));
  return <div className="inventory-activity-calendar">
    <p className="inventory-insight-caption">入库 {monthTotals?.intake||0} 件 · 使用 {monthTotals?.outflow||0} 件 · 开销 {formatPurchaseAmount(monthTotals?.spendCents||0)}</p>
    <div className="inventory-calendar-nav">
      <button type="button" disabled={index<=0} onClick={()=>onMonthChange(months[index-1])} aria-label="上个月">‹</button>
      <select value={month} onChange={event=>onMonthChange(event.target.value)} aria-label="选择年月"
        title="选择年月">{months.map(key=>{const [y,m]=key.split('-');return <option key={key} value={key}>{y} 年 {Number(m)} 月</option>;})}</select>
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
            {data.intake?<i className="intake" style={{width:`${Math.max(2,data.intake/maxCount*100/3)}%`}}/>:null}
            {data.outflow?<i className="outflow" style={{width:`${Math.max(2,data.outflow/maxCount*100/3)}%`}}/>:null}
            {data.spendCents?<i className="spend" style={{width:`${Math.max(2,data.spendCents/maxSpend*100/3)}%`}}/>:null}
          </span>:null}
        </button>;
      })}
    </div>
  </div>;
}
