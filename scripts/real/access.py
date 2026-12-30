"""The real way from the front of a station to the nearest road of the game, after OpenStreetMap (Overture 'segment').
Real lines:       python access.py lines access.json segment.parquet > ../../www/js/data/real/ways.js   (access.json from access.mjs, segments from fetch_india.py)
Classic stations: python access.py towns <dump> <work> segment.parquet [part/of]                        (dump = what audit-towns.mjs writes with DUMP=<folder>,
                  work = the maps of town_map.py) writes <work>/<CODE>_way.json, which pack_towns.py puts into the packs (key w).
                  Then pack, dump again and: python access.py keep <dump> <work>, pack once more.
roads.py keeps only roads that lead on, so the road that ends before a station building was lost. Here the shortest way through the whole
network of the map is looked for, from the front of the building to a road the game has, without crossing the railway."""
import sys,json,heapq,math,os,glob,numpy as np,shapely,pyarrow.parquet as pq
from scipy.spatial import cKDTree
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
COST=dict(motorway=3,trunk=1,primary=1,secondary=1,tertiary=1,residential=1,unclassified=1,living_street=1,service=1.1,track=1.7,pedestrian=1.5,unknown=1.4,path=4,footway=4);STEP=8.;REACH=2600;KY=110650
OFF={'is_bridge','is_tunnel','is_under_construction','is_abandoned'}
def dense(p):
    o=[p[0]]
    for a,b in zip(p[:-1],p[1:]):
        n=max(1,math.ceil(np.hypot(*(b-a))/STEP));o+=[a+(b-a)*i/n for i in range(1,n+1)]
    return np.array(o)
def load(f):
    T=pq.read_table(f,columns=['geometry','subtype','class','road_flags']);T=T.filter(np.array([s=='road' for s in T['subtype'].to_pylist()]));G=shapely.from_wkb(T['geometry'].to_numpy(zero_copy_only=False));return G,T['class'].to_pylist(),T['road_flags'],shapely.bounds(G)
# g: places at the edge of the yard with the way out [x,z,nx,nz]; segs: [(points, class, flags)]; rail: what may not be crossed; roads: of the game; gone(points): out of sight?
def way(g,segs,rail,roads,gone,fars=(75,170),sight=0):
    c=g[0,:2];shapely.prepare(rail);N={};X=[];E=[]
    def node(p):
        k=(round(p[0]*2),round(p[1]*2))
        if k not in N: N[k]=len(X);X.append(p);E.append([])
        return N[k]
    for q,cl,fl in segs:
        w=COST.get(cl);not_=[z.get('between') or [0,1] for z in (fl or []) if OFF&set(z['values'])] # these pieces of it are not used
        if not w or [0,1] in not_ or len(q)<2: continue
        p=dense(q);cut=shapely.intersects(rail,shapely.LineString(p));last=node(p[0]);c_=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))];c_/=c_[-1] or 1
        for a,b,u,v in zip(p[:-1],p[1:],c_[:-1],c_[1:]):
            n=node(b);l=float(np.hypot(*(b-a)))
            if any(v>e[0] and u<e[1] for e in not_): last=n;continue
            if l and not (cut and shapely.intersects(rail,shapely.LineString([a,b]))): E[last].append((n,l*w));E[n].append((last,l*w))
            last=n
    if not X: return None,'no roads'
    X=np.array(X);K=cKDTree(X);D=np.full(len(X),1e9);prev=np.full(len(X),-1);H=[]
    for far in fars: # from the edge of the yard to the first real road, straight over the open ground
        if H: break
        for x,z,nx,nz in g:
            for i in K.query_ball_point([x,z],far):
                v=X[i]-[x,z];l=float(np.hypot(*v));f=v[0]*nx+v[1]*nz
                if f<-22 or shapely.intersects(rail,shapely.LineString([[x,z],X[i]])): continue
                d=l*2.2+(0 if (x,z)==tuple(g[0,:2]) else 25)
                if d<D[i]: D[i]=d;heapq.heappush(H,(d,i))
    if not H: return None,'nothing near'
    KT=cKDTree(np.concatenate([dense(p) for k,p in roads])) if roads else None;end=away=-1;far_=0
    while H:
        d,i=heapq.heappop(H)
        if d>D[i]: continue
        if d>REACH: break
        if KT is not None and KT.query(X[i])[0]<5: end=i;break
        f=gone(X[i])
        if f>=1: away=i;far_=9;break
        if f>far_ and f>sight: away=i;far_=f
        for n,w in E[i]:
            if d+w<D[n]: D[n]=d+w;prev[n]=i;heapq.heappush(H,(d+w,n))
    if end<0 and far_<9 and KT is not None: # the roads of the game are smoothed: the nearest place counts too
        ii=np.nonzero(D<=REACH)[0];gap=KT.query(X[ii])[0]+D[ii]*.004;m=int(gap.argmin());end=int(ii[m]) if KT.query(X[ii[m]])[0]<22 else -1
    lost=end<0 # no road of the game within reach: then the real road, until it is out of sight
    if lost: end=away
    if end<0: return None,'no way'
    p=[];i=end
    while i>=0: p.append(X[i]);i=prev[i]
    p=np.array(p[::-1]);l=float(np.hypot(*np.diff(p,axis=0).T).sum()) if len(p)>1 else 0.;q=np.array(shapely.simplify(shapely.LineString(p),1.6).coords) if len(p)>1 else p
    if not lost: # it ends exactly on the middle of the road it meets
        r=min((shapely.LineString(p) for k,p in roads),key=lambda r: r.distance(shapely.Point(q[-1])));e=np.array(r.interpolate(r.project(shapely.Point(q[-1]))).coords[0]);q=np.r_[q[:-1] if len(q)>1 and np.hypot(*(q[-1]-e))<4 else q,[e]]
    return q,f"{l:.0f} m, {len(q)} points, {np.hypot(*(p[0]-c)):.0f} m from the door{' OUT OF SIGHT' if lost else ''}"
