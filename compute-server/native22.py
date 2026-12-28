from pathlib import Path
import ctypes as ct,numpy as np
try:
 fn=ct.CDLL(str(Path(__file__).with_name('solve22.so'))).solve22
 fn.argtypes=[ct.c_void_p]*2+[ct.c_int]*2+[ct.c_double]*5+[ct.c_int]*3+[ct.c_void_p,ct.c_int]
 fn.restype=ct.c_int
except OSError:fn=None
def partition(maps,scale,th=.20,penalty=.10,prior=.1,aspect=.3,beam=4,power=1.):
 a,b=[np.ascontiguousarray(x,np.float32)for x in maps]
 h,w=a.shape;h-=1
 if fn is not None and power==1 and b.shape==(w+1,h):
  out=np.empty((256,4),np.int32)
  n=fn(a.ctypes.data,b.ctypes.data,w,h,scale,th,penalty,prior,aspect,round(.175*scale),max(16,round(.42*scale)),beam,out.ctypes.data,len(out))
  if n>0:return [tuple(c) for c in out[:n].tolist()]
 from fine_peers import partition as fallback
 return fallback(maps,scale,th,penalty,prior,aspect,min(2,beam),power)
