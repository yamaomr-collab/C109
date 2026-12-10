import numpy as np, pickle
from PIL import Image
from scipy import ndimage as ndi
import sys; sys.path.insert(0,'/tmp/claude-0/s/393699670935/scratchpad/tools')
from glyph import load, cells, D
from collections import Counter
recs=[]
for i in range(12):
    im=load(i); cs,navy=cells(im)
    for c in cs:
        x,y,w,h=c
        sub=navy[y:y+h,x:x+w]
        ys,xs=np.where(sub)
        if len(xs)==0: recs.append((i,c,None)); continue
        bb=sub[ys.min():ys.max()+1, xs.min():xs.max()+1]
        recs.append((i,c,bb))
print(Counter(r[2].shape if r[2] is not None else None for r in recs).most_common(15))
pickle.dump(recs,open(D+'recs.pkl','wb'))
