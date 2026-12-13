import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {catalogFilterChoices,toggleCatalogFilter} from './catalog-filter-state.js';
import {coverPrefetchMargin} from './image-load-policy.js';

const SearchIcon=()=> <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.7"/><path d="m16 16 5 5"/></svg>;
const FilterIcon=()=> <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M3 5h18l-7 8v5l-4 2v-7z"/></svg>;

// Keep the mounted card count close to the viewport without limiting the result set.
// The count survives detail navigation so the previous scroll position can be restored.
const mountedCounts=new Map();
export function useCatalogReveal(key,total){
  const [state,setState]=useState(()=>({key,count:mountedCounts.get(key)||40}));
  const count=state.key===key?state.count:mountedCounts.get(key)||40;
  const marker=useRef(null);
  useEffect(()=>{
    if(state.key!==key)setState({key,count});
  },[key,count,state.key]);
  useEffect(()=>{
    if(count>=total||!marker.current)return;
    const node=marker.current;
    const reveal=()=>setState(previous=>{
      const next=Math.min(total,Math.max(previous.key===key?previous.count:count,count)+40);
      mountedCounts.set(key,next);
      return {key,count:next};
    });
    if(typeof IntersectionObserver==='undefined'){reveal();return;}
    const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting))reveal();},
      {rootMargin:`${Math.ceil(coverPrefetchMargin()*1.5)}px 0px`});
    observer.observe(node);
    return ()=>observer.disconnect();
  },[key,count,total]);
  return {count:Math.min(count,total),marker};
}

export function CatalogControls({id,placeholder,query,onQueryChange,total,filters=[],sortOptions=[],sortValue,onSortChange,
  ascending=false,onAscendingChange,showFilter=true,menuState}){
  const localMenu=useState(null);
  const [open,setOpen]=menuState||localMenu,filterButton=useRef(null),sortButton=useRef(null);
  const [position,setPosition]=useState(null);
  const active=filters.reduce((count,group)=>count+catalogFilterChoices(group.value)
    .filter(value=>value!==group.options[0]?.[0]).length,0);
  const sortLabel=sortOptions.find(([value])=>value===sortValue)?.[1]||'最近添加';
  useLayoutEffect(()=>{
    if(!open)return;
    const anchor=(open==='filter'?filterButton:sortButton).current;
    const place=()=>{
      // Both menus share the right-hand sort button's edge, so toggling
      // between them does not move the panel across the search row.
      const rect=sortButton.current?.getBoundingClientRect();if(!rect)return;
      const width=Math.min(280,window.innerWidth-24);
      setPosition({left:Math.max(12,Math.min(rect.right-width,window.innerWidth-width-12)),
        top:Math.min(rect.bottom+12,window.innerHeight-100),width});
    };
    const outside=event=>{if(!anchor?.contains(event.target)&&!event.target.closest?.('.catalog-control-popover'))setOpen(null);};
    const escape=event=>{if(event.key==='Escape'){setOpen(null);anchor?.focus();}};
    place();window.addEventListener('resize',place);document.addEventListener('scroll',place,true);
    document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape);
    return ()=>{window.removeEventListener('resize',place);document.removeEventListener('scroll',place,true);
      document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape);};
  },[open]);
  return <div className="catalog-control-row">
    <label className="catalog-search" htmlFor={id}><SearchIcon/><input id={id} type="search" value={query}
      placeholder={placeholder} aria-label={placeholder} onChange={event=>onQueryChange(event.target.value)}/>
      <span className="catalog-search-count">{total} 项</span></label>
    {showFilter?<button ref={filterButton} type="button" disabled={!filters.length} className={`catalog-pill ${open==='filter'?'is-open':''} ${active?'has-active':''}`}
      aria-haspopup="dialog" aria-expanded={open==='filter'} onClick={()=>setOpen(open==='filter'?null:'filter')}>
      <FilterIcon/>筛选{active?` ${active}`:''}</button>:null}
    <button ref={sortButton} type="button" className={`catalog-pill catalog-sort-pill ${open==='sort'?'is-open':''}`}
      aria-haspopup="dialog" aria-expanded={open==='sort'} onClick={()=>setOpen(open==='sort'?null:'sort')}>
      <span>{sortLabel}</span><span aria-hidden="true">{ascending?'↑':'↓'}</span></button>
    {open&&position?createPortal(<section className="catalog-control-popover" role="dialog"
      aria-label={open==='filter'?'筛选':'排序'} style={{position:'fixed',...position}}>
      {open==='filter'?<><header><strong>筛选</strong><button type="button" onClick={async()=>{
        for(const group of filters)if(group.value!==group.options[0][0])await group.onChange(group.options[0][0]);
      }}>重置</button></header>
        {filters.map(group=><div className="catalog-filter-group" key={group.label}>{group.hideLabel?null:<div className="catalog-filter-label">{group.label}</div>}
          <div className="catalog-filter-options" role="group" aria-label={group.label}>{group.options.map(([value,label])=>{
            const choices=catalogFilterChoices(group.value||group.options[0]?.[0]);
            const selected=choices.includes(value);
            return <button type="button" className={selected?'selected':''} key={value}
              aria-pressed={selected} onClick={()=>{
                if(!group.multiple||value===group.options[0][0]){group.onChange(value);return;}
                group.onChange(toggleCatalogFilter(group.value,value,{status:group.label==='状态'}));
              }}>{label}</button>;
          })}</div></div>)}</>:<>
        <header><strong>排序依据</strong></header><div className="catalog-sort-options">{sortOptions.map(([value,label])=><button
          type="button" key={value} role="radio" aria-checked={sortValue===value}
          onClick={()=>{onSortChange(value);setOpen(null);}}><span className="catalog-radio"/>{label}</button>)}</div>
        <div className="catalog-sort-direction"><strong>排列方向</strong><div>
          <button type="button" className={ascending?'selected':''} onClick={()=>onAscendingChange(true)}>↑ 升序</button>
          <button type="button" className={!ascending?'selected':''} onClick={()=>onAscendingChange(false)}>↓ 降序</button>
        </div></div></>}
    </section>,document.body):null}
  </div>;
}
