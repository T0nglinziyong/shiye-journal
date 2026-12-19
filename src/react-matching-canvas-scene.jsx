import React,{useLayoutEffect,useRef,useState} from 'react';
import {FabricSceneStage} from './fabric-scene-stage.jsx';

// The matching preview uses the editor's Fabric/Scene projection and gesture
// engine. Only the available tools and the single-page standby workspace differ.
export function MatchingCanvasScene({page,loadAsset,selectedID,onSelect,onDeselect,onChange,onTransform,onIssue,revision=0}){
  const root=useRef(null);
  const [scale,setScale]=useState(1);
  const surfaceWidth=page?.canvas.width*(page?.pageMode==='single'?2:1);
  useLayoutEffect(()=>{
    if(!root.current||!surfaceWidth)return;
    const resize=()=>setScale(root.current.clientWidth/surfaceWidth);
    resize();
    const observer=new ResizeObserver(resize);
    observer.observe(root.current);
    return ()=>observer.disconnect();
  },[surfaceWidth]);
  if(!page)return null;
  return <div ref={root} className="match-canvas-scene" style={{width:'100%',height:'100%'}}>
    <div className="match-canvas-scene-scale" style={{width:surfaceWidth,height:page.canvas.height,
      transform:`scale(${scale})`,transformOrigin:'left top'}}>
      <FabricSceneStage draft={page} matchingPreview sceneRevision={revision}
        tool="select" selectedID={selectedID}
        assetURL={loadAsset}
        onSelection={ids=>{if(ids.length)onSelect({value:{id:ids[0]}});else onDeselect?.();}}
        onChange={node=>{
          // Directly dragging a standby fragment can put it back on paper.
          if(node?.isParked&&node.splitParentId)node.isParked=false;
          onChange?.();
        }}
        onTransform={onTransform}
        onIssue={onIssue}/>
    </div>
  </div>;
}
