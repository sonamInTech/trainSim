"""The tracks beside the running lines at every station, as whole tracks with their real junctions.

  yards.py <rail.parquet> <work folder> towns [part/of | codes]   stations of the classic lines and of the network -> <work>/<CODE>_rail.json
  yards.py <rail.parquet> <work folder> lines [part/of | ids]     stations of the real lines                       -> www/assets/real/<line>/yards.json

The map cuts a track into short pieces, one from junction to junction. Here the pieces that lead straight on are joined to one track again,
evened out (the map draws bends with few points), kept apart from their neighbours, and every branch is led out of its track at a tangent,
as a turnout does. A track is [a, b, kind, x, y, x, y ...] in decimetres: a, b = what is at its two ends: number of the track it joins,
-1 it really stops there, -2 it leaves the piece of map. kind 1 = a line to another place, 0 = siding, 2 = narrow gauge.
For the classic stations x, y is u along and v to the right of the railway (see town_map.py), and `t` is the middle of the running lines
themselves every 50 m; for the real lines x, y is east and south of the pin of the station."""
import sys,os,json,math,collections,numpy as np,pyarrow.parquet as pq,shapely
from scipy.spatial import cKDTree
from scipy.linalg import solveh_banded
HERE=os.path.dirname(os.path.abspath(__file__));KY=110650;STEP=5.
def cum(p): return np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]
def dense(p,step=STEP):
    c=cum(p);n=max(2,int(round(c[-1]/step))+1);s=np.linspace(0,c[-1],n);return np.c_[np.interp(s,c,p[:,0]),np.interp(s,c,p[:,1])]
def unit(v): return v/(np.hypot(*v) or 1)
def even(p,w,lam): # least squares: near the map (w), with little bending (lam)
    n=len(p)
    if n<4: return p.copy()
    d0=np.zeros(n);d1=np.zeros(n);d2=np.zeros(n);k=np.full(n-2,float(lam));d0[:-2]+=k;d0[1:-1]+=4*k;d0[2:]+=k;d1[1:-1]+=-2*k;d1[2:]+=-2*k;d2[2:]+=k
    return solveh_banded(np.vstack([d2,d1,d0+w]),p*w[:,None])
class Rails:
    def __init__(s,path):
        T=pq.read_table(path);G=shapely.from_wkb(T['geometry'].to_numpy(zero_copy_only=False));s.G=G;s.cl=np.array([str(c) for c in T['class'].to_pylist()]);fl=T['rail_flags'].to_pylist();s.con=T['connectors']
        s.ok=np.array([c not in('subway','light_rail','monorail','tram','funicular') and not {x for f in(q or []) for x in f['values']}&{'is_abandoned','is_disused','is_under_construction','is_tunnel'} for c,q in zip(s.cl,fl)]);s.tree=shapely.STRtree(G)
    # pieces between two junctions round a place, in metres east and south of it, cut off at the edge of `area` (a polygon in metres)
    def pieces(s,la,lo,area,KX=None):
        KX=KX or math.cos(math.radians(la))*111320;adj=collections.defaultdict(list);W=[];x0,y0,x1,y1=area.bounds;shapely.prepare(area);cutoff=set()
        for i in sorted(s.tree.query(shapely.box(lo+x0/KX,la-y1/KY,lo+x1/KX,la-y0/KY))):
            if not s.ok[i]: continue
            g=shapely.get_coordinates(s.G[i]);p=np.c_[(g[:,0]-lo)*KX,(la-g[:,1])*KY];c=cum(p);L=c[-1]
            if L<.5 or not area.intersects(shapely.LineString(p)): continue
            cc=sorted({(round(z['at']*L,2),z['connector_id']) for z in s.con[int(i)].as_py() or []});cc=[z for k,z in enumerate(cc) if not k or z[0]-cc[k-1][0]>.3]
            if not cc or cc[0][0]>.4: cc=[(0,f'{i}a')]+cc
            if cc[-1][0]<L-.4: cc.append((L,f'{i}b'))
            for (a,m),(b,n) in zip(cc,cc[1:]):
                q=(c>a+.05)&(c<b-.05);t=np.r_[a,c[q],b];z=np.c_[np.interp(t,c,p[:,0]),np.interp(t,c,p[:,1])];l=shapely.LineString(z)
                for part in ([l] if area.contains(l) else shapely.get_parts(shapely.intersection(l,area))):
                    if part.geom_type!='LineString' or part.length<.5: continue
                    w=shapely.get_coordinates(part);k=len(W);A=m if np.hypot(*(w[0]-z[0]))<.01 else f'cut{k}a';B=n if np.hypot(*(w[-1]-z[-1]))<.01 else f'cut{k}b';cutoff|={x for x in(A,B) if x[:3]=='cut'}
                    W.append([A,B,w,2 if s.cl[i]=='narrow_gauge' else 0]);adj[A].append((k,0));adj[B].append((k,1))
        s.cutoff=cutoff
        # two ends lying on each other that the map forgot to join
        ends=[k for k,v in adj.items() if len(v)==1 and k not in cutoff];pt=lambda k:W[adj[k][0][0]][2][0 if adj[k][0][1]==0 else -1]
        if len(ends)>1:
            for i,j in cKDTree(np.array([pt(k) for k in ends])).query_pairs(1.5):
                a,b=ends[i],ends[j]
                if len(adj.get(a,()))==1 and len(adj.get(b,()))==1 and adj[a][0][0]!=adj[b][0][0]: n,e=adj[b][0];W[n][e]=a;adj[a].append((n,e));del adj[b]
        return W,adj
