# Step 3: everything round the line into www/assets/real/<id>.json (see README.md). Run from the folder that holds dl/
import numpy as np,json,base64,gzip,rasterio,shapely,shapely.ops,pyarrow.parquet as pq,os,time
from scipy.ndimage import map_coordinates,gaussian_filter
from scipy.spatial import cKDTree
from scipy.sparse import diags,identity;from scipy.sparse.linalg import spsolve
from concurrent.futures import ThreadPoolExecutor as TP
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../www/');K=np.cos(np.radians(18.83))*111320;L0,B0=73.37,18.83;KY=110650
Z=np.load('dl/line.npz');J=json.load(open('dl/line.json'));S,X,Zz=Z['S'],Z['X'],Z['Z'];n=len(S);dm=np.load('dl/dem.npy');tr0=json.load(open('dl/dem.json'));from scipy.ndimage import gaussian_filter1d as G1;raw=G1(map_coordinates(dm,[((B0-Zz/KY)-tr0[5])/tr0[4]-.5,((X/K+L0)-tr0[2])/tr0[0]-.5],order=1),1.5);T=cKDTree(np.c_[X,Zz])
# --- tunnels: openings shorter than 45 m between two of them are galleries, taken as one tunnel
tun=[]
for a,b,_ in J['tun']:
    if tun and a-tun[-1][1]<45: tun[-1][1]=max(b,tun[-1][1])
    else: tun.append([a,b])
# --- level: ground beside the line, smoothed, never steeper than 1 in 37
W=np.ones(n)
for a,b in tun: W[(S>a-25)&(S<b+25)]=1e-4
D2=diags([1,-2,1],[0,1,2],shape=(n-2,n));D1=diags([-1,1],[0,1],shape=(n-1,n))/10;lam=3e5;w=W.copy();P=np.zeros(n-1);lim=np.full(n-1,0.027)
hi=np.ones(n-1)*.027;lo=np.ones(n-1)*-.012;u=np.zeros(n-1)
stn={'KJT':3080,'PDI':5980,'KAD':26450,'LNL':30010};flat=[(s-430,s+430) for s in stn.values()]
for a,b in flat: m=(S[:-1]>a)&(S[:-1]<b);hi[m]=.0025 if a<6000 or a>29000 else .010;lo[m]=-.0025
rho=4e6;z=np.zeros(n-1);A=None;y=raw.copy()
for it in range(400):   # ADMM on the grade limits
    if it%40==0: w=W/(1+((raw-y)/5)**2) if it else W; from scipy.sparse.linalg import splu; A=splu((diags(w)+lam*(D2.T@D2)+rho*(D1.T@D1)).tocsc())
    y=A.solve(w*raw+rho*(D1.T@(z-u))); g=D1@y; z=np.clip(g+u,lo,hi); u+=g-z
