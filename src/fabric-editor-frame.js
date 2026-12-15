// The scene and its controls are scaled together by the page's CSS transform.
// Size the affordances in screen pixels without touching the scene geometry.
const accent='#087df5';
export function strokeEditorFrame(ctx,unit){
  ctx.save();
  ctx.setLineDash([]);
  ctx.lineWidth=3*unit;ctx.strokeStyle='rgba(255,255,255,.9)';ctx.stroke();
  ctx.setLineDash([5*unit,3*unit]);
  ctx.lineWidth=1.8*unit;ctx.strokeStyle=accent;ctx.stroke();
  ctx.restore();
}

export function drawTransformDisc(ctx,left,top,unit){
  ctx.save();ctx.translate(left,top);ctx.scale(unit,unit);
  ctx.fillStyle='#fff';ctx.strokeStyle=accent;ctx.lineWidth=1.7;
  ctx.beginPath();ctx.arc(0,0,11,0,Math.PI*2);ctx.fill();ctx.stroke();
  ctx.lineCap='round';ctx.lineJoin='round';
  ctx.beginPath();ctx.arc(0,0,5.7,.85,Math.PI*2-.25);ctx.stroke();
  ctx.beginPath();ctx.moveTo(2.5,-2.5);ctx.lineTo(5.7,.1);ctx.lineTo(7.5,-3.4);ctx.stroke();
  ctx.restore();
}

export function syncEditorFrame(target,scale){
  if(!target?.sceneFrameUnit||!Number.isFinite(scale)||scale<=0)return;
  const unit=1/scale,zoom=target.canvas?.getZoom?.()||1;
  const w=target.getScaledWidth()*zoom*scale,h=target.getScaledHeight()*zoom*scale;
  if(target.sceneFrameUnit===unit&&target.sceneScreenWidth===w&&target.sceneScreenHeight===h)return;
  target.sceneFrameUnit=unit;target.sceneScreenWidth=w;target.sceneScreenHeight=h;
  // Keep the centre draggable even for small stickers and short lines of text.
  const corner=target.controls.br;
  const radius=Math.min(21,Math.max(10,Math.min(w,h)*.23));
  corner.offsetX=Math.max(0,16-w/2)*unit;
  corner.offsetY=Math.max(0,16-h/2)*unit;
  corner.sizeX=corner.sizeY=Math.min(24,2*radius)*unit;
  corner.touchSizeX=corner.touchSizeY=2*radius*unit;
  for(const side of ['mr','mb']){
    const grip=target.controls[side];if(!grip)continue;
    const horizontal=side==='mb',extent=horizontal?w:h;
    grip.length=Math.max(12,Math.min(38,extent*.33));
    const across=Math.min(34,Math.max(12,(horizontal?h:w)*.62));
    const along=Math.min(grip.length+12,Math.max(12,extent-2*radius));
    grip.sizeX=Math.min(24,horizontal?along:across)*unit;
    grip.sizeY=Math.min(24,horizontal?across:along)*unit;
    grip.touchSizeX=(horizontal?along:across)*unit;
    grip.touchSizeY=(horizontal?across:along)*unit;
    // Move thin edges outward so adjacent handles don't cover the artwork.
    grip.offsetX=horizontal||target.sceneTextNode?0:Math.max(0,8-w/6)*unit;
    grip.offsetY=horizontal&&!target.sceneTextNode?Math.max(0,8-h/6)*unit:0;
  }
  if(target.canvas)target.setCoords();
}

function edgeHandle(ctx,left,top,_style,target){
  const unit=target.sceneFrameUnit;
  ctx.save();ctx.translate(left,top);ctx.scale(unit,unit);
  ctx.rotate((target.angle||0)*Math.PI/180+(this.x?Math.PI/2:0));
  ctx.fillStyle='#fff';ctx.strokeStyle=accent;ctx.lineWidth=1.6;
  ctx.beginPath();ctx.roundRect(-this.length/2,-4,this.length,8,3);ctx.fill();ctx.stroke();
  ctx.beginPath();
  for(const x of [-2,2]){ctx.moveTo(x,-2);ctx.lineTo(x,2);}
  ctx.stroke();ctx.restore();
}

// Scene objects, groups, and selection proxies share these visible controls.
export function configureFabricEditorFrame(fabric,object){
  object.sceneFrameUnit=1;
  object.strokeBorders=function(ctx,size){
    ctx.beginPath();ctx.rect(-size.x/2,-size.y/2,size.x,size.y);
    strokeEditorFrame(ctx,this.sceneFrameUnit);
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
  if(!object.lockScalingX&&!object.lockScalingY)
    for(const side of ['mr','mb']){
      const native=base[side];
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
        }:{}),render:edgeHandle});
      controls[side]=control;
    }
  controls.br=new fabric.Control({...base.br,actionName:'rotate',
    actionHandler:scaleAndRotate,cursorStyle:'crosshair',
    render:(ctx,x,y,_style,target)=>drawTransformDisc(ctx,x,y,target.sceneFrameUnit)});
  object.controls=controls;
  object.set({cornerSize:28,touchCornerSize:46,transparentCorners:false,
    cornerColor:'#fff',cornerStrokeColor:accent,borderColor:accent,editingBorderColor:accent,borderOpacityWhenMoving:1});
  syncEditorFrame(object,1);
}
