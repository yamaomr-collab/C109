import pickle, json, numpy as np
from PIL import Image
from scipy import ndimage as ndi
D='/tmp/claude-0/s/393699670935/scratchpad/map/'
H=pickle.load(open(D+'final.pkl','rb'))
NAME={0:'東123',1:'東7',2:'西12',3:'南12'}
out={}
for h,u in H.items():
    im=np.asarray(Image.open(D+f'img-{h:03d}.png').convert('RGB')).astype(int)
    Hh,Ww=im.shape[:2]; gw,gh=(Ww+9)//10,(Hh+9)//10
    mx=im.max(axis=2); mn=im.min(axis=2)
    white=(mn>245)
    gray=(mx<150)&(mx-mn<40)  # dark/neutral (structures, text, lines)
    navyish=mx<75
    struct=ndi.binary_opening(gray|navyish, structure=np.ones((9,9)))
    # grid: 0 walk, 1 white(walk costly), 2 blocked
    G=np.zeros((gh,gw),np.uint8)
    for gy in range(gh):
        for gx in range(gw):
            blk=struct[gy*10:gy*10+10, gx*10:gx*10+10]
            wh=white[gy*10:gy*10+10, gx*10:gx*10+10]
            if blk.mean()>0.4: G[gy,gx]=2
            elif wh.mean()>0.6: G[gy,gx]=1
    for v in u.values():
        gx,gy=v['x']//10,v['y']//10
        G[gy:gy+2,gx:gx+2]=2
    def same(v,dx,dy):
        w=u.get((v['x']+dx,v['y']+dy)); return w if w and w['blk']==v['blk'] else None
    cells=[]
    for v in u.values():
        up,dn,lf,rt=same(v,0,-20),same(v,0,20),same(v,-20,0),same(v,20,0)
        n=v['num']; sp='h'; acc=None
        def vdir(a,b):  # returns 'v' if increasing downward
            if b and b['num']==n+1: return 'v'
            if b and b['num']==n-1: return 'V'
            if a and a['num']==n-1: return 'v'
            if a and a['num']==n+1: return 'V'
            return None
        if v['isl']:
            o=1 if v['partner']>0 else -1
            vd=vdir(up,dn)
            if up and dn:
                sp=vd or 'v'; acc='L' if o>0 else 'R'
            else:
                # birthday seat: end of column
                top = dn is not None and up is None
                # numbers increase toward this end?
                toward = (vd=='V') if top else (vd=='v')
                motion = o if toward else -o
                sp = 'h' if motion>0 else 'H'
                acc = 'U' if top else 'D'
        else:
            if (up or dn) and not (lf or rt):
                sp=vdir(up,dn) or 'v'
            elif lf or rt:
                if rt and rt['num']==n+1 or lf and lf['num']==n-1: sp='h'
                else: sp='H'
            else:
                # isolated: find nearest num+1 / num-1 of same block
                best=None
                for w in u.values():
                    if w['blk']==v['blk'] and abs(w['num']-n)==1:
                        d=abs(w['x']-v['x'])+abs(w['y']-v['y'])
                        if best is None or d<best[0]: best=(d,w)
                if best:
                    w=best[1]; dx=(w['x']-v['x'])*(1 if w['num']>n else -1); dy=(w['y']-v['y'])*(1 if w['num']>n else -1)
                    if abs(dx)>=abs(dy): sp='h' if dx>0 else 'H'
                    else: sp='v' if dy>0 else 'V'
        # access direction: pick walkable side
        gx,gy=v['x']//10,v['y']//10
        def ok(d):
            pts={'L':[(gx-1,gy),(gx-1,gy+1)],'R':[(gx+2,gy),(gx+2,gy+1)],'U':[(gx,gy-1),(gx+1,gy-1)],'D':[(gx,gy+2),(gx+1,gy+2)]}[d]
            return any(0<=x<gw and 0<=y<gh and G[y,x]<2 for x,y in pts)
        order=([acc] if acc else [])+['L','R','U','D']
        if not v['isl']:
            # wall: prefer non-white side
            order=sorted('LRUD',key=lambda d:(not ok(d),))
        acc2=next((d for d in order if ok(d)),'L')
        cells.append([v['blk'],n,gx,gy,sp,acc2])
    cells.sort(key=lambda c:(c[0],c[1]))
    # RLE grid
    flat=G.ravel(); rle=[]; cur=flat[0]; cnt=0
    for t in flat:
        if t==cur: cnt+=1
        else: rle.append(f'{cur}{cnt}'); cur=t; cnt=1
    rle.append(f'{cur}{cnt}')
    by={}
    for b,n,x,y,sp,a in cells: by.setdefault(b,[]).append(f'{n},{x},{y},{sp}{a}')
    out[NAME[h]]=dict(w=gw,h=gh,grid=''.join(f'{r[0]}{r[1:]}.' for r in rle) ,blocks={b:' '.join(v) for b,v in by.items()})
    print(NAME[h],gw,gh,len(cells),'walk',(G==0).sum(),'white',(G==1).sum(),'blk',(G==2).sum())
js=json.dumps(out,ensure_ascii=False,separators=(',',':'))
open(D+'mapdata.json','w').write(js); print(len(js.encode()))
pickle.dump({k:None for k in out},open(D+'x.pkl','wb'))
np.save(D+'g0.npy',G)
