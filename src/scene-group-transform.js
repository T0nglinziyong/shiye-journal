import {scaleTextEffects} from './text-effects.js';
const finite=(value,fallback=0)=>Number.isFinite(value)?value:fallback;
const positive=(value,fallback=1)=>Number.isFinite(value)&&value>0?value:fallback;
export const transformSceneGroupChildren=(children,from,to,rotation,scaleX=1,scaleY=1,groupAngle=0)=>{
    const theta=rotation*Math.PI/180,cos=Math.cos(theta),sin=Math.sin(theta);
    const frame=groupAngle*Math.PI/180,fc=Math.cos(frame),fs=Math.sin(frame);
    const vector=(x,y)=>{
      const localX=x*fc+y*fs,localY=-x*fs+y*fc;
      const scaledX=localX*scaleX,scaledY=localY*scaleY;
      const pageX=scaledX*fc-scaledY*fs,pageY=scaledX*fs+scaledY*fc;
      return {x:pageX*cos-pageY*sin,y:pageX*sin+pageY*cos};
    };
    const move=(x,y)=>{const delta=vector(x-from.x,y-from.y);
      return {x:to.x+delta.x,y:to.y+delta.y};};
    for(const child of children||[]){
      if(child.type==='group'){
        if(child.localTransform){
          const matrix=child.localTransform,angle=Math.atan2(matrix[1],matrix[0])*180/Math.PI;
          const position=move(matrix[4],matrix[5]);
          const next=(angle+rotation)*Math.PI/180;
          child.localTransform=[Math.cos(next),Math.sin(next),-Math.sin(next),Math.cos(next),position.x,position.y];
          // A nested group owns its own rigid frame. Scale its descendants in
          // that frame, then move the frame once; recursing in parent coords
          // would leave the visible contents behind the selection rectangle.
          transformSceneGroupChildren(child.children,{x:0,y:0},{x:0,y:0},0,
            scaleX,scaleY,groupAngle-angle);
          if(child.layoutBox){
            const radians=angle*Math.PI/180;
            const widthAxis=vector(Math.cos(radians),Math.sin(radians));
            const heightAxis=vector(-Math.sin(radians),Math.cos(radians));
            child.layoutBox.width*=Math.hypot(widthAxis.x,widthAxis.y);
            child.layoutBox.height*=Math.hypot(heightAxis.x,heightAxis.y);
          }
        }else transformSceneGroupChildren(child.children,from,to,rotation,scaleX,scaleY,groupAngle);
      }
      else if(child.type==='ink'){
        child.points=(child.points||[]).map(point=>({...point,...move(point.x,point.y)}));
        child.width=positive(child.width,3)*Math.sqrt(scaleX*scaleY);
      }
      else{
        const position=move(child.x,child.y);
        child.x=position.x;child.y=position.y;
        // An edge grip stretches the arrangement, not the lettering. The
        // corner grip supplies equal axis scales and grows glyphs with peers.
        if(child.type==='text'&&Math.abs(scaleX-scaleY)>1e-6){
          child.rotation=finite(child.rotation)+rotation;
          continue;
        }
        if(child.type==='material'){
          // A manual group transform changes visual placement, never the
          // crop/source geometry used by the physical material ledger.
          const radians=finite(child.rotation)*Math.PI/180;
          const widthAxis=vector(Math.cos(radians),Math.sin(radians));
          const heightAxis=vector(-Math.sin(radians),Math.cos(radians));
          const widthScale=Math.hypot(widthAxis.x,widthAxis.y);
          const heightScale=Math.hypot(heightAxis.x,heightAxis.y);
          if(Math.abs(widthScale-1)>1e-6||Math.abs(heightScale-1)>1e-6){
            child.width=positive(child.width)*widthScale;
            child.height=positive(child.height)*heightScale;
            if(child.tapeStrip?.version===2){
              const strip=child.tapeStrip,pageScale=strip.bandWidthScene/strip.physicalWidthMM;
              const widthRatio=Math.sqrt(widthScale*heightScale);
              strip.physicalWidthMM*=widthRatio;strip.bandWidthScene*=widthRatio;
              strip.baseWidth=child.width;strip.baseHeight=child.height;
              const points=strip.points.map(([u,v])=>[u*child.width,v*child.height]);
              strip.pathLengthMM=points.slice(1).reduce((sum,p,i)=>
                sum+Math.hypot(p[0]-points[i][0],p[1]-points[i][1]),0)/pageScale;
              if((strip.textureMode||'sample')==='sample'&&
                strip.sourceOffsetMM+strip.pathLengthMM>strip.sourceLengthMM)
                strip.textureMode='stretch';
            }
          }
          child.rotation=Math.atan2(widthAxis.y,widthAxis.x)*180/Math.PI;
          // The edit policy, not the renderer, grants visual resize.
        }else{
          if(Math.abs(scaleX-1)<1e-9&&Math.abs(scaleY-1)<1e-9){
            child.rotation=finite(child.rotation)+rotation;
            continue;
          }
          const radians=finite(child.rotation)*Math.PI/180;
          const widthAxis=vector(Math.cos(radians),Math.sin(radians));
          const heightAxis=vector(-Math.sin(radians),Math.cos(radians));
          const widthScale=Math.hypot(widthAxis.x,widthAxis.y);
          const heightScale=Math.hypot(heightAxis.x,heightAxis.y);
          child.width=positive(child.width)*widthScale;
          child.height=positive(child.height)*heightScale;
          child.rotation=Math.atan2(widthAxis.y,widthAxis.x)*180/Math.PI;
          if(child.type==='text'){
            // Group scaling changes the text's visual size along with its
            // neighbours. Resizing only its frame leaves the glyphs behind.
            const fontScale=Math.sqrt(widthScale*heightScale);
            for(const field of ['fontSize','fixedLineHeight','lineHeight','lineSpacing',
              'additionalLineSpacing','paragraphSpacing','letterSpacing','curveHeight'])
              if(Number.isFinite(child[field]))child[field]*=fontScale;
            scaleTextEffects(child,fontScale);
            child.textLayout={...(child.textLayout||{}),minimumHeight:child.height};
          }
        }
      }
    }
  };
