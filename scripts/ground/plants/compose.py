"""Lays the pieces of bake.cjs into the plant atlases. python compose.py <folder> <old leaves.webp> <old cover.webp> <www/assets/tex/>
leaves.webp, 2048 x 1536: 3 x 3 sprays of 512, then a column of bark (rough, pale and mossy, ringed palm; 512 x 384 each) and the fan leaf.
cover.webp, 2048 x 2048: 4 x 4 plants of 512 that stand on the lower edge of their tile."""
import sys,math,numpy as np
from PIL import Image,ImageDraw,ImageFilter
F,OL,OC,OUT=sys.argv[1:5];im=lambda n:Image.open(f'{F}/out/{n}.png').convert('RGBA');rs=np.random.RandomState(4)
def shade(i,k):a=np.asarray(i).astype(np.float32);a[...,:3]*=k;return Image.fromarray(np.clip(a,0,255).astype(np.uint8))
def tone(i,mean,sat=1.,con=1.):  # bring a picture to the average colour the tints of the game were chosen for
    a=np.asarray(i).astype(np.float32);m=a[...,3]>102;c=a[...,:3];l=c.mean(2,keepdims=True);c=l+(c-l)*sat;c=c*(np.array(mean)/c[m].mean(0));g=c[m].mean();c=g+(c-g)*con;a[...,:3]=c;return Image.fromarray(np.clip(a,0,255).astype(np.uint8))
