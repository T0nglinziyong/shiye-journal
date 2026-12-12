// Crop coordinates are relative to the aligned canvas, as in tapeFlatCanvas.
export const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export const round=x=>Math.round(x*100)/100;
export const full={left:0,top:0,right:1,bottom:1};
export function plane(image,rad){
  const w=image.width,h=image.height,c=Math.abs(Math.cos(rad)),s=Math.abs(Math.sin(rad));
  return Math.abs(rad)<=1e-6?[w,h]:[Math.ceil(w*c+h*s-1e-7)+4,Math.ceil(w*s+h*c-1e-7)+4];
}
export function rotate(x,y,a){
  return [x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)];
}
export function frame(image,{crop,rad}){
  const [w,h]=plane(image,rad);
  const [x,y]=rotate((crop.left+crop.right-1)*w/2,(crop.top+crop.bottom-1)*h/2,-rad);
  return {x,y,width:(crop.right-crop.left)*w,height:(crop.bottom-crop.top)*h};
}
export function turn(image,value,rad){
  const f=frame(image,value),[w,h]=plane(image,rad);
  const [x,y]=rotate(f.x,f.y,rad);
  const u=clamp(f.width/w,.021,1),v=clamp(f.height/h,.021,1);
  const left=clamp(.5+x/w-u/2,0,1-u),top=clamp(.5+y/h-v/2,0,1-v);
  return {rad,crop:{left,top,right:Math.min(1,left+u),bottom:Math.min(1,top+v)}};
}
export function dragBox(image,value,key,dx,dy){
  const {rad,crop}=value,[w,h]=plane(image,rad);
  let [a,b]=rotate(dx,dy,rad);
  let {left,top,right,bottom}=crop;
  a/=w;b/=h;
  if(key==='move'){
    a=clamp(a,-left,1-right);b=clamp(b,-top,1-bottom);
    left+=a;right+=a;top+=b;bottom+=b;
  }else{
    if(key.includes('l'))left=clamp(left+a,0,right-.021);
    if(key.includes('r'))right=clamp(right+a,left+.021,1);
    if(key.includes('t'))top=clamp(top+b,0,bottom-.021);
    if(key.includes('b'))bottom=clamp(bottom+b,top+.021,1);
  }
  return {rad,crop:{left,top,right,bottom}};
}