def lead(p,e,far=14): # direction in which a piece leaves its end e
    q=p if e==0 else p[::-1];c=cum(q);i=min(len(q)-1,max(1,int(np.searchsorted(c,far))));return unit(q[i]-q[0])
def tracks(W,adj,cutoff):
    mate={}
    for k,v in adj.items():
        if len(v)==2 and v[0][0]!=v[1][0]: mate[v[0]]=v[1];mate[v[1]]=v[0];continue
        if len(v)<2: continue
        h=[lead(W[n][2],e) for n,e in v];S=sorted((float(h[i]@h[j]),i,j) for i in range(len(v)) for j in range(i) if v[i][0]!=v[j][0] and W[v[i][0]][3]==W[v[j][0]][3]);used=set()
        for co,i,j in S:
            if co<-.94 and i not in used and j not in used: used|={i,j};mate[v[i]]=v[j];mate[v[j]]=v[i]
    C=[];of={};seen=set()
    def walk(n,e): # from end e of piece n onwards
        o=[]
        while True:
            seen.add(n);o.append((n,e));m=mate.get((n,1-e))
            if not m or m[0] in seen: return o,(n,1-e)
            n,e=m
    for n in range(len(W)):
        if n in seen: continue
        z=(n,0);back={n}
        while mate.get(z) and mate[z][0] not in back: back.add(mate[z][0]);z=(mate[z][0],1-mate[z][1])
        o,last=walk(*z);P=[]
        for m,e in o: q=W[m][2] if e==0 else W[m][2][::-1];P.append(q if not P else q[1:])
        for m,e in o: of[m]=len(C)
        C.append(dict(p=np.vstack(P),k=W[o[0][0]][3],n=[W[z[0]][z[1]],W[last[0]][last[1]]],way=[m for m,_ in o]))
    # what is at the ends
    for i,c in enumerate(C):
        c['e']=[-1,-1]
        for e in(0,1):
            if c['n'][e] in cutoff: c['e'][e]=-2;continue
            v=adj[c['n'][e]];h=lead(c['p'],e);best=None
            for m,f in v:
                j=of[m]
                if j==i: continue
                co=float(h@lead(W[m][2],f));through=(m,f) in mate
                co=abs(co) if through else -co
                if best is None or co+through>best[0]: best=(co+through,j)
            if best: c['e'][e]=best[1]
    return C
def near(p,q): # foot of point p on the line q: arc length, distance
    a,b=q[:-1],q[1:];d=b-a;l=np.maximum((d*d).sum(1),1e-9);t=np.clip(((p-a)*d).sum(1)/l,0,1);f=a+d*t[:,None];e=np.hypot(*(p-f).T);i=int(e.argmin());c=cum(q);return c[i]+t[i]*math.sqrt(l[i]),float(e[i])
def on(q,s): # point at arc length s, straight on beyond the ends
    c=cum(q);x=np.interp(s,c,q[:,0]);y=np.interp(s,c,q[:,1]);o=np.stack([x,y],-1);t0=unit(q[1]-q[0]);t1=unit(q[-1]-q[-2]);s=np.asarray(s);o=np.where((s<0)[...,None],q[0]+s[...,None]*t0,o);return np.where((s>c[-1])[...,None],q[-1]+(s-c[-1])[...,None]*t1,o)