def turned(i,deg,k):
    W=i.width;t=i.rotate(deg,Image.BICUBIC,expand=False).resize((int(W*k),)*2,Image.LANCZOS);o=Image.new('RGBA',i.size);o.paste(t,((W-t.width)//2,)*2);return o
def full(i,under):  # a spray over darker ones of the same kind, so that the crown behind it is leaf and not sky
    o=Image.new('RGBA',i.size)
    for d,k,s in under:o.alpha_composite(shade(turned(i,d,k),s))
    o.alpha_composite(i);return o
def hard(i):  # thin edges would shimmer: the outline is nearly sharp, and fades to nothing just before the border of the tile
    a=np.asarray(i).copy();v=a[...,3].astype(np.float32);v=np.clip((v-60)*1.7,0,255);v[:3]=v[-3:]=0;v[:,:3]=v[:,-3:]=0;a[...,3]=v;return Image.fromarray(a)
old=Image.open(OL).convert('RGBA');G=(116,136,68)
ImageDraw.Draw(old).rectangle((996,996,1023,1023),fill=(0,0,0,0))
A=Image.new('RGBA',(2048,1536));put=lambda i,x,y:A.paste(hard(i),(x,y))
put(tone(full(im('dense'),[(150,.95,.6),(75,.8,.75)]),(112,134,64),.95),0,0)
put(old.crop((512,0,1024,512)),512,0)
T=Image.new('RGBA',(512,512));T.paste(tone(im('frond'),(118,138,70)),(0,0));T.paste(tone(im('banana'),(126,152,70),1.1),(0,244));T.paste(tone(im('frond'),(150,126,80),.5),(0,376));A.paste(hard(T),(1024,0))
put(old.crop((512,512,1024,1024)),0,512)
put(tone(full(im('compound'),[(160,.92,.62)]),(110,138,66),1.25),512,512)
put(tone(full(im('palmate'),[(140,.92,.6)]),(112,138,64),.95),1024,512)
put(old.crop((0,0,512,512)),0,1024)
put(tone(full(im('fir'),[(130,.95,.7),(245,.9,.55),(60,.8,.8)]),(104,126,76)),512,1024)
put(tone(full(im('pine'),[(120,1.1,.8),(240,1.1,.62),(60,.95,.9)]),(112,132,72)),1024,1024)
def stem(n,size,mean,con,flat=.7):  # bark joined round the stem and mirrored along it by the game; wide light and dark taken out
    a=np.asarray(Image.open(f'{F}/dl/prev/{n}.jpg').convert('RGB').resize(size,Image.LANCZOS)).astype(np.float32);b=np.asarray(Image.fromarray(np.tile(a,(1,3,1)).astype(np.uint8)).filter(ImageFilter.GaussianBlur(70))).astype(np.float32)[:,size[0]:2*size[0]];a=a-(b-a.mean((0,1)))*flat;l=a.mean(2,keepdims=True);a=l+(a-l)*con[1];a=a.mean()+(a-a.mean())*con[0];a*=np.array(mean)/a.mean((0,1));o=np.full((*size[::-1],4),255,np.uint8);o[...,:3]=np.clip(a,0,255);return Image.fromarray(o)
r0=old.crop((1024,0,2048,1024)).resize((512,512),Image.LANCZOS).crop((0,40,512,424));A.paste(r0,(1536,0));A.paste(stem('tree_bark_03',(512,384),(168,162,150),(1.05,.75)),(1536,384));A.paste(stem('palm_tree_bark',(512,384),(170,160,146),(1.15,.6),.4),(1536,768))
A.paste(hard(tone(im('fan'),(114,136,72))),(1536,1152));ImageDraw.Draw(A).rectangle((1952,1152,2047,1535),fill=(180,168,144,255))
A.save(OUT+'leaves.webp',quality=84,method=6,exact=False);A.save(F+'/leaves.png')
C=Image.new('RGBA',(2048,2048));C.paste(Image.open(OC).convert('RGBA').crop((0,0,2048,1536)),(0,0))
def stand(i,x,y,h=None):  # onto the lower edge of its tile
    a=np.asarray(hard(i)).copy();a[-3:,:,3]=np.asarray(i)[-3:,:,3];C.paste(Image.fromarray(a),(x*512,y*512))
K=tone(im('kans'),(120,122,66),.9);K=K.resize((560,560),Image.LANCZOS).crop((24,48,536,560));N=Image.new('RGBA',(1024,1024));N.paste(K.resize((1024,1024),Image.LANCZOS))
P=Image.new('RGBA',(1024,1024));D=ImageDraw.Draw(P)  # plumes of kans: loose silver feathers leaning with the wind, not white candles
for s in range(15):
    x0=512+rs.uniform(-190,190);h=rs.uniform(560,900);lean=(x0-512)*.75+rs.uniform(30,150);L=rs.uniform(170,250);c=np.array([198,184,152])*rs.uniform(.82,1.05);pt=lambda t:(x0+lean*t*t,1020-h*t)
    for a in range(40):D.line([pt(a/40),pt((a+1)/40)],fill=(148,134,86,255),width=4)
    for j in range(300):
        t=rs.uniform(1-L/h,1.);x,y=pt(t);w=(1-t)*h/L;q=(5+17*math.sin(min(1,w*1.1+.06)*math.pi)**.8);d=rs.choice([-1,1]);k=rs.uniform(.72,1.12);D.line([(x,y),(x+d*q*rs.uniform(.2,1)+10*(1-w),y-rs.uniform(2,20))],fill=(*[int(v*k) for v in np.clip(c,0,225)],int(rs.uniform(150,255))),width=2)
Q=Image.new('RGBA',(1024,1024));Q.alpha_composite(P);Q.alpha_composite(N);stand(Q.resize((512,512),Image.LANCZOS),3,2)
def bush(n,mean,sat,copies):
    i=im(n);o=Image.new('RGBA',(512,512))
    for dx,k,s,m in copies:
        t=i.transpose(Image.FLIP_LEFT_RIGHT) if m else i;b=t.getbbox();t=t.crop(b);t=shade(t.resize((int(t.width*k),int(t.height*k)),Image.LANCZOS),s);o.alpha_composite(t.crop((max(0,-(256+dx-t.width//2)),0,t.width,t.height)),(max(0,256+dx-t.width//2),max(0,512-t.height)))
    return tone(o,mean,sat)
stand(bush('fernP',(100,124,48),1.,[(-70,1.15,.6,1),(80,1.2,.7,1),(0,1.35,1.,0)]),0,3)
stand(bush('bigleaf',(92,120,50),1.,[(-90,.8,.6,1),(100,.78,.65,1),(0,1.02,1.,0)]),1,3)
stand(bush('bushA',(94,116,52),1.2,[(-115,.82,.6,1),(120,.86,.66,0),(-60,.98,.85,0),(60,1.02,1.,1)]),2,3)
stand(bush('bushB',(90,114,48),1.05,[(-60,.86,.6,1),(60,.86,.7,1),(0,.98,1.,0)]),3,3)
C.save(OUT+'cover.webp',quality=84,method=6);C.save(F+'/cover.png')
# turf and forest floor: colours divided by their own average as in build.py, shape as normal and height
def rel(a,k,sat):d=a/np.maximum(a.mean((0,1)),1);l=d.mean(2,keepdims=True);d=l+(d-l)*sat;d=1+(d-1)*k;d/=d.mean((0,1));return Image.fromarray(np.clip(128*d,0,255).astype(np.uint8))
g=np.asarray(Image.open(F+'/out/grass.png').convert('RGB')).astype(np.float32);g=np.maximum(g,g.mean((0,1))*.16);rel(g,.86,.9).save(OUT+'grass.webp',quality=78,method=6)
h=np.asarray(Image.open(F+'/out/grassH.png').convert('L').filter(ImageFilter.GaussianBlur(1.1))).astype(np.float32);dx=(np.roll(h,-2,1)-np.roll(h,2,1))/90;dy=(np.roll(h,-2,0)-np.roll(h,2,0))/90;n=np.sqrt(dx*dx+dy*dy+1);Image.fromarray(np.clip(np.stack([128-127*dx/n,128+127*dy/n,np.clip((h-h.mean())*1.3+128,0,255)],2),0,255).astype(np.uint8)).save(OUT+'grass-d.webp',quality=74,method=6)
f=np.asarray(Image.open(f'{F}/dl/prev/forest_leaves_02.jpg').convert('RGB').resize((1024,1024),Image.LANCZOS)).astype(np.float32);rel(f,.95,1.).save(OUT+'floor.webp',quality=76,method=6)
