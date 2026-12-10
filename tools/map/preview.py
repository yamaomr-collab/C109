import json,sys
from PIL import Image, ImageDraw
D='/tmp/claude-0/s/393699670935/scratchpad/map/'
data=json.load(open(D+'mapdata.json'))
hall=sys.argv[1]; S=int(sys.argv[2]) if len(sys.argv)>2 else 4
d=data[hall]; w,h=d['w'],d['h']
vals=[]
for tok in d['grid'].split('.')[:-1]:
    vals+= [int(tok[0])]*int(tok[1:])
im=Image.new('RGB',(w*S,h*S),'white'); dr=ImageDraw.Draw(im)
col={0:(220,235,250),1:(255,255,255),2:(150,150,150)}
for i,v in enumerate(vals):
    x,y=i%w,i//w; dr.rectangle([x*S,y*S,x*S+S-1,y*S+S-1],fill=col[v])
for b,s in d['blocks'].items():
    for c in s.split():
        n,x,y,sa=c.split(','); x=int(x);y=int(y); sp,ac=sa[0],sa[1]
        X,Y=x*S,y*S
        dr.rectangle([X,Y,X+2*S-1,Y+2*S-1],fill='white',outline='black')
        # a half shading
        if sp=='v': dr.rectangle([X,Y,X+2*S-1,Y+S-1],fill=(255,200,200))
        if sp=='V': dr.rectangle([X,Y+S,X+2*S-1,Y+2*S-1],fill=(255,200,200))
        if sp=='h': dr.rectangle([X,Y,X+S-1,Y+2*S-1],fill=(255,200,200))
        if sp=='H': dr.rectangle([X+S,Y,X+2*S-1,Y+2*S-1],fill=(255,200,200))
        dr.text((X+1,Y+1),f'{b}{n}',fill='black')
        ax,ay={'L':(X-S//2,Y+S),'R':(X+2*S+S//2,Y+S),'U':(X+S,Y-S//2),'D':(X+S,Y+2*S+S//2)}[ac]
        dr.ellipse([ax-2,ay-2,ax+2,ay+2],fill='red')
im.save(D+f'pv_{hall}.png'); print(im.size)
