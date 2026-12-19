import {fabricShapeRaster} from './fabric-shape-raster.js';
import {hasGraphicEffects,graphicPaintFrame,inkEffectSVG} from './graphic-effects.js';
import {prepareJournalFont} from './journal-fonts.js';
import {applyScenePatchBatch} from './scene-edit-kernel.js';
import {requireScenePolicy} from './scene-edit-policy.js';
import {findSceneNode} from './scene-v2.js';
import {shapeSVG,textFont,textFontFamily,textLineHeight,drawSceneText} from './editor-tools-model.js';
import {materialMaskGeometry} from './material-mask.js';
import {geometryIntersection} from './craft-topology.js';
import {validateVectorMask} from './scene-v2.js';
import {smoothInkSVG} from './ink-path-geometry.js';
import {pressureInkPath} from './pressure-ink.js';
import {sceneDisplaySiblings} from './craft-display.js';
import {paintTapeStrip} from './tape-strip.js';
import {materialImageBox} from './material-paint.js';
import {configureFabricEditorFrame} from './fabric-editor-frame.js';
import {scaleTextEffects} from './text-effects.js';
import {transformSceneGroupChildren as transformChildren} from './scene-group-transform.js';
import {assertRigidMatrix,multiplyMatrix,rigidMatrix,transformPoint,matrixAngle} from './scene-spatial.js';

const finite=(value,fallback=0)=>Number.isFinite(value)?value:fallback;
const positive=(value,fallback=1)=>Number.isFinite(value)&&value>0?value:fallback;
const ringPath=(points,width,height)=>points.map(([x,y],index)=>
  `${index?'L':'M'} ${(x-.5)*width} ${(y-.5)*height}`).join(' ')+' Z';

