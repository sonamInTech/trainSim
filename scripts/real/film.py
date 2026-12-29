"""What lies beside the real track between two neighbouring stations of the all-India network: heights and land cover across the line
at a few dozen places along the true alignment.   film.py <ind folder> <edges.json>   → www/assets/real/towns/film.json"""
import sys,os,json,gzip,base64,time,collections,numpy as np,shapely,pyarrow.parquet as pq,rasterio
from rasterio.windows import from_bounds
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra,connected_components
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter1d,map_coordinates
from concurrent.futures import ThreadPoolExecutor as TP
IND,EDG=sys.argv[1:3];HERE=os.path.dirname(os.path.abspath(__file__));t0=time.time();E=json.load(open(EDG));PIN=json.load(open(HERE+'/pins.json'));OFF=np.array([20,50,90,140,200,280,380,500,620.]);OFF=np.r_[-OFF[::-1],OFF]
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',GDAL_HTTP_MAX_RETRY='5',GDAL_HTTP_RETRY_DELAY='1',CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif')
# one graph of all the railways, joined where their points coincide
T=pq.read_table(IND+'/rail.parquet');cls=np.array(T['class'].to_pylist(),object);G=shapely.from_wkb(T['geometry'].to_numpy(zero_copy_only=False));ok=np.isin(cls,['standard_gauge','narrow_gauge','unknown']);G=G[ok];K=np.where(cls[ok]=='standard_gauge',1.,1.25)
co,ix=shapely.get_coordinates(G,return_index=True);ky=np.round(co*1e6).astype(np.int64);u,inv=np.unique(ky[:,0]*10**9+ky[:,1],return_inverse=True);P=np.zeros((len(u),2));P[inv]=co
same=ix[1:]==ix[:-1];a,b=inv[:-1][same],inv[1:][same];d=np.hypot((P[a,0]-P[b,0])*np.cos(np.radians(P[a,1]))*111320,(P[a,1]-P[b,1])*110650);M=coo_matrix((np.maximum(d,.01)*K[ix[1:][same]],(a,b)),shape=(len(P),)*2).tocsr();print(len(G),'lines',len(P),'points',f'{time.time()-t0:.0f}s',flush=True)
com=connected_components(M,False)[1];size=np.bincount(com);F_=np.cos(np.radians(22));tr=cKDTree(P*[F_,1])
def ends(pa,pb): # both ends on lines that belong together: at Kalka the narrow gauge starts beside the broad one
    C=[]
    for p in(pa,pb):
        d={}
        for n in tr.query_ball_point([p[1]*F_,p[0]],.03):
            w=np.hypot((P[n,0]-p[1])*F_,P[n,1]-p[0]);c=com[n]
            if size[c]>60 and (c not in d or w<d[c][0]): d[c]=(w,n)
        C.append(d)
    k=min((c for c in C[0] if c in C[1]),key=lambda c:C[0][c][0]+C[1][c][0],default=None);return (C[0][k][1],C[1][k][1]) if k is not None else (0,0)
def way(e):
    A,B,km=e;pa,pb=PIN.get(A),PIN.get(B)
    if not pa or not pb: return None
    i,j=ends(pa,pb);air=np.hypot((pa[1]-pb[1])*np.cos(np.radians(pa[0]))*111.32,(pa[0]-pb[0])*110.65)
    D,pr=dijkstra(M,False,i,return_predecessors=True,limit=(air*2.6+14)*1000)
    if i!=j and np.isfinite(D[j]):
        q=[j]
        while q[-1]!=i: q.append(pr[q[-1]])
        c=P[q[::-1]]
    else: c=np.array([[pa[1],pa[0]],[pb[1],pb[0]]]);print(A,B,'no way over the rails',round(air),'km',flush=True)
    kx=np.cos(np.radians(c[0,1]))*111320;xy=np.c_[(c[:,0]-c[0,0])*kx,(c[:,1]-c[0,1])*110650];s=np.r_[0,np.hypot(*np.diff(xy,axis=0).T).cumsum()]
    if s[-1]<200: return None
    st=np.arange(0,s[-1],50.);x=gaussian_filter1d(np.interp(st,s,xy[:,0]),4,mode='nearest');z=gaussian_filter1d(np.interp(st,s,xy[:,1]),4,mode='nearest');n=int(np.clip(round(s[-1]/1500),14,36));at=(np.arange(n)+.5)/n*(len(st)-1);h=np.arctan2(np.gradient(z),np.gradient(x));i=at.round().astype(int)
    # right of the way from A to B: south when it runs east
    X=x[i][:,None]+np.sin(h[i])[:,None]*OFF;Z=z[i][:,None]-np.cos(h[i])[:,None]*OFF;return dict(k=A+'-'+B,n=n,lon=c[0,0]+X/kx,lat=c[0,1]+Z/110650,rl=(c[0,0]+x/kx,c[0,1]+z/110650),i=i,km=s[-1]/1000,air=air)