def lines(fa,fs):
    from make_lines import LINES
    A=json.load(open(fa));G,CL,FL,B=load(fs);out={}
    for id,L in A.items():
        C=LINES[id[2:] if id.startswith('r_') else id];la=[q[0] for q in C['way']];lo=[q[1] for q in C['way']];LA0,LO0=round((min(la)+max(la))/2,3),round((min(lo)+max(lo))/2,3);KX=math.cos(math.radians(LA0))*111320
        rail=shapely.LineString(L['rail']);RT=[(r[0],np.array(r[1:]).reshape(-1,2)) for r in L['roads']];W={}
        for st in L['st']:
            g=np.array(st['G']);c=g[0,:2];lon,lat=LO0+c[0]/KX,LA0-c[1]/KY;pad=REACH/KY
            J=np.nonzero((B[:,0]<lon+pad/.9)&(B[:,2]>lon-pad/.9)&(B[:,1]<lat+pad)&(B[:,3]>lat-pad))[0];segs=[]
            for j in J: q=np.array(G[j].coords);segs.append((np.c_[(q[:,0]-LO0)*KX,(LA0-q[:,1])*KY],CL[j],FL[int(j)].as_py()))
            q,note=way(g,segs,shapely.intersection(rail,shapely.Point(c).buffer(REACH*1.5)),[(k,p) for k,p in RT if abs(p-c).max(1).min()<REACH],lambda p: shapely.distance(rail,shapely.Point(p))/950,sight=.263)
            print(id,st['id'],note,file=sys.stderr)
            if q is not None: W[st['id']]=[round(float(v),1) for v in q.ravel()]
        if W: out[id]=W
    print("// The real way from the front of a station to the nearest road of the game, after OpenStreetMap: x, z, ... Written by scripts/real/access.py");print('export const WAYS = {');[print('  '+json.dumps(k)+': '+json.dumps(v,separators=(',',':'))+',') for k,v in out.items()];print('};')
def towns(dump,work,fs,part='0/1'):
    a,b=map(int,part.split('/'));G,CL,FL,B=load(fs)
    for f in sorted(glob.glob(dump+'/*.json'))[a::b]:
        d=json.load(open(f));id=d['id']
        if d.get('far',0)<70: continue # a street lies at its door
        M=json.load(open(f'{work}/{id}.json'));la,lo=M['lat'],M['lon'];KX=math.cos(math.radians(la))*111320;ax=np.array(M['axis']);u0=(np.arange(len(ax))-(len(ax)-1)/2)*20;u=np.arange(u0[0],u0[-1],5.);A=np.c_[np.interp(u,u0,ax[:,0]),np.interp(u,u0,ax[:,1])];T=np.gradient(A,axis=0);T/=np.hypot(*T.T)[:,None];KA=cKDTree(A)
        def uv(p): _,j=KA.query(p);v=p-A[j];return np.c_[u[j]+(v*T[j]).sum(1),v[:,1]*T[j,0]-v[:,0]*T[j,1]]
        pad=1700/KY;J=np.nonzero((B[:,0]<lo+pad/.88)&(B[:,2]>lo-pad/.88)&(B[:,1]<la+pad)&(B[:,3]>la-pad))[0];segs=[]
        for j in J:
            q=np.array(G[j].coords);p=dense(np.c_[(q[:,0]-lo)*KX,(la-q[:,1])*KY]);w=uv(p)
            if (abs(w)<[M['U'],700]).all(1).any() and abs(w[:,0]).max()<M['U']+400: segs.append((w,CL[j],FL[int(j)].as_py()))
        g=np.array(d['gate']);rail=shapely.MultiLineString([np.array(r).reshape(-1,2) for r in d['rail'] if len(r)>3]);RT=[(r[0],np.array(r[1:]).reshape(-1,2)) for r in M['roads']]
        q,note=way(g,segs,rail,RT,lambda p: 1. if abs(p[1])>655 else 0.,fars=(75,170,260));print(id,f"was {d['far']:.0f}",note,flush=True)
        if q is None: continue
        q=np.r_[[g[0,:2]],q] if np.hypot(*(q[0]-g[0,:2]))>2 else q;json.dump([3,*[round(float(v),1) for v in q.ravel()]],open(f'{work}/{id}_way.json','w'))
def keep(dump,work): # the ways the game itself found where the map has none: kept in the packs, so that nobody has to look for them while driving
    for f in sorted(glob.glob(dump+'/*.json')):
        d=json.load(open(f))
        if d.get('far')==10000: json.dump(0,open(f"{work}/{d['id']}_way.json",'w'));print(d['id'],'none',end='  ') # nothing to look for
        if d.get('found'): json.dump([3,*d['found']],open(f"{work}/{d['id']}_way.json",'w'));print(d['id'],round(d['far']),end='  ')
    print()
if __name__=='__main__': globals()[sys.argv[1]](*sys.argv[2:])
