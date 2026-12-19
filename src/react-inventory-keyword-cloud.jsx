import React,{useEffect,useMemo,useRef,useState} from 'react';
import CloudLayout from 'd3-cloud';

function seededRandom(words){
  let seed=2166136261;
  for(const word of words)for(const character of word.name)
    seed=Math.imul(seed^character.charCodeAt(0),16777619);
  return ()=>{seed+=0x6D2B79F5;let value=seed;
    value=Math.imul(value^(value>>>15),value|1);
    value^=value+Math.imul(value^(value>>>7),value|61);
    return ((value^(value>>>14))>>>0)/4294967296;};
}

function wordAnchor(index,width,height){
  const primary=[[.28,.28],[.72,.28],[.28,.72],[.72,.72],[.5,.5],
    [.5,.18],[.18,.5],[.82,.5],[.5,.82]];
  const [x,y]=primary[index]||[
    .12+.76*((index*.61803398875)%1),
    .12+.76*((index*.75487766625)%1),
  ];
  return {x:Math.round(width*(x-.5)),y:Math.round(height*(y-.5))};
}

function layoutWords(words,width,height){
  if(width<120||height<120||typeof document==='undefined')return null;
  const canvas=document.createElement('canvas');
  if(typeof canvas.getContext('2d')?.getImageData!=='function')return null;
  try{
    const cloud=new CloudLayout().size([width,height]).overflow(false)
      .strategy('rectangular').random(seededRandom(words));
    const selected=words.slice(0,64);
    const high=selected[0]?.score||1;
    const low=Math.min(...selected.map(word=>word.score));
    const range=Math.max(.001,high-low);
    const placed=[];
    for(const [index,word] of selected.entries()){
      const proportion=Math.sqrt(Math.max(0,(word.score-low)/range));
      const size=Math.round((width<430?11:13)+(width<430?21:29)*proportion);
      const rotate=selected.length>8&&index%5===3?90:0;
      const sprite=cloud.getSprite(word.name,{datum:word,size,font:'system-ui, sans-serif',
        weight:proportion>.7?650:proportion>.35?550:450,padding:width<430?2:3,rotate});
      const item=sprite&&cloud.place(sprite,wordAnchor(index,width,height));
      if(item)placed.push(item);
    }
    return {width,height,placed};
  }catch{return null;}
}

export function InventoryKeywordCloud({words,selected,onSelect}){
  const container=useRef(null);
  const [{width,height},setSize]=useState({width:0,height:0});
  useEffect(()=>{
    const element=container.current;
    if(!element)return;
    const measure=()=>{
      const {clientWidth:width,clientHeight:height}=element;
      setSize(size=>size.width===width&&size.height===height?size:{width,height});
    };
    measure();
    if(typeof ResizeObserver==='undefined'){
      window.addEventListener('resize',measure);
      return()=>window.removeEventListener('resize',measure);
    }
    const observer=new ResizeObserver(measure);
    observer.observe(element);
    return()=>observer.disconnect();
  },[]);
  const layout=useMemo(()=>layoutWords(words,width,height),[words,width,height]);
  return <div className="inventory-keyword-cloud" ref={container}>
    {layout?.placed.length?<svg className="inventory-keyword-svg"
      viewBox={`0 0 ${layout.width} ${layout.height}`} role="group" aria-label="可点选的素材关键词">
      <g transform={`translate(${layout.width/2} ${layout.height/2})`}>
        {layout.placed.map((word,index)=><text key={word.datum.name}
          className={`inventory-keyword-word inventory-keyword-tone-${index%4}`}
          x={word.x} y={word.y} fontSize={word.size} fontWeight={word.weight}
          transform={word.rotate?`rotate(${word.rotate} ${word.x} ${word.y})`:undefined}
          textAnchor="middle" role="button" tabIndex={0}
          aria-pressed={selected.includes(word.datum.name)}
          aria-label={`${word.datum.name}，${word.datum.count} 种素材`}
          onClick={()=>onSelect(word.datum.name)}
          onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onSelect(word.datum.name);}}}>
          {word.datum.name}<title>{word.datum.name} · {word.datum.count} 种素材</title>
        </text>)}
      </g>
    </svg>:<div className="inventory-keyword-fallback">{words.slice(0,24).map(word=><button
      key={word.name} type="button" className="inventory-keyword-word"
      aria-pressed={selected.includes(word.name)} onClick={()=>onSelect(word.name)}>
      {word.name}</button>)}</div>}
  </div>;
}
