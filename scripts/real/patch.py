"""Repairs holes in the satellite colours of a line that stands in the game already (black strips where a picture was missing, white ones
under cloud), without touching the rest:
    python patch.py <www folder> <line> [near] [far]      (needs the network; sources and packages as in make.py; keeps what it fetched in work/)
Every tile gets the clearest picture of the dry months of four years, judged only on the dots that are needed. Its haze is taken out, then its
colours are matched to the good land of the same line, so that no seam is left. HAZY names lines whose end lies under cloud from a chainage on."""
import sys,os,io,re,json,glob,gzip,base64,numpy as np
from concurrent.futures import ThreadPoolExecutor as TP
HERE=os.path.dirname(os.path.abspath(__file__));sys.path.insert(0,HERE);ROOT=os.path.abspath(sys.argv[1]);LINE=sys.argv[2];WHAT=sys.argv[3:] or ['near','far'];sys.argv=['make.py',LINE,'none']
import make as M,rasterio,requests,rasterio.windows,rasterio.enums
from rasterio.warp import transform as wt
from PIL import Image
from scipy.ndimage import gaussian_filter,map_coordinates,uniform_filter,zoom
Q=3840;W3=np.array([.3,.59,.11]);HAZY={'punjab':46000};WATER=8
OUT=ROOT+'/assets/real/'+(LINE if LINE=='bhor' else 'r_'+LINE)+'/'
unpic=lambda s:(np.asarray(Image.open(io.BytesIO(base64.b64decode(s))).convert('RGB'))/255.)**2
def pic(a,q): b=io.BytesIO();Image.fromarray(np.round(np.sqrt(np.clip(a,0,1))*255).astype(np.uint8)).save(b,'WEBP',quality=q,method=6);return base64.b64encode(b.getvalue()).decode()
U='https://sentinel-cogs.s3.us-west-2.amazonaws.com/'
def scenes(tile,months):
    f=f'work/{LINE}/list_{tile}.json'
    if os.path.exists(f): return json.load(open(f))
    z,b,g=str(int(tile[:-3])),tile[-3],tile[-2:]
    def ls(ym): t=requests.get(U,params={'list-type':2,'prefix':f'sentinel-s2-l2a-cogs/{z}/{b}/{g}/{ym[0]}/{ym[1]}/','delimiter':'/'},timeout=40).text;return re.findall(r'<Prefix>([^<]+/S2[^<]+)/</Prefix>',t)
    def info(p):
        try: q=requests.get(U+p+'/'+p.split('/')[-1]+'.json',timeout=40).json()['properties']
        except Exception: return None
        return (q.get('eo:cloud_cover',100),U+p+'/TCI.tif')
    with TP(8) as ex: P=[p for v in ex.map(ls,[(y,m) for y in(2022,2023,2024,2025) for m in months]) for p in v];L=sorted(v for v in ex.map(info,P) if v and v[0]<25)[:14]
    json.dump(L,open(f,'w'));return L
def read(url,lon,lat,res):
    for go in range(4):
        try:
            with rasterio.open('/vsicurl/'+url) as d:
                X,Y=(np.array(v) for v in wt('EPSG:4326',d.crs,lon,lat));w=rasterio.windows.from_bounds(X.min()-res*2,Y.min()-res*2,X.max()+res*2,Y.max()+res*2,d.transform).round_offsets().round_lengths().intersection(rasterio.windows.Window(0,0,d.width,d.height))
                f=max(1,res/10);A=d.read(window=w,out_shape=(3,max(1,int(w.height/f)),max(1,int(w.width/f))),resampling=rasterio.enums.Resampling.average).astype(np.float32)/255;tr=d.window_transform(w)*rasterio.Affine.scale(w.width/A.shape[2],w.height/A.shape[1])
            r=(Y-tr.f)/tr.e-.5;c=(X-tr.c)/tr.a-.5;o=np.stack([map_coordinates(A[q],[r,c],order=1,mode='nearest') for q in range(3)],-1);E=(A.sum(0)<.02).astype(np.float32);o[(r<-1)|(c<-1)|(r>A.shape[1])|(c>A.shape[2])|(map_coordinates(E,[r,c],order=1,mode='nearest')>.02)]=0;return o # the rim of a picture is mixed with black
        except Exception as e: err=e
    print('not read',url,repr(err)[:120]);return np.zeros((len(lon),3),np.float32)