g=D1@y;print('grade %.1f..%.1f'%(g.min()*1e3,g.max()*1e3),'elev',{k:round(float(y[s//10]),1) for k,s in stn.items()},'fit rms',np.sqrt(((y-raw)[W>.5]**2).mean()).round(2))
off=y-raw;ops=[]
def runs(m,minl):
    out=[];i=0
    while i<n:
        if m[i]:
            j=i
            while j<n and m[j]: j+=1
            if (j-i)*10>=minl: out.append((int(S[i]),int(S[j-1]),float(off[i:j].max())))
            i=j
        else: i+=1
    return out
inT=np.zeros(n,bool)
for a,b in tun: inT|=(S>a-20)&(S<b+20)
print('tunnels',len(tun),tun);print('high fill',runs((off>8)&~inT,30));print('deep cut',runs((off<-10)&~inT,30))
# --- rasters on game axes (x east, z south)
def world(res,x0,x1,z0,z1): xs=np.arange(x0,x1+1,res);zs=np.arange(z0,z1+1,res);return xs,zs
def tiles(fmt,x0,x1,z0,z1,step):
    pass
def dem_at(xs,zs,ov):
    out=np.zeros((len(zs),len(xs)));lon=xs/K+L0;lat=B0-zs/KY
    for la in range(int(np.floor(lat.min())),int(np.floor(lat.max()))+1):
        for lo_ in range(int(np.floor(lon.min())),int(np.floor(lon.max()))+1):
            i=np.where(np.floor(lat)==la)[0];j=np.where(np.floor(lon)==lo_)[0]
            if not len(i) or not len(j): continue
            nm=f'Copernicus_DSM_COG_10_N{la:02d}_00_E{lo_:03d}_00_DEM'
            with rasterio.open(f'/vsicurl/https://copernicus-dem-30m.s3.amazonaws.com/{nm}/{nm}.tif') as d:
                from rasterio.windows import from_bounds
                wd=from_bounds(max(lo_,lon[j].min()-.002),max(la,lat[i].min()-.002),min(lo_+1,lon[j].max()+.002),min(la+1,lat[i].max()+.002),d.transform).round_offsets().round_lengths();a=d.read(1,window=wd).astype(float);tr=d.window_transform(wd)
            if ov>1: a=gaussian_filter(a,ov/2)
            r=(lat[i]-tr.f)/tr.e-.5;c=(lon[j]-tr.c)/tr.a-.5;out[np.ix_(i,j)]=map_coordinates(a,np.meshgrid(r,c,indexing='ij'),order=1,mode='nearest')
    return out
def cov_at(xs,zs):
    out=np.zeros((len(zs),len(xs)),np.uint8);lon=xs/K+L0;lat=B0-zs/KY
    for la in (15,18):
        for lo_ in (72,):
            i=np.where((lat>=la)&(lat<la+3))[0]
            if not len(i): continue
            with rasterio.open(f'/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N{la:02d}E{lo_:03d}_Map.tif') as d:
                from rasterio.windows import from_bounds
                wd=from_bounds(lon.min()-.001,max(la,lat[i].min()-.001),lon.max()+.001,min(la+3,lat[i].max()+.001),d.transform).round_offsets().round_lengths();a=d.read(1,window=wd);tr=d.window_transform(wd)
            r=np.clip(((lat[i]-tr.f)/tr.e).astype(int),0,a.shape[0]-1);c=np.clip(((lon-tr.c)/tr.a).astype(int),0,a.shape[1]-1);out[i]=a[np.ix_(r,c)]
    return out
N=dict(res=30,x0=-8700,x1=9900,z0=-14700,z1=12600);F=dict(res=90,x0=-14580,x1=15570,z0=-20520,z1=18540);C=dict(res=20,x0=-8700,x1=9900,z0=-14700,z1=12600)
ax=lambda q:world(q['res'],q['x0'],q['x1'],q['z0'],q['z1'])
with TP(4) as ex: r=[ex.submit(dem_at,*ax(N),1),ex.submit(dem_at,*ax(F),3),ex.submit(cov_at,*ax(C)),ex.submit(cov_at,*ax(F))];near,far,cov,covf=[q.result() for q in r]
print('near',near.shape,near.min(),near.max(),'far',far.shape,far.min(),far.max(),'cov',cov.shape,np.unique(cov,return_counts=True))
cls=lambda a:(a//10).astype(np.uint8)
curv=np.abs(np.gradient(Z['h'],10.));rr=1/np.maximum(curv,1e-6);print('tight curves',[(int(S[i]),int(rr[i])) for i in range(1,n-1) if rr[i]<330 and rr[i]<=rr[i-1] and rr[i]<=rr[i+1]])
def pack(a,delta=False):
    if delta: a=np.diff(a.astype(np.int16),axis=1,prepend=np.int16(0)); b=a.tobytes();b=np.frombuffer(b,np.uint8).reshape(-1,2).T.tobytes()
    else: b=a.tobytes()
    return base64.b64encode(gzip.compress(b,9)).decode()
xy=lambda q:np.c_[(np.asarray(q)[:,0]-L0)*K,-(np.asarray(q)[:,1]-B0)*KY];D={}
# --- buildings as turned rectangles
t=time.time();rows=[];ring=[0,0,0,0]
from shapely import from_wkb,minimum_rotated_rectangle,area
G=from_wkb(pq.read_table('dl/bld.parquet',columns=['geometry'])['geometry'].to_pylist())
for q in G:
    if 'Multi' in q.geom_type: q=max(q.geoms,key=lambda e:e.area)
    c=xy(q.exterior.coords);d=T.query(c.mean(0))[0]
    if d>2600: continue
    m=shapely.Polygon(c);a=m.area
    if a<14 or (d>900 and a<45): continue
    r=np.array(m.minimum_rotated_rectangle.exterior.coords) if m.minimum_rotated_rectangle.geom_type=='Polygon' else None
    if r is None: continue
    e1,e2=r[1]-r[0],r[2]-r[1];l1,l2=np.hypot(*e1),np.hypot(*e2)
    if l1<l2: e1,l1,l2=e2,l2,l1
    k=np.sqrt(min(1,a/(l1*l2)))if a/(l1*l2)<.8 else 1; ctr=r[:4].mean(0);an=np.arctan2(e1[1],e1[0])%np.pi; rows.append((ctr[0],ctr[1],l1*k,l2*k,an,d)); ring[0 if d<150 else 1 if d<400 else 2 if d<900 else 3]+=1
B=np.array(rows);o=np.lexsort((np.floor(B[:,0]/250),np.floor(B[:,1]/250)));B=B[o]
print('buildings kept',len(B),'by distance <150,<400,<900,<2600',ring,f'{time.time()-t:.0f}s')
bi=np.empty((len(B),4),np.int16);bi[:,0]=np.round(B[:,0]*2);bi[:,1]=np.round(B[:,1]*2);bi[:,2]=np.minimum(255,np.round(B[:,2]*2)).astype(int)|0;bi[:,2]=(np.minimum(127,np.round(B[:,2]))).astype(np.int16)*256+np.minimum(255,np.round(B[:,3]*4)).astype(np.int16);bi[:,3]=np.round(B[:,4]*1000)
# --- roads, water
def simp(c,t): return np.array(shapely.LineString(c).simplify(t).coords)
RC=dict(motorway=0,trunk=1,primary=1,secondary=2,tertiary=2,residential=3,unclassified=3,living_street=3,service=4,track=4);roads=[]
box=shapely.box(-8000,-14000,9000,12000)
for r in pq.read_table('dl/seg.parquet',columns=['geometry','subtype','class','road_flags']).to_pylist():
    if r['subtype']!='road' or r['class'] not in RC: continue
    k=RC[r['class']];L=shapely.LineString(xy(shapely.from_wkb(r['geometry']).coords)).intersection(box)
    fl={v for q in (r['road_flags'] or []) for v in q['values'] if not q.get('between')}
    if 'is_tunnel' in fl: continue
    for l in ([L] if L.geom_type=='LineString' else getattr(L,'geoms',[])):
        if l.is_empty or l.length<25: continue
        c=simp(l.coords,1.2 if k<4 else 2);d=T.query(np.array(l.segmentize(40).coords))[0].min()
        if d>(6000,3500,2500,1100,500)[k]: continue
        roads.append([k]+np.round(c).astype(int).ravel().tolist())
water=[];riv=[];wmask=[]
for r in pq.read_table('dl/water.parquet',columns=['geometry','subtype','class','names']).to_pylist():
    q=shapely.from_wkb(r['geometry'])
    if 'Polygon' in q.geom_type:
        for e in (q.geoms if 'Multi' in q.geom_type else [q]):
            c=xy(e.exterior.coords);p=shapely.Polygon(c)
            if p.area<900: continue
            if T.query(c)[0].min()>7000: continue
            m_=p; p=p.buffer(11).simplify(2.2); p=p if p.geom_type=='Polygon' else max(p.geoms,key=lambda e:e.area); wmask.append(m_); water.append(dict(c=r['class'],n=(r['names'] or {}).get('primary'),p=np.round(np.array(p.exterior.coords)[:-1]).astype(int).ravel().tolist()))
    elif 'Line' in q.geom_type:
        for e in (q.geoms if 'Multi' in q.geom_type else [q]):
            c=xy(e.coords)
            if T.query(c)[0].min()>3000: continue
            riv.append([{'river':10,'canal':5}.get(r['class'],3.0)]+np.round(simp(c,2)).astype(int).ravel().tolist())
from rasterio.features import rasterize
from rasterio.transform import from_origin
wt=from_origin(C['x0']-10,-(C['z0']-10),20,20);flip=lambda c:[(a,-b) for a,b in np.array(c).reshape(-1,2)]
shp=[shapely.Polygon(flip(np.array(m.buffer(3).exterior.coords))) for m in wmask]+[shapely.LineString(flip(r[1:])).buffer(11) for r in riv if r[0]>=10]
wm=rasterize([(q,1) for q in shp if q.is_valid],out_shape=cov.shape,transform=wt,all_touched=False);cov=np.where(wm>0,80,np.where(cov==80,60,cov))
print('roads',len(roads),'water',[(w['c'],w['n'],len(w['p'])//2) for w in water][:12],len(water),'rivers',len(riv))
pw=[xy([shapely.from_wkb(r['geometry']).centroid.coords[0]])[0] for r in pq.read_table('dl/infra.parquet',columns=['geometry','class']).to_pylist() if r['class']=='power_tower'];pw=[np.round(p).astype(int).tolist() for p in pw if T.query(p)[0]<3000]
h0=float(y[0])
D=dict(v=1,datum=round(h0,2),near={**N,'w':near.shape[1],'h':near.shape[0],'k':.25,'d':pack(np.round((near)*4),True)},far={**F,'w':far.shape[1],'h':far.shape[0],'k':.5,'d':pack(np.round(far*2),True)},cover={**C,'w':cov.shape[1],'h':cov.shape[0],'d':pack(cls(cov))},coverFar={**F,'w':far.shape[1],'h':far.shape[0],'d':pack(cls(covf))},bld=dict(n=len(bi),d=pack(bi)),roads=roads,water=water,rivers=riv,towers=pw)
os.makedirs(OUT+'assets/real',exist_ok=True);s=json.dumps(D,separators=(',',':'),ensure_ascii=False);open(OUT+'assets/real/bhor.json','w').write(s)
print('file MB',round(len(s)/1e6,2),{k:round(len(json.dumps(v))/1e3) for k,v in D.items()},'towers',len(pw))
line=dict(step=10,x=[round(float(v),2) for v in X],z=[round(float(v),2) for v in Zz],y=[round(float(v-h0),2) for v in y]);np.savez('dl/final.npz',y=y);json.dump(dict(line=line,tun=tun,fill=runs((off>8)&~inT,30)),open('dl/final.json','w'))
