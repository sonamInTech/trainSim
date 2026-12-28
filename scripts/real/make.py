# One real line from map data, start to finish:  make.py <id> <step>   (see README.md)
#   rail   joins the track pieces of the map from the first station to the last, finds stations, tunnels, bridges and the level
#   land   everything round it, packed in sections of about 12 km
import sys,os,glob,json,time,base64,gzip,re,collections,heapq,io,numpy as np,shapely,shapely.ops,shapely.affinity,rasterio,rasterio.windows,rasterio.enums,rasterio.errors,requests,mgrs
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from ov import fetch
import pyarrow as pa,pyarrow.compute as pc,pyarrow.parquet as pq
from concurrent.futures import ThreadPoolExecutor as TP
from scipy.ndimage import gaussian_filter,gaussian_filter1d as G1,map_coordinates,minimum_filter
from scipy.spatial import cKDTree
from scipy.sparse import diags;from scipy.sparse.linalg import splu
from rasterio.windows import from_bounds
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',GDAL_HTTP_MAX_RETRY='4',GDAL_HTTP_RETRY_DELAY='1',VSI_CACHE='TRUE',GDAL_NUM_THREADS='2')
from make_lines import LINES
ID,STEP=sys.argv[1:3];C=LINES[ID];W=f'work/{ID}/';os.makedirs(W,exist_ok=True);la=np.array([q[0] for q in C['way']]);lo=np.array([q[1] for q in C['way']])
LA0,LO0=round(float((la.min()+la.max())/2),3),round(float((lo.min()+lo.max())/2),3);KX=np.cos(np.radians(LA0))*111320;KY=110650
xy=lambda q:np.c_[(np.asarray(q)[:,0]-LO0)*KX,-(np.asarray(q)[:,1]-LA0)*KY];toLon=lambda x:np.asarray(x)/KX+LO0;toLat=lambda z:LA0-np.asarray(z)/KY
def cached(name,f):
    p=W+name+'.parquet'
    if not os.path.exists(p): T=f();pq.write_table(T,p)
    return pq.read_table(p)
vals=lambda r,k='rail_flags':[(v,q.get('between') or [0,1]) for q in (r[k] or []) for v in q['values']]
DEMS={}
def dem(lon,lat):  # heights at points (degrees)
    lon,lat=np.asarray(lon),np.asarray(lat);out=np.zeros(lon.shape)
    for a in np.unique(np.floor(lat)):
        for o in np.unique(np.floor(lon)):
            m=(np.floor(lat)==a)&(np.floor(lon)==o)
            if not m.any(): continue
            k=(int(a),int(o))
            if k not in DEMS:
                n=f'Copernicus_DSM_COG_10_N{k[0]:02d}_00_E{k[1]:03d}_00_DEM';d=rasterio.open(f'/vsicurl/https://copernicus-dem-30m.s3.amazonaws.com/{n}/{n}.tif')
                w=from_bounds(max(k[1],BOX[0]),max(k[0],BOX[1]),min(k[1]+1,BOX[2]),min(k[0]+1,BOX[3]),d.transform).round_offsets().round_lengths();DEMS[k]=(d.read(1,window=w).astype(np.float32),d.window_transform(w))
            A,t=DEMS[k];out[m]=map_coordinates(A,[(lat[m]-t.f)/t.e-.5,(lon[m]-t.c)/t.a-.5],order=1,mode='nearest')
    return out
