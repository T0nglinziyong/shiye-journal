import {sceneLayerEntries} from './scene-v2.js';
import React,{useLayoutEffect,useRef,useState} from 'react';
import {creationMaterial} from './creation-material.js';
import {drawMaterialThumbnail} from './material-paint.js';
import {decodeSceneImage} from './scene-renderer.js';
import {iconMarkup} from './icons.js';

export function useStudioInsets(){
  const [inset,setInset]=useState({right:0,bottom:0,left:0});
  useLayoutEffect(()=>{
    let current;
    const measure=()=>{
      const narrow=innerWidth<700;
      const panel=document.querySelector('.journal-tray');
      if(current!==panel){
        current?.removeEventListener('tray-settled',measure);
        if(current)resize.unobserve(current);
        panel?.addEventListener('tray-settled',measure);
        if(panel)resize.observe(panel);
        current=panel;
      }
      if(panel?.dataset.resizing)return;
      const r=panel?.getBoundingClientRect();
      const left=narrow?0:76;
      const right=!narrow&&r?.width?Math.round(innerWidth-r.left+6):0;
      const bottom=narrow&&r?Math.round(r.height):0;
      setInset(prev=>prev.right===right&&prev.bottom===bottom&&prev.left===left?prev:{right,bottom,left});
    };
    const resize=new ResizeObserver(measure),mutation=new MutationObserver(measure);
    mutation.observe(document.body,{childList:true});
    addEventListener('resize',measure);measure();
    return ()=>{current?.removeEventListener('tray-settled',measure);resize.disconnect();mutation.disconnect();removeEventListener('resize',measure);};
  },[]);
  return inset;
}

export function ScenePanelHeader({title,onDiscard,onFinish,finishLabel}){
  return <header className="fabric-inspector-head scene-panel-header">
    <div className="floating-scene-panel-actions">
      <button type="button" onClick={onDiscard} aria-label="取消并返回对象操作">
        <span aria-hidden="true" dangerouslySetInnerHTML={{__html:iconMarkup('back')}}/>取消
      </button>
      <h2>{title}</h2>
      <button type="button" className="primary" aria-label={finishLabel} onClick={onFinish}>完成</button>
    </div>
  </header>;
}

export function Grip({label='面板'}){
  const y=useRef(null);
  function toggle(el,dy){
    const panel=el.closest('.floating-scene-panel,.studio-options');
    panel.dataset.tall=String(Math.abs(dy)<10?panel.dataset.tall!=='true':dy<0);
  }
  return <button type="button" className="studio-grip" aria-label={'展开或收起'+label}
    onPointerDown={e=>{y.current=e.clientY;e.currentTarget.setPointerCapture(e.pointerId);}}
    onPointerUp={e=>toggle(e.currentTarget,e.clientY-y.current)}
    onClick={e=>{if(!e.detail)toggle(e.currentTarget,0);}}/>;
}

// The upper canvas bounds already include the CSS pan and zoom transform.
export function placeGhost(ghost,button,page,asset,item,loadAsset){
  const rect=document.querySelector('#canvas-page .upper-canvas')?.getBoundingClientRect();
  if(!asset||!rect?.width)return;
  if(!item&&!(asset.physicalWidthMM>0&&asset.physicalHeightMM>0)){
    ghost.textContent='请先确认实物尺寸';return;
  }
  const node=item||creationMaterial(asset,page,0,0,1);
  const w=node.width*rect.width/page.canvas.width,h=node.height*rect.height/page.canvas.height;
  const mm=page.physicalPageHeightMM/page.canvas.height;
  const badge=document.createElement('span'),picture=document.createElement('canvas');
  const info=[node.width,node.height].map(v=>Number((v*mm).toFixed(1))).join(' × ')+' mm';
  badge.textContent='载入中 · '+info;
  const ratio=Math.min(devicePixelRatio||1,1792/Math.max(w,h));
  Object.assign(ghost.style,{width:w+'px',height:h+'px'});
  picture.style.transform='rotate('+(node.rotation||0)+'deg)';
  ghost.append(picture,badge);
  function paint(img){
    if(!ghost.isConnected||!(img?.naturalWidth>1)||img.src.includes('#shiye-image='))return false;
    drawMaterialThumbnail(picture,node,img,{width:Math.max(1,Math.round(w*ratio)),
      height:Math.max(1,Math.round(h*ratio)),padding:0});
    ghost.dataset.ready='true';badge.textContent=info;return true;
  }
  const img=button.querySelector('img');
  const update=()=>{try{paint(img);}catch{/* Retry from the scene image below. */}};
  update();
  if(ghost.dataset.ready)return;
  img?.addEventListener('load',update);
  Promise.resolve().then(()=>loadAsset(asset.id,node)).then(decodeSceneImage).then(paint)
    .catch(()=>{if(!ghost.dataset.ready)badge.textContent='预览未加载 · '+info;});
  return ()=>img?.removeEventListener('load',update);
}

