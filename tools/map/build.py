import numpy as np, pickle, sys, json
from PIL import Image
from scipy import ndimage as ndi
sys.path.insert(0,'/tmp/claude-0/s/393699670935/scratchpad/tools')
from glyph import load, D
Dg,a,M=pickle.load(open(D+'dig.pkl','rb'))
lab={6:4,10:1,8:2,29:0,7:3,1:6,89:1,88:2,87:3,93:5,92:7,91:8,90:9,4:5,163:0,107:0}
ids=list(lab); T=M[ids]; TL=np.array([lab[i] for i in ids])
def readnum(dk):
    out=[];err=0
    for c0 in (3,10):
        f=dk[4:12,c0:c0+5].ravel()
        d=np.sqrt(((T-f)**2).sum(1)); j=d.argmin(); out.append(TL[j]); err=max(err,d[j])
    return out[0]*10+out[1], err
def cells_of(i):
    im=load(i)
    navy=im.max(axis=2)<75
    labm,n=ndi.label(~navy)
    res={}
    for k,sl in enumerate(ndi.find_objects(labm)):
        if sl is None: continue
        h=sl[0].stop-sl[0].start; w=sl[1].stop-sl[1].start
        if not(17<=h<=21 and 17<=w<=21): continue
        x,y=sl[1].start,sl[0].start
        sub=im[y:y+19,x:x+19]
        mx=sub.max(axis=2).astype(float)
        bright=np.median(mx)
        if bright<170: # dark (favorite) cell: digits light
            dk=np.clip((mx-bright-20)/(255-bright-20),0,1); inv=True
        else:
            dk=np.clip((140-mx)/140,0,1); inv=False
        f=np.zeros((21,21)); f[:19,:19]=dk[:19,:19]
        num,err=readnum(f)
        res[(x,y)]=dict(x=x,y=y,num=int(num),err=float(err),inv=inv)
    return res
if __name__=='__main__':
    halls={}
    for h in range(4):
        u={}
        for d in (0,1,2):
            for k,v in cells_of(h+4*d).items():
                if k not in u or (u[k]['err']>v['err']): u[k]=v
        halls[h]=u
        errs=np.array([v['err'] for v in u.values()])
        print(h,len(u),'inv',sum(v['inv'] for v in u.values()),'err>0.8',(errs>0.8).sum())
    pickle.dump(halls,open(D+'halls.pkl','wb'))