with TP(4) as ex: W=[w for w in ex.map(way,E) if w]
print(len(W),'ways of',len(E),round(sum(w['km'] for w in W)),'km; detours',[(w['k'],round(w['km']),round(w['air'])) for w in W if w['km']>w['air']*1.9+6],f'{time.time()-t0:.0f}s',flush=True)
def sample(lon,lat,step,tile,read):
    out=np.zeros(lon.shape);ka,ko=np.floor(lat/step)*step,np.floor(lon/step)*step;L=sorted(set(zip(ka.astype(int),ko.astype(int))))
    def one(k):
        m=(ka==k[0])&(ko==k[1])
        for go in range(3):
            try: return m,read(tile(*k),lon[m],lat[m])
            except Exception as e: err=e;time.sleep(1)
        print('tile',k,repr(err)[:90],flush=True);return m,0
    with TP(8) as ex:
        for m,v in ex.map(one,L): out[m]=v
    return out
def reader(f,order):
    def go(u,lo,la):
        with rasterio.open('/vsicurl/'+u) as d:
            w=from_bounds(lo.min()-.002,la.min()-.002,lo.max()+.002,la.max()+.002,d.transform).round_offsets().round_lengths().intersection(rasterio.windows.Window(0,0,d.width,d.height));A=d.read(1,window=w,out_shape=(max(1,int(w.height//f)),max(1,int(w.width//f))));t=d.window_transform(w)*rasterio.Affine.scale(w.width/A.shape[1],w.height/A.shape[0])
        r,c=(la-t.f)/t.e,(lo-t.c)/t.a
        return A[np.clip(r.astype(int),0,A.shape[0]-1),np.clip(c.astype(int),0,A.shape[1]-1)] if not order else map_coordinates(A.astype(np.float32),[r-.5,c-.5],order=1,mode='nearest')
    return go
lon=np.concatenate([w['lon'].ravel() for w in W]);lat=np.concatenate([w['lat'].ravel() for w in W]);rl=np.concatenate([w['rl'][0][::4] for w in W]);ra=np.concatenate([w['rl'][1][::4] for w in W]);N=len(lon)
dem=lambda a,o:(lambda n:f'https://copernicus-dem-30m.s3.amazonaws.com/{n}/{n}.tif')(f'Copernicus_DSM_COG_10_N{a:02d}_00_E{o:03d}_00_DEM')
H=sample(np.r_[lon,rl],np.r_[lat,ra],1,dem,reader(2,1));print('heights',f'{time.time()-t0:.0f}s',flush=True)
C=sample(lon,lat,3,lambda a,o:f'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N{a:02d}E{o:03d}_Map.tif',reader(4,0))//10;print('cover',np.bincount(C.astype(int),minlength=11).tolist(),f'{time.time()-t0:.0f}s',flush=True)
o={};p=0;q=N
for w in W:
    n=w['n'];h=H[p:p+n*18].reshape(n,18);c=C[p:p+n*18].reshape(n,18).astype(np.uint8);p+=n*18;m=len(w['rl'][0][::4]);r=gaussian_filter1d(H[q:q+m],3,mode='nearest');q+=m;r=r[np.minimum(w['i']//4,m-1)]
    h=h-r[:,None]
    # the model of heights sees roofs and tree tops: in flat country what sticks out by a few metres is no hill
    flat=np.percentile(h,95)-np.percentile(h,5)<22;h=np.sign(h)*np.maximum(0,np.abs(h)-(7 if flat else 3));h=np.clip(np.round(gaussian_filter1d(h,.7,axis=0,mode='nearest')/2),-127,127).astype(np.int8);c=np.minimum(c,9)
    o[w['k']]=[n,base64.b64encode(gzip.compress(h.tobytes()+c.tobytes(),9,mtime=0)).decode()]
f=HERE+'/../../www/assets/real/towns/film.json';json.dump(o,open(f,'w'),separators=(',',':'));print(len(o),'edges',round(os.path.getsize(f)/1e3),'KB',f'{time.time()-t0:.0f}s')
