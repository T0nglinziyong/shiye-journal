import cv2,numpy as np
def adjust(im,mode):
 if not mode:return im
 # estimate only from a subsampled luminance field; LUT applied to RGB
 sample=cv2.cvtColor(im[::7,::7],cv2.COLOR_RGB2GRAY)
 mu,sd=cv2.meanStdDev(sample)
 v=np.arange(256)
 if mode==1:
  gain=np.clip(47/max(1,sd.item()),.72,1.8)
  lut=157+gain*(v-mu.item())
 elif mode==2:
  lo,hi=np.percentile(sample,[1,99])
  lut=(v-lo)*213/max(70,hi-lo)+19
 elif mode==3:
  return cv2.addWeighted(im,1.65,cv2.GaussianBlur(im,(0,0),3),-.65,0)
 return cv2.LUT(im,np.clip(lut,0,255).astype(np.uint8))
def exposure(crops,mode=1):
 # One common gain; never stretch noise in one dim sheet independently
 if not mode:return crops
 levels=np.array([np.mean(c[::5,::5]) for c in crops])
 a=170/max(1,np.mean(levels))
 if mode==1:a=min(1,a)
 elif mode==3:a=1 if .86<a<1.14 else a
 return [cv2.convertScaleAbs(c,alpha=np.clip(a,.58,1.55))for c in crops] if a!=1 else crops