PAD=.16;BOX=(lo.min()-PAD,la.min()-PAD,lo.max()+PAD,la.max()+PAD)
def rail():
    pad=.05;bx=(lo.min()-pad,la.min()-pad,lo.max()+pad,la.max()+pad)
    if ID=='konkan': bx=(73.28,15.85,73.92,17.05)
    T=cached('rail',lambda:(lambda t:t.filter(pc.equal(t['subtype'],'rail')))(fetch('transportation','segment',bx,['id','geometry','subtype','class','names','rail_flags']))).to_pylist()
    I=cached('stn',lambda:(lambda t:t.filter(pc.is_in(t['class'],pa.array(['railway_station','railway_halt','halt','station']))))(fetch('base','infrastructure',bx,['geometry','class','names']))).to_pylist()
    adj=collections.defaultdict(list);geo={};bad={'is_abandoned','is_under_construction','is_disused'}
    for r in T:
        F={v for v,b in vals(r) if b==[0,1]}
        if F&bad: continue
        c=[(round(x,7),round(y,7)) for x,y in shapely.from_wkb(r['geometry']).coords];p=xy(c);geo[r['id']]=(c,r)
        k=1.0 if (r['names'] or {}).get('primary') else 1.04
        for i in range(len(c)-1):
            d=float(np.hypot(*(p[i+1]-p[i])))
            if d<.01: continue
            adj[c[i]].append((c[i+1],d,k,r['id']));adj[c[i+1]].append((c[i],d,k,r['id']))
    N=list(adj);P=xy(N);tree=cKDTree(P);pos=dict(zip(N,P))
    def go(srcs,dst):  # over directed pieces, never through a sharp corner
        Q=[];D={};prev={}
        for a in srcs:
            for b,d,k,i in adj[a]: Q.append((d*k,a,b,i));D[(a,b)]=d*k
        heapq.heapify(Q);dst=set(dst)
        while Q:
            w,a,b,i=heapq.heappop(Q)
            if w>D.get((a,b),1e18)+1e-6: continue
            if b in dst:
                e=(a,b);out=[b]
                while e: out.append(e[0]);e=prev.get(e)
                return out[::-1],w
            u=pos[b]-pos[a];ul=np.hypot(*u)
            for c,d,k,j in adj[b]:
                v=pos[c]-pos[b];co=(u@v)/(ul*np.hypot(*v)+1e-9)
                if c==a or co<.80: continue
                nw=w+d*k+(1-co)*400+(0 if i==j else .5)
                if nw<D.get((b,c),1e18): D[(b,c)]=nw;prev[(b,c)]=(a,b);heapq.heappush(Q,(nw,b,c,j))
        return None,None
    way=xy([(o,a) for a,o in C['way']]);full=[]
    near=lambda q,r:[N[i] for i in tree.query_ball_point(q,r)]
    for i in range(len(way)-1):
        s=[full[-1]] if full else (near(way[i],260) or near(way[i],900))
        for R in (160,420,900):
            path,w=go(s,near(way[i+1],R))
            if path: break
        print('leg',i,len(path) if path else None,None if w is None else round(w/1000,1),'km',flush=True)
        if not path: raise SystemExit('no way through')
        if full:  # keep going the same direction at the joint
            pass
        full+=path[1:] if full else path
    # run on beyond both ends
    def extend(p,L):
        d=0
        while d<L:
            a,b=p[-2],p[-1];u=pos[b]-pos[a];best=None
            for c,l,k,j in adj[b]:
                v=pos[c]-pos[b];co=(u@v)/(np.hypot(*u)*np.hypot(*v)+1e-9)
                if c!=a and co>.8 and (best is None or co-k>best[0]): best=(co-k,c,l)
            if not best: break
            p.append(best[1]);d+=best[2]
        return p
    full=extend(full,C['after']);full=extend(full[::-1],C['before'])[::-1]
    p=np.array([pos[q] for q in full]);L=np.r_[0,np.hypot(*np.diff(p,axis=0).T).cumsum()];u=np.arange(0,L[-1],2.);sg=14 if ID!='kashmir' else 12
    X,Z=[G1(np.interp(u,L,p[:,i]),sg,mode='nearest') for i in(0,1)];s=np.r_[0,np.hypot(np.diff(X),np.diff(Z)).cumsum()];S=np.arange(0,s[-1],10.)
    if C.get('cut'): S=S[S<=C['cut']]
    if len(S)%2==0: S=S[:-1]
    X,Z=np.interp(S,s,X),np.interp(S,s,Z);n=len(S);tr=cKDTree(np.c_[X,Z])
    # flags of the pieces used, as stretches of the line
    used=collections.defaultdict(list)
    for a,b in zip(full,full[1:]):
        for c,d,k,i in adj[a]:
            if c==b: used[i].append(a);break
    mark={'is_tunnel':np.zeros(n,bool),'is_bridge':np.zeros(n,bool)}
    for i in used:
        c,r=geo[i];g=shapely.LineString(xy(c))
        for v,(a,b) in vals(r):
            if v in mark:
                q=np.array(shapely.ops.substring(g,a,b,normalized=True).segmentize(8).coords)
                if len(q)<2: continue
                d,j=tr.query(q);j=j[d<9]
                if len(j)>1: mark[v][j.min():j.max()+1]=True if j.max()-j.min()<len(q)*3+8 else mark[v][j.min():j.max()+1]
    def runs(m,gap,least=0):
        out=[];i=0
        while i<n:
            if m[i]:
                j=i
                while j+1<n and m[j+1]: j+=1
                if out and S[i]-out[-1][1]<gap: out[-1][1]=int(S[j])
                else: out.append([int(S[i]),int(S[j])])
                i=j
            i+=1
        return [r for r in out if r[1]-r[0]>=least]
    tun=runs(mark['is_tunnel'],45,30);bri=runs(mark['is_bridge'],25)
    lon,lat=toLon(X),toLat(Z);raw=G1(dem(lon,lat),1.5);WT=np.ones(n)
    for a,b in tun+bri: WT[(S>a-25)&(S<b+25)]=1e-4
    st=[]
    for r in I:
        nm=(r['names'] or {}).get('primary');q=shapely.from_wkb(r['geometry']).centroid;d,j=tr.query(xy([(q.x,q.y)])[0])
        if not nm or d>230: continue
        com=dict((r['names'] or {}).get('common') or []);st.append(dict(name=nm,hi=com.get('hi'),pa=com.get('pa'),mr=com.get('mr'),en=com.get('en'),s=int(S[j]),off=int(d),cls=r['class'],lat=round(q.y,5),lon=round(q.x,5)))
    st.sort(key=lambda q:q['s']);o=[]
    for q in st:
        if o and q['s']-o[-1]['s']<450: 
            if q['off']<o[-1]['off'] and not o[-1]['hi']: o[-1]=q
            continue
        o.append(q)
    st=o;gm=C['grade']/1000;hi=np.full(n-1,gm);lw=-hi.copy()
    if ID=='bhor': lw[:]=-.012
    for q in st: m=(S[:-1]>q['s']-420)&(S[:-1]<q['s']+420);fg=.010 if C['grade']>12 else .004;hi[m]=np.minimum(hi[m],fg);lw[m]=np.maximum(lw[m],-fg)
    D2=diags([1,-2,1],[0,1,2],shape=(n-2,n));D1=diags([-1,1],[0,1],shape=(n-1,n))/10;lam=3e5;rho=4e6;z=np.zeros(n-1);uu=z.copy();y=raw.copy()
    for it in range(360):
        if it%40==0: w=WT/(1+((raw-y)/5)**2) if it else WT;A=splu((diags(w)+lam*(D2.T@D2)+rho*(D1.T@D1)).tocsc())
        y=A.solve(w*raw+rho*(D1.T@(z-uu)));g=D1@y;z=np.clip(g+uu,lw,hi);uu+=g-z
    y=y+(1.0 if gm<.01 else 0.3) # the line lies on a low bank in the plains
    inT=np.zeros(n,bool)
    for a,b in tun: inT|=(S>a-20)&(S<b+20)
    fill=[r for r in runs((y-raw>8.5)&~inT,20) if r[1]-r[0]>=20 and not any(a-60<r[1] and b+60>r[0] for a,b in bri)]
    h=np.unwrap(np.arctan2(np.gradient(Z),np.gradient(X)));k=np.abs(G1(np.gradient(h,10.),2));R=1/np.maximum(k,1e-6)
    print(ID,'length',S[-1],'min R',int(R.min()),'grade',(np.diff(y)*100).min().round(1),(np.diff(y)*100).max().round(1),'elev',y.min().round(),y.max().round(),'fit',np.sqrt(((y-raw)[WT>.5]**2).mean()).round(1));print('tunnels',len(tun),sum(b-a for a,b in tun),tun[:40]);print('bridges',len(bri),bri[:60]);print('fill',fill)
    print('stations',[(q['name'],q['hi'],q['s'],q['off']) for q in st])
    slow=runs(R<420,300,60);np.savez(W+'line.npz',S=S,X=X,Z=Z,y=y,raw=raw,h=h);json.dump(dict(tun=tun,bri=bri,fill=fill,st=st,slow=[(a,b,int(R[int(a/10):int(b/10)+1].min())) for a,b in slow]),open(W+'line.json','w'),ensure_ascii=False)
