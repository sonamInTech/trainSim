# Step 2: joins the track pieces of the map into one line, finds its tunnels and stations (see README.md)
import pyarrow.parquet as pq,shapely,numpy as np,collections,heapq,json,rasterio,shapely.ops
from scipy.ndimage import gaussian_filter1d as G1
K=np.cos(np.radians(18.83))*111320;L0,B0=73.37,18.83;KY=110650
T=[r for r in pq.read_table('dl/seg.parquet').to_pylist() if r['subtype']=='rail']
adj=collections.defaultdict(list);geo={}
for r in T:
    vals={v for q in (r['rail_flags'] or []) for v in q['values'] if not q.get('between')}
    if vals&{'is_abandoned','is_under_construction'}: continue
    c=[(round(x,7),round(y,7)) for x,y in shapely.from_wkb(r['geometry']).coords]; geo[r['id']]=(c,r)
    for a,b in zip(c,c[1:]):
        w=np.hypot((a[0]-b[0])*K,(a[1]-b[1])*KY); adj[a].append((b,w,r['id'])); adj[b].append((a,w,r['id']))
xy=lambda p:np.array([(p[0]-L0)*K,-(p[1]-B0)*KY]); near=lambda x,y,ids=None:min(adj,key=lambda p:np.hypot(*(xy(p)-(x,y))))
def route(a,b,ban=()):
    D={a:0};Q=[(0,a)];prev={}
    while Q:
        d,u=heapq.heappop(Q)
        if u==b: break
        if d>D[u]: continue
        for v,w,i in adj[u]:
            nd=d+w+(1e5 if any(i.startswith(k) for k in ban) else 0)
            if nd<D.get(v,1e18): D[v]=nd;prev[v]=(u,i);heapq.heappush(Q,(nd,v))
    P=[b];I=[]
    while P[-1]!=a: u,i=prev[P[-1]];P.append(u);I.append(i)
    return P[::-1],I[::-1]
A=near(-4775,-11400);M=near(-5232,-7679);B=near(5053,9183);C=near(6500,9400)
P1,I1=route(A,M);P2,I2=route(M,B,ban=('e0123','6d2a5','daaec','cc01d'));P3,I3=route(B,C)
P=P1+P2[1:]+P3[1:];I=I1+I2+I3
seq=[];[seq.append(i) for i in I if not seq or seq[-1]!=i]; print('features',[i[:6] for i in seq])
p=np.array([xy(q) for q in P]);L=np.r_[0,np.hypot(*np.diff(p,axis=0).T).cumsum()];print('raw length',L[-1],'pts',len(p))
# smooth
ds=2.0;u=np.arange(0,L[-1],ds);X=np.interp(u,L,p[:,0]);Z=np.interp(u,L,p[:,1]);X=G1(X,14,mode='nearest');Z=G1(Z,14,mode='nearest')
s=np.r_[0,np.hypot(np.diff(X),np.diff(Z)).cumsum()];S=np.arange(0,s[-1],10.);X,Z=np.interp(S,s,X),np.interp(S,s,Z)
h=np.unwrap(np.arctan2(np.gradient(Z),np.gradient(X)));k=G1(np.gradient(h,10.),2);R=1/np.maximum(abs(k),1e-6);print('length',S[-1],'min radius',R.min().round(),'share R<400',(R<400).mean().round(3),'total turning deg',np.degrees(np.abs(np.diff(h)).sum()).round())
pt=lambda q:float(S[np.argmin(np.hypot(X-q[0],Z-q[1]))])
# tunnels and bridges of the features used
tun=[];bri=[]
for i in seq:
    c,r=geo[i];g=shapely.LineString([xy(q) for q in c])
    for f in r['rail_flags'] or []:
        for v in f['values']:
            if v in('is_tunnel','is_bridge') and f.get('between'):
                a,b=f['between'];q=shapely.ops.substring(g,a,b,normalized=True);cs=list(q.coords);s0,s1=sorted((pt(cs[0]),pt(cs[-1])))
                if min(np.hypot(X-cs[0][0],Z-cs[0][1]))<25: (tun if v=='is_tunnel' else bri).append([round(s0),round(s1),round(q.length)])
tun.sort();bri.sort();print('tunnels',len(tun),tun);print('bridges',len(bri),bri)
lon=X/K+L0;lat=B0-Z/KY
with rasterio.open('/vsicurl/https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N18_00_E073_00_DEM/Copernicus_DSM_COG_10_N18_00_E073_00_DEM.tif') as d:
    from rasterio.windows import from_bounds
    w=from_bounds(73.20,18.60,73.56,19.0,d.transform).round_offsets().round_lengths();dem=d.read(1,window=w).astype(float);tr=d.window_transform(w)
np.save('dl/dem.npy',dem);json.dump(list(tr)[:6],open('dl/dem.json','w'))
from scipy.ndimage import map_coordinates
smp=lambda lo,la:map_coordinates(dem,[(la-tr.f)/tr.e-.5,(lo-tr.c)/tr.a-.5],order=1)
raw=np.min([smp(lon+dx/K,lat+dy/KY) for dx in(-12,0,12) for dy in(-12,0,12)],axis=0)
# profile: weighted smoothing spline, no weight in tunnels / on bridges, then grade limit
W=np.ones(len(S))
for a,b,_ in tun: W[(S>a-25)&(S<b+25)]=1e-4
for a,b,_ in bri: W[(S>a-25)&(S<b+25)]=1e-4
from scipy.sparse import diags;from scipy.sparse.linalg import spsolve
n=len(S);D2=diags([1,-2,1],[0,1,2],shape=(n-2,n));D1=diags([-1,1],[0,1],shape=(n-1,n));lam=3e5
w=W.copy();y=raw.copy()
for it in range(12):
    y=spsolve((diags(w)+lam*(D2.T@D2)).tocsc(),w*raw); w=W/(1+((raw-y)/4)**2)
g=np.diff(y)/10*1000; print('grade range',g.min().round(1),g.max().round(1),'elev start/end/max',y[0].round(),y[-1].round(),y.max().round())
names={'Karjat':(73.32096,18.90997),'Palasdhari':(73.32081,18.88435),'Khandala':(73.37738,18.75465),'Lonavala':(73.40694,18.75037),'Jambrung?':(73.35081,18.85318)}
for nme,q in names.items(): v=xy(q); j=np.argmin(np.hypot(X-v[0],Z-v[1]));print(nme,'s',S[j],'off',np.hypot(X[j]-v[0],Z[j]-v[1]).round(),'elev',y[j].round(1))
for a in range(0,int(S[-1]),1500): j=a//10; print(a,'elev',y[j].round(),'raw',raw[j].round(),'g',(y[min(j+150,n-1)]-y[j]).round()/1.5,end=' | ')
np.savez('dl/line.npz',S=S,X=X,Z=Z,y=y,raw=raw,h=h,k=k);json.dump(dict(tun=tun,bri=bri),open('dl/line.json','w'))
