"""New satellite colours for stations of the classic lines whose picture is black, has an empty corner or lies under cloud:
    python patch_towns.py <www folder> <work folder of town_map.py> [CODE ...]      (no code: finds them; LIST=1 only lists them)
The clearest picture of the dry months of four years, judged on the ground of the station; only the picture (key s) of the pack is changed."""
import sys,os,io,re,json,glob,gzip,base64,numpy as np
HERE=os.path.dirname(os.path.abspath(__file__));sys.path.insert(0,HERE);ROOT=os.path.abspath(sys.argv[1]);WK=os.path.abspath(sys.argv[2]);want=sys.argv[3:]
from PIL import Image
from concurrent.futures import ThreadPoolExecutor as TP
from scipy.ndimage import gaussian_filter,map_coordinates
unpic=lambda s:(np.asarray(Image.open(io.BytesIO(base64.b64decode(s))).convert('RGB'))/255.)**2
packs={f:json.load(open(f)) for f in glob.glob(ROOT+'/assets/real/towns/p*.json')};where={c:f for f,P in packs.items() for c in P if isinstance(P[c],dict) and P[c].get('s')}
def faults(e): # share of black dots on land and of dots under cloud
    a=unpic(e['s']);C=np.frombuffer(gzip.decompress(base64.b64decode(e['c'])),np.uint8).reshape(e['nc'][1],e['nc'][0]);i=(np.arange(a.shape[0])+.5)*C.shape[0]/a.shape[0];j=(np.arange(a.shape[1])+.5)*C.shape[1]/a.shape[1];land=C[np.ix_(i.astype(int),j.astype(int))]!=8
    if land.sum()<50: return 0,0
    return float((a.sum(-1)<.03)[land].mean()),float(((a.min(-1)>.7)&(a.max(-1)-a.min(-1)<.12))[land].mean())
bad={c:faults(packs[f][c]) for c,f in where.items()};pick=want or sorted(c for c,(b,w) in bad.items() if b>.004 or w>.03);print(len(where),'stations;',{c:tuple(round(v,3) for v in bad[c]) for c in pick},flush=True)
if os.environ.get('LIST'): sys.exit()
sys.argv=['patch.py',ROOT,'towns','none'];src=open(HERE+'/patch.py').read();src=src[:src.index('def clear(')] # the reading part of patch.py
os.makedirs('work/towns',exist_ok=True);LN=open(HERE+'/make_lines.py').read()
env={'__file__':HERE+'/patch.py','__name__':'patch'};exec(src.replace("sys.argv=['make.py',LINE,'none']","sys.argv=['make.py','punjab','none']"),env)
def squares(m,la,lo): # the tile of a place, also as the neighbouring zone counts: beside a zone border only one of the two has a picture
    z=int((lo+180)//6)+1;o=set()
    for q in(z-1,z,z+1):
        (E,),(N,)=env['wt']('EPSG:4326',f'EPSG:326{q:02d}',[lo],[la])
        if not 110000<E<890000: continue
        col=('STUVWXYZ','ABCDEFGH','JKLMNPQR')[q%3][int(E//1e5)-1];row='ABCDEFGHJKLMNPQRSTUV'[(int(N//1e5)+(0 if q%2 else 5))%20];k=int((la+80)//8);B='CDEFGHJKLMNPQRSTUVWX' # by hand: the package always answers for the zone a place lies in
        o|={f'{q}{B[j]}{col}{row}' for j in((k-1,k,k+1) if la%8<1 or la%8>7 else (k,))} # a square on a border of two bands of latitude goes by one letter only
    return o
for code in pick:
    D=json.load(open(f'{WK}/{code}.json'));U=D['U'];V=640;M=env['M'];M.LA0,M.LO0=D['lat'],D['lon'];M.KX=np.cos(np.radians(M.LA0))*111320;ax=np.array(D['axis']);H=np.gradient(ax,axis=0);H/=np.hypot(*H.T)[:,None];ua=(np.arange(len(ax))-(len(ax)-1)/2)*20
    u,v=np.meshgrid(np.arange(-U+12.5,U,25.),np.arange(-V+12.5,V,25.));x,z,hx,hz=(np.interp(u,ua,q) for q in(ax[:,0],ax[:,1],H[:,0],H[:,1]));n=np.hypot(hx,hz);x,z=x-hz/n*v,z+hx/n*v
    xs=np.arange(x.min()-60,x.max()+60,10.);zs=np.arange(z.min()-60,z.max()+60,10.);lon,lat=np.meshgrid(M.toLon(xs),M.toLat(zs));import mgrs;m=mgrs.MGRS();best=None
    tiles=sorted({q for i in(-.1,0,.1) for j in(-.1,0,.1) for q in squares(m,D['lat']+i,D['lon']+j)});L=[q for t in tiles for q in env['scenes'](M.BAND.get(t,t),[1,2,3,11,12])[:9]];test=np.s_[::6,::6]
    with TP(6) as ex: J=list(ex.map(lambda q:env['judge'](env['read'](q[1],lon[test].ravel(),lat[test].ravel(),60))[0],L))
    if not J or min(J)>=9: print(code,tiles,'no picture',flush=True);continue
    k=np.argsort(J);a=env['read'](L[k[0]][1],lon.ravel(),lat.ravel(),10).reshape(lon.shape+(3,))
    if (a.sum(-1)<.02).mean()>.001 and len(k)>1: b=env['read'](L[k[1]][1],lon.ravel(),lat.ravel(),10).reshape(a.shape);h=a.sum(-1)<.02;a[h]=b[h]
    a=gaussian_filter(a,(.9,.9,0));S=np.stack([map_coordinates(a[...,q],[(z-zs[0])/10,(x-xs[0])/10],order=1,mode='nearest') for q in range(3)],-1);e=packs[where[code]][code];e['s']=M.webp(S,70);print(code,L[k[0]][1].split('/')[-2],round(float(J[k[0]]),2),'before',tuple(round(q,3) for q in bad[code]),'now',tuple(round(q,3) for q in faults(e)),flush=True)
    f=f'{WK}/{code}_land.json'
    if os.path.exists(f): q=json.load(open(f));q['s']=e['s'];json.dump(q,open(f,'w'),separators=(',',':'))
for f in {where[c] for c in pick}: open(f,'w').write(json.dumps(packs[f],separators=(',',':'),ensure_ascii=False))