Q=3840;SEC=12000
def b64(b): return base64.b64encode(gzip.compress(b,9)).decode()
def planes(a): b=np.frombuffer(a.astype('<i2').tobytes(),np.uint8).reshape(-1,2).T.tobytes();return b64(b)
KIND=dict(industrial=1,school=2,temple=3,mosque=4,gurdwara=5,church=6,hospital=7,hotel=8,shop=9,fuel=10,office=11,railway=12,college=13,farm=14,brickworks=15)
def kindOf(t):
    t=(t or '').lower()
    for k,ws in (('gurdwara',('gurdwara','sikh')),('temple',('temple','hindu','mandir','jain','buddhist')),('mosque',('mosque','muslim')),('church',('church','cathedral','christian')),('college',('college','university')),('school',('school','kindergarten','education')),('hospital',('hospital','clinic','medical_center')),('hotel',('hotel','resort','accommodation','lodge','guest_house')),('fuel',('gas_station','fuel')),('railway',('train_station','railway')),('industrial',('industrial','warehouse','factory','manufactur','works','mill','plant','hangar','storage_tank','silo')),('office',('office','bank','government','townhall','police','commercial')),('shop',('retail','shop','store','supermarket','market','restaurant','mall')),('farm',('farm','barn','greenhouse','agricultur'))):
        if any(w in t for w in ws): return KIND[k]
    return 0
BAND={'43RDR':'43SDR','43RER':'43SER','43QCT':'43PCT'} # tiles across a zone border bear the name of the other side
def scene(tile,season):
    tile=BAND.get(tile,tile)
    f=W+'scenes.json';J=json.load(open(f)) if os.path.exists(f) else {}
    if tile in J: return J[tile]
    U='https://sentinel-cogs.s3.us-west-2.amazonaws.com/';z,b,g=str(int(tile[:-3])),tile[-3],tile[-2:];best=None;alls=[]
    y0,m0,y1,m1=season
    for y,m in ((y0,m0),(y1,m1),(str(int(y0)-1),m0),(str(int(y1)-1),m1)):
        p=f'sentinel-s2-l2a-cogs/{z}/{b}/{g}/{y}/{m}/';t=requests.get(U,params={'list-type':2,'prefix':p,'delimiter':'/'},timeout=30).text
        for pre in re.findall(r'<Prefix>([^<]+/S2[^<]+)/</Prefix>',t):
            n=pre.split('/')[-1]
            try: q=requests.get(U+pre+'/'+n+'.json',timeout=30).json()['properties']
            except Exception: continue
            c=q.get('eo:cloud_cover',100);nd=q.get('s2:nodata_pixel_percentage',q.get('sentinel:data_coverage') and 100-q['sentinel:data_coverage'] or 0);v=c+nd*1.5
            alls.append((v,U+pre+'/TCI.tif',c,nd))
            if best is None or v<best[0]: best=alls[-1]
        if best and best[0]<6 and best[3]<1: break
    J=json.load(open(f)) if os.path.exists(f) else {};best=sorted(alls)[:1]+([q for q in sorted(alls,key=lambda q:q[2]+q[3]*.4) if q[1]!=min(alls)[1]][:3] if alls and min(alls)[3]>.5 else []) if alls else None;J[tile]=best;json.dump(J,open(f,'w'));print('scene',tile,best,flush=True);return best
