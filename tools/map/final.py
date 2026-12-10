import pickle, json, sys
from collections import defaultdict, Counter
D='/tmp/claude-0/s/393699670935/scratchpad/map/'
H=pickle.load(open(D+'halls.pkl','rb'))
LAB={
 0:[(0,9999,'ユヤモメムミマホヘフヒハノネヌニナトテツチタソセスシサコケクキカオエウイ')],
 1:[(0,640,'MLKJIHGFEDCB'),(640,9999,'WVUTSRQPON')],
 2:[(0,640,'ふひはのねぬになとてつちたそせすしさこけくき'),(640,9999,'むみまほへかおえうい')],
 3:[(0,9999,'tsrqponmlkjihgfedcb')],
}
NAME={0:'東123',1:'東7',2:'西12',3:'南12'}
def wall(h,x):
    return {0:'ア',1:'A',3:'a'}.get(h) or ('め' if x<900 else 'あ')
out={}
for h,u in H.items():
    S=set(u)
    # island pairs
    cols=sorted({x for (x,y),v in u.items() if v['isl']})
    pairs=[]
    used=set()
    for x in cols:
        if x in used: continue
        if x+20 in cols: pairs.append(x); used|={x,x+20}
    for (y0,y1,names) in LAB[h]:
        ps=[p for p in pairs if any(v['isl'] and v['x'] in (p,p+20) and y0<=v['y']<y1 for v in u.values())]
        assert len(ps)==len(names),(h,len(ps),len(names))
        for p,nm in zip(ps,names):
            for v in u.values():
                if v['isl'] and v['x'] in (p,p+20) and y0<=v['y']<y1:
                    v['blk']=nm; v['partner']=(+20 if v['x']==p else -20)
    for v in u.values():
        if not v.get('blk'): v['blk']=wall(h,v['x']); v['isl']=False
    # duplicates check
    c=Counter((v['blk'],v['num']) for v in u.values())
    d=[k for k,n in c.items() if n>1]
    print(NAME[h],'cells',len(u),'dups',len(d),d[:20])
    out[h]=u
pickle.dump(out,open(D+'final.pkl','wb'))
