import React,{useMemo,useState} from 'react';

const normalize=value=>String(value||'').normalize('NFKC').trim().toLocaleLowerCase();

export function merchantHistory(records=[],series=[]){
  const counts=new Map();
  for(const item of [...records,...series]){
    const name=String(item?.purchaseMerchant||'').trim();
    if(!name)continue;
    const key=normalize(name),prior=counts.get(key);
    counts.set(key,{name:prior?.name||name,count:(prior?.count||0)+1});
  }
  return [...counts.values()].sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'zh-CN'));
}

export function PurchaseMerchantInput({value='',onChange,history=[],id,placeholder='选填'}){
  const [open,setOpen]=useState(false);
  const [active,setActive]=useState(0);
  const query=normalize(value);
  const suggestions=useMemo(()=>history.filter(item=>normalize(item.name)!==query)
    .map(item=>({item,position:normalize(item.name).indexOf(query)}))
    .filter(row=>!query||row.position>=0)
    .sort((a,b)=>a.position-b.position||b.item.count-a.item.count||
      a.item.name.localeCompare(b.item.name,'zh-CN')).slice(0,6).map(row=>row.item),
  [history,query]);
  return <span className="purchase-merchant-input">
    <input id={id} type="text" autoComplete="off" maxLength="120" value={value}
      placeholder={placeholder} onChange={event=>{onChange(event.target.value);setActive(0);setOpen(true);}}
      onKeyDown={event=>{
        if(event.key==='Escape'){setOpen(false);return;}
        if(!suggestions.length)return;
        if(event.key==='ArrowDown'||event.key==='ArrowUp'){
          event.preventDefault();setOpen(true);
          setActive(index=>(index+(event.key==='ArrowDown'?1:-1)+suggestions.length)%suggestions.length);
        }else if(event.key==='Enter'&&open){event.preventDefault();onChange(suggestions[active]?.name||value);setOpen(false);}
      }}
      onFocus={()=>setOpen(true)} onBlur={()=>setTimeout(()=>setOpen(false),120)}/>
    {open&&suggestions.length?<span className="purchase-merchant-suggestions" role="listbox" aria-label="历史购买商家">
      {suggestions.map((item,index)=><button type="button" role="option" aria-selected={active===index} key={item.name}
        onMouseDown={event=>event.preventDefault()}
        onClick={()=>{onChange(item.name);setActive(index);setOpen(false);}}>{item.name}</button>)}
    </span>:null}
  </span>;
}
