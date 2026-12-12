import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {lockPageForDialog} from './modal-page-scroll.js';
import {visionTask} from './vision-runtime.js';

const sampleSize=480;
const frameInterval=260;
// Stable-frame auto capture adapted from MeredyddKJones/scanner (author-authorized).
const stableQuad=(current,previous)=>current?.length===4&&previous?.length===4&&
  current.every((point,index)=>Math.hypot(point.x-previous[index].x,point.y-previous[index].y)<9/sampleSize);
const captureBlob=canvas=>new Promise((resolve,reject)=>
  canvas.toBlob(blob=>blob?resolve(blob):reject(Error('拍摄失败，请重试')),'image/jpeg',.92));
const cameraMessage=error=>error?.name==='NotAllowedError'?'没有相机权限，请在浏览器设置中允许访问相机。':
  error?.name==='NotFoundError'?'没有找到可用相机，请改用选择照片。':
  error?.name==='NotReadableError'?'相机正被其他应用占用，请关闭后重试。':
  error?.message||'相机暂时无法打开，请改用选择照片。';
const outline=(points,video,stage)=>{
  if(points?.length!==4)return '';
  const scale=Math.max(stage.width/video.width,stage.height/video.height),
    left=(stage.width-video.width*scale)/2,top=(stage.height-video.height*scale)/2;
  return points.map(({x,y})=>`${left+x*video.width*scale},${top+y*video.height*scale}`).join(' ');
};

