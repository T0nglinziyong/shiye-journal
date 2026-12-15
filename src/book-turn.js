// The binding travels slightly as paper transfers to the other side.
// Leaf i connects spread i's right page to spread i+1's left page.
const unit=x=>Math.max(0,Math.min(1,x));
export function turnGeometry(position,count){
  const from=Math.max(0,Math.min(count-1,Math.floor(position))),to=Math.min(count-1,from+1);
  const t=to===from?0:unit(position-from);
  const angle=t*Math.PI;
  return {from,to,t,face:t<.5?from:to,side:t<.5?1:-1,reach:Math.abs(Math.cos(angle)),
    lift:Math.sin(angle),balance:count>1?unit(position/(count-1)):.5};
}

// Broaden the band of leaves in flight at speed. Clamp at the covers so
// a gesture ending at the boundary always lands on a complete spread.
export function turningLeaves(position,count,fan=0){
  const overlap=Math.min(unit(fan)*1.12,position,count-1-position);
  const left=Math.max(0,Math.floor(position-overlap));
  const right=Math.min(count-1,Math.ceil(position+overlap));
  const leaves=[];
  for(let i=left;i<right;i++){
    const fraction=unit((position-i+overlap)/(1+2*overlap));
    const {face,side,reach,lift}=turnGeometry(i+fraction,count);
    leaves.push({face,side,reach,lift});
  }
  return {left,right,leaves:leaves.sort((a,b)=>b.reach-a.reach)};
}

