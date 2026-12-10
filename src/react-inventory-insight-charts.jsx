import React from 'react';

const pieColors=['#58765c','#a8bba2','#d0ad91','#829d8b','#c6d2ba','#a47760','#708b74','#dcc6aa'];

function slicePath(start,end){
  const point=angle=>[50+43*Math.sin(angle),50-43*Math.cos(angle)];
  const [x1,y1]=point(start),[x2,y2]=point(end);
  return `M 50 50 L ${x1} ${y1} A 43 43 0 ${end-start>Math.PI?1:0} 1 ${x2} ${y2} Z`;
}

export function InventoryKindPie({items,selected,onSelect}){
  const total=items.reduce((sum,item)=>sum+item.count,0);
  let angle=0;
  return <div className="inventory-kind-pie-layout">
    <svg className="inventory-kind-pie" viewBox="0 0 100 100" role="img" aria-label="素材类型比例">
      {items.map((item,index)=>{
        const start=angle;
        angle+=item.count/total*Math.PI*2;
        return <path key={item.id} d={items.length===1?'M 50 7 A 43 43 0 1 1 49.999 7 Z':slicePath(start,angle)}
          fill={pieColors[index%pieColors.length]} stroke="#fffefa" strokeWidth="1.3"
          className="inventory-kind-slice" data-selected={selected===item.id?'true':undefined}
          onClick={event=>{onSelect(item.id);if(event.detail>0)event.currentTarget.blur();}}
          onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onSelect(item.id);}}}
          tabIndex="0" role="button" aria-label={`${item.name}，${item.count} 种素材`} aria-pressed={selected===item.id}>
          <title>{item.name} · {item.count} 种</title>
        </path>;
      })}
      <circle cx="50" cy="50" r="23" fill="#fffefa" pointerEvents="none"/>
      <text x="50" y="48" textAnchor="middle" className="inventory-kind-pie-total">{total}</text>
      <text x="50" y="58" textAnchor="middle" className="inventory-kind-pie-label">种素材</text>
    </svg>
    <div className="inventory-kind-legend">{items.map((item,index)=><button key={item.id}
      type="button" aria-pressed={selected===item.id} onClick={()=>onSelect(item.id)}>
      <i style={{background:pieColors[index%pieColors.length]}}/><span>{item.name}</span>
      <strong>{Math.round(item.count/total*100)}%</strong><small>{item.count}</small>
    </button>)}</div>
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
  const max=Math.max(1,...[...activity.days.values()]
    .filter(day=>day.key.startsWith(month+'-')).map(day=>Math.max(day.intake,day.outflow)));
  return <div className="inventory-activity-calendar">
    <p className="inventory-insight-caption">入库 {monthTotals?.intake||0} 件 · 使用 {monthTotals?.outflow||0} 件</p>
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
          aria-pressed={selected===key} aria-label={`${number}月${date.getDate()}日：入库 ${data?.intake||0} 件，使用 ${data?.outflow||0} 件`}
          onClick={()=>onSelect(key)}>
          <span>{date.getDate()}</span>
          {hasData?<span className="inventory-calendar-marks" aria-hidden="true">
            {data.intake?<i className="intake" style={{width:`${Math.max(12,data.intake/max*100)}%`}}/>:null}
            {data.outflow?<i className="outflow" style={{width:`${Math.max(12,data.outflow/max*100)}%`}}/>:null}
          </span>:null}
        </button>;
      })}
    </div>
  </div>;
}
