import pickle
from collections import Counter
D='/tmp/claude-0/s/393699670935/scratchpad/map/'
H=pickle.load(open(D+'final.pkl','rb'))
NAME={0:'東123',1:'東7',2:'西12',3:'南12'}
def nb(u,v,dx,dy):
    w=u.get((v['x']+dx,v['y']+dy)); 
    return w if w and w['blk']==v['blk'] else None
for h,u in H.items():
    bad=[v for v in u.values() if v['inv'] or v['err']>0.6]
    for it in range(5):
        for v in bad:
            cands=[]
            for dx,dy in ((0,20),(0,-20),(20,0),(-20,0)):
                a=nb(u,v,dx,dy); b=a and nb(u,a,dx,dy)
                if a and b and not a.get('suspect') and not b.get('suspect') and abs(a['num']-b['num'])==1:
                    cands.append(a['num']+(a['num']-b['num']))
            if cands:
                c=Counter(cands).most_common(1)[0][0]
                if c!=v['num']: print(NAME[h],v['blk'],'fix',v['num'],'->',c,'err',round(v['err'],2),v['inv'])
                v['num']=c
    # anomalies: vertical/horizontal neighbors same block whose diff !=1
    an=0
    for v in u.values():
        for dx,dy in ((0,20),(20,0)):
            w=nb(u,v,dx,dy)
            if w and abs(w['num']-v['num'])!=1:
                # horizontal island pair neighbors are not consecutive; skip those
                if dy==0 and v['isl']: continue
                an+=1; print('  anomaly',NAME[h],v['blk'],v['num'],w['num'],(v['x'],v['y']),(w['x'],w['y']))
    c=Counter((v['blk'],v['num']) for v in u.values())
    print(NAME[h],'dups',[k for k,n in c.items() if n>1],'anomalies',an)
pickle.dump(H,open(D+'final.pkl','wb'))
