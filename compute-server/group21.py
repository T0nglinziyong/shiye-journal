import numpy as np
from pathlib import Path
from functools import lru_cache
def spatial(p,g):
 b=np.asarray([x['bbox_xyxy']for x in g],float)
 a=np.asarray([x['area']for x in g],float)
 size=b[:,2:]-b[:,:2];l,t,r,d=p['bbox_xyxy'];wh=np.array([r-l,d-t],float)
 bounds=b[:,2:].max(0)-b[:,:2].min(0)
 q=a/size.prod(1);s=a.sum();weight=a/s
 features=[np.log1p(len(g)),s/p['area'],q.mean(),q.std(),weight.max(),1-weight@weight,np.log(a).std(),s/bounds.prod(),*np.sort(bounds/wh)]
 for sign in (1,-1):
  z=np.log(size[:,0])+sign*np.log(size[:,1])
  features.extend([np.std(z),np.median(abs(z-np.median(z)))])
 # Symmetric statistics of repeats, alignment and nearest-neighbour spacing
 if len(g)>1:
  sz=np.log(size);c=(b[:,2:]+b[:,:2])*.5
  scales=abs(sz[:,None]-sz[None,:]).sum(2)
  near=abs(c[:,None]-c[None,:])/((size[:,None]+size[None,:])*.5)
  diag=np.eye(len(g))*100
  d=(np.linalg.norm(near,axis=2)+diag).min(1)
  align=(near.min(2)+diag).min(1)
  sim=np.exp(-(scales+diag).min(1))
  features+= [d.mean(),d.std(),np.exp(-4*align).mean(),sim.mean(),sim.std()]
 else:features.extend([0.]*5)
 return np.array(features)
@lru_cache
def load():
 return dict(np.load(Path(__file__).with_name('weights.npz')))
def infer(v):
 m=load()
 t=np.clip((v[:len(m['mean'])]-m['mean'])/m['std'],-3,3)
 return np.tanh((t@m['w']+m['b'])*1.25)
def rerank(ps,choices,gain):
 from orient import comparable
 supports=comparable(ps)
 groups,page,mesh=choices
 for p,ms in zip(ps,groups):
  for m in ms:
   if m.kind not in ('keep','margin') and len(m.parts)>=2:
    score=infer(spatial(p,m.parts))
    # Independent child support: low for a pair dominated by one large piece.
    areas=np.array([c['area'] for c in m.parts],float)
    effective=areas.sum()**2/(areas@areas)
    bonus=0.25*np.log(effective)*max(score,0) if supports else 0.
    m.vector[0]-=(gain*score+bonus)/.17
 return choices