export function Unit({name,value,unit='mm',set,min=-2000,max=2000,low=min,high=max}){
  const [text,edit]=useState(null);
  function commit(){
    if(text!==null&&text.trim()&&Number.isFinite(Number(text)))set(Math.max(min,Math.min(max,Number(text))));
    edit(null);
  }
  const rotation=unit==='°',step=rotation?1:.1;
  return <div className="studio-measure">
    <label className="studio-unit">{name}<input type="number" aria-label={name}
      value={text??Number(value.toFixed(2))} step={step} min={min} max={max} onChange={e=>edit(e.target.value)}
      onBlur={commit} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape')edit(null);}}/><small>{unit}</small></label>
    <input type="range" aria-label={rotation?'旋转滑杆':name+'滑杆'} min={Math.min(low,value)} max={Math.max(high,value)}
      step={step} value={value} onChange={e=>set(Number(e.target.value))}/>
  </div>;
}
export function MaterialProperties({item,asset,getAsset,page,onChange,onAction,children}){
  const [tab,setTab]=useState('变换'),[linked,link]=useState(true);
  const [zone,setZone]=useState('整页');
  const targets=sceneLayerEntries(page,{ink:false}).filter(e=>e.kind==='material'&&e.value.id!==item.id);
  const reference=targets.find(e=>e.value.id===zone)?.value;
  const radians=(reference?.rotation||0)*Math.PI/180,cos=Math.abs(Math.cos(radians)),sin=Math.abs(Math.sin(radians));
  const extent=reference?reference.width*cos+reference.height*sin:
    ['左页','右页'].includes(zone)?page.canvas.width/2:page.canvas.width;
  const offset=reference?reference.x-extent/2:zone==='右页'?extent:0;
  const height=reference?reference.height*cos+reference.width*sin:page.canvas.height;
  const top=reference?reference.y-height/2:0;
  const mm=page.physicalPageHeightMM/page.canvas.height;
  const rotate=value=>onChange('inspector-rotation',((value+540)%360+360)%360-180);
  const angle=item.rotation||0;
  const resize=(axis,v)=>{
    const w=axis==='width'?v/mm:linked?item.width*v/mm/item.height:item.width;
    const h=axis==='height'?v/mm:linked?item.height*v/mm/item.width:item.height;
    onChange('inspector-studio-size',{width:w,height:h,stretch:!linked});
  };
  const rad=angle*Math.PI/180;
  const halfX=(Math.abs(item.width*Math.cos(rad))+Math.abs(item.height*Math.sin(rad)))/2;
  const halfY=(Math.abs(item.height*Math.cos(rad))+Math.abs(item.width*Math.sin(rad)))/2;
  const shadow=item.shadow;
  const patchShadow=patch=>onChange('inspector-studio-shadow',patch?{...shadow,...patch}:null);
  return <div className="studio-props">

    <div className="studio-tabs">{['变换','排列','外观'].map(t=><button type="button" key={t}
      aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}</div>
    <div hidden={tab!=='变换'}>
      {!item.tapeStrip?<><h4>画面尺寸 <button type="button" onClick={()=>link(!linked)} aria-pressed={linked}>{linked?'比例已锁定':'自由缩放'}</button></h4>
      <div className="studio-pair">
        <Unit name="宽" value={item.width*mm} min={.2} max={1000} high={Math.min(1000,page.canvas.width*mm)} set={v=>resize('width',v)}/>
        <Unit name="高" value={item.height*mm} min={.2} max={1000} high={Math.min(1000,page.canvas.height*mm)} set={v=>resize('height',v)}/>
      </div>
      <div className="studio-pair">{[.9,1.1].map(f=><button type="button" key={f} onClick={()=>onChange('inspector-studio-size',
        {width:item.width*f,height:item.height*f})}>{f<1?'缩小 10%':'放大 10%'}</button>)}
        <button type="button" onClick={()=>onChange('inspector-material-reset-size',true)}>恢复原尺寸</button>
      <button type="button" onClick={()=>onChange('inspector-material-reset-ratio',true)}>恢复原比例</button></div></>:
      <><h4>胶带尺寸</h4><div className="studio-pair">
        <Unit name="带宽" min={.5} max={150} value={item.tapeStrip.physicalWidthMM} set={v=>onChange('inspector-tape-width',v)}/>
        <Unit name="长度" min={1} high={Math.max(page.canvas.height,page.canvas.width)*mm} value={item.tapeStrip.pathLengthMM} set={v=>onChange('inspector-tape-length',v)}/>
      </div></>}
      <h4>旋转与镜像</h4>
      <Unit name="角度" unit="°" low={-180} high={180} value={angle} set={rotate}/>
      <div className="studio-row">{[-90,0,90].map(a=><button type="button" key={a} onClick={()=>rotate(a?angle+a:0)}>{a?(a<0?'左转 90°':'右转 90°'):'回正'}</button>)}</div>
      <div className="studio-row">
        <button type="button" id="inspector-flipped" aria-pressed={!!item.isFlippedHorizontally}
          onClick={()=>onChange('inspector-flipped',!item.isFlippedHorizontally)}>左右镜像</button>
        <button type="button" onClick={()=>onChange('inspector-studio-vertical',true)}>上下镜像</button>
      </div>
    </div>
    <div hidden={tab!=='排列'}>
      <h4>中心位置</h4>
      <div className="studio-pair">{['x','y'].map(k=><Unit key={k} name={k.toUpperCase()} low={0} high={page.canvas[k==='x'?'width':'height']*mm} value={item[k]*mm}
        set={v=>onChange('inspector-'+k,v/mm)}/>)}</div>
      <h4>对齐范围</h4>
      <select className="studio-reference" aria-label="对齐参照" value={zone} onChange={e=>setZone(e.target.value)}>
        <option value="整页">{page.pageMode==='spread'?'跨页':'整页'}</option>
        {page.pageMode==='spread'?<><option>左页</option><option>右页</option></>:null}
        {targets.map(({value,index})=><option key={value.id} value={value.id}>{getAsset?.(value.assetID)?.title||'素材'} · 图层 {index+1}</option>)}
      </select>
      <div className="studio-align">{['左上','上中','右上','左中','居中','右中','左下','下中','右下'].map((name,i)=>
        <button key={name} type="button" onClick={()=>onChange('inspector-studio-align',{
          x:offset+[halfX,extent/2,extent-halfX][i%3],
          y:top+[halfY,height/2,height-halfY][Math.floor(i/3)]})}>
          <i aria-hidden="true" style={{justifyContent:['flex-start','center','flex-end'][i%3],
            alignItems:['flex-start','center','flex-end'][Math.floor(i/3)]}}/>{name}</button>)}</div>
      <h4>微调位置 · 1 mm</h4>
      <div className="studio-row">{[['左移',-1,0],['右移',1,0],['上移',0,-1],['下移',0,1]].map(([name,dx,dy])=>
        <button type="button" key={name} onClick={()=>onChange('inspector-studio-align',{x:item.x+dx/mm,y:item.y+dy/mm})}>{name}</button>)}</div>
      <h4>图层顺序</h4>
      <div className="studio-pair">{['置顶','上移一层','下移一层','置底'].map((name,i)=>
        <button type="button" key={name} onClick={()=>onAction('fabric-inspector-order',i)}>{name}</button>)}</div>
    </div>
    <div hidden={tab!=='外观'}>
      {children}
      <div className="studio-row">{['normal','multiply'].map(k=><button type="button" key={k} aria-pressed={(item.blendMode||'normal')===k}
        onClick={()=>onChange('inspector-blend-mode',k)}>{k==='normal'?'正常':'正片叠底'}</button>)}</div>
      <h4>纸片投影</h4><div className="studio-row shadow-options">{['无','平贴','浮起'].map((title,i)=>
        <button type="button" key={title} onClick={()=>patchShadow(i?{blur:i*1.15/mm,offsetX:i*.5/mm,offsetY:i*.75/mm,color:shadow?.color||'#b6ab9a'}:null)}>
          <i aria-hidden="true" style={{boxShadow:i?'2px '+(i*i*1.8)+'px '+(i*4)+'px #60452755':'none'}}/>{title}</button>)}</div>
      {shadow?<div className="studio-pair">{[['blur','模糊'],['offsetX','水平'],['offsetY','垂直']].map(([k,n])=>
        <Unit key={k} name={n} min={k==='blur'?0:-30} max={30} value={(shadow[k]||0)*mm}
          set={v=>patchShadow({[k]:v/mm})}/>)}
          <label className="studio-unit">颜色<input type="color" aria-label="投影颜色" value={shadow.color?.slice(0,7)||'#b6ab9a'}
            onChange={e=>patchShadow({color:e.target.value})}/></label>
        </div>:null}
    </div>
  </div>;
}
