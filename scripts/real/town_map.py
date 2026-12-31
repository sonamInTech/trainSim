"""The map round every station of the all-India network, laid out along its railway:  town_map.py <data folder> <work folder> [part/of | codes]
With PLACES=<folder with land_use, land and place.parquet> it writes only <CODE>_place.json: what stands round the station itself.
Reads what fetch_india.py brought. For each station: the running line through it becomes the axis (u metres along, v metres to the right),
everything else is turned into that frame, so the game can lay it beside its own track however that one bends. Writes <work>/<CODE>.json:
heading of the axis, tracks and platforms fitted to the game's yards (as stations.py does for the real lines), side of the building,
footbridges, sidings, houses, water, and the roads chosen and smoothed by roads.py."""
import sys,os,re,json,math,collections,subprocess,numpy as np,pyarrow as pa,pyarrow.parquet as pq,shapely,shapely.ops
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter1d as G1,maximum_filter1d as MX,minimum_filter1d as MN
HERE=os.path.dirname(os.path.abspath(__file__));IN,WK=sys.argv[1:3];os.makedirs(WK,exist_ok=True)
ST=json.load(open(HERE+'/../../www/js/data/stations.json'))['stations'];PIN=json.load(open(HERE+'/pins.json'));KY=110650;V=640
if len(sys.argv)>3:
    if '/' in sys.argv[3]: a,b=map(int,sys.argv[3].split('/'));ST=ST[a::b]
    else: ST=[s for s in ST if s['code'] in sys.argv[3].split(',')]
