import numpy as np
def comparable(ps):
 if len(ps)<3:return False
 b=np.array([p['bbox_xyxy'] for p in ps])
 dims=b[:,2:]-b[:,:2]
 # A common pose requires comparable parent sizes on both axes.
 if np.any(dims<=0) or np.std(np.log(dims),axis=0).max()>np.log(1.5):return False
 ratios=np.array([p['area']for p in ps])/dims.prod(1)
 return np.median(ratios)>=.8

def apply(im,ps,det,device,fn,mode=3):
 if not comparable(ps):return fn(im,det,device)
 b=np.array([p['bbox_xyxy'] for p in ps])
 dims=b[:,2:]-b[:,:2]
 s=dims.mean(0)
 k=int(s[0]>s[1])
 thumb=np.rot90(im,k)
 if thumb[:len(thumb)//2].mean()<thumb[-(len(thumb)//2):].mean():k+=2
 if not k:return fn(im,det,device)
 a=np.rot90(im,k).copy()
 result=[]
 for box,c,m in fn(a,det,device):
  h,w=a.shape[:2];x,y,r,t=box
  for _ in range(k):
   x,y,r,t=h-t,x,h-y,r
   h,w=w,h
  result.append(([x,y,r,t],c,np.rot90(m,-k).copy()))
 return result