def sat(xs,zs):  # satellite colours on game axes, 0..1
    from rasterio.warp import transform as wt
    lon,lat=np.meshgrid(toLon(xs),toLat(zs));out=np.zeros(lon.shape+(3,),np.float32);m=mgrs.MGRS();need=collections.defaultdict(list);sz=lon.shape
    # which picture tile covers what: asked on a coarse net
    st=max(1,min(sz)//24);code=np.empty(sz,object);ii=np.arange(0,sz[0],st);jj=np.arange(0,sz[1],st)
    for i in ii:
        for j in jj: code[i:i+st,j:j+st]=m.toMGRS(lat[i,j],lon[i,j],MGRSPrecision=0)
    for t in set(code.ravel()):
        sc=scene(t,C['season'])
        if not sc: continue
        k=code==t
        for one in sc:
          hole=k&(out.sum(-1)<.02)
          if not hole.any(): break
          for go in range(3):
            try:
                with rasterio.open('/vsicurl/'+one[1]) as d:
                    X,Y=(np.array(v) for v in wt('EPSG:4326',d.crs,lon[hole],lat[hole]));w=from_bounds(X.min()-60,Y.min()-60,X.max()+60,Y.max()+60,d.transform).round_offsets().round_lengths().intersection(rasterio.windows.Window(0,0,d.width,d.height))
                    res=abs(xs[1]-xs[0]);f=max(1,res/10);A=d.read(window=w,out_shape=(3,max(1,int(w.height/f)),max(1,int(w.width/f))),resampling=rasterio.enums.Resampling.average).astype(np.float32)/255;tr=d.window_transform(w)*rasterio.Affine.scale(w.width/A.shape[2],w.height/A.shape[1])
                    r=(Y-tr.f)/tr.e-.5;c=(X-tr.c)/tr.a-.5
                    for q in range(3): out[...,q][hole]=map_coordinates(A[q],[r,c],order=1,mode='nearest')
                break
            except Exception as e: err=e;time.sleep(1.5)
          else: print('sat failed',t,err)
    return out
def webp(a,q):
    from PIL import Image
    b=io.BytesIO();Image.fromarray(np.round(np.sqrt(np.clip(a,0,1))*255).astype(np.uint8)).save(b,'WEBP',quality=q,method=6);return base64.b64encode(b.getvalue()).decode()
def cover(xs,zs):
    lon,lat=toLon(xs),toLat(zs);out=np.zeros((len(zs),len(xs)),np.uint8)
    for a in {int(np.floor(v/3)*3) for v in lat}:
        for o in {int(np.floor(v/3)*3) for v in lon}:
            i=np.where(np.floor(lat/3)*3==a)[0];j=np.where(np.floor(lon/3)*3==o)[0]
            with rasterio.open(f'/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N{a:02d}E{o:03d}_Map.tif') as d:
                w=from_bounds(max(o,lon[j].min()-.0005),max(a,lat[i].min()-.0005),min(o+3,lon[j].max()+.0005),min(a+3,lat[i].max()+.0005),d.transform).round_offsets().round_lengths();f=max(1,int(abs(xs[1]-xs[0])/40)) if len(xs)>1 else 1;A=d.read(1,window=w,out_shape=(max(1,int(w.height//f)),max(1,int(w.width//f))));tr=d.window_transform(w)*rasterio.Affine.scale(w.width/A.shape[1],w.height/A.shape[0])
            r=np.clip(((lat[i]-tr.f)/tr.e).astype(int),0,A.shape[0]-1);c=np.clip(((lon[j]-tr.c)/tr.a).astype(int),0,A.shape[1]-1);out[np.ix_(i,j)]=A[np.ix_(r,c)]
    return out//10
RC=dict(motorway=0,trunk=1,primary=1,secondary=2,tertiary=2,residential=3,unclassified=3,living_street=3,service=4,track=4)
def section(k,L,SQ):
    t0=time.time();S,X,Z=L['S'],L['X'],L['Z'];T=cKDTree(np.c_[X,Z]);h0=float(L['y'][0]);sq=[q for q in SQ if q[2]==k];ox,oz=round(float(X[min(len(X)-1,int((k+.5)*SEC/10))])),round(float(Z[min(len(X)-1,int((k+.5)*SEC/10))]))
    box=(min(q[0] for q in sq)*Q,min(q[1] for q in sq)*Q,(max(q[0] for q in sq)+1)*Q,(max(q[1] for q in sq)+1)*Q);m=(S>=k*SEC-300)&(S<=(k+1)*SEC+300);lb=shapely.LineString(np.c_[X[m],Z[m]]);near=lb.buffer(2700,quad_segs=4);nb=near.bounds;ll=lambda b:(toLon(b[0]),toLat(b[3]),toLon(b[2]),toLat(b[1]))
    H=np.zeros((len(sq),131,131));Cv=np.zeros((len(sq),192,192),np.uint8);sa=np.zeros((len(sq)*384,384,3),np.float32)
    whole=box;gx=np.arange(whole[0]-60,whole[2]+61,30.);gz=np.arange(whole[1]-60,whole[3]+61,30.);lo_,la_=np.meshgrid(toLon(gx),toLat(gz));DM=dem(lo_,la_)-h0
    low=gaussian_filter(minimum_filter(DM,5),5);LV=lambda x,z:map_coordinates(low,[(np.asarray(z)-gz[0])/30,(np.asarray(x)-gx[0])/30],order=1,mode='nearest')
    for i,(a,b,_) in enumerate(sq):
        c0=int(round((a*Q-30-gx[0])/30));r0=int(round((b*Q-30-gz[0])/30));H[i]=DM[r0:r0+131,c0:c0+131];Cv[i]=cover(a*Q+10+20*np.arange(192.),b*Q+10+20*np.arange(192.));sa[i*384:(i+1)*384]=sat(a*Q+5+10*np.arange(384.),b*Q+5+10*np.arange(384.))
    sat0=len(sa) and float(sa.mean())
    # water
    wb=(box[0]-200,box[1]-200,box[2]+200,box[3]+200);R=fetch('base','water',ll(wb),['geometry','subtype','class','names']);R=R.to_pylist() if R else [];polys=[]
    for r in R:
        g=shapely.from_wkb(r['geometry']);n=(r['names'] or {}).get('primary');c=r['class']
        if c in('ocean','sea') : continue
        if 'Polygon' in g.geom_type:
            for e in (g.geoms if 'Multi' in g.geom_type else [g]):
                p=shapely.Polygon(xy(e.exterior.coords),[xy(i.coords) for i in e.interiors if len(i.coords)>8])
                if p.area>1200 and c not in('swimming_pool','fountain'): polys.append((p.buffer(0),'l' if c not in('river','stream','canal') else 'r',n))
        elif 'Line' in g.geom_type and c in('river','canal'):
            for e in (g.geoms if 'Multi' in g.geom_type else [g]):
                if len(e.coords)>1: polys.append((shapely.LineString(xy(e.coords)).buffer(11 if c=='river' else 8,cap_style='flat'),'c' if c=='canal' else 'r',n))
    from rasterio.features import rasterize
    wat=[];masks=[[] for _ in sq]
    for p,ty,n in polys:
        if not p.is_valid: p=shapely.make_valid(p)
        lv=None
        if ty=='l':
            e=np.array((max(p.geoms,key=lambda q:q.area) if hasattr(p,'geoms') else p).exterior.coords);v=map_coordinates(DM,[(e[:,1]-gz[0])/30,(e[:,0]-gx[0])/30],order=1,mode='nearest');lv=float(np.percentile(v,25))-.4
        big=p.buffer(9 if ty!='c' else 3).simplify(4 if p.area>2e5 else 2)
        for i,(a,b,_) in enumerate(sq):
            cell=shapely.box(a*Q,b*Q,(a+1)*Q,(b+1)*Q)
            if not big.intersects(cell): continue
            masks[i].append(p.buffer(3))
            if lb.distance(cell)>9000: continue
            for e in getattr(big.intersection(cell),'geoms',[big.intersection(cell)]):
                if e.geom_type!='Polygon' or e.area<500: continue
                if e.area>3e5: e=e.segmentize(260)
                rings=[np.array(e.exterior.coords)[:-1]]+[np.array(q.coords)[:-1] for q in e.interiors if shapely.Polygon(q).area>2500]
                o=[]
                for q in rings: y=np.full(len(q),lv) if lv is not None else LV(q[:,0],q[:,1])-(1.0 if ty=='r' else .7);o.append(np.c_[np.round(q[:,0]-ox),np.round(q[:,1]-oz),np.round(y*10)].astype(int).ravel().tolist())
                wat.append([ty,n,o])
    for i,(a,b,_) in enumerate(sq):
        if masks[i]:
            wm=rasterize([(shapely.affinity.scale(p,1,-1,origin=(0,0)),1) for p in masks[i]],out_shape=(192,192),transform=rasterio.Affine(20,0,a*Q,0,-20,-b*Q),all_touched=False);Cv[i]=np.where(wm>0,8,np.where(Cv[i]==8,6 if not masks[i] else 3,Cv[i]))
    # buildings and what they are
    lbx=ll(nb);cols=['id','geometry','class','num_floors','height'];B=fetch('buildings','building',lbx,cols);PL=fetch('places','place',lbx,['geometry','taxonomy','names','confidence']);LU=fetch('base','land_use',lbx,['geometry','class','subtype','names']);INF=fetch('base','infrastructure',lbx,['geometry','class','names'])
    # every map object belongs to the stretch of line it is nearest to
    mine=lambda d,j:(S[j]>=k*SEC)&(S[j]<(k+1)*SEC)|((k==0)&(S[j]<SEC))|((k==KN-1)&(S[j]>=k*SEC))
    bi=np.zeros((0,5),np.int16);fac=[];pts=[]
    G=shapely.from_wkb(B['geometry'].to_pylist());ct=shapely.centroid(G);cx=xy(np.c_[shapely.get_x(ct),shapely.get_y(ct)]);d,j=T.query(cx);ar=shapely.area(G)*KX*KY
    keep=(d<2600)&mine(d,j)&(ar>np.where(d<400,14,np.where(d<900,38,np.where(d<1600,85,170))));o=np.where(keep)[0]
    if len(o)>10500: sc=ar[o]/(1+(d[o]/350)**2.2);o=o[np.argsort(-sc)[:10500]]
    env=shapely.oriented_envelope(shapely.transform(G[o],lambda q:xy(q)));cs=[np.array(e.exterior.coords) if e.geom_type=='Polygon' else None for e in env];ok=np.array([c is not None and len(c)>=5 for c in cs]);o=o[ok];cs=np.array([c[:5] for c in cs if c is not None and len(c)>=5])
    if len(o):
        e1=cs[:,1]-cs[:,0];e2=cs[:,2]-cs[:,1];l1=np.hypot(*e1.T);l2=np.hypot(*e2.T);sw=l1<l2;e1[sw]=e2[sw];l1,l2=np.where(sw,l2,l1),np.where(sw,l1,l2);f=np.minimum(1,ar[o]/(l1*l2+1e-6));f=np.where(f<.8,np.sqrt(f),1);c=cs[:,:4].mean(1);an=np.arctan2(e1[:,1],e1[:,0])%np.pi
        kd=np.array([kindOf(v) for v in B['class'].take(pa.array(o)).to_pylist()]);fl=np.array([min(40,int(a or (b/3.2 if b else 0))) for a,b in zip(B['num_floors'].take(pa.array(o)).to_pylist(),B['height'].take(pa.array(o)).to_pylist())]);bt=cKDTree(c)
        if LU:
            for r in LU.to_pylist():
                q=kindOf(r['class']) or (1 if r['class'] in('industrial','works','quarry') else 0);g=shapely.from_wkb(r['geometry'])
                if q not in(1,2,7,13) or 'Polygon' not in g.geom_type: continue
                g=shapely.transform(g,lambda v:xy(v));shapely.prepare(g);w=shapely.contains_xy(g,c[:,0],c[:,1]);kd[w&(kd==0)]=q
                e=g.centroid;dd,jj=T.query((e.x,e.y))
                if q==1 and dd<2200 and mine(dd,jj) and g.area>4000: r2=g.minimum_rotated_rectangle;z4=np.array(r2.exterior.coords);u=z4[1]-z4[0];v=z4[2]-z4[1];fac.append([round(e.x-ox),round(e.y-oz),round(float(np.hypot(*u))),round(float(np.hypot(*v))),round(float(np.arctan2(u[1],u[0])),3),(r['names'] or {}).get('primary'),r['class'],int(w.sum())])
        if PL:
            for r in PL.to_pylist():
                q=kindOf((' '.join((r['taxonomy'] or {}).get('hierarchy') or []) or (r['taxonomy'] or {}).get('primary')));nm=(r['names'] or {}).get('primary');g=shapely.from_wkb(r['geometry']);x=xy([(g.x,g.y)])[0];dd,jj=T.query(x)
                if dd>1200 or not mine(dd,jj) or (r['confidence'] or 0)<.45: continue
                b_,i=bt.query(x)
                if q and b_<16 and kd[i] in(0,9): kd[i]=q
                if q in(1,2,3,4,5,6,7,8,10,13) : pts.append([q,round(x[0]-ox),round(x[1]-oz),nm,0 if b_<22 else 1])
        bi=np.zeros((len(o),5),np.int16);bi[:,0]=np.round((c[:,0]-ox)*2);bi[:,1]=np.round((c[:,1]-oz)*2);bi[:,2]=np.clip(np.round(l1*f),3,255).astype(int)-128;bi[:,3]=np.clip(np.round(l2*f*4),8,1000)+(np.round(an/np.pi*31).astype(int)%32)*1024-16384;bi[:,4]=kd+fl*32
    if INF:
        IC=dict(power_tower=20,water_tower=21,communication_tower=22,storage_tank=23,silo=24,chimney=25,cooling=26,observation=27,minaret=28,dam=0,mobile_phone_tower=22,mast=22)
        for r in INF.to_pylist():
            q=IC.get(r['class'],0)
            if not q: continue
            e=shapely.from_wkb(r['geometry']).centroid;x=xy([(e.x,e.y)])[0];dd,jj=T.query(x)
            if dd<2600 and mine(dd,jj): pts.append([q,round(x[0]-ox),round(x[1]-oz),(r['names'] or {}).get('primary'),1])
    # roads, and how each meets the line
    RD=fetch('transportation','segment',ll(lb.buffer(5200,quad_segs=2).bounds),['geometry','subtype','class','road_flags']);RD=RD.filter(pc.equal(RD['subtype'],'road')).to_pylist();rd=[];cross=[];full=shapely.LineString(np.c_[X,Z])
    for r in RD:
        if r['class'] not in RC: continue
        q=RC[r['class']];g=shapely.LineString(xy(shapely.from_wkb(r['geometry']).coords));fl_=vals(r,'road_flags');mid=g.interpolate(.5,normalized=True);dd,jj=T.query((mid.x,mid.y))
        if not mine(dd,jj) or any(v=='is_tunnel' and b==[0,1] for v,b in fl_) or g.length<20: continue
        dm=T.query(np.array(g.segmentize(60).coords))[0].min()
        if dm>(5000,3200,2000,900,380)[q]: continue
        i=g.intersection(lb)
        for e in getattr(i,'geoms',[i]):
            if e.is_empty or e.geom_type!='Point' or q>3 and r['class']!='track': continue
            u=g.project(e)/g.length;over=any(v=='is_bridge' and b[0]-.01<=u<=b[1]+.01 for v,b in fl_);under=any(v=='is_tunnel' and b[0]-.01<=u<=b[1]+.01 for v,b in fl_);p2=g.interpolate(min(g.length,g.project(e)+4));p1=g.interpolate(max(0,g.project(e)-4));cross.append([round(float(full.project(e))),q,2 if over else 1 if under else 0,round(e.x-ox),round(e.y-oz),round(float(np.arctan2(p2.y-p1.y,p2.x-p1.x)),2)])
        c_=np.array(g.simplify(1.3 if q<4 else 2.2).coords);rd.append([q]+np.round(c_-[ox,oz]).astype(int).ravel().tolist())
    D=dict(k=k,o=[ox,oz],sq=[[a,b] for a,b,_ in sq],h=planes(np.diff(np.round(H*4).astype(np.int32),axis=2,prepend=0)),c=b64(Cv.tobytes()),sat=webp(sa,58),bn=len(bi),b=b64(bi.astype('<i2').tobytes()),fac=fac,pts=pts,roads=rd,cross=cross,water=wat)
    s=json.dumps(D,separators=(',',':'),ensure_ascii=False);OUT=W+'out/';os.makedirs(OUT,exist_ok=True);open(OUT+f's{k}.json','w').write(s)
    print(ID,'section',k,'squares',len(sq),'houses',len(bi),dict(collections.Counter((bi[:,4]%32).tolist())),'fac',len(fac),'pts',len(pts),'roads',len(rd),'cross',[(c[0],c[1],c[2]) for c in cross][:12],'water',len(wat),'MB',round(len(s)/1e6,2),{q:round(len(json.dumps(v))/1e3) for q,v in D.items() if len(json.dumps(v))>3e4},'sat',round(sat0,3),f'{time.time()-t0:.0f}s',flush=True)
KN=0
def land(only=None):
    global KN;L=np.load(W+'line.npz');S,X,Z=L['S'],L['X'],L['Z'];T=cKDTree(np.c_[X,Z]);KN=max(1,round(S[-1]/SEC));SQ=[]
    for a in range(int((X.min()-6000)//Q),int((X.max()+6000)//Q)+1):
        for b in range(int((Z.min()-6000)//Q),int((Z.max()+6000)//Q)+1):
            g=np.stack(np.meshgrid(np.linspace(a*Q,(a+1)*Q,9),np.linspace(b*Q,(b+1)*Q,9)),-1).reshape(-1,2);d,j=T.query(g)
            if d.min()<4300: i=d.argmin() if d.min()>50 else len(g)//2;SQ.append((a,b,int(min(KN-1,S[j[len(g)//2]]//SEC))))
    if only=='far':
        r=180.;xs=np.arange((X.min()-15000)//r*r,X.max()+15000,r);zs=np.arange((Z.min()-15000)//r*r,Z.max()+15000,r);lo_,la_=np.meshgrid(toLon(xs),toLat(zs));global BOX;BOX=(lo_.min()-.01,la_.min()-.01,lo_.max()+.01,la_.max()+.01);DM=gaussian_filter(dem(lo_,la_),.8)-float(L['y'][0]);cv=cover(xs,zs);sa=sat(xs,zs)
        D=dict(datum=round(float(L['y'][0]),2),line=dict(step=20,x=np.round(X[::2]*10).astype(int).tolist(),z=np.round(Z[::2]*10).astype(int).tolist(),y=np.round((L['y'][::2]-L['y'][0])*100).astype(int).tolist()),far=dict(res=180,x0=float(xs[0]),z0=float(zs[0]),w=len(xs),h=len(zs),k=.5,d=planes(np.diff(np.round(DM*2).astype(np.int32),axis=1,prepend=0)),c=b64(cv.tobytes()),sat=webp(sa,62)),n=KN)
        s=json.dumps(D,separators=(',',':'));os.makedirs(W+'out',exist_ok=True);open(W+'out/line.json','w').write(s);print(ID,'far',len(xs),len(zs),'MB',round(len(s)/1e6,2),'squares',len(SQ),'sections',KN);return
    for k in ([int(only)] if only else range(KN)):
        if os.path.exists(W+f'out/s{k}.json') and not only: continue
        for go in range(3):
            try: section(k,L,SQ);break
            except (requests.RequestException,rasterio.errors.RasterioError,OSError) as e: print(ID,k,'again',repr(e)[:160],flush=True);time.sleep(3)
if STEP=='rail': rail()
if STEP=='land': land(sys.argv[3] if len(sys.argv)>3 else None)

if STEP=='sat': # only the pictures again, where a square has none
    L=np.load(W+'line.npz')
    from PIL import Image
    for f in sorted(os.listdir(W+'out')):
        d=json.load(open(W+'out/'+f))
        if f[0]!='s':
            if len(sys.argv)>3: continue
            F=d['far'];xs=F['x0']+F['res']*np.arange(F['w']);zs=F['z0']+F['res']*np.arange(F['h']);F['sat']=webp(sat(xs,zs),62);json.dump(d,open(W+'out/'+f,'w'),separators=(',',':'),ensure_ascii=False);print(ID,'far again',flush=True);continue
        a=(np.asarray(Image.open(io.BytesIO(base64.b64decode(d['sat']))).convert('RGB'))/255.)**2;ch=0
        for i,(x,z) in enumerate(d['sq']):
            if len(sys.argv)>3 or (a[i*384:(i+1)*384].sum(-1)<.012).mean()>.01: a[i*384:(i+1)*384]=sat(x*Q+5+10*np.arange(384.),z*Q+5+10*np.arange(384.));ch+=1
        if ch: d['sat']=webp(a,90 if len(sys.argv)>3 else 72);json.dump(d,open(W+'out/'+f,'w'),separators=(',',':'),ensure_ascii=False);print(ID,f,'pictures again',ch,flush=True)

if STEP=='ponds': # ponds the map does not know, from the land cover of ESA (10 m): added to finished sections. Mithila has one in every village
    from rasterio.features import shapes
    from scipy.ndimage import label
    FS=sorted(glob.glob(W+'out/s*.json'));AL=[json.load(open(f)) for f in FS]
    if any('ponds' in d for d in AL): raise SystemExit('done before: take the sections as `land` made them')
    # the height model sees roofs: a dense town in the plain would stand on a hill. There the ground is taken from the lowest points around,
    # for the whole line at once, or the sections would not meet
    un=lambda t:gzip.decompress(base64.b64decode(t));SQ=[q for d in AL for q in d['sq']];A0=min(q[0] for q in SQ);B0=min(q[1] for q in SQ);DM=np.full(((max(q[1] for q in SQ)+1-B0)*128+3,(max(q[0] for q in SQ)+1-A0)*128+3),np.nan,np.float32);BU=np.zeros(DM.shape,np.float32);u=np.clip((np.arange(131)*30-30)/20,0,191).astype(int)
    for d in AL:
        n=len(d['sq']);h_=np.cumsum(np.frombuffer(np.frombuffer(un(d['h']),np.uint8).reshape(2,-1).T.tobytes(),'<i2').reshape(n*131,131).astype(np.int32),axis=1).reshape(n,131,131)/4;c_=np.frombuffer(un(d['c']),np.uint8).reshape(n,192,192)
        for i,(a,b_) in enumerate(d['sq']): DM[(b_-B0)*128:(b_-B0)*128+131,(a-A0)*128:(a-A0)*128+131]=h_[i];BU[(b_-B0)*128:(b_-B0)*128+131,(a-A0)*128:(a-A0)*128+131]=c_[i][np.ix_(u,u)]==5
    hole=np.isnan(DM);lowest=minimum_filter(np.where(hole,1e3,DM),9);lowest[hole]=0;k_=gaussian_filter((~hole).astype(np.float32),3)+1e-6;lowest=gaussian_filter(np.where(hole,0,lowest),3)/k_+.6;t_=np.clip(gaussian_filter(BU,3)*2.6-.35,0,1);DM=np.where(hole,0,np.minimum(DM,lowest)*t_+DM*(1-t_));del lowest,k_
    for f,d in zip(FS,AL):
        sq=d['sq'];ox,oz=d['o'];n=len(sq);C8=np.frombuffer(un(d['c']),np.uint8).reshape(n,192,192).copy()
        H=np.stack([DM[(b_-B0)*128:(b_-B0)*128+131,(a-A0)*128:(a-A0)*128+131] for a,b_ in sq]);d['h']=planes(np.diff(np.round(H*4).astype(np.int32),axis=2,prepend=0))
        L=np.load(W+'line.npz');T=cKDTree(np.c_[L['X'],L['Z']]);a0=min(q[0] for q in sq);b0=min(q[1] for q in sq);a1=max(q[0] for q in sq)+1;b1=max(q[1] for q in sq)+1;R=np.zeros(((b1-b0)*384,(a1-a0)*384),np.uint8);have=np.zeros_like(R)
        for i,(a,b_) in enumerate(sq): y,x=(b_-b0)*384,(a-a0)*384;R[y:y+384,x:x+384]=cover(a*Q+5+10*np.arange(384.),b_*Q+5+10*np.arange(384.));have[y:y+384,x:x+384]=np.kron(C8[i]==8,np.ones((2,2),np.uint8))
        bh=np.frombuffer(un(d['b']),'<i2').reshape(-1,5);hx=((bh[:,0]/2+ox-a0*Q)/10).astype(int);hz=((bh[:,1]/2+oz-b0*Q)/10).astype(int);ins=(hx>0)&(hz>0)&(hx<R.shape[1]-1)&(hz<R.shape[0]-1);house=np.zeros(R.shape,bool)
        for e in(-1,0,1):
            for g in(-1,0,1): house[hz[ins]+e,hx[ins]+g]=True
        R[house&(R==8)]=0 # no pond where the map has houses
        lab,m=label(R==8);cnt=np.bincount(lab.ravel(),minlength=m+1);old=np.bincount(lab.ravel(),weights=have.ravel(),minlength=m+1);good=(cnt>=11)&(old<cnt*.25);good[0]=False;add=0
        drawn=[shapely.Polygon(xy([(o,a) for a,o in w])).buffer(0) for w in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'drawn.json')))['water'].get(ID,[])] # and those drawn by hand after the satellite picture
        for p in drawn+[shapely.geometry.shape(g).buffer(4).simplify(7).buffer(5,quad_segs=2).buffer(-6,quad_segs=2).simplify(1.6) for g,v in shapes(lab.astype(np.int32),mask=good[lab],transform=rasterio.Affine(10,0,a0*Q,0,10,b0*Q))]:
            if p.is_empty or p.geom_type!='Polygon' or p.area<700: continue
            c=p.representative_point();dd=T.query((c.x,c.y))[0]
            if dd>2600: continue
            i=next((i for i,(a,b_) in enumerate(sq) if a*Q<=c.x<(a+1)*Q and b_*Q<=c.y<(b_+1)*Q),None)
            if i is None: continue
            e=np.array(p.exterior.coords)[:-1];a,b_=sq[i];lv=float(np.percentile(map_coordinates(H[i],[(e[:,1]-b_*Q)/30+1,(e[:,0]-a*Q)/30+1],order=1,mode='nearest'),25))-.4
            rings=[e]+[np.array(q.coords)[:-1] for q in p.interiors if shapely.Polygon(q).area>2500]
            d['water'].append(['l',None,[np.c_[np.round(q[:,0]-ox),np.round(q[:,1]-oz),np.full(len(q),round(lv*10))].astype(int).ravel().tolist() for q in rings]]);add+=1
            for i,(a,b_) in enumerate(sq):
                if not p.intersects(shapely.box(a*Q,b_*Q,(a+1)*Q,(b_+1)*Q)): continue
                k=rasterio.features.rasterize([(shapely.affinity.scale(p,1,-1,origin=(0,0)),1)],out_shape=(192,192),transform=rasterio.Affine(20,0,a*Q,0,-20,-b_*Q));C8[i][k>0]=8
        d['c']=b64(C8.tobytes());d['ponds']=add;json.dump(d,open(f,'w'),separators=(',',':'),ensure_ascii=False);print(ID,os.path.basename(f),'ponds added',add,flush=True)
