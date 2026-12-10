import pickle, sys
from collections import defaultdict
D='/tmp/claude-0/s/393699670935/scratchpad/map/'
H=pickle.load(open(D+'halls.pkl','rb'))
def classify(u):
    S=set(u)
    for (x,y),v in u.items():
        hn=((x+20,y) in S) or ((x-20,y) in S)
        vn=((x,y+20) in S) or ((x,y-20) in S)
        v['isl']=hn and vn
    # propagate: horizontal neighbor of island cell that has vertical neighbor
    return u
if __name__=='__main__':
    for h,u in H.items():
        classify(u)
        # columns of island cells -> x list with y ranges
        cols=defaultdict(list)
        for (x,y),v in u.items():
            if v['isl']: cols[x].append(y)
        xs=sorted(cols)
        print('hall',h)
        # pair columns: x and x+20 both present
        pairs=[]
        used=set()
        for x in xs:
            if x in used: continue
            if x+20 in cols: pairs.append(x+10); used|={x,x+20}
            else: print('  single col',x,min(cols[x]),max(cols[x]))
        for p in pairs:
            ys=sorted(cols[p-10]+cols[p+10])
            # split into zones by gaps > 100
            segs=[];s=ys[0];prev=ys[0]
            for y in ys[1:]:
                if y-prev>100: segs.append((s,prev)); s=y
                prev=y
            segs.append((s,prev))
            print('  pair',p,segs)
    pickle.dump(H,open(D+'halls.pkl','wb'))