// Fabric is the interactive projection. Scene v2 remains the persisted source
// of truth, so an editor change never replaces the physical-data contract.
export function createFabricSceneBridge(fabric,{assetURL=()=>null,canvasSize=()=>null,
  includeParked=false,editableText=true,tapeBitmapLimit=4096}={}){
  const configureControls=object=>configureFabricEditorFrame(fabric,object);
  const maskGeometry=mask=>[[mask.outer,...(mask.holes||[])]];
  const clipPath=(geometry,width,height,{page=false,topOffset=0,leftOffset=0}={})=>{
    // A compound path keeps openings transparent. Fabric recenters Path data
    // around its own bounds, so place that center back in the Scene frame.
    if(!geometry.length)return new fabric.Path('M 0 0',{fill:'black',stroke:null});
    const points=geometry.flat(2),xs=points.map(point=>point[0]),ys=points.map(point=>point[1]);
    const centerX=(Math.min(...xs)+Math.max(...xs))/2;
    const centerY=(Math.min(...ys)+Math.max(...ys))/2;
    const path=geometry.flatMap(polygon=>polygon.map(ring=>ringPath(ring,width,height))).join(' ');
    return new fabric.Path(path,{originX:'center',originY:'center',
      left:(centerX-(page?0:.5))*width+leftOffset,
      top:(centerY-(page?0:.5))*height+topOffset,
      fill:'black',stroke:null,fillRule:'evenodd',absolutePositioned:page});
  };
  class SceneTextbox extends fabric.Textbox{
    _calcTextareaPosition(){
      const position=super._calcTextareaPosition();
      if(typeof window==='undefined')return position;
      // Fabric reports document coordinates for its absolute textarea. Keep
      // the iOS keyboard target inside the visible viewport, even when the
      // paper/caret is panned or the keyboard has reduced the visual viewport.
      const viewport=window.visualViewport;
      const left=Number.parseFloat(position.left)-window.scrollX;
      const top=Number.parseFloat(position.top)-window.scrollY;
      const minX=viewport?.offsetLeft||0,minY=viewport?.offsetTop||0;
      const maxX=minX+(viewport?.width||window.innerWidth)-8;
      const maxY=minY+(viewport?.height||window.innerHeight)-8;
      return {...position,left:`${Math.max(minX,Math.min(maxX,left||0))}px`,
        top:`${Math.max(minY,Math.min(maxY,top||0))}px`};
    }
    onSelect(options){
      // The first tap selects the frame. Editing needs a second tap on ink.
      // Restoring selection after a toolbar update is not a new user tap.
      this.sceneJustSelected=!!options?.e;
      return super.onSelect(options);
    }
    mouseUpHandler(options){
      const point=this.canvas?.getViewportPoint(options.e);
      // One tap selects the frame; a later tap on painted text edits it.
      const shouldEdit=this.isEditing||!this.sceneJustSelected&&point&&
        !this.canvas.isTargetTransparent(this,point.x,point.y);
      this.sceneJustSelected=false;
      if(!shouldEdit){
        const editable=this.editable;
        this.editable=false;
        try{return super.mouseUpHandler(options);}finally{this.editable=editable;}
      }
      if(this.canvas?.getActiveObject()===this)this.selected=true;
      return super.mouseUpHandler(options);
    }
    initHiddenTextarea(){
      super.initHiddenTextarea();
      // The input lives on document.body, outside the scaled canvas. Fabric's
      // default 1px font and glyph-sized padding can trigger iOS focus zoom.
      Object.assign(this.hiddenTextarea.style,{position:'fixed',fontSize:'16px',
        lineHeight:'16px',padding:'0',border:'0',minHeight:'0',minWidth:'0'});
      // Fabric focuses its hidden input when editing starts. A document-
      // positioned input can scroll the whole editor horizontally on iOS.
      const focus=this.hiddenTextarea.focus.bind(this.hiddenTextarea);
      this.hiddenTextarea.focus=options=>focus({...options,preventScroll:true});
    }
    _render(ctx){
      if(this.isEditing||!this.sceneTextNode){super._render(ctx);return;}
      // The canonical renderer and the interactive view share one text layout.
      // Fabric's native text metrics still power cursor movement while editing.
      // A side grip changes the live Fabric frame before Scene is committed.
      // Lay out glyphs against that live width; the saved node still has the
      // previous width until pointer-up and would shift ink outside the frame.
      const node={...this.sceneTextNode,content:this.text,width:this.width};
      drawSceneText(ctx,node,this.height);
    }
  }
  const containsLocked=nodes=>(nodes||[]).some(child=>child.locked||child.isLocked||
    child.type==='group'&&containsLocked(child.children));
  const containsMaterial=nodes=>(nodes||[]).some(child=>child.type==='material'||
    child.type==='group'&&containsMaterial(child.children));
  async function fromNode(node){
    if(!node||node.hidden||node.isHidden)return null;
    if((node.isParked||node.parked)&&!(typeof includeParked==='function'?includeParked(node):includeParked))return null;
    if(node.vectorMask)validateVectorMask(node.vectorMask);
    if(node.type==='group'){
      const children=(await Promise.all(sceneDisplaySiblings(node.children||[]).map(fromNode))).filter(Boolean);
      if(!children.length)return null;
      const group=new fabric.Group(children,{opacity:finite(node.opacity,1),
        globalCompositeOperation:node.blendMode==='multiply'?'multiply':'source-over'});
      if(node.shadow)group.set({shadow:new fabric.Shadow({color:node.shadow.color,blur:node.shadow.blur,offsetX:node.shadow.offsetX,offsetY:node.shadow.offsetY})});
      const localCenter=group.getCenterPoint();
      if(node.localTransform){
        const next=transformPoint(node.localTransform,localCenter.x,localCenter.y);
        group.set({angle:(group.angle||0)+matrixAngle(node.localTransform)});
        group.setPositionByOrigin(new fabric.Point(next.x,next.y),'center','center');
        group.setCoords();
      }
      group.sceneID=node.id;group.sceneRenderKey=node.renderKey||node.id;group.sceneType='group';
      group.sceneContainsMaterial=containsMaterial(node.children);
      if(node.vectorMask){
        if(node.localTransform){
          const size=node.layoutBox;
          if(!(size?.width>0&&size?.height>0))throw Error('局部组合蒙版需要稳定 layoutBox：'+node.id);
          // Fabric centers a Group on its children's bounds; Scene masks are
          // centered on the stable local origin, which need not coincide.
          group.clipPath=clipPath(maskGeometry(node.vectorMask),size.width,size.height,
            {leftOffset:-localCenter.x,topOffset:-localCenter.y});
        }else{
          const size=typeof canvasSize==='function'?canvasSize():canvasSize;
          if(!(size?.width>0&&size?.height>0))throw Error('图层组蒙版缺少画布尺寸：'+node.id);
          group.clipPath=clipPath(maskGeometry(node.vectorMask),size.width,size.height,{page:true});
        }
      }
      group.sceneGroupPose={center:group.getCenterPoint(),angle:group.angle||0,
        localCenter:{x:localCenter.x,y:localCenter.y}};
      group.sceneGroupCommittedScaleX=positive(group.scaleX);
      group.sceneGroupCommittedScaleY=positive(group.scaleY);
      // A direct user gesture can resize a physical material within the draft.
      const canvasSelectable=!node.autoInkGroup&&!node.locked&&!node.isLocked&&
        !containsLocked(node.children);
      group.set({selectable:canvasSelectable,evented:canvasSelectable,lockScalingFlip:true});
      configureControls(group);
      return group;
    }
    let object;
    if(node.type==='shape'){
      // Fabric keeps SVG pattern paints as unresolved url(#...) strings and
      // paints them black; paper masks also need SVG image compositing. Decode
      // patterned and paper-finished shapes through the browser's
      // SVG image renderer, which is also used by the Scene PNG exporter.
      const patterned=['paper','grid','dots','stripes'].includes(node.kind)||Boolean(node.paperSurface);
      let options;
      if(patterned){
        object=new fabric.FabricImage(await fabricShapeRaster(node,fabric));
        options={width:object.width,height:object.height,
          viewBoxWidth:object.width,viewBoxHeight:object.height};
      }else{
        const parsed=await fabric.loadSVGFromString(shapeSVG(node));
        if(!parsed.objects.length)throw Error('图形无法由画布引擎解析：'+node.id);
        object=fabric.util.groupSVGElements(parsed.objects,parsed.options);
        options=parsed.options;
      }
      if(hasGraphicEffects(node)){
        const frame=graphicPaintFrame(node),a=(node.rotation||0)*Math.PI/180,dx=(frame.right-frame.left)/2,dy=(frame.bottom-frame.top)/2;
        object.sceneFrameWidth=node.width;object.sceneFrameHeight=node.height;object.scenePaintInsets=frame;
        object.set({originX:'center',originY:'center',left:node.x+dx*Math.cos(a)-dy*Math.sin(a),top:node.y+dx*Math.sin(a)+dy*Math.cos(a),
          scaleX:patterned?frame.width/object.width:1,scaleY:patterned?frame.height/object.height:1});
      }else{
        object.sceneFrameWidth=positive(options.viewBoxWidth||options.width);object.sceneFrameHeight=positive(options.viewBoxHeight||options.height);
        object.set({originX:'center',originY:'center',left:finite(node.x),top:finite(node.y),scaleX:positive(node.width)/object.sceneFrameWidth,scaleY:positive(node.height)/object.sceneFrameHeight});
      }
    }else if(node.type==='text'&&node.vectorMask){
      // An inert vector graphic on the canvas, with the editable source kept
      // in Scene. Avoid Textbox focus, native reflow and hidden input events.
      await prepareJournalFont(node);
      object=new fabric.Rect({width:node.width,height:node.height,strokeWidth:0,
        originX:'center',originY:'center',left:node.x,top:node.y,perPixelTargetFind:true});
      object.sceneTextNode=structuredClone(node);
      object.sceneTextGraphic=true;
      object.text=node.content;
      object.sceneTextFrameHeight=node.height;
      object.sceneNativeTextWidth=node.width;
      object._render=function(ctx){drawSceneText(ctx,this.sceneTextNode,this.height);};
      object.clipPath=clipPath(maskGeometry(node.vectorMask),node.width,node.height);
    }else if(node.type==='text'){
      await prepareJournalFont(node);
      const frameHeight=positive(node.height,135),radians=finite(node.rotation)*Math.PI/180;
      object=new SceneTextbox(String(node.content||''),{
        width:positive(node.width),splitByGrapheme:true,fontSize:positive(node.fontSize,40),
        fontFamily:textFontFamily(node),
        fill:node.color||'#30463d',fontWeight:node.bold?'bold':'normal',
        fontStyle:node.italic?'italic':'normal',textAlign:node.alignment||'left',
        charSpacing:finite(node.letterSpacing)*1000/positive(node.fontSize,40),
        lineHeight:positive(textLineHeight(node))/positive(node.fontSize,40),
        underline:!!node.underline,linethrough:!!node.strikethrough,
        strokeWidth:0,originX:'center',originY:'top',
        left:finite(node.x)+Math.sin(radians)*frameHeight/2,
        top:finite(node.y)-Math.cos(radians)*frameHeight/2
      });
      if(!editableText)object.editable=false;
      object.sceneTextFrameHeight=frameHeight;object.sceneNativeTextWidth=object.width;
      object.sceneTextMinimumHeight=positive(node.textLayout?.minimumHeight,frameHeight);
      object.sceneTextCommittedScaleX=positive(object.scaleX);
      object.sceneTextCommittedScaleY=positive(object.scaleY);
      // This is the paint basis for this Fabric object. Scene may commit a
      // larger font before its replacement object is ready; changing the
      // basis early would apply the live Fabric scale a second time.
      object.sceneTextNode=structuredClone(node);
      object.set({perPixelTargetFind:false});
      // Use the saved text frame for controls and caching too. Fabric's native
      // single-line measurement otherwise clips canonical wrapped Chinese text.
      object.set({height:Math.max(frameHeight,object.height)});
      object.setCoords();
      if(node.vectorMask)object.clipPath=clipPath(maskGeometry(node.vectorMask),
        object.width,frameHeight,{topOffset:(frameHeight-object.height)/2});
    }else if(node.type==='ink'){
      if(node.vectorMask)throw Error('墨迹蒙版需要先将墨迹分组，再在组上添加裁切蒙版');
      if(!node.points?.length)return null;
      const color=node.color||'#2b5245',width=positive(node.width,3);
      if(hasGraphicEffects(node)){const {svg,frame}=inkEffectSVG(node),parsed=await fabric.loadSVGFromString(svg);object=fabric.util.groupSVGElements(parsed.objects,parsed.options);object.set({originX:'center',originY:'center',left:frame.x+frame.width/2,top:frame.y+frame.height/2,scaleX:1,scaleY:1});}
      else if(node.penStyle==='pressure'){
        object=new fabric.Path(pressureInkPath(node),{fill:color,stroke:null,strokeWidth:0});
      }else if(node.points.length===1){
        const point=node.points[0];
        object=new fabric.Circle({radius:width/2,left:point.x,top:point.y,
          originX:'center',originY:'center',fill:color,stroke:null});
      }else if(node.penStyle==='brush'){
        const segments=node.points.slice(1).map((point,index)=>{
          const prior=node.points[index],pressure=Math.max(0,Math.min(1,
            ((prior.p??.5)+(point.p??.5))/2));
          return new fabric.Path(`M ${finite(prior.x)} ${finite(prior.y)} L ${finite(point.x)} ${finite(point.y)}`,{
            fill:null,stroke:color,strokeWidth:width*(.35+.9*pressure),
            strokeLineCap:'round',strokeLineJoin:'round'});
        });
        object=new fabric.Group(segments);
      }else object=new fabric.Path(smoothInkSVG(node.points,finite),{
        fill:null,stroke:color,strokeWidth:width,
        strokeLineCap:'round',strokeLineJoin:'round'});
      object.set({globalCompositeOperation:node.blendMode==='multiply'?'multiply':'source-over'});
      object.set({lockScalingX:true,lockScalingY:true,lockSkewingX:true,lockSkewingY:true});
    }else if(node.type==='material'){
      // The production image queue can resolve a screen-sized variant before
      // Fabric decodes it. A plain URL remains valid for local/static assets.
      const url=await assetURL(node.assetID,node);
      if(!url)throw Error('素材图片尚未准备好：'+node.assetID);
      object=await fabric.FabricImage.fromURL(url,{crossOrigin:'anonymous'});
      if(node.tapeStrip){
        const source=object.getElement(),resolution=Math.min(2,tapeBitmapLimit/Math.max(node.width,node.height)),
          bitmap=document.createElement('canvas');
        bitmap.width=Math.max(1,Math.round(node.width*resolution));
        bitmap.height=Math.max(1,Math.round(node.height*resolution));
        const context=bitmap.getContext('2d');
        context.scale(resolution,resolution);
        context.translate(node.width/2,node.height/2);
        paintTapeStrip(context,node,source);
        object=new fabric.FabricImage(bitmap,{originX:'center',originY:'center',
          left:finite(node.x),top:finite(node.y),
          scaleX:node.width/bitmap.width,scaleY:node.height/bitmap.height,
          flipX:!!node.isFlippedHorizontally,
          lockSkewingX:true,lockSkewingY:true,
          lockScalingX:false,lockScalingY:false});
        if(node.vectorMask)object.clipPath=clipPath(maskGeometry(node.vectorMask),
          object.width,object.height);
      }else{
      const naturalWidth=positive(object.width),naturalHeight=positive(object.height);
      const crop=node.cropRect||{x:0,y:0,width:1,height:1};
      const box=materialImageBox(node,naturalWidth,naturalHeight);
      object.set({cropX:finite(crop.x)*naturalWidth,cropY:finite(crop.y)*naturalHeight,
        width:positive(crop.width)*naturalWidth,height:positive(crop.height)*naturalHeight,
        scaleX:box.scaleX,scaleY:box.scaleY,
        originX:'center',originY:'center',left:finite(node.x),top:finite(node.y),
        flipX:!!node.isFlippedHorizontally,
        lockSkewingX:true,lockSkewingY:true,lockScalingX:false,lockScalingY:false});
      object.sceneMaterialScaleX=box.scaleX;
      object.sceneMaterialScaleY=box.scaleY;
      const material=node.materialMask&&maskGeometry(materialMaskGeometry(node.materialMask));
      const vector=node.vectorMask&&maskGeometry(node.vectorMask);
      if(material||vector)object.clipPath=clipPath(material&&vector?
        geometryIntersection(material,vector):material||vector,
        node.width/box.scaleX,node.height/box.scaleY);
      }
    }else throw Error('不支持的 Scene 图层：'+node.type);
    if(node.type==='shape'&&node.vectorMask)object.clipPath=clipPath(maskGeometry(node.vectorMask),
      object.sceneFrameWidth,object.sceneFrameHeight,object.scenePaintInsets?{leftOffset:(object.scenePaintInsets.left-object.scenePaintInsets.right)/2,topOffset:(object.scenePaintInsets.top-object.scenePaintInsets.bottom)/2}:{});
    object.set({angle:finite(node.rotation),opacity:finite(node.opacity,1),
      selectable:node.type!=='ink'&&!node.locked&&!node.isLocked&&
        !(node.type==='group'&&containsLocked(node.children)),
      evented:node.type!=='ink'&&!node.locked&&!node.isLocked&&
        !(node.type==='group'&&containsLocked(node.children)),
      globalCompositeOperation:node.blendMode==='multiply'?'multiply':'source-over'});
    // The visible ink of tables, brackets and line art can be one pixel wide
    // on a phone. Expand only their hit bounds; the Scene and export stay exact.
    if(node.type==='shape')object.set({padding:10});
    if(node.shadow)object.set({shadow:new fabric.Shadow({color:node.shadow.color,blur:node.shadow.blur,offsetX:node.shadow.offsetX,offsetY:node.shadow.offsetY})});
    object.sceneID=node.ownerID||node.id;
    object.sceneRenderKey=node.renderKey||node.id;
    object.sceneType=node.type;
    if(node.type!=='ink')configureControls(object);
    if(object.sceneTextGraphic){delete object.controls.mr;delete object.controls.mb;}
    if(node.type==='ink')object.sceneInkMatrix=object.calcTransformMatrix();
    return object;
  }

  function proposeObject(node,object){
    if(!node||node.id!==object?.sceneID||node.type!==object?.sceneType)
      throw Error('画布对象与 Scene 图层身份不一致');
    if(node.locked||node.isLocked||node.type==='group'&&containsLocked(node.children))
      throw Error('锁定图层或组合不能修改');
    if(node.type==='group'){
      const before=object.sceneGroupPose;
      if(!before)throw Error('组合缺少上一次画布位置');
      const center=object.getCenterPoint(),angle=finite(object.angle),delta=angle-before.angle;
      const sx=positive(object.scaleX)/positive(object.sceneGroupCommittedScaleX);
      const sy=positive(object.scaleY)/positive(object.sceneGroupCommittedScaleY);
      if(node.localTransform){
        if(Math.abs(sx-1)>1e-6||Math.abs(sy-1)>1e-6){
          const local=before.localCenter||{x:0,y:0};
          transformChildren(node.children,local,local,0,sx,sy);
          if(node.layoutBox){node.layoutBox.width*=sx;node.layoutBox.height*=sy;}
        }
        const move=multiplyMatrix(rigidMatrix(center.x,center.y,delta),rigidMatrix(-before.center.x,-before.center.y));
        node.localTransform=assertRigidMatrix(multiplyMatrix(move,node.localTransform));
      }else transformChildren(node.children,before.center,center,delta,sx,sy,before.angle);
      node.opacity=object.opacity??1;
      return node;
    }
    const center=object.getCenterPoint();
    if(node.type==='ink'){
      if(Math.abs(object.scaleX-1)>1e-5||Math.abs(object.scaleY-1)>1e-5)
        throw Error('笔迹暂不能缩放');
      const before=object.sceneInkMatrix;
      if(!before)throw Error('笔迹缺少上一次画布位置');
      const after=object.calcTransformMatrix();
      const delta=fabric.util.multiplyTransformMatrices(after,fabric.util.invertTransform(before));
      node.points=node.points.map(point=>{
        const moved=fabric.util.transformPoint(new fabric.Point(point.x,point.y),delta);
        return {...point,x:moved.x,y:moved.y};
      });
      node.layoutRotation=(node.layoutRotation||0)+matrixAngle(delta);
    }else{
      const textScaleX=node.type==='text'?positive(object.scaleX)/
        positive(object.sceneTextCommittedScaleX):1;
      const textScaleY=node.type==='text'?positive(object.scaleY)/
        positive(object.sceneTextCommittedScaleY):1;
      const textFrame=node.type==='text'?
        (object.sceneTextFrameHeight||node.height)*textScaleY:null;
      if(node.type==='text'){
        const offset=(textFrame-object.height*object.scaleY)/2;
        const angle=finite(object.angle)*Math.PI/180;
        node.x=center.x-Math.sin(angle)*offset;
        node.y=center.y+Math.cos(angle)*offset;
      }else{node.x=center.x;node.y=center.y;if(node.type==='shape'&&object.scenePaintInsets){const p=object.scenePaintInsets,a=finite(object.angle)*Math.PI/180,dx=(p.right-p.left)*object.scaleX/2,dy=(p.bottom-p.top)*object.scaleY/2;node.x-=dx*Math.cos(a)-dy*Math.sin(a);node.y-=dx*Math.sin(a)+dy*Math.cos(a);}}
      const previousWidth=node.width,previousHeight=node.height;
      node.width=node.type==='material'&&object.sceneMaterialScaleX?
        previousWidth*object.scaleX/object.sceneMaterialScaleX:
        (node.type==='text'?node.width*object.width/(object.sceneNativeTextWidth||object.width)*textScaleX:
          (node.type==='shape'?object.sceneFrameWidth:object.width)*object.scaleX);
      node.height=node.type==='text'?textFrame:
        node.type==='material'&&object.sceneMaterialScaleY?
          previousHeight*object.scaleY/object.sceneMaterialScaleY:
          (node.type==='shape'?object.sceneFrameHeight:object.height)*object.scaleY;
      node.rotation=object.angle||0;
      if(node.type==='material'&&
        (Math.abs(node.width-previousWidth)>1e-5||Math.abs(node.height-previousHeight)>1e-5)){
        const sx=node.width/previousWidth,sy=node.height/previousHeight;
        if(Math.abs(sx-sy)>.002)node.manualVisualStretch=true;
        // Visual permission and provenance are applied by the shared kernel.
      }
      if(node.type==='text'){
        // Side grips only resize the frame. The corner is an explicit uniform
        // text-size gesture, so persist its font metrics with the frame.
        if(object.sceneTextFontScale){
          const fontScale=textScaleX;
          for(const field of ['fontSize','fixedLineHeight','letterSpacing',
            'paragraphSpacing','curveHeight'])
            if(Number.isFinite(node[field]))node[field]*=fontScale;
          scaleTextEffects(node,fontScale);
        }
        node.content=object.text;
        node.textLayout={...(node.textLayout||{}),minimumHeight:
          (object.sceneTextMinimumHeight||textFrame)*(object.sceneTextFontScale?textScaleY:1)};
        // Keep composition/caret state in Fabric; canonical reflow is committed below.
      }
      if(node.type==='material')node.isFlippedHorizontally=!!object.flipX;
    }
    node.opacity=object.opacity??1;
    return node;
  }


  function applyObject(page,object,{policy,confirm,updatePose=true}={}){
    requireScenePolicy(policy);
    const node=findSceneNode(page,object?.sceneID);
    if(!node)throw Error('画布图层不存在');
    const proposal=proposeObject(structuredClone(node),object),changes=[];
    const collect=(before,after)=>{
      const values={};
      for(const key of new Set([...Object.keys(before),...Object.keys(after)])){
        if(['children','manualVisualResize','manualVisualCopy','userOverrideFlags'].includes(key))continue;
        if(JSON.stringify(before[key])!==JSON.stringify(after[key]))values[key]=after[key];
      }
      if(Object.keys(values).length)changes.push({id:before.id,values});
      if(before.children)before.children.forEach((child,i)=>collect(child,after.children[i]));
    };
    collect(node,proposal);
    if(node.type==='text'&&changes.some(change=>change.id===node.id)&&page.physicalPageHeightMM>0){
      const change=changes.find(change=>change.id===node.id),angle=proposal.rotation*Math.PI/180;
      const top={x:proposal.x+Math.sin(angle)*proposal.height/2,y:proposal.y-Math.cos(angle)*proposal.height/2};
      const scale=page.canvas.height/page.physicalPageHeightMM;
      // The visual control explicitly anchors the top of a text frame. Reflow
      // and positioning still run through the SAME kernel used by AI place.
      change.place={reference:'page',unit:'mm',at:[top.x/scale,top.y/scale],anchor:'top-center',rotationDeg:proposal.rotation,rotationSpace:'page'};
    }
    applyScenePatchBatch(page,changes,{policy,linked:'offset'});
    if(!updatePose)return node; // Scratch-scene preview must not advance the real gesture baseline.
    if(node.type==='group'){
      object.sceneGroupPose={center:object.getCenterPoint(),angle:finite(object.angle),
        localCenter:object.sceneGroupPose?.localCenter};
      object.sceneGroupCommittedScaleX=positive(object.scaleX);
      object.sceneGroupCommittedScaleY=positive(object.scaleY);
    }
    if(node.type==='ink')object.sceneInkMatrix=object.calcTransformMatrix();
    if(node.type==='text'){
      object.sceneTextFrameHeight=node.height;object.sceneNativeTextWidth=object.width;
      object.sceneTextMinimumHeight=node.textLayout?.minimumHeight||node.height;
      object.sceneTextCommittedScaleX=positive(object.scaleX);
      object.sceneTextCommittedScaleY=positive(object.scaleY);
      object.sceneTextFontScale=false;
      if(node.vectorMask)object.clipPath=clipPath(maskGeometry(node.vectorMask),object.width,object.sceneTextFrameHeight,{topOffset:(object.sceneTextFrameHeight-object.height)/2});
    }
    // A Fabric object can remain selected across two separate edge gestures.
    // The next gesture must measure from the dimensions just committed to Scene.
    if(node.type==='material'){
      object.sceneMaterialScaleX=object.scaleX;
      object.sceneMaterialScaleY=object.scaleY;
    }
    return node;
  }
  return {fromNode,applyObject};
}