export function BrowserScanner({maxPhotos=12,onClose,onFinish,onGallery}){
  const dialogRef=useRef(null),videoRef=useRef(null),stageRef=useRef(null),streamRef=useRef(null),runningRef=useRef(false),
    detectingRef=useRef(false),lastDetectRef=useRef(0),cornersRef=useRef(null),photosRef=useRef([]),
    reviewRef=useRef(false),autoRef=useRef(false),shootRef=useRef(null),busyRef=useRef(false),
    autoStateRef=useRef({stableCount:0,stableCorners:null,locked:false,missing:0});
  const [status,setStatus]=useState('正在打开相机…'),[photos,setPhotos]=useState([]),
    [corners,setCorners]=useState(null),[videoSize,setVideoSize]=useState({width:1,height:1}),
    [stageSize,setStageSize]=useState({width:1,height:1}),
    [busy,setBusy]=useState(false),[review,setReview]=useState(false),[automatic,setAutomatic]=useState(false);
  const setPhotoQueue=next=>{photosRef.current=next;setPhotos(next);};

  useEffect(()=>{
    const stage=stageRef.current;
    const resize=new ResizeObserver(entries=>{
      const rect=entries[0]?.contentRect;
      if(rect)setStageSize({width:rect.width,height:rect.height});
    });
    resize.observe(stage);
    return ()=>resize.disconnect();
  },[]);

  useEffect(()=>{
    const dialog=dialogRef.current,video=videoRef.current;
    dialog.showModal();dialog.focus();lockPageForDialog(dialog);
    let active=true,frame=0;
    const detect=async time=>{
      if(!active)return;
      frame=requestAnimationFrame(detect);
      if(!runningRef.current||detectingRef.current||reviewRef.current||busyRef.current||time-lastDetectRef.current<frameInterval||
          !video.videoWidth||!video.videoHeight)return;
      detectingRef.current=true;lastDetectRef.current=time;
      const width=Math.round(sampleSize*Math.min(1,video.videoWidth/video.videoHeight)),
        height=Math.round(sampleSize*Math.min(1,video.videoHeight/video.videoWidth)),
        canvas=document.createElement('canvas');
      canvas.width=width;canvas.height=height;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(video,0,0,width,height);
      try{
        const result=await visionTask('scanner-live-quad',{pixels:ctx.getImageData(0,0,width,height).data,
          width,height,transferInput:true});
        if(!active)return;
        // Smooth only nearby proposals; a new sheet can enter the view at any time.
        const prior=cornersRef.current;
        const distance=prior&&result?.length===4?Math.max(...result.map((p,i)=>
          Math.hypot(p.x-prior[i].x,p.y-prior[i].y))):1;
        const next=result?.length===4?distance<.12?
          result.map((point,i)=>({x:prior[i].x*.7+point.x*.3,y:prior[i].y*.7+point.y*.3})):result:null;
        cornersRef.current=next;setCorners(next);
        const auto=autoStateRef.current;
        if(!next){
          auto.stableCount=0;auto.stableCorners=null;auto.missing++;
          if(auto.missing>=2)auto.locked=false;
        }else{
          auto.missing=0;
          auto.stableCount=stableQuad(result,auto.stableCorners)?auto.stableCount+1:0;
          auto.stableCorners=result;
          if(autoRef.current&&!auto.locked&&auto.stableCount>=5&&
              !busyRef.current&&photosRef.current.length<maxPhotos){
            auto.locked=true;auto.stableCount=0;void shootRef.current?.();
          }
        }
        setStatus(next?'已识别页面边缘，可拍摄':'请让纸张完整进入画面');
      }catch(error){
        if(active){cornersRef.current=null;setCorners(null);setStatus('边缘检测暂不可用，仍可手动拍摄');}
      }finally{detectingRef.current=false;}
    };
    const start=async()=>{
      try{
        if(!navigator.mediaDevices?.getUserMedia)throw Error('当前浏览器不支持网页相机');
        const stream=await navigator.mediaDevices.getUserMedia({audio:false,
          video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}});
        if(!active){stream.getTracks().forEach(track=>track.stop());return;}
        streamRef.current=stream;video.srcObject=stream;
        await video.play();
        setVideoSize({width:video.videoWidth,height:video.videoHeight});
        runningRef.current=true;setStatus('请让纸张完整进入画面');
        frame=requestAnimationFrame(detect);
      }catch(error){if(active)setStatus(cameraMessage(error));}
    };
    void start();
    return ()=>{active=false;runningRef.current=false;cancelAnimationFrame(frame);
      streamRef.current?.getTracks().forEach(track=>track.stop());streamRef.current=null;
      video.srcObject=null;
      for(const item of photosRef.current)URL.revokeObjectURL(item.url);
      if(dialog.open)dialog.close();};
  },[]);

  const shoot=async()=>{
    const video=videoRef.current;if(busyRef.current||photosRef.current.length>=maxPhotos||!video?.videoWidth)return;
    busyRef.current=true;autoStateRef.current.locked=automatic||autoRef.current;
    setBusy(true);
    try{
      let blob,fromVideoFrame=false;
      const track=streamRef.current?.getVideoTracks()[0];
      if(window.ImageCapture&&track?.readyState==='live'){
        let timer;
        try{blob=await Promise.race([new ImageCapture(track).takePhoto(),
          new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('静态拍摄超时')),3500);})]);}
        catch{}finally{clearTimeout(timer);}
      }
      if(!blob){
        const canvas=document.createElement('canvas');canvas.width=video.videoWidth;canvas.height=video.videoHeight;
        canvas.getContext('2d').drawImage(video,0,0);
        blob=await captureBlob(canvas);
        fromVideoFrame=true;
      }
      let capturedCorners=null;
      try{
        const bitmap=await createImageBitmap(blob,{imageOrientation:'from-image',colorSpaceConversion:'none'}),
          scale=sampleSize/Math.max(bitmap.width,bitmap.height),
          width=Math.round(bitmap.width*scale),height=Math.round(bitmap.height*scale),
          sample=document.createElement('canvas');
        const sameAspect=Math.abs(bitmap.width/bitmap.height-video.videoWidth/video.videoHeight)<.025;
        sample.width=width;sample.height=height;
        const context=sample.getContext('2d',{willReadFrequently:true});
        context.drawImage(bitmap,0,0,width,height);bitmap.close?.();
        capturedCorners=await visionTask('scanner-live-quad',{pixels:context.getImageData(0,0,width,height).data,
          width,height,transferInput:true});
        if(!capturedCorners&&sameAspect)capturedCorners=cornersRef.current;
      }catch{}
      if(!capturedCorners&&fromVideoFrame)capturedCorners=cornersRef.current;
      const index=photosRef.current.length+1,format=blob.type==='image/png'?'png':'jpg',
        file=new File([blob],`拾页拍摄-${Date.now()}-${index}.${format}`,{type:blob.type||'image/jpeg'}),
        url=URL.createObjectURL(blob);
      setPhotoQueue([...photosRef.current,{file,url,corners:capturedCorners}]);
      setStatus(`已拍摄 ${index} 张，可继续拍摄`);
    }catch(error){setStatus(cameraMessage(error));}
    finally{busyRef.current=false;setBusy(false);}
  };
  shootRef.current=shoot;
  const remove=index=>{const next=photosRef.current.slice(),[item]=next.splice(index,1);
    URL.revokeObjectURL(item.url);setPhotoQueue(next);};
  const undoLast=()=>{if(photosRef.current.length)remove(photosRef.current.length-1);};
  const move=(index,delta)=>{const next=photosRef.current.slice(),other=index+delta;
    if(other<0||other>=next.length)return;
    [next[index],next[other]]=[next[other],next[index]];setPhotoQueue(next);};
  const finish=async()=>{
    if(busyRef.current||!photosRef.current.length)return;
    busyRef.current=true;setBusy(true);
    try{await onFinish(photosRef.current.map(item=>item.file),photosRef.current.map(item=>item.corners));}
    catch(error){setStatus(cameraMessage(error));busyRef.current=false;setBusy(false);}
  };
  return createPortal(<dialog ref={dialogRef} className="browser-scanner" aria-label="浏览器拍摄" tabIndex={-1}>
    <div className="browser-scanner-shell">
      <header><button type="button" className="browser-scanner-close" onClick={onClose} aria-label="关闭相机">×</button>
        <strong>扫描</strong><div className="browser-scanner-header-actions">
          <button type="button" className={automatic?'active':''} aria-pressed={automatic} onClick={()=>{
            autoRef.current=!automatic;setAutomatic(!automatic);
          }}>自动抓拍</button>
          <button type="button" onClick={onGallery}>相册</button></div></header>
      <div className="browser-scanner-stage" ref={stageRef}>
        <video ref={videoRef} autoPlay playsInline muted aria-label="实时相机画面"/>
        {corners&&!review?<svg className="browser-scanner-outline" viewBox={`0 0 ${stageSize.width} ${stageSize.height}`}
          preserveAspectRatio="none" aria-hidden="true"><polygon points={outline(corners,videoSize,stageSize)}/></svg>:null}
        {!review?<><p className="browser-scanner-status" role="status">{status}</p>
          {photos.length?<button type="button" className="browser-scanner-queue-peek" onClick={()=>{
            reviewRef.current=true;setReview(true);
          }} aria-label={`查看已拍的 ${photos.length} 张照片`}><img src={photos.at(-1).url} alt=""/>
            <span>{photos.length}</span><small>查看已拍</small></button>:null}</>:null}
        {review?<div className="browser-scanner-review" aria-label="已拍照片">
          <header><strong>已拍 {photos.length} 张</strong><button type="button" onClick={()=>{
            reviewRef.current=false;setReview(false);
          }}>继续拍摄</button></header>
          {photos.map((item,index)=><div key={item.url}><img src={item.url} alt={`照片 ${index+1}`}/>
            <div><span>照片 {index+1}</span><button type="button" onClick={()=>move(index,-1)} disabled={index===0}>前移</button>
              <button type="button" onClick={()=>move(index,1)} disabled={index===photos.length-1}>后移</button>
              <button type="button" onClick={()=>remove(index)}>删除</button></div></div>)}</div>:null}
      </div>
      <footer><div className="browser-scanner-mode"><i/>扫描</div><div className="browser-scanner-controls">
        <button type="button" className="browser-scanner-undo" onClick={undoLast} disabled={!photos.length}
          aria-label="撤销上一张拍摄">↶</button>
        <button type="button" className="browser-scanner-shutter" onClick={shoot}
          disabled={busy||review||photos.length>=maxPhotos||!runningRef.current} aria-label="拍摄照片"/>
        <button type="button" className="browser-scanner-finish" onClick={finish}
          disabled={busy||!photos.length}>完成{photos.length?` ${photos.length}`:''}</button></div></footer>
    </div>
  </dialog>,document.body);
}
