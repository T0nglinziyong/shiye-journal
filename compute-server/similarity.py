"""Per-sheet size distributions, alignment evidence, continuous peer weights."""
import numpy as np
from spatial import stats
def describe(ps,old):
    B,sz,area=stats(ps)
    n=len(ps)
    hist=np.zeros((n,64))
    mass=np.zeros(n)
    scale=np.zeros(n)
    cover=np.zeros(n)
    quality=np.zeros(n)
    grid=np.linspace(-3.6,0,8)
    votes=[np.array([c['area']/p['area'] for c in g])**2 for p,g in zip(ps,old)]
    flat=np.concatenate(votes)
    cap=np.partition(flat,-2)[-2] if len(flat)>1 else 1
    for i,g in enumerate(old):
        if not g:continue
        b,s,a=stats(g)
        prob=a/a.sum()
        rect=a/s.prod(1)
        u=np.log(s/sz[i])
        basis=np.exp(-.5*((u[:,:,None]-grid)/.40)**2)
        h=(basis[:,0].T*prob)@basis[:,1]
        hist[i]=h.ravel()/max(1e-9,np.linalg.norm(h))
        vote=np.minimum(votes[i],cap)
        mass[i]=vote.sum()
        scale[i]=vote @ np.sqrt(s.prod(1))/max(sz[i])/max(1e-9,mass[i])
        cover[i]=min(1.,a.sum()/area[i])
        if len(g)<2:continue
        # Pairwise alignment in either direction, with matching extents.
        c=(b[:,:2]+b[:,2:])*.5
        sim=np.exp(-np.abs(u[:,None]-u).sum(2))
        delta=np.abs(c[:,None]-c)/np.minimum(s[:,None],s)
        align=np.exp(-4*delta.min(2))
        support=(sim*align)*(1-np.eye(len(g)))
        quality[i]=(prob*rect)@support.max(1)*np.log(1+len(g))
    dist=np.abs(np.log(sz[:,None]/sz)).sum(2)
    sim=hist@hist.T*np.exp(-2*dist)
    np.fill_diagonal(sim,1.)
    return sim,quality,cover,mass,scale
def local(desc,power=1):
    sim,quality,cover,mass,scale=desc
    w=sim**power
    trust=(w@quality)/w.sum(1)
    a=w*mass
    return (a@scale)/np.maximum(a.sum(1),1e-9), np.sqrt(quality*trust),cover