def judge(o): # share of dots that are missing or under cloud, and how thick the haze lies
    l=o@W3;void=o.sum(-1)<.02;ok=~void
    if ok.sum()<50: return 9,void
    cloud=(o.min(-1)>.42)&(o.max(-1)-o.min(-1)<.14);return void.mean()+2.5*cloud[ok].mean()+2*float(np.percentile(o[ok].min(-1),4)),void
def fetch(xs,zs,need,res,months):  # colours for the needed dots: the clearest picture of each tile, what it lacks from the next one
    import mgrs;m=mgrs.MGRS();lon,lat=np.meshgrid(M.toLon(xs),M.toLat(zs));st=max(1,int(160/res));code=np.empty(lon.shape,object)
    for i in range(0,lon.shape[0],st):
        for j in range(0,lon.shape[1],st): code[i:i+st,j:j+st]=m.toMGRS(lat[min(i+st//2,lon.shape[0]-1),min(j+st//2,lon.shape[1]-1)],lon[min(i+st//2,lon.shape[0]-1),min(j+st//2,lon.shape[1]-1)],MGRSPrecision=0)
    out=np.zeros(lon.shape+(3,),np.float32);who=np.full(lon.shape,-1,np.int16);no=0
    for t in sorted(set(code[need])):
        k=need&(code==t);ii=np.flatnonzero(k);test=ii[::max(1,len(ii)//6000)];L=scenes(M.BAND.get(t,t),months)
        with TP(5) as ex: J=list(ex.map(lambda q:judge(read(q[1],lon.flat[test],lat.flat[test],160))[0],L))
        order=np.argsort(J);print(t,int(k.sum()),'dots;',[(round(float(J[i]),2),L[i][1].split('/')[-2]) for i in order[:3]],flush=True)
        for i in order[:4]:
            hole=k&(out.sum(-1)<.02)
            if hole.sum()<20: break
            out[hole]=read(L[i][1],lon[hole],lat[hole],res);who[hole]=no;no+=1 # each picture is cleaned and matched for itself
    return out,who
def clear(p,who,res): # takes the haze out: the darkest dots of every 1,300 m, smoothed, are the light of the air
    o=p.copy();b=max(2,int(1300/res));H,Wd=who.shape
    for n in range(who.max()+1):
        k=who==n;hz=np.zeros((H//b+1,Wd//b+1,3),np.float32);ok=np.zeros(hz.shape[:2])
        for i in range(hz.shape[0]):
            for j in range(hz.shape[1]):
                m=k[i*b:(i+1)*b,j*b:(j+1)*b];t=p[i*b:(i+1)*b,j*b:(j+1)*b][m];t=t[t.sum(1)>.02]
                if len(t)>40: hz[i,j]=np.percentile(t,2,axis=0);ok[i,j]=1
        if not ok.any(): continue
        f=gaussian_filter(ok,2.5)+1e-6;h=np.stack([gaussian_filter(hz[...,e]*ok,2.5)/f for e in range(3)],-1)*.9;h[f<.01]=hz[ok>0].mean(0)*.9;h[...,1]=np.minimum(h[...,1],(h[...,0]+h[...,2])/2)
        ii,jj=np.nonzero(k);hh=np.stack([map_coordinates(h[...,e],[(ii+.5)/b-.5,(jj+.5)/b-.5],order=1,mode='nearest') for e in range(3)],-1);o[ii,jj]=np.clip((p[ii,jj]-hh)/(1-hh),0,1)
    return o
def match(new,ref): # maps red, green and blue of `new` one by one so that each is spread as in `ref`: same light, same dark, same colour
    P=[1,4,10,25,50,75,90,96,99];T=[(np.maximum.accumulate(np.percentile(new[...,e],P)+np.arange(9)*1e-5),np.percentile(ref[...,e],P)) for e in range(3)]
    def f(a):
        o=np.empty_like(a)
        for e,(n,r) in enumerate(T): v=a[...,e];o[...,e]=np.where(v<n[0],r[0]*(.6+.4*v/max(n[0],1e-4)),np.where(v>n[-1],r[-1]+(v-n[-1])*min(1.3,(r[-1]-r[-4])/max(n[-1]-n[-4],1e-3)),np.interp(v,n,r)))
        return np.clip(o,0,1)
    return f
def soil(a): so=a[...,0]>=a[...,1]*.98;a[...,1]=np.where(so,np.maximum(a[...,1],.81*a[...,0]),a[...,1]);a[...,2]=np.where(so,np.minimum(a[...,2],.8*a[...,1]),a[...,2]);return a # bare soil is brown, never pink
os.makedirs(f'work/{LINE}',exist_ok=True);D={int(f.split('/s')[-1][:-5]):json.load(open(f)) for f in glob.glob(OUT+'s*.json')};G=json.load(open(OUT+'line.json'))
cells=[tuple(q) for d in D.values() for q in d['sq']];A0=min(q[0] for q in cells);B0=min(q[1] for q in cells);nx,nz=max(q[0] for q in cells)-A0+1,max(q[1] for q in cells)-B0+1;H,Wd=nz*384,nx*384
col=np.zeros((H,Wd,3),np.float32);cov=np.zeros((H,Wd),np.uint8);have=np.zeros((H,Wd),bool);sec=np.full((H,Wd),-1)
for k,d in D.items():
    a=unpic(d['sat']);c=np.frombuffer(gzip.decompress(base64.b64decode(d['c'])),np.uint8).reshape(-1,192,192)
    for i,(x,z) in enumerate(d['sq']): s=np.s_[(z-B0)*384:(z-B0+1)*384,(x-A0)*384:(x-A0+1)*384];col[s]=a[i*384:(i+1)*384];cov[s]=c[i].repeat(2,0).repeat(2,1);have[s]=True;sec[s]=k
months=sorted({C for C in(1,2,3,11,12)});l=col@W3
black=uniform_filter((have&(l<.006)&(cov!=WATER)).astype(np.float32),9)>.55;grey=(col.max(-1)-col.min(-1))<.12*col.max(-1).clip(.01);cloud=uniform_filter((have&(l>.62)&grey&(cov!=WATER)&(cov!=6)).astype(np.float32),65)>.45
bad=have&(uniform_filter((black|cloud).astype(np.float32),25)>.02)
if LINE in HAZY: bad|=have&(sec>=HAZY[LINE]//12000)
if cloud[have].mean()>.002 and LINE not in HAZY: # a cloudy picture is bad in the whole tile, with its haze around the cloud
    import mgrs;m=mgrs.MGRS();st=16;code=np.array([[m.toMGRS(M.toLat(B0*Q+(i*st+8)*10),M.toLon(A0*Q+(j*st+8)*10),MGRSPrecision=0) for j in range(Wd//st)] for i in range(H//st)],object).repeat(st,0).repeat(st,1)
    for t in set(code[cloud&have]):
        k=(code==t)&have
        if cloud[k].mean()>.05: print('cloudy tile',t,round(float(cloud[k].mean()),2));bad|=k
print(LINE,'dots',int(have.sum()),'black',int((black&have).sum()),'cloud',int((cloud&have).sum()),'to be replaced',int(bad.sum()))
if 'near' in WHAT and bad.any():
    f=f'work/{LINE}/near.npz';xs=A0*Q+5+10*np.arange(Wd);zs=B0*Q+5+10*np.arange(H);ring=have&~bad&(uniform_filter(bad.astype(np.float32),601)>1e-6);need=have&(uniform_filter(bad.astype(np.float32),41)>1e-6)
    if os.path.exists(f): Zf=np.load(f);new,who=Zf['a'],Zf['w']
    else: new,who=fetch(xs,zs,need,10,months);np.savez(f,a=new,w=who)
    new=clear(new,who,10);good=(ring if ring.sum()>2e5 else have&~bad)&(l>.02)
    for n in range(who.max()+1):
        k=(who==n)&(new.sum(-1)>.005)
        if not (k&bad).any(): continue
        for K in ((4,3,2),(1,9,5,6,7,10,11),(WATER,)): # fields, woods and water each after their like
            q=k&np.isin(cov,K);r=good&np.isin(cov,K)
            if K==(WATER,) and r.sum()<=3000: r=have&~bad&(cov==WATER)&(l>.02)
            if q.sum()>3000 and r.sum()>3000: new[q]=match(new[q][::7],col[r][::11])(new[q])
    new=soil(new);w=np.clip(gaussian_filter(bad.astype(np.float32),6)*2,0,1)[...,None]*need[...,None];w[bad]=1;w[(new.sum(-1)<=0)]=0;col=col*(1-w)+new*w;n=0
    for k,d in D.items():
        S=[np.s_[(z-B0)*384:(z-B0+1)*384,(x-A0)*384:(x-A0+1)*384] for x,z in d['sq']]
        if any((w[s]>.01).any() for s in S): d['sat']=pic(np.concatenate([col[s] for s in S]),74);open(OUT+f's{k}.json','w').write(json.dumps(d,separators=(',',':'),ensure_ascii=False));n+=1
    left=(col@W3)[have&(cov!=WATER)];print('sections written',n,'still black',round(float((left<.006).mean()*100),2),'%')
if 'far' in WHAT:
    F=G['far'];r=F['res'];xs=F['x0']+r*np.arange(F['w']);zs=F['z0']+r*np.arange(F['h']);cf=np.frombuffer(gzip.decompress(base64.b64decode(F['c'])),np.uint8).reshape(F['h'],F['w']);f=f'work/{LINE}/far.npz'
    if os.path.exists(f): Zf=np.load(f);new,who=Zf['a'],Zf['w']
    else: new,who=fetch(xs,zs,np.ones((F['h'],F['w']),bool),r,months);np.savez(f,a=new,w=who)
    new=clear(new,who,r);l=col@W3;ok=have&(l>.004);b=18;f3=lambda a:a[:H//b*b,:Wd//b*b].reshape(H//b,b,Wd//b,b,-1).mean((1,3)) # the near pictures at the grain of the far one
    nr,no,nc=f3(col*ok[...,None]),f3(ok[...,None].astype(np.float32))[...,0],cov[b//2:H//b*b:b,b//2:Wd//b*b:b]
    for n in range(who.max()+1):
        for K in ((4,3,2),(1,9),(5,6),(WATER,)):
            q=(who==n)&np.isin(cf,K);rr=(no>.95)&np.isin(nc,K)
            if q.sum()>60 and rr.sum()>60: new[q]=match(new[q],nr[rr])(new[q])
    void=new.sum(-1)<=.004
    if void.any() and not void.all(): new[void&(cf!=WATER)]=np.median(new[~void],0)
    F['sat']=pic(soil(new),70);open(OUT+'line.json','w').write(json.dumps(G,separators=(',',':')));lf=(new@W3)[cf!=WATER];print('far written, dark',round(float((lf<.02).mean()*100),2),'% median',round(float(np.median(lf)),3),'near',round(float(np.median(l[have&(cov!=WATER)])),3))