DS=[round(i//2*17.3+i%2*5.3,2) for i in range(26)] # www/js/world/stationTracks.js
PLAT=json.load(open(HERE+'/platforms.json')) if os.path.exists(HERE+'/platforms.json') else {} # the real number of platforms: [number, where from]
AT=dict(NDLS=-93.,KGP=23.,GTL=32.) # place of the first line where the fit chose the wrong half of a big yard: read off the satellite picture, so that the building stands at its forecourt
def plats(n,right=0):
    P=[(-9.5,-1.64)]
    if right and n>2 and n%2==0: return plats(n)+[(DS[n-1]+1.64,DS[n-1]+9.5)] if plats(n)[-1][1]<DS[n-1] else plats(n)
    if n==2: return P+[(DS[1]+1.64,DS[1]+8.5)]
    for k in range(1,n,2): P.append((DS[k]+1.64,DS[k+1]-1.64) if k+1<n else (DS[k]+1.64,DS[k]+9.5))
    return P
def table(t):
    T=pq.read_table(f'{IN}/{t}.parquet');b=T['bbox'].combine_chunks();return T,[b.field(c).to_numpy() for c in('xmin','ymin','xmax','ymax')]
TB={t:table(t) for t in('segment','infrastructure','building','water')}
def near(t,box):
    T,(x0,y0,x1,y1)=TB[t];return T.take(np.where((x0<=box[2])&(x1>=box[0])&(y0<=box[3])&(y1>=box[1]))[0]).drop_columns(['bbox'])
flags=lambda q,k:{x for f in(q[k] or []) for x in f['values']}
def kindOf(c,s):
    t=(c or '')+' '+(s or '')
    for k,w in((3,'temple shrine hindu'),(4,'mosque muslim'),(5,'gurdwara sikh'),(6,'church chapel cathedral'),(7,'hospital medical clinic'),(2,'school college university education kindergarten'),(8,'government civic public fire police courthouse library townhall'),(10,'fuel'),(13,'military barracks'),(1,'industrial warehouse factory manufacture hangar storage_tank'),(9,'commercial retail shop supermarket kiosk office hotel')):
        if any(v in t for v in w.split()): return k
    return 0
# ---- what stands round the station itself: its buildings, car parks, bus stands, parks, towers, statues, engines on show. Points and rings [u, v, ...] in metres
PLACES=os.environ.get('PLACES')
if PLACES: TB.update({t:(lambda T:(T,[T['bbox'].combine_chunks().field(c).to_numpy() for c in('xmin','ymin','xmax','ymax')]))(pq.read_table(f'{PLACES}/{t}.parquet')) for t in('land_use','land','place')})
def places(box,F,mid,half):
    out=[];rx=re.compile(r'locomotive|lokomotive|steam engine|train engi|\bengine\b.*\d|^\d+ engine|loco park|toy train$|heritage park$',re.I)
    def add(k,g,name=None,extra=None,lim=430,amin=0,amax=1e9,tol=.6):
        for e in getattr(g,'geoms',[g]):
            if e.is_empty: continue
            if e.geom_type=='Point': q=F(shapely.get_coordinates(e))[0];ring=[q]
            elif e.geom_type=='Polygon':
                q=shapely.Polygon(F(shapely.get_coordinates(e.exterior))).buffer(0)
                if q.is_empty or q.geom_type!='Polygon' or not amin<=q.area<=amax: continue
                ring=shapely.get_coordinates(q.simplify(tol).exterior)[:-1]
            else: continue
            c=np.mean(ring,0)
            if abs(c[0])>lim+200 or abs(c[1]-mid)>half+lim: continue
            out.append([k,name if name and len(name)<60 else None,extra,np.round(np.array(ring),1).ravel().tolist()])
    geo=lambda q:shapely.from_wkb(q['geometry']);nm=lambda q:(q['names'] or {}).get('primary') if 'names' in q else None
    I=dict(parking='P',motorcycle_parking='M',bicycle_parking='C',bus_station='B',water_tower='W',communication_tower='T',fountain='F',artwork='A',toilets='O',drinking_water='D',lighting='L')
    for q in near('infrastructure',box).to_pylist():
        k=I.get(q['class'])
        if not k: continue
        n_=nm(q)
        if k=='A' and n_ and rx.search(n_): k='E'
        add(k,geo(q),n_,lim=600 if k in 'WT' else 430)
    for q in near('building',box).to_pylist():
        if q['class'] in('train_station','roof','transportation'): add('S' if q['class']=='train_station' else 'R' if q['class']=='roof' else 'S2',geo(q),nm(q),[q['num_floors'],round(q['height'],1) if q['height'] else None],lim=300,amin=30,tol=.4)
    U_=dict(park='G',garden='G',playground='Y',pitch='Q',recreation_ground='G',flowerbed='G',plaza='Z',pedestrian='Z',village_green='G',grass='g',stadium='Q',railway='r',grave_yard='g',cemetery='g')
    for q in near('land_use',box).to_pylist():
        k=U_.get(q['class'])
        if k: add(k,geo(q),nm(q),q['class'],lim=520,amin=60,amax=9e4 if k!='r' else 4e6,tol=1.2 if k!='r' else 3)
    for q in near('land',box).to_pylist():
        if q['class']=='tree': add('t',geo(q),lim=300)
    for q in near('place',box).to_pylist():
        n_=nm(q)
        if not n_ or (q['confidence'] or 0)<.35: continue
        if re.search(r'rail coach|coach restaurant|restaurant on wheels',n_,re.I): add('K',geo(q),n_)
        elif rx.search(n_): add('E',geo(q),n_)
    return out
def cum(p): return np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]
def one(st):
    code=st['code'];la,lo=PIN.get(code,[st['lat'],st['lon']]);KX=math.cos(math.radians(la))*111320;pad=1690;box=(lo-pad/KX,la-pad/KY,lo+pad/KX,la+pad/KY)
    xy=lambda g:np.c_[(g[:,0]-lo)*KX,(la-g[:,1])*KY];big=st['category'] in('major_terminal','major_junction','suburban');U=1650 if big else 1300 if st['category']=='medium' else 1000
    seg=near('segment',box).to_pylist();inf=near('infrastructure',box).to_pylist()
    # ---- the running line through the station
    R=[]
    for q in seg:
        if q['subtype']!='rail' or q['class'] in('subway','light_rail','monorail','tram','funicular') or flags(q,'rail_flags')&{'is_abandoned','is_disused','is_under_construction'}: continue
        R.append(xy(shapely.get_coordinates(shapely.from_wkb(q['geometry']))))
    PF=[xy(shapely.get_coordinates(shapely.from_wkb(q['geometry']))) for q in inf if q['class']=='platform'];PF=[p for p in PF if len(p)>1 and np.hypot(*np.ptp(p,axis=0))>70]
    c0=np.zeros(2);m=[p.mean(0) for p in PF if np.hypot(*p.mean(0))<450]
    if m: c0=np.median(m,axis=0)
    if not R: return None,'no track'
    al=shapely.MultiLineString([p for p in R if len(p)>1]);dn=al.distance(shapely.Point(c0))
    if dn>1500: return None,'no track near'
    if dn>40: c0=np.array(shapely.ops.nearest_points(al,shapely.Point(c0))[0].coords[0]) # a halt the map does not know: on the line beside its pin
    PD=[p for p in PF if np.hypot(*(p.mean(0)-c0))<300];PD=max(PD,key=lambda p:np.hypot(*np.ptp(p,axis=0))) if PD else None
    if PD is not None: PD=np.linalg.svd(PD-PD.mean(0),full_matrices=False)[2][0]
    adj=collections.defaultdict(list);K=lambda p:(round(p[0],1),round(p[1],1))
    for i,p in enumerate(R):
        for a,b in zip(p,p[1:]):
            if K(a)!=K(b): adj[K(a)].append((K(b),i));adj[K(b)].append((K(a),i))
    def trace(a,b,L):
        out=[a,b];d=0
        while d<L:
            a,b=out[-2:];h=np.subtract(b,a);back=out[max(0,len(out)-4)];hh=np.subtract(b,back);bst=None
            for c,i in adj[b]:
                if c==a or c in out[-6:]: continue
                w=np.subtract(c,b);l=math.hypot(*w);z=c;s=l;pv=b;q=c # look a little ahead past short pieces
                while s<25:
                    nx=[e for e,_ in adj[q] if e!=pv]
                    if len(nx)!=1: break
                    pv,q=q,nx[0];s+=math.dist(pv,q)
                w2=np.subtract(q,b);co=float(hh@w2)/(math.hypot(*hh)*math.hypot(*w2)+1e-9)
                if float(h@w)/(math.hypot(*h)*l+1e-9)>.8 and co>.85 and (bst is None or co>bst[0]): bst=(co,c)
            if not bst: break
            out.append(bst[1]);d+=math.dist(b,bst[1])
        return out,d
    i,j=min(((i,j) for i,p in enumerate(R) for j in range(len(p)-1)),key=lambda q:shapely.LineString(R[q[0]][q[1]:q[1]+2]).distance(shapely.Point(c0)));h=R[i][j+1]-R[i][j];h/=np.hypot(*h);nr=np.array([-h[1],h[0]]);probe=shapely.LineString([c0-nr*75,c0+nr*75]);cand=[]
    for p in R:
        for a,b in zip(p,p[1:]):
            g=shapely.LineString([a,b])
            if g.length>.2 and g.intersects(probe) and abs((b-a)@h)/g.length>.9:
                f,df=trace(K(a),K(b),2000);r,dr=trace(K(b),K(a),2000);q=np.array(r[::-1][:-2]+f);q=q[np.r_[True,np.hypot(*np.diff(q,axis=0).T)>.05]];off=(np.array(g.intersection(probe).coords[0])-c0)@nr
                t=np.diff(np.unwrap(np.arctan2(*np.diff(q[::1],axis=0).T[::-1])));near_=q[np.hypot(*(q-c0).T)<230];sk=0. # beside the platforms the axis runs along them
                if PD is not None and len(near_)>1: w=near_[-1]-near_[0];sk=abs(w[0]*PD[1]-w[1]*PD[0])/(np.hypot(*w)+1e-9)
                cand.append((min(df,1700)+min(dr,1700)-90*np.abs(t).sum()-2*abs(off)-9000*sk,q))
    if not cand: return None,'no line at the platforms'
    q=max(cand,key=lambda q:q[0])[1];c=cum(q);u=np.arange(0,c[-1],5.);A=np.c_[np.interp(u,c,q[:,0]),np.interp(u,c,q[:,1])];n_=420;a=A[0]-(A[min(12,len(A)-1)]-A[0])/min(12,len(A)-1)*np.arange(n_,0,-1)[:,None];b=A[-1]+(A[-1]-A[-min(13,len(A))])/min(12,len(A)-1)*np.arange(1,n_+1)[:,None];A=np.vstack([a,A,b])
    for sg in(8,14,22,34,50,75,110):
        B=np.c_[G1(A[:,0],sg,mode='nearest'),G1(A[:,1],sg,mode='nearest')];t=np.unwrap(np.arctan2(*np.gradient(B,axis=0).T[::-1]));i0=cKDTree(B).query(c0)[1];w=slice(max(0,i0-(U+100)//5),i0+(U+100)//5);k=np.abs(np.gradient(t))/np.hypot(*np.gradient(B,axis=0).T)
        if k[w].max()<1/950: break
    c=cum(B);u=np.arange(0,c[-1],5.);A=np.c_[np.interp(u,c,B[:,0]),np.interp(u,c,B[:,1])];H=np.gradient(A,axis=0);H/=np.hypot(*H.T)[:,None];T=cKDTree(A);i0=T.query(c0)[1]
    if H[i0][0]<-1e-6: A=A[::-1];H=-H[::-1];T=cKDTree(A);i0=T.query(c0)[1] # the axis runs east
    org=i0*5.
    def sd(p): p=np.atleast_2d(p);_,j=T.query(p);v=p-A[j];return np.c_[j*5.-org+(v*H[j]).sum(1),v[:,1]*H[j,0]-v[:,0]*H[j,1]]
    fine=lambda p,d:shapely.get_coordinates(shapely.segmentize(shapely.LineString(p),d))
    # ---- tracks and platforms, fitted as in stations.py
    rail=[sd(fine(p,6)) for p in R];rail=[p for p in rail if (np.abs(p[:,1])<300).any()]
    def across(x,m=260):
        o=[]
        for p in rail:
            s,d=p.T
            for i in np.where((s[1:]-x)*(s[:-1]-x)<=0)[0]:
                if abs(s[i+1]-s[i])<20 and abs(d[i])<m: o.append(float(d[i]+(d[i+1]-d[i])*((x-s[i])/((s[i+1]-s[i]) or 1))))
        o.sort();r=[]
        for x in o:
            if not r or x-r[-1]>2.2: r.append(x)
        return r
    mp=[q for q in map(sd,PF) if abs(np.median(q[:,1]))<190 and min(q[:,0].max(),420)-max(q[:,0].min(),-420)>60 and np.ptp(q[:,1])<48]
    L=dict(rural_halt=360,small=440,medium=540,suburban=300 if st['zone'] in('CR','WR') else 440,major_junction=600,major_terminal=620)[st['category']];C=0.;main=[(q[:,0].min(),q[:,0].max()) for q in mp if np.ptp(q[:,0])>150]
    if main: # as long as the long platforms of the station, not the short ones of a local or a branch line
        ln=np.array([q[1]-q[0] for q in main]);top=float(np.percentile(ln,70));lg=[q for q,l in zip(main,ln) if l>.8*top];a,e=np.median([q[0] for q in lg]),np.median([q[1] for q in lg]);L=int(np.clip(round((e-a)/20)*20,280,1080));C=float((a+e)/2);C=C if abs(C)<300 else 0.
    L=max(L,520 if big and st['category']!='suburban' else 440 if st['category'] in('medium','suburban') else 340) # the trains of the game are long
    X=[across(C+x) for x in(-120,-60,0,60,120)];tr=[]
    for x in X[2]+X[1]+X[3]:
        if sum(any(abs(x-y)<2.6+abs(i-2)*1.4 for y in q) for i,q in enumerate(X))>=3 and all(abs(x-t)>2.4 for t in tr): tr.append(x)
    tr.sort();g=[min(tr,key=abs)] if tr else [0.];i=tr.index(g[0]) if tr else 0
    pc_=sorted(float((np.percentile(q[:,1],8)+np.percentile(q[:,1],92))/2) for q in mp);pf_=lambda a,b:any(a-3<x<b+3 for x in pc_) # a wide platform may lie between two tracks
    for j in range(i-1,-1,-1):
        if g[0]-tr[j]>(36 if pf_(tr[j],g[0]) else 24): break
        g.insert(0,tr[j])
    for j in range(i+1,len(tr)):
        if tr[j]-g[-1]>(36 if pf_(g[-1],tr[j]) else 24): break
        g.append(tr[j])
    if os.environ.get('SHOW'): print(code,'C',C,'c0',c0,'tr',[round(x) for x in tr],'pf',[(round(float(np.median(q[:,1]))),round(q[:,0].min()),round(q[:,0].max())) for q in mp],[len(x) for x in X])
    known=[]
    for q in mp:
        m=float((np.percentile(q[:,1],8)+np.percentile(q[:,1],92))/2)
        if g[0]-24<m<g[-1]+24 and all(abs(m-x)>5 for x in known): known.append(m)
    known.sort();want=known or [g[0]-5.5]+[(p+q)/2 for p,q in zip(g,g[1:]) if q-p>8.4]+[g[-1]+5.5]
    if known: g=[x for x in g if min(known)-13<x<max(known)+13] or g
    mid=(g[0]+g[-1])/2
    # ---- houses
    hb=near('building',box);G=shapely.from_wkb(hb['geometry'].to_pylist());hc=np.array(hb['class'].to_pylist(),object);hs=np.array(hb['subtype'].to_pylist(),object);HB=[]
    G=shapely.transform(G,lambda p:sd(xy(p)));ar=shapely.area(G);ct=shapely.get_coordinates(shapely.centroid(G));ct=ct if len(ct)==len(G) else np.zeros((len(G),2))
    side=None;why='';stn=[(q,ct[i],ar[i]) for i,q in enumerate(G) if hc[i]=='train_station'] # the building: marked on the map, else the pin, else the longest houses along the platform
    for q,c,a in sorted(stn,key=lambda q:-q[2]/(40+abs(q[1][0]-C))):
        if abs(c[0]-C)<330 and 9<abs(c[1]-mid)<120 and q.bounds[2]-q.bounds[0]>14: side=int(c[1]>mid);why='map';break
    if side is None:
        w=(np.abs(ct[:,0]-C)<150);half=(g[-1]-g[0])/2;lh=[ar[w&((ct[:,1]-mid)*f>half+8)&((ct[:,1]-mid)*f<half+36)].sum() for f in(-1,1)];p=sd(np.zeros((1,2)))[0]
        if abs(p[0]-C)<140 and half+6<abs(p[1]-mid)<130: side=int(p[1]>mid);why='pin'
        elif max(lh)>400 and max(lh)>1.8*min(lh): side=int(lh[1]>lh[0]);why='houses'
        else: side=int(lh[1]>lh[0]) if max(lh) else 0;why='-'
    cap={'major_terminal':10,'major_junction':9,'medium':7,'suburban':6,'small':4,'rural_halt':3}[st['category']];cap=max(min(cap,max(4,len(g)+2)),min(10,len(want)+len(want)//2 if len(known)>4 else 0));best=None;pub=max(2,min(cap,max(st.get('platforms') or 2,len(g) if known else 0)))
    least=min(cap,math.ceil(.7*(st.get('platforms') or 2))) if big else 2
    if code in PLAT: least=cap=pub=PLAT[code][0] # known: only the place of the first line is looked for
    for n in range(least,cap+1):
        D=np.array(DS[:n]);Q=[(p+q)/2 for p,q in plats(n,side)]
        for o in np.arange(g[0]-12,g[-1]+12.1-(DS[n-1] if len(g)>n else 0)*.5,.5):
            t=D+o;m=sum(min(8,min(abs(x-y) for y in g))*.7 for x in t)+sum(min(8,min(abs(x-y) for y in t))*.9 for x in g)+sum(min(8,min(abs(w-q-o) for q in Q)) for w in want)*1.1+sum(3 if min(abs(w-q-o) for w in want)>8 else 0 for q in Q)+abs(n-pub)*(3 if big else 2)+(1.6*min(14,abs((want[-1]-Q[-1]-o) if side else (want[0]-Q[0]-o))) if why!='-' else 0)
            if best is None or m<best[0]-1e-6: best=(m,n,float(o))
    m,n,o=best
    if code in AT: o=AT[code]
    W=DS[n-1]
    # where platform 1 lies: asked of the names of the platforms on the map, else beside the building
    nos=[(float(np.median(sd(xy(shapely.get_coordinates(shapely.from_wkb(q['geometry']))))[:,1])),np.mean([int(x) for x in re.findall(r'\d+',(q['names'] or {}).get('primary') or '') if int(x)<30] or [0])) for q in inf if q['class']=='platform' and re.search(r'\d',(q['names'] or {}).get('primary') or '')]
    nos=[(v,k) for v,k in nos if k and o-14<v<o+W+14];num=int(side)
    if len({k for _,k in nos})>2: num=int(np.corrcoef([v for v,_ in nos],[k for _,k in nos])[0,1]<0)
    at=[]
    for q in seg:
        if q['subtype']!='road' or q['class'] not in('footway','steps','pedestrian','path') or 'is_bridge' not in flags(q,'road_flags'): continue
        p=sd(xy(shapely.get_coordinates(shapely.from_wkb(q['geometry']))));x=float(p[:,0].mean())-C
        if abs(x)<L/2-28 and np.ptp(p[:,0])<32 and p[:,1].max()-p[:,1].min()>8 and p[:,1].max()>g[0]-9 and p[:,1].min()<g[-1]+9: at.append(x)
    at=sorted(round(x) for x in at);k=[]
    for x in at:
        if not k or x-k[-1]>=36: k.append(x)
    at=k[:4];C=round(C);o=round(o,1);Z=np.array([C,0.]) # from here on everything is measured from the middle of the platforms
    if PLACES: return dict(o=o,n=n,side=side,len=L,places=places(box,lambda p:sd(xy(p))-Z,o+W/2,W/2)),'' # only what stands round the station
    rail=[p-Z for p in rail]
    # ---- sidings: tracks that are not of the line itself; those that run on out of sight belong to another line
    runs=[]
    for p in rail:
        s,d=p.T;ok=(np.abs(s)<900)&(np.abs(d-o-W/2)<230)&(np.abs(d)>4.2);i=0
        while i<len(ok):
            if not ok[i]: i+=1;continue
            j=i
            while j+1<len(ok) and ok[j+1]: j+=1
            if j-i>4: runs.append(p[i:j+1])
            i=j+1
    ends=collections.defaultdict(list)
    for i,p in enumerate(runs):
        for e in(0,-1): ends[(round(p[e][0]),round(p[e][1]))].append((i,e))
    out_=lambda p:abs(p[0])>860 or abs(p[1]-o-W/2)>222
    def walk(i,e):
        seen=[i];z=e
        while True:
            p=runs[i];z=-1 if z==0 else 0;h=p[z]-p[1 if z==0 else -2]
            if out_(p[z]): return seen
            bst=None
            for a in(-1,0,1):
                for b in(-1,0,1):
                    for j,f in ends.get((round(p[z][0])+a,round(p[z][1])+b),[]):
                        if j in seen: continue
                        w=runs[j][1 if f==0 else -2]-runs[j][f];cs=float(h@w/(np.hypot(*h)*np.hypot(*w)+1e-9))
                        if cs>.985 and (bst is None or cs>bst[0]): bst=(cs,j,f)
            if not bst: return []
            _,i,z=bst;seen.append(i)
    thru=set()
    for i,p in enumerate(runs):
        for e in(0,-1):
            if out_(p[e]): thru|=set(walk(i,e))
    yard=[np.round(shapely.get_coordinates(shapely.simplify(shapely.LineString(p),.12))*10).astype(int).ravel().tolist() for i,p in enumerate(runs) if i not in thru and np.hypot(*(p[-1]-p[0]))>30]
    # ---- houses as boxes, the ones near the line first
    ct=ct-Z;away=np.abs(ct[:,1]-o-W/2);keep=(np.abs(ct[:,0])<U)&(np.abs(ct[:,1])<V-15)&(ar>np.where(away<220,14,np.where(away<400,30,60)))&(hc!='train_station')&(hc!='roof');ii=np.where(keep)[0];most=3000 if big else 2000 if st['category']=='medium' else 1100
    if len(ii)>most: ii=ii[np.argsort(-ar[ii]/(1+(away[ii]/170)**2.6))[:most]]
    env=shapely.oriented_envelope(G[ii]);cs=[shapely.get_coordinates(e)[:5] for e in env];ok=np.array([len(c)==5 for c in cs],bool);ii=ii[ok];cs=np.array([c for c in cs if len(c)==5]).reshape(-1,5,2)-Z;bi=np.zeros((len(ii),5),np.int16)
    if len(ii):
        e1=cs[:,1]-cs[:,0];e2=cs[:,2]-cs[:,1];l1=np.hypot(*e1.T);l2=np.hypot(*e2.T);sw=l1<l2;e1[sw]=e2[sw];l1,l2=np.where(sw,l2,l1),np.where(sw,l1,l2);f=np.minimum(1,ar[ii]/(l1*l2+1e-6));f=np.where(f<.8,np.sqrt(f),1);c=cs[:,:4].mean(1);an=np.arctan2(e1[:,1],e1[:,0])%np.pi
        RT=cKDTree(np.vstack([p for p in rail if len(p)]));free=RT.query(c)[0]>np.maximum(3.5,l2*f/2+1.5) # nothing on a track
        fl=np.array([min(40,int(a or (b/3.2 if b else 0))) for a,b in zip(hb['num_floors'].take(pa.array(ii)).to_pylist(),hb['height'].take(pa.array(ii)).to_pylist())]);kd=np.array([kindOf(hc[i],hs[i]) for i in ii])
        bi=np.c_[np.round(c*2),np.clip(np.round(l1*f),3,255)-128,np.clip(np.round(l2*f*4),8,1000)+(np.round(an/np.pi*31).astype(int)%32)*1024-16384,kd+fl*32][free].astype(np.int16)
    # ---- water
    wat=[];win=shapely.box(-U,-V,U,V)
    for q in near('water',box).to_pylist():
        g_=shapely.from_wkb(q['geometry']);c=q['class'];nm=(q['names'] or {}).get('primary')
        if c in('swimming_pool','fountain','spring','water_well','wastewater','dam','reservoir_covered'): continue
        if 'Line' in g_.geom_type:
            if c not in('river','canal'): continue
            P=[shapely.LineString(sd(xy(shapely.get_coordinates(shapely.segmentize(e,.0002))))-Z).buffer(10 if c=='river' else 6,cap_style='flat') for e in getattr(g_,'geoms',[g_]) if len(e.coords)>1]
        elif 'Polygon' in g_.geom_type: P=[shapely.transform(shapely.segmentize(e.intersection(shapely.box(box[0]-.004,box[1]-.004,box[2]+.004,box[3]+.004)),.0002),lambda p:sd(xy(p))-Z) for e in getattr(g_,'geoms',[g_])]
        else: continue
        ty='o' if c in('ocean','sea','bay','strait') else 'c' if c=='canal' else 'r' if c in('river','stream') or q['subtype']=='river' else 'l'
        for p in P:
            p=p.buffer(0).intersection(win)
            for e in getattr(p,'geoms',[p]):
                if e.geom_type!='Polygon' or e.area<350: continue
                e=e.simplify(1.2).buffer(3,quad_segs=2).buffer(-3,quad_segs=2).simplify(.8)
                if e.is_empty or e.geom_type!='Polygon': continue
                wat.append([ty,nm,np.round(shapely.get_coordinates(e.exterior)[:-1]).astype(int).ravel().tolist()]+[np.round(shapely.get_coordinates(h)[:-1]).astype(int).ravel().tolist() for h in e.interiors if shapely.Polygon(h).area>900])
    # ---- roads, chosen by roads.py in this frame
    N=int(2*U/10)+1;E0=np.full(N,min(0.,o));E1=np.full(N,max(5.3,o+W))
    P=np.vstack(rail);w=(np.abs(P[:,0])<U)&(np.abs(P[:,1]-o-W/2)<140);P=P[w];j=np.clip(np.round((P[:,0]+U)/10).astype(int),0,N-1)
    for x in range(N): # the bundle of tracks that hangs together with the main line
        v=np.sort(P[j==x,1]);lo_,hi_=0.,0.
        for q in v[v>=0]:
            if q-hi_>19: break
            hi_=q
        for q in v[v<0][::-1]:
            if lo_-q>19: break
            lo_=q
        E0[x]=min(E0[x],lo_);E1[x]=max(E1[x],hi_)
    E0=MN(E0,7);E1=MX(E1,7);land=[o-18,o+W+16] if not side else [o-16,o+W+18];pw=pq.ParquetWriter;rows=[]
    for q in seg:
        if q['subtype']!='road': continue
        ln=shapely.from_wkb(q['geometry']);p=xy(shapely.get_coordinates(ln));c=cum(p);LL=c[-1]
        if LL<1: continue
        cc=[z for z in q['connectors']];x=np.unique(np.r_[c,[z['at']*LL for z in cc],np.arange(0,LL,20)]);p2=sd(np.c_[np.interp(x,c,p[:,0]),np.interp(x,c,p[:,1])])-Z;c2=cum(p2)
        if c2[-1]<1 or (np.abs(p2[:,1])>2.5*V).any() and (np.abs(p2[:,1])<V).sum()==0: continue
        fr=lambda a:float(np.interp(a*LL,x,c2)/c2[-1]);ll=np.c_[p2[:,0]/111320,-p2[:,1]/KY]
        rows.append(dict(geometry=shapely.to_wkb(shapely.LineString(ll)),subtype='road',**{'class':q['class']},subclass=q['subclass'],road_flags=[dict(values=z['values'],between=[fr(v) for v in(z.get('between') or [0,1])]) for z in(q['road_flags'] or [])],connectors=[dict(connector_id=z['connector_id'],at=fr(z['at'])) for z in cc],access_restrictions=[dict(access_type=z['access_type'],when=dict(heading=z['when']['heading'],mode=z['when'].get('mode'))) for z in(q['access_restrictions'] or []) if (z.get('when') or {}).get('heading')]))
    roads,over=[],[]
    if rows:
        sch=pa.schema([('geometry',pa.binary()),('subtype',pa.string()),('class',pa.string()),('subclass',pa.string()),('road_flags',pa.list_(pa.struct([('values',pa.list_(pa.string())),('between',pa.list_(pa.float64()))]))),('connectors',pa.list_(pa.struct([('connector_id',pa.string()),('at',pa.float64())]))),('access_restrictions',pa.list_(pa.struct([('access_type',pa.string()),('when',pa.struct([('heading',pa.string()),('mode',pa.list_(pa.string()))]))])))])
        f=f'{WK}/{code}.tmp';pq.write_table(pa.Table.from_pylist(rows,schema=sch),f+'.parquet');json.dump(dict(o=[0,0],win=[U,V],rail=[[10*i-U,0] for i in range(N)],edge=np.c_[E0,E1].round(1).tolist(),crossings=[],tunnels=[],bridges=[],stations=[dict(s0=U-L/2,s1=U+L/2,land=land)],n=1),open(f+'.json','w'))
        r=subprocess.run([sys.executable,HERE+'/roads.py',code,f+'.json',f+'.parquet'],capture_output=True,text=True)
        if r.returncode: print(code,'roads',r.stderr[-300:],flush=True)
        else: z=json.loads(r.stdout.strip().splitlines()[-1]);roads,over=z['roads'],z['over']
        os.remove(f+'.json');os.remove(f+'.parquet')
    D=dict(code=code,C=C,lat=la,lon=lo,head=round(float(math.atan2(H[i0+int(C//5)][1],H[i0+int(C//5)][0])),4),U=U,n=n,o=o,len=L,side=side,num=num,at=at,yard=yard,h=bi.tolist(),water=wat,roads=roads,over=over,axis=np.round(A[max(0,i0+int((C-U)//5)-1):i0+int((C+U)//5)+3:4],1).tolist())
    json.dump(D,open(f'{WK}/{code}.json','w'),separators=(',',':'),ensure_ascii=False)
    return D,f"{code:5} {st['category'][:9]:9} n {st.get('platforms')}->{n} o {o} len {L} C {C} side {side} num {num} {why:6} fob {at} yard {len(yard)} house {len(bi)} of {len(ar)} road {len(roads)} {round(sum(cum(np.array(r[1:]).reshape(-1,2))[-1] for r in roads)/1000,1)}km over {len(over)} water {len(wat)} tracks {[round(x) for x in g]} plats {[round(x) for x in want]}{'' if known else '?'}"
for st in ST:
    try:
        D,t=one(st)
        if PLACES and isinstance(D,dict): json.dump(D,open(f'{WK}/{st["code"]}_place.json','w'),separators=(',',':'),ensure_ascii=False);t=st['code']+' '+' '.join(f'{k}{v}' for k,v in sorted(collections.Counter(q[0] for q in D['places']).items()))
    except Exception as e: import traceback;t='FAILED '+st['code']+' '+repr(e)+traceback.format_exc()[-400:]
    print(t if t[:4]!='no t' and t[:4]!='no l' else st['code']+' '+t,flush=True)