LAM=45
def shape(C):
    for c in C: c['q']=dense(c['p']);c['raw']=c['q'].copy();c['len']=cum(c['q'])[-1]
    order=sorted(range(len(C)),key=lambda i:(sum(e>=0 for e in C[i]['e']),-C[i]['len']))
    for turn in range(3):
        for i in order:
            c=C[i];q=c['raw'].copy() if turn==0 else c['raw'].copy();w=np.ones(len(q));pre=[None,None]
            if c['len']<12: continue
            for e in(0,1):
                j=c['e'][e]
                if j<0: w[0 if e==0 else -1]=6;continue
                T=C[j]['q'];r=q if e==0 else q[::-1];s,d=near(r[0],T);h=unit(r[min(len(r)-1,6)]-r[0]);t=on(T,np.array([s-2,s+2]));sg=1 if (t[1]-t[0])@h>=0 else -1
                # the branch first runs on its track, then bends out of it
                k=np.arange(12,0,-1)*STEP;pre[e]=on(T,s-sg*k)
                r[0]=on(T,np.array([s]))[0];n=min(4,len(r)//3);
                if e==0: q=r;w[:n]=.25
                else: q=r[::-1];w[-n:]=.25
            a=len(pre[0]) if pre[0] is not None else 0;b=len(pre[1]) if pre[1] is not None else 0
            P=np.vstack([x for x in(pre[0],q,pre[1][::-1] if pre[1] is not None else None) if x is not None]);ww=np.r_[np.full(a,30.),w,np.full(b,30.)];o=even(P,ww,LAM);c['ext']=(o,a,b);c['q']=o[a:len(o)-b] if b else o[a:]
    # where a branch still lies on its track it is left out: it begins where it parts from it
    for i,c in enumerate(C):
        if 'ext' not in c: continue
        o,a,b=c['ext'];x,y=0,len(o)
        for e in(0,1):
            j=c['e'][e]
            if j<0: continue
            T=shapely.LineString(C[j]['q']);d=shapely.distance(T,shapely.points(o));k=0
            if e==0:
                while k<len(o)-2 and d[k+1]<.06: k+=1
                x=k
            else:
                k=len(o)-1
                while k>1 and d[k-1]<.06: k-=1
                y=k+1
        c['q']=o[x:y] if y-x>2 else c['q']
def bend(q): # least radius
    if len(q)<3: return 1e9
    a=np.diff(q,axis=0);l=np.hypot(*a.T);t=np.arctan2(a[:,1],a[:,0]);d=np.abs((np.diff(t)+np.pi)%(2*np.pi)-np.pi);return float(((l[1:]+l[:-1])/2/np.maximum(d,1e-6)).min())
# two tracks on top of each other or too close for two trains, away from their own junction: the lesser one runs into the other there
NEAR=3.7
def crowd(C):
    P=[];I=[];K=[]
    for i,c in enumerate(C):
        q=c['q']
        if len(q)<3: continue
        P.append(np.c_[q,np.gradient(q,axis=0)]);I+=[i]*len(q);K+=range(len(q))
    if not P: return {}
    P=np.vstack(P);P[:,2:]/=np.maximum(np.hypot(P[:,2],P[:,3]),1e-9)[:,None];I=np.array(I);K=np.array(K);E=cKDTree(P[:,:2]).query_pairs(NEAR+2.6,output_type='ndarray')
    if not len(E): return {}
    E=E[I[E[:,0]]!=I[E[:,1]]];a,b=E.T;D=P[b,:2]-P[a,:2];co=np.abs((P[a,2:]*P[b,2:]).sum(1));d=np.abs(D[:,1]*P[a,2]-D[:,0]*P[a,3]);l=np.abs((D*P[a,2:]).sum(1));m=(co>.985)&(d<NEAR)&(l<2.7);out=collections.defaultdict(set)
    for u,v in zip(a[m],b[m]): out[(I[u],I[v]) if I[u]<I[v] else (I[v],I[u])].add((K[u],K[v]) if I[u]<I[v] else (K[v],K[u]))
    return out
def joint(C,i,j,p,far=95): # is point p near a place where tracks i and j part?
    for a,b in((i,j),(j,i)):
        for e in(0,1):
            if C[a]['e'][e]==b and np.hypot(*(C[a]['q'][0 if e==0 else -1]-p))<far: return True
    return False
def into(q,T,R=230): # the end of q led into track T: its new points, or None
    s,d=near(q[-1],T);h=unit(q[-1]-q[max(0,len(q)-5)]);x=on(T,np.array([s-2,s+2]));u=unit(x[1]-x[0]);sg=1 if u@h>=0 else -1;L=cum(T)[-1]
    if abs(u@h)<.9: return None
    l=max(30,math.sqrt(6*max(d,.3)*R));z=s+sg*l
    if z<4 or z>L-4: return None
    a=q[-1];b=on(T,np.array([z]))[0];x=on(T,np.array([z-2,z+2]));v=unit(x[1]-x[0])*sg;n=int(l/STEP)+1;k=np.linspace(0,1,n+1)[1:,None];H=(2*k**3-3*k**2+1)*a+(k**3-2*k**2+k)*l*h+(-2*k**3+3*k**2)*b+(k**3-k**2)*l*v
    return np.vstack([q,H])
def settle(C):
    for go in range(14):
        hit=crowd(C);done=set();work=False
        for (i,j),S in sorted(hit.items(),key=lambda x:-len(x[1])):
            if i in done or j in done: continue
            S=[(a,b) for a,b in S if not joint(C,i,j,C[i]['q'][a])]
            if len(S)<4: continue
            rank=lambda k:(C[k]['k']!=0,cum(C[k]['q'])[-1]);w,o,col=(i,j,0) if rank(i)<rank(j) else (j,i,1) # w gives way to o
            q=C[w]['q'];ks=sorted({x[col] for x in S});a,b=ks[0],ks[-1];parts=[]
            head,tail=q[:max(0,a-1)],q[b+2:]
            for piece,e in((head,0),(tail[::-1],1)):
                if len(piece)*STEP<70: continue
                z=into(piece,C[o]['q'])
                if z is None: continue
                parts.append((z if e==0 else z[::-1],[C[w]['e'][0],o] if e==0 else [o,C[w]['e'][1]]))
            for k,(z,ends) in enumerate(parts):
                n=dict(C[w]);n['q']=z;n['e']=ends;n['p']=z
                if k==0: C[w]=n;new=w
                else: C.append(n);new=len(C)-1
            if not parts: C[w]=dict(C[w],q=q[:0],gone=o)
            done|={w,o};work=True
        # joints to a track that changed are looked for again
        for i,c in enumerate(C):
            if not len(c['q']): continue
            for e in(0,1):
                j=c['e'][e]
                if j<0: continue
                p=c['q'][0 if e==0 else -1]
                if len(C[j]['q'])>1 and near(p,C[j]['q'])[1]<1.5: continue
                best=min(((near(p,o['q'])[1],k) for k,o in enumerate(C) if k!=i and len(o['q'])>1),default=(9,0));c['e'][e]=best[1] if best[0]<1.5 else -1
        if not work: break
# a metro or a line on a bridge that crosses the others without a junction is no part of the yard
def over(C):
    if not C: return
    L=[shapely.LineString(c['q'] if len(c['q'])>1 else [[1e8+i,1e8],[1e8+i,1e8+.1]]) for i,c in enumerate(C)];T=shapely.STRtree(L);n=[0]*len(C)
    for i,j in T.query(np.array(L,dtype=object),predicate='crosses').T:
        for p in shapely.get_parts(L[i].intersection(L[j])):
            if p.geom_type!='Point': continue
            x=np.array(p.coords[0]);a,b=(near(x,C[k]['q'])[0] for k in(i,j));u,v=(unit(np.diff(on(C[k]['q'],np.array([s-3,s+3])),axis=0)[0]) for k,s in((i,a),(j,b)))
            if abs(u@v)<.94: n[i]+=1
    for i in range(len(C)):
        if n[i]>1 and n[i]>=max([n[j] for j in T.query(L[i],predicate='crosses') if j!=i]+[0]): C[i]['q']=C[i]['q'][:0]
# stumps nobody needs: loose at both ends, or too short to hold a wagon
def prune(C,least=45):
    while True:
        n=0
        for i,c in enumerate(C):
            if len(c['q'])<2: continue
            l=cum(c['q'])[-1];free=sum(e==-1 for e in c['e'])
            if free==2 and l<400 or free and l<least or l<18: c['q']=c['q'][:0];n+=1
        for i,c in enumerate(C):
            for e in(0,1):
                j=c['e'][e]
                if j>=0 and len(C[j]['q'])<2: c['e'][e]=-1;n+=1
        if not n: return
def pack(C,f=lambda q:q,thru=(),tol=.07):
    idx={i:k for k,i in enumerate(i for i,c in enumerate(C) if len(c['q'])>1)};out=[]
    for i,k in idx.items():
        c=C[i];q=shapely.get_coordinates(shapely.simplify(shapely.LineString(f(c['q'])),tol));out.append([*[idx.get(e,-1) if e>=0 else e for e in c['e']],c['k'] or int(i in thru),*np.round(q*10).astype(int).ravel().tolist()])
    return out
# the running lines of a place: from the platforms straight on to both ends of the map, staying near the axis. R: pieces in the frame of
# the station, [node, node, points]; the middle of the double line every 50 m
def middle(R,U,plat):
    import heapq
    from scipy.ndimage import gaussian_filter1d
    at=collections.defaultdict(list)
    for i,(a,b,f) in enumerate(R):
        for e,n in((0,a),(1,b)): at[n].append((i,e))
    turn=lambda f,e:(f[min(len(f)-1,3)]-f[0]) if e==0 else (f[max(0,len(f)-4)]-f[-1])
    def far(i,e):
        H=[(0.,i,e)];cost={(i,e):0.};prev={};goal=None
        while H:
            c,j,z=heapq.heappop(H)
            if c>cost.get((j,z),1e9): continue
            n=R[j][z]
            if abs(R[j][2][-1 if z else 0][0])>U-60: goal=(j,z);break
            h=-turn(R[j][2],z)
            for m,y in at[n]:
                if m==j: continue
                w=turn(R[m][2],y);co=float(h@w)/(np.hypot(*h)*np.hypot(*w)+1e-9)
                if co<.97: continue
                q=R[m][2];x=c+float((np.hypot(*np.diff(q,axis=0).T)*(1+np.abs(q[1:,1])/25)).sum())+4000*(1-co);k=(m,1-y)
                if x<cost.get(k,1e9): cost[k]=x;prev[k]=(j,z);heapq.heappush(H,(x,*k))
        if goal is None: goal=max(cost,key=lambda k:abs(R[k[0]][2][-1 if k[1] else 0][0]-R[i][2][0 if e else -1][0]) if cost[k]<1e9 else -1)
        o=[goal]
        while o[-1]!=(i,e) and o[-1] in prev: o.append(prev[o[-1]])
        return o[::-1]
    up=lambda f:f if f[0,0]<f[-1,0] else f[::-1]
    mid=[(abs(float(np.interp(0,up(f)[:,0],up(f)[:,1]))),i) for i,(a,b,f) in enumerate(R) if f[:,0].min()<=0<=f[:,0].max()]
    if not mid: return []
    i=min(mid)[1];P=[R[i][2]]+[R[j][2] for e in(0,1) for j,z in far(i,e)[1:]];P=np.vstack(P);P=P[np.argsort(P[:,0])];x=np.arange(-U,U+1,10.);v=np.interp(x,P[:,0],P[:,1]);c=[0,0]
    for a,b,q in R: # its companion lies to the right or to the left
        w=q[np.abs(q[:,0])<U];d=w[:,1]-np.interp(w[:,0],x,v);o=np.abs(w[:,0])>plat/2+120;c[0]+=int(((d>3.4)&(d<6.8)&o).sum());c[1]+=int(((d<-3.4)&(d>-6.8)&o).sum())
    # where the real line bends sharply the map is not twisted after it: at most 0.3 m sideways for each metre along
    v=np.clip(v+(2.6 if c[0]>=c[1] else -2.6)*(max(c)>40),-160,160);d=.3*np.abs(x[:,None]-x[None]);v=((v[None]+d).min(1)+(v[None]-d).max(1))/2
    return np.round(10*gaussian_filter1d(v,4,mode='nearest')[::5]).astype(int).tolist()
def town(R,WK,code):
    from scipy.interpolate import CubicSpline
    D=json.load(open(f'{WK}/{code}.json'));U=D['U'];C0=D['C'];A=np.array(D['axis'],float);u0=int((C0-U)//5)*5-5-C0;c=np.arange(len(A))*20.;ax=CubicSpline(c,A)(np.arange(0,c[-1]+.1,5.));H=np.gradient(ax,axis=0);H/=np.hypot(*H.T)[:,None];tr=cKDTree(ax)
    def sd(p): _,j=tr.query(p);v=p-ax[j];return np.c_[j*5.+u0+(v*H[j]).sum(1),v[:,1]*H[j,0]-v[:,0]*H[j,1]]
    W,adj=R.pieces(D['lat'],D['lon'],shapely.LineString(A).buffer(640,cap_style='flat'));C=tracks(W,adj,R.cutoff);shape(C);over(C);settle(C);prune(C);thru={i for i,c in enumerate(C) if len(c['q'])>1 and -2 in c['e'] and cum(c['q'])[-1]>350}
    o=dict(t=middle([[a,b,sd(dense(p,10))] for a,b,p,k in W if k!=2],U,D['len']) or middle([[a,b,sd(dense(p,10))] for a,b,p,k in W],U,D['len']),w=pack(C,sd,thru));json.dump(o,open(f'{WK}/{code}_rail.json','w'),separators=(',',':'))
    km=lambda k:round(sum(cum(np.array(r[3:]).reshape(-1,2)/10.)[-1] for r in o['w'] if r[2]==k)/1000,1);return f"{code:5} tracks {len(o['w'])} sidings {km(0)} km through {km(1)} km narrow {km(2)} km; stops {sum((r[0]==-1)+(r[1]==-1) for r in o['w'])} leave {sum((r[0]==-2)+(r[1]==-2) for r in o['w'])}"
# one real line: round every station 2.1 km each way and 640 m to both sides, no further than half way to the next one
def line(R,id,q):
    L=json.load(open(f'{ROOT}/www/assets/real/{id}/line.json'))['line'];A=np.c_[L['x'],L['z']]/10.;c=np.arange(len(A))*float(L['step']);ST=q['stations'];out={};KX=q['kx'];txt=[]
    for i,s in enumerate(ST):
        a=max(0,s['s0']-2100,(ST[i-1]['s1']+s['s0'])/2 if i else 0);b=min(c[-1],s['s1']+2100,(ST[i+1]['s0']+s['s1'])/2 if i<len(ST)-1 else 1e9);x,z=s['pin'];ax=A[(c>=a-20)&(c<=b+20)]-[x,z]
        W,adj=R.pieces(s['lat'],s['lon'],shapely.LineString(ax).buffer(640,cap_style='flat').buffer(0),KX);C=tracks(W,adj,R.cutoff);shape(C);over(C);settle(C);prune(C);thru={i for i,c_ in enumerate(C) if len(c_['q'])>1 and -2 in c_['e'] and cum(c_['q'])[-1]>350};w=pack(C,thru=thru,tol=.1)
        if w: out[s['id']]=w
        txt.append(f"{s['id']}:{len(w)}")
    p=f'{ROOT}/www/assets/real/{id}/yards.json';json.dump(out,open(p,'w'),separators=(',',':'));return f'{id} {os.path.getsize(p)//1024} KB  '+' '.join(txt)
ROOT=os.path.abspath(HERE+'/../..')
if __name__=='__main__':
    R=Rails(sys.argv[1]);WK=sys.argv[2]
    if sys.argv[3]=='towns':
        ALL=[s['code'] for s in json.load(open(HERE+'/../../www/js/data/stations.json'))['stations']];q=sys.argv[4] if len(sys.argv)>4 else '0/1'
        for c in (ALL[int(q.split('/')[0])::int(q.split('/')[1])] if '/' in q else q.split(',')):
            if os.path.exists(f'{WK}/{c}.json'): print(town(R,WK,c),flush=True)
    else:
        import subprocess
        J=json.loads(subprocess.check_output(['node','--input-type=module','-e',"import {REAL} from '"+ROOT+"/www/js/data/real/lines.js'; import {gridPoint} from '"+ROOT+"/www/js/world/corridor.js'; const o={}; for (const r of Object.values(REAL)) o[r.real]={kx:gridPoint(r.real,0,1)[0]-gridPoint(r.real,0,0)[0],stations:r.stations.map(s=>({id:s.id,lat:s.lat,lon:s.lon,s0:s.s-s.platLen/2,s1:s.s+s.platLen/2,pin:gridPoint(r.real,s.lat,s.lon)}))}; console.log(JSON.stringify(o));"]));K=sorted(J);q=sys.argv[4] if len(sys.argv)>4 else '0/1'
        for id in (K[int(q.split('/')[0])::int(q.split('/')[1])] if '/' in q else q.split(',')): print(line(R,id,J[id]),flush=True)
