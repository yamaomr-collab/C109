import numpy as np, json, sys, pickle
from PIL import Image
from scipy import ndimage as ndi
D='/tmp/claude-0/s/393699670935/scratchpad/map/'
def load(i):
    return np.asarray(Image.open(D+f'img-{i:03d}.png').convert('RGB')).astype(int)
def cells(im):
    navy = im.max(axis=2) < 75
    lab, n = ndi.label(~navy)
    out=[]
    for k, sl in enumerate(ndi.find_objects(lab)):
        if sl is None: continue
        h=sl[0].stop-sl[0].start; w=sl[1].stop-sl[1].start
        if 17<=h<=21 and 17<=w<=21:
            out.append((sl[1].start, sl[0].start, w, h))
    return out, navy
def glyphs(im, navy, c):
    x,y,w,h=c
    sub = navy[y:y+h, x:x+w].copy()
    # also include grayish digit pixels covered by overlay? keep navy only
    cols = np.where(sub.any(axis=0))[0]
    if len(cols)==0: return None
    # split into connected column runs
    runs=[]; start=cols[0]; prev=cols[0]
    for c2 in cols[1:]:
        if c2!=prev+1: runs.append((start,prev)); start=c2
        prev=c2
    runs.append((start,prev))
    gl=[]
    for a,b in runs:
        g=sub[:,a:b+1]; rows=np.where(g.any(axis=1))[0]
        g=g[rows[0]:rows[-1]+1]
        gl.append(g)
    return gl
def norm(g):
    im=Image.fromarray((g*255).astype(np.uint8)).resize((8,12), Image.BILINEAR)
    return np.asarray(im).astype(float)/255
if __name__=='__main__':
    allg=[]
    for i in range(12):
        im=load(i); cs,navy=cells(im)
        for c in cs:
            gl=glyphs(im,navy,c)
            if not gl: continue
            for j,g in enumerate(gl):
                allg.append((i,c,j,len(gl),g.shape,norm(g)))
    print(len(allg))
    from collections import Counter
    print(Counter(a[3] for a in allg)); print(Counter(a[4] for a in allg).most_common(20))
    pickle.dump(allg, open(D+'allg.pkl','wb'))
