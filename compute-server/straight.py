import numpy as np,cv2
def segments(m):
 y,x=np.where((m[:,:-1]!=m[:,1:])&(m[:,:-1]>0)&(m[:,1:]>0))
 x+=1
 key=m[y,x-1].astype(np.int64)*65536+m[y,x]
 o=np.lexsort((x,y,key))
 splits=np.where((np.diff(key[o])!=0)|(np.diff(y[o])!=1)|(np.abs(np.diff(x[o]))>2))[0]+1
 for ix in np.split(o,splits):
  if len(ix)>=32:yield y[ix],x[ix]
def rectify(lab,tolerance=1.5,mode=1):
 z=lab.copy()
 for m in (z,z.T):
  for y,x in segments(m):
   # Fit a common edge to both adjacent regions. Ignore end-point hooks.
   n=len(x);l=m[y[0],x[0]-1];r=m[y[0],x[0]]
   t=np.linspace(-.5,.5,n);f=x.astype(float);bias=np.median(f)
   slope=(t@f)/(t@t)
   for _ in range(2):
    w=1/np.maximum(1,abs(f-bias-slope*t))
    c=w@t/w.sum();u=t-c
    slope=((w*u)@f)/((w*u)@u);bias=w@f/w.sum()-slope*c
   diff=f-(bias+t*slope)
   if np.mean(abs(diff))>tolerance*.68 or np.mean(abs(diff)>2*tolerance)>.06 or abs(slope)>n*.28:continue
   if mode>1 and abs(slope)<1.55:slope=0;bias=np.median(f)
   fit=np.rint(bias+t*slope).astype(int)
   d=np.clip(fit-x,-2,2)
   for j in [0,1]:
    for sign in [-1,1]:
     sel=d*sign>j
     if not sel.any():continue
     a=y[sel];b=x[sel]+j*sign-(sign<0)
     ok=(b>0)&(b<m.shape[1]-1)
     a=a[ok];b=b[ok]
     good=(m[a,b-1]==l)&(m[a,b+1]==r)&(m[a,b]==(l if sign<0 else r))
     m[a[good],b[good]]=l if sign>0 else r
 return z
