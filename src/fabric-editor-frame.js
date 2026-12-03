// Scene objects, groups, and selection proxies share these visible controls.
export function configureFabricEditorFrame(fabric,object){
  const accent='#168bd2';
  const edgeHandle=horizontal=>(ctx,left,top,_style,target)=>{
    ctx.save();ctx.translate(left,top);ctx.rotate((target.angle||0)*Math.PI/180);
    ctx.fillStyle='#fff';ctx.strokeStyle=accent;ctx.lineWidth=1.5;
    const width=horizontal?23:9,height=horizontal?9:23;
    ctx.beginPath();ctx.rect(-width/2,-height/2,width,height);ctx.fill();ctx.stroke();
    ctx.beginPath();
    if(horizontal){ctx.moveTo(-5,-1);ctx.lineTo(-5,2);ctx.moveTo(5,-1);ctx.lineTo(5,2);}
    else{ctx.moveTo(-1,-5);ctx.lineTo(2,-5);ctx.moveTo(-1,5);ctx.lineTo(2,5);}
    ctx.stroke();
    ctx.restore();
  };
  const cornerHandle=(ctx,left,top)=>{
    ctx.save();ctx.translate(left,top);
    ctx.fillStyle='#fff';ctx.strokeStyle=accent;ctx.lineWidth=1.6;
    ctx.beginPath();ctx.arc(0,0,13,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.lineWidth=1.8;ctx.lineCap='round';ctx.lineJoin='round';
    ctx.beginPath();ctx.arc(0,0,7,-2.45,.55);ctx.stroke();
    ctx.beginPath();ctx.moveTo(6.6,1.4);ctx.lineTo(8.5,4.4);ctx.lineTo(10.2,1.4);ctx.stroke();
    ctx.beginPath();ctx.arc(0,0,7,.7,3.7);ctx.stroke();
    ctx.beginPath();ctx.moveTo(-6.5,-1.4);ctx.lineTo(-8.4,-4.4);ctx.lineTo(-10.1,-1.4);ctx.stroke();
    ctx.restore();
  };
  const scaleAndRotate=(event,transform,x,y)=>{
    const {target,ex,ey,theta,scaleX,scaleY}=transform;
    const center=target.getCenterPoint();
    const startDistance=Math.hypot(ex-center.x,ey-center.y);
    if(startDistance<1)return false;
    const ratio=Math.max(.1,Math.min(20,Math.hypot(x-center.x,y-center.y)/startDistance));
    const angle=(theta+Math.atan2(y-center.y,x-center.x)-
      Math.atan2(ey-center.y,ex-center.x))*180/Math.PI;
    const nextX=target.lockScalingX?scaleX:scaleX*ratio;
    const nextY=target.lockScalingY?scaleY:scaleY*ratio;
    if(Math.abs(target.angle-angle)<1e-3&&Math.abs(target.scaleX-nextX)<1e-4&&
      Math.abs(target.scaleY-nextY)<1e-4)return false;
    target.set({angle,scaleX:nextX,scaleY:nextY});
    target.setPositionByOrigin(center,'center','center');target.setCoords();
    target.canvas?.fire('object:rotating',{e:event,target,transform});
    if(nextX!==scaleX||nextY!==scaleY)
      target.canvas?.fire('object:scaling',{e:event,target,transform});
    return true;
  };
  const controls={},base=object.controls;
  if(!object.lockScalingX&&!object.lockScalingY&&!object.sceneContainsMaterial)
    for(const side of ['mt','mr']){
      const native=base[side];
      controls[side]=new fabric.Control({...native,
        ...(object.sceneTextNode&&side==='mr'?{
          actionHandler:(event,transform,x,y)=>{
            const frameHeight=object.sceneTextFrameHeight||object.height;
            const changed=native.actionHandler(event,transform,x,y);
            // Textbox changes its measured height whenever a width drag wraps
            // a line. Keep the visible grip stable until the scene reflow runs.
            if(changed){object.set({height:frameHeight});object.setCoords();}
            return changed;
          }
        }:{}),render:edgeHandle(side==='mt')});
    }
  controls.br=new fabric.Control({...base.br,actionName:'rotate',
    actionHandler:scaleAndRotate,cursorStyle:'crosshair',render:cornerHandle});
  object.controls=controls;
  object.set({cornerSize:28,touchCornerSize:46,transparentCorners:false,
    cornerColor:'#fff',cornerStrokeColor:accent,borderColor:accent,borderDashArray:[4,4]});
}
