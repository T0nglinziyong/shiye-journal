import React from 'react';
import {formatPurchaseAmount} from './purchase-details.js';
import {niceTrendCeiling,niceTrendFloor} from './inventory-insights.js';

const pieColors=['#58765c','#a8bba2','#d0ad91','#829d8b','#c6d2ba','#a47760','#708b74',
  '#dcc6aa','#6c858a','#b9c09b','#8e9e79','#bd9276','#6b7d69','#e0c6b7'];

function slicePath(start,end,cx=50,cy=50,radius=43){
  const point=angle=>[cx+radius*Math.sin(angle),cy-radius*Math.cos(angle)];
  const [x1,y1]=point(start),[x2,y2]=point(end);
  return `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${Math.abs(end-start)>Math.PI?1:0} 0 ${x2} ${y2} Z`;
}

export function InventoryKindPie({items,selected,onSelect,unit='种素材',label='素材类型'}){
  const sortedItems=[...items].sort((a,b)=>
    Number(a.id==='__shiye_other_dimensions__')-Number(b.id==='__shiye_other_dimensions__')||
    b.count-a.count);
  const total=sortedItems.reduce((sum,item)=>sum+item.count,0);
  // Start at twelve o'clock and sweep counterclockwise from largest to smallest.
  let angle=0;
  const sectors=sortedItems.map((item,index)=>{
    const start=angle;
    angle-=item.count/total*Math.PI*2;
    const middle=sortedItems.length===1?Math.PI/2:(start+angle)/2;
    return {item,index,start,end:angle,middle,side:Math.sin(middle)<0?'left':'right'};
  });
  // Keep every category legible when there are many groups; the card itself remains fixed and scrolls.
  const maxSideCount=Math.max(0,...['left','right'].map(side=>
    sectors.filter(sector=>sector.side===side).length));
  const chartHeight=Math.max(220,32+(maxSideCount-1)*22);
  const centerY=chartHeight/2,radius=79;
  for(const sector of sectors){
    sector.targetY=centerY-(radius+7)*Math.cos(sector.middle);
    sector.edgeX=170+radius*Math.sin(sector.middle);
    sector.edgeY=centerY-radius*Math.cos(sector.middle);
  }
  for(const side of ['left','right']){
    const group=sectors.filter(sector=>sector.side===side).sort((a,b)=>a.targetY-b.targetY);
    const gap=22;
    group.forEach((sector,index)=>{sector.labelY=Math.max(16,Math.min(chartHeight-16,sector.targetY),
      index?group[index-1].labelY+gap:16);});
    if(group.at(-1)?.labelY>chartHeight-16){
      group[group.length-1].labelY=chartHeight-16;
      for(let index=group.length-2;index>=0;index--)
        group[index].labelY=Math.min(group[index].labelY,group[index+1].labelY-gap);
    }
  }
  return <div className="inventory-kind-pie-layout">
    <svg className="inventory-kind-pie" viewBox={`0 0 340 ${chartHeight}`} role="img" aria-label={`${label}比例`}>
      {sectors.map(({item,index,start,end})=><path key={item.id}
          d={sortedItems.length===1?`M 170 ${centerY-radius} A ${radius} ${radius} 0 1 1 169.999 ${centerY-radius} Z`:
            slicePath(start,end,170,centerY,radius)}
          fill={item.paint||pieColors[index%pieColors.length]} stroke="#fffefa" strokeWidth="1.5"
          className="inventory-kind-slice" data-selected={selected===item.id?'true':undefined}
          onClick={event=>{onSelect(item.id);if(event.detail>0)event.currentTarget.blur();}}
          onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onSelect(item.id);}}}
          tabIndex="0" role="button" aria-label={`${item.name}，${item.count} ${unit}`} aria-pressed={selected===item.id}>
          <title>{item.name} · {item.count} {unit}</title>
        </path>)}
      <circle cx="170" cy={centerY} r={radius} fill="none" stroke="#33463322" pointerEvents="none"/>
      <circle cx="170" cy={centerY} r="39" fill="#fffefa" pointerEvents="none"/>
      <text x="170" y={centerY-3} textAnchor="middle" className="inventory-kind-pie-total">{total}</text>
      <text x="170" y={centerY+9} textAnchor="middle" className="inventory-kind-pie-label">{unit}</text>
      {sectors.map(sector=>{
        const {item,index,side,edgeX,edgeY,labelY}=sector;
        const left=side==='left',lineEnd=left?84:256,labelX=left?76:264;
        const elbowX=left?90:250;
        const shortened=[...item.name].slice(0,4).join('')+([...item.name].length>4?'…':'');
        return <g key={`label-${item.id}`} className="inventory-kind-callout" tabIndex="0"
          role="button" aria-label={`${item.name}，${item.count} ${unit}`}
          aria-pressed={selected===item.id}
          onClick={event=>{onSelect(item.id);if(event.detail>0)event.currentTarget.blur();}}
          onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onSelect(item.id);}}}>
          <title>{item.name} · {item.count} {unit}</title>
          <path d={`M ${edgeX} ${edgeY} L ${elbowX} ${labelY} L ${lineEnd} ${labelY}`}
            fill="none" stroke="#a8b6a7" strokeWidth="0.9" strokeLinecap="round"/>
          <path d={`M ${left?lineEnd-4:lineEnd} ${labelY} h 4`}
            stroke={item.paint||pieColors[index%pieColors.length]} strokeWidth="2" strokeLinecap="round"/>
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
  const xAt=bucket=>100*(new Date(bucket.start).getTime()-firstTime)/duration;
  const xPositions=buckets.map(xAt);
  const tickCount=buckets.length>1?5:1;
  const ticks=Array.from({length:tickCount},(_,index)=>{
    const fraction=tickCount===1?0:index/(tickCount-1);
    const date=new Date(firstTime+(lastTime-firstTime)*fraction);
    return {x:100*fraction,label:lastTime-firstTime>90*86400000?
      `${String(date.getFullYear()).slice(2)}/${date.getMonth()+1}`:
      `${date.getMonth()+1}/${date.getDate()}`};
  });
  const series=rows.map(([key,label,color,format])=>{
    let running=0;
    const values=buckets.map(bucket=>(running+=bucket[key]||0));
    const floor=niceTrendFloor(Math.min(...values));
    let ceiling=niceTrendCeiling(Math.max(0,...values),key==='spendCents'?100:1);
    if(ceiling<=floor)ceiling=niceTrendCeiling(ceiling+1,key==='spendCents'?100:1);
    const axisFormat=key==='spendCents'?formatPurchaseAmount:
      value=>Number.isInteger(value)?String(value):value.toFixed(1);
    return {key,label,color,format,axisFormat,values,running,floor,ceiling,
      points:values.map((value,index)=>[xPositions[index],
        92-(value-floor)/(ceiling-floor)*76])};
  });
  const endLabels=series.map(row=>({key:row.key,color:row.color,
    text:row.format(row.running),targetY:row.points.at(-1)?.[1]??92}))
    .sort((a,b)=>a.targetY-b.targetY);
  endLabels.forEach((item,index)=>{
    item.y=Math.max(9,Math.min(88,item.targetY),index?endLabels[index-1].y+12:9);
  });
  if(endLabels.at(-1)?.y>88){
    endLabels[endLabels.length-1].y=88;
    for(let index=endLabels.length-2;index>=0;index--)
      endLabels[index].y=Math.min(endLabels[index].y,endLabels[index+1].y-12);
  }
  return <div className="inventory-trend-list">
    <div className="inventory-trend-plot">
      {series.slice(0,1).map(row=><div key={row.key} className="inventory-trend-y-axis intake" aria-label="入库数量刻度">
        <small>入库</small>{[row.ceiling,(row.ceiling+row.floor)/2,row.floor].map(value=><span key={value}>{row.axisFormat(value)}</span>)}</div>)}
      <div className="inventory-trend-surface"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {[16,54].map(y=><path key={y} d={`M 0 ${y} H 100`} stroke="#e5ebe2" strokeWidth="1" vectorEffect="non-scaling-stroke"/>)}
        <path d="M 0 12 V 92 H 100" fill="none" stroke="#9eae9c" strokeWidth="1.2" vectorEffect="non-scaling-stroke"/>
        {ticks.map((tick,index)=><path key={index} d={`M ${tick.x} 92 V 95`} stroke="#9eae9c"
          strokeWidth="1" vectorEffect="non-scaling-stroke"/>)}
        {series.map(row=>row.points.length?<polyline key={row.key}
          points={row.points.map(point=>point.join(',')).join(' ')}
          fill="none" stroke={row.color} strokeWidth="2" vectorEffect="non-scaling-stroke"/>:null)}
      </svg>
      {endLabels.map(item=><span key={item.key} className="inventory-trend-point-label"
        style={{top:`${item.y}%`,color:item.color}}>{item.text}</span>)}
      <div className="inventory-trend-targets">{buckets.map((bucket,index)=>{
        const left=index? (xPositions[index-1]+xPositions[index])/2:0;
        const right=index<buckets.length-1?(xPositions[index]+xPositions[index+1])/2:100;
        return <button key={bucket.key} style={{left:`${left}%`,width:`${right-left}%`}}
        type="button" aria-pressed={selected===bucket.key}
        aria-label={`${bucket.label}有变动的素材，${series.map(row=>`${row.label} ${row.format(row.values[index])}`).join('，')}`}
        onClick={()=>onSelect(bucket.key)} title={`${bucket.label} · 查看该期素材`}/>;})}</div>
      </div>
      {series.slice(1).map(row=><div key={row.key} className={`inventory-trend-y-axis ${row.key}`}
        aria-label={`${row.label}刻度`}><small>{row.key==='outflow'?'使用':'开销'}</small>
        {[row.ceiling,(row.ceiling+row.floor)/2,row.floor].map(value=><span key={value}>{row.axisFormat(value)}</span>)}</div>)}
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
  const monthDays=[...activity.days.values()].filter(day=>day.key.startsWith(month+'-'));
  const maxIntake=Math.max(1,...monthDays.map(day=>day.intake));
  const maxOutflow=Math.max(1,...monthDays.map(day=>day.outflow));
  const maxSpend=Math.max(1,...monthDays.map(day=>day.spendCents||0));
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
        const shares=hasData?[data.intake/maxIntake,data.outflow/maxOutflow,
          (data.spendCents||0)/maxSpend]:[0,0,0];
        const scale=Math.max(1,shares.reduce((sum,value)=>sum+value,0));
        return <button key={key} type="button" disabled={!hasData}
          aria-pressed={selected===key} aria-label={`${number}月${date.getDate()}日：入库 ${data?.intake||0} 件，使用 ${data?.outflow||0} 件，开销 ${formatPurchaseAmount(data?.spendCents||0)}`}
          onClick={()=>onSelect(key)}>
          <span>{date.getDate()}</span>
          {hasData?<span className="inventory-calendar-marks" aria-hidden="true">
            {data.intake?<i className="intake" style={{width:`${shares[0]/scale*100}%`}}/>:null}
            {data.outflow?<i className="outflow" style={{width:`${shares[1]/scale*100}%`}}/>:null}
            {data.spendCents?<i className="spend" style={{width:`${shares[2]/scale*100}%`}}/>:null}
          </span>:null}
        </button>;
      })}
    </div>
  </div>;
}
