// Scene objects, groups, and selection proxies share these visible controls.
export function configureFabricEditorFrame(fabric,object){
  const accent='#168bd2';
  const gripLength=(target,horizontal)=>{
    const zoom=target.canvas?.getZoom?.()||1;
    const extent=(horizontal?target.getScaledWidth():target.getScaledHeight())*zoom;
    return Math.max(32,Math.min(112,extent*.34));
  };
  const edgeHandle=horizontal=>(ctx,left,top,_style,target)=>{
    ctx.save();ctx.translate(left,top);ctx.rotate((target.angle||0)*Math.PI/180);
    ctx.fillStyle='#fff';ctx.strokeStyle=accent;ctx.lineWidth=1.5;
    const length=gripLength(target,horizontal);
    const width=horizontal?length:12,height=horizontal?12:length;
    ctx.beginPath();ctx.rect(-width/2,-height/2,width,height);ctx.fill();ctx.stroke();
    ctx.beginPath();
    if(horizontal){ctx.moveTo(-5,-2);ctx.lineTo(-5,3);ctx.moveTo(5,-2);ctx.lineTo(5,3);}
    else{ctx.moveTo(-2,-5);ctx.lineTo(3,-5);ctx.moveTo(-2,5);ctx.lineTo(3,5);}
    ctx.stroke();
    ctx.restore();
  };
  const cornerHandle=(ctx,left,top)=>{
    ctx.save();ctx.translate(left,top);
    ctx.fillStyle='#fff';ctx.strokeStyle=accent;ctx.lineWidth=1.5;
    ctx.beginPath();ctx.arc(0,0,11,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.lineWidth=1.7;ctx.lineCap='round';ctx.lineJoin='round';
    ctx.beginPath();ctx.arc(0,0,6,-2.5,1.3);ctx.stroke();
    ctx.beginPath();ctx.moveTo(5.5,4.1);ctx.lineTo(6.1,7.2);ctx.lineTo(8.7,5.2);ctx.stroke();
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
    // The corner scales both axes together. For text, the bridge commits this
    // gesture as a new font size rather than leaving stretched Fabric glyphs.
    const nextX=target.lockScalingX?scaleX:scaleX*ratio;
    const nextY=target.lockScalingY?scaleY:scaleY*ratio;
    if(Math.abs(target.angle-angle)<1e-3&&Math.abs(target.scaleX-nextX)<1e-4&&
      Math.abs(target.scaleY-nextY)<1e-4)return false;
    target.set({angle,scaleX:nextX,scaleY:nextY});
    if(target.sceneTextNode&&(nextX!==scaleX||nextY!==scaleY))
      target.sceneTextFontScale=true;
    target.setPositionByOrigin(center,'center','center');target.setCoords();
    target.canvas?.fire('object:rotating',{e:event,target,transform});
    if(nextX!==scaleX||nextY!==scaleY)
      target.canvas?.fire('object:scaling',{e:event,target,transform});
    return true;
  };
  const controls={},base=object.controls;
  if(!object.lockScalingX&&!object.lockScalingY&&!object.sceneContainsMaterial)
    for(const side of ['mr','mb']){
      const native=base[side];
      const horizontal=side==='mb';
      const control=new fabric.Control({...native,
        ...(object.sceneTextNode&&side==='mb'?{
          actionHandler:(_event,transform,x,y)=>{
            const target=transform.target;
            const angle=(target.angle||0)*Math.PI/180;
            const vertical={x:-Math.sin(angle),y:Math.cos(angle)};
            const frameHeight=target.sceneTextFrameHeight||target.height;
            const requested=(x-target.left)*vertical.x+(y-target.top)*vertical.y;
            const height=Math.max(16,target.calcTextHeight?.()||0,requested);
            if(Math.abs(frameHeight-height)<.1)return false;
            target.set({height,sceneTextFrameHeight:height});
            target.sceneTextMinimumHeight=height;
            target.setCoords();
            target.canvas?.fire('object:resizing',{target,transform});
            return true;
          }
        }:object.sceneTextNode&&side==='mr'?{
          actionHandler:(event,transform,x,y)=>{
            const target=transform.target,angle=(target.angle||0)*Math.PI/180;
            const horizontal={x:Math.cos(angle),y:Math.sin(angle)};
            const left={x:target.left-horizontal.x*target.width*target.scaleX/2,
              y:target.top-horizontal.y*target.width*target.scaleX/2};
            const requested=Math.max(16,((x-left.x)*horizontal.x+
              (y-left.y)*horizontal.y)/target.scaleX);
            if(Math.abs(target.width-requested)<.1)return false;
            target.set({width:requested});
            // Fabric's Textbox reflows only when dimensions are initialized.
            // Do it for every pointer move, then paint that layout immediately.
            target.initDimensions();
            target.sceneTextFrameHeight=Math.max(target.sceneTextMinimumHeight||16,
              target.calcTextHeight());
            target.set({height:target.sceneTextFrameHeight,
              left:left.x+horizontal.x*target.width*target.scaleX/2,
              top:left.y+horizontal.y*target.width*target.scaleX/2});
            target.setCoords();target.canvas?.requestRenderAll();
            target.canvas?.fire('object:resizing',{e:event,target,transform});
            return true;
          }
        }:{}),sizeX:horizontal?42:24,sizeY:horizontal?24:42,
        touchSizeX:horizontal?58:42,touchSizeY:horizontal?42:58,
        render:(ctx,left,top,style,target)=>{
          const length=gripLength(target,horizontal);
          control.sizeX=horizontal?length:24;control.sizeY=horizontal?24:length;
          control.touchSizeX=control.sizeX+18;control.touchSizeY=control.sizeY+18;
          edgeHandle(horizontal)(ctx,left,top,style,target);
        }});
      controls[side]=control;
    }
  controls.br=new fabric.Control({...base.br,actionName:'rotate',
    actionHandler:scaleAndRotate,cursorStyle:'crosshair',render:cornerHandle});
  object.controls=controls;
  object.set({cornerSize:28,touchCornerSize:46,transparentCorners:false,
    cornerColor:'#fff',cornerStrokeColor:accent,borderColor:accent,borderDashArray:[4,4]});
}
