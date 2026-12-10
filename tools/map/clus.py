import numpy as np, pickle
from PIL import Image, ImageDraw
import sys; sys.path.insert(0,'/tmp/claude-0/s/393699670935/scratchpad/tools')
from glyph import load, cells, D
feats=[]; meta=[]
for i in range(12):
    im=load(i); cs,navy=cells(im)
    dk=np.clip((140-im.max(axis=2))/140,0,1)
    for c in cs:
        x,y,w,h=c
        f=np.zeros((21,21)); sub=dk[y:y+h,x:x+w]; f[:h,:w]=sub
        feats.append(f.ravel()); meta.append((i,)+c)
F=np.array(feats); print(F.shape)
centers=[]; assign=np.zeros(len(F),int); T=2.2
C=np.zeros((0,F.shape[1]))
for k,f in enumerate(F):
    if len(C):
        d=np.sqrt(((C-f)**2).sum(1)); j=d.argmin()
        if d[j]<T: assign[k]=j; continue
    C=np.vstack([C,f]); assign[k]=len(C)-1
print('clusters',len(C))
cnt=np.bincount(assign)
pickle.dump((F,meta,assign,C),open(D+'clus.pkl','wb'))
# contact sheet
n=len(C); cols=20; S=4
sheet=Image.new('RGB',(cols*(21*S+30), ((n+cols-1)//cols)*(21*S+18)),'white'); dr=ImageDraw.Draw(sheet)
for j in range(n):
    g=(255-C[j].reshape(21,21)*255).astype(np.uint8)
    t=Image.fromarray(g).resize((21*S,21*S),Image.NEAREST)
    X=(j%cols)*(21*S+30); Y=(j//cols)*(21*S+18)
    sheet.paste(t,(X,Y+14)); dr.text((X,Y),f'{j}:{cnt[j]}',fill='red')
sheet.save(D+'sheet.png'); print(sheet.size)