export function drawBook(canvas,position,pages,images,fan=0){
  const width=canvas.width,height=canvas.height,c=canvas.getContext('2d');
  const {from,to,t,balance}=turnGeometry(position,pages.length);
  const spread=pages[from].pageMode==='spread',aspect=pages[from].canvas.width/pages[from].canvas.height;
  const w=Math.min(width*(width<height?(spread?.725:.82):.72),height*.81*aspect),h=w/aspect;
  const half=spread?w/2:w,cy=height/2+Math.min(height*.076,(height-h)*.11);
  const stack=spread?Math.min(1,(pages.length-1)/4):0;
  const seam=spread?width/2+w*.115*(balance-.5)*stack:(width-w)/2;
  const r=Math.min(half*.054,h*.038),arch=h*(spread?.017:0);
  const depth=s=>spread?w*.213*stack*(s===1?1-balance:balance):w*.019*(s===1?1-balance:balance);
  const base=s=>s>0?half:spread?half:0;
  const L=-base(-1)-depth(-1),R=half+depth(1);
  c.clearRect(0,0,width,height);
  c.save();c.translate(seam,cy);
  function round(x,y,W,H,R){
    c.beginPath();
    if(c.roundRect)c.roundRect(x,y,W,H,R);
    else c.rect(x,y,W,H);
    c.closePath();
  }
  // Stagger the exposed fore-edges. Keep the binding stationary within
  // each spread instead of compressing the artwork to make room.
  c.shadowColor='rgba(9,13,31,.36)';c.shadowBlur=h*.059;c.shadowOffsetY=h*.070;
  const trim=Math.max(1,h*.006);
  round(L-trim,-h*.494,R-L+2*trim,h*.991,r);
  c.fillStyle='#c99a63';c.fill();c.shadowColor='transparent';
  for(const s of [-1,1]){
    c.save();if(s<0)c.scale(-1,1);
    const d=depth(s);
    for(let k=4;k>0;k--){
      const u=k/4,extent=base(s)+d*Math.pow(u,.77),dh=h*(.5-.009*u);
      round(-r,-dh,extent+r,dh*2,r);
      c.fillStyle=k%2?'#eeeae1':'#f7f4ec';c.fill();
      c.strokeStyle='#58483620';c.lineWidth=.8;c.stroke();
      const shade=c.createLinearGradient(extent-d*.39,0,extent,0);
      shade.addColorStop(0,'#68544130');shade.addColorStop(1,'#68544100');
      c.save();c.clip();c.fillStyle=shade;c.fillRect(extent-d*.39,-dh,d*.39,2*dh);c.restore();
    }
    c.restore();
  }
  function paint(i,s,length,flex=0){
    if(length<.55)return;
    const image=images.get(i);
    const edge=u=>h/2-arch*(1-u)+flex*h*(.039*u+.006*Math.sin(Math.PI*u));
    const radius=Math.min(length*.16,r*(1-.72*flex));
    c.save();if(s<0)c.scale(-1,1);
    if(flex>.01){
      // The shadow lands on the stationary page, not on the desk.
      const end=Math.min(half,length+flex*h*.126);
      const shadow=c.createLinearGradient(length,0,end,0);
      shadow.addColorStop(0,'rgba(27,22,44,'+(.19*flex)+')');
      shadow.addColorStop(1,'rgba(27,22,44,0)');
      c.fillStyle=shadow;c.fillRect(length,-h*.478,end-length,h*.956);
    }
    const up=edge(1),mid=edge(.5)*2-(up+edge(0))/2;
    c.beginPath();c.moveTo(-.3,-edge(0));
    c.quadraticCurveTo(length*.5,-mid,length-radius,-up);
    c.quadraticCurveTo(length,-up,length,-up+radius);
    c.lineTo(length,up-radius);c.quadraticCurveTo(length,up,length-radius,up);
    c.quadraticCurveTo(length*.5,mid,-.3,edge(0));c.closePath();
    c.shadowColor='rgba(28,19,15,.16)';c.shadowBlur=h*.016;
    c.shadowOffsetX=s*h*.008;c.shadowOffsetY=h*.005;
    c.fillStyle=pages[i].paperColor||'#fffaf1';c.fill();c.shadowColor='transparent';
    c.clip();
    if(image?.width){
      const steps=spread||flex?Math.min(100,Math.max(1,Math.ceil(length/6))):1;
      const sw=image.width/(spread?2:1);
      const project=u=>length*u*(1+flex*.048*(1-u));
      if(s<0)c.scale(-1,1);
      for(let k=0;k<steps;k++){
        const a=project(k/steps),b=project((k+1)/steps),hh=edge((k+.5)/steps);
        const sx=s===-1?sw*(1-(k+1)/steps):image.width-sw+sw*k/steps;
        c.drawImage(image,Math.max(0,sx),0,sw/steps,image.height,s===1?a:-b,-hh,b-a+.5,hh*2);
      }
      if(s<0)c.scale(-1,1);
    }else if(s>0&&!flex){
      c.font=Math.max(14,w*.021)+'px sans-serif';c.textAlign='center';c.fillStyle='#7c7565';
      c.fillText(image===false?'预览未载入':'载入中…',length*.5,0);
    }
    const wash=c.createLinearGradient(0,0,length,0);
    wash.addColorStop(0,'rgba(51,40,32,'+((spread?.078:.018)+.28*flex)+')');
    wash.addColorStop(.19,'rgba(51,40,32,'+(.036+.27*flex)+')');
    wash.addColorStop(.78,'rgba(51,40,32,'+(.002+.25*flex)+')');
    wash.addColorStop(1,'rgba(51,40,32,'+(.021+.23*flex)+')');
    c.fillStyle=wash;c.fillRect(0,-h,length,h*2);
    c.strokeStyle='#fff9';c.lineWidth=1;c.stroke();c.restore();
  }
  if(spread){
    const {left,right,leaves}=turningLeaves(position,pages.length,fan);
    paint(left,-1,half);paint(right,1,half);
    for(const leaf of leaves)paint(leaf.face,leaf.side,half*leaf.reach,leaf.lift);
  }else if(t){
    paint(to,1,half);paint(from,1,half*(.5+.5*Math.cos(Math.PI*t)),Math.sin(Math.PI*t));
  }else paint(from,1,half);
  c.restore();
  return [{i:Math.round(position),left:seam-base(-1),right:seam+half,top:cy-h/2,bottom:cy+h/2}];
}
