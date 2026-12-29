"""Roads of one real line, chosen and drawn for the view from the train:  roads.py <line> <frame.json> <segments.parquet> [skip.json]
Reads the road network of OpenStreetMap (Overture 'segment', see ov.py) with its real junctions and writes the lists 'roads' and
'cross' of www/assets/real/<line>/s<k>.json. Only roads that lead somewhere stay: no loose ends, no stubs, no lane beside a lane, no road
on the railway's ground. A dual carriageway becomes one road along its middle. Every road is one smooth curve and every side road ends
exactly on the road it joins. Lengths in metres, x east, z south, as in make.py."""
import sys,json,math,os,collections,numpy as np,shapely,pyarrow.parquet as pq
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter1d as G1
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from make_lines import LINES
ID=sys.argv[1];F=json.load(open(sys.argv[2]));WIN=F.get('win') # WIN: the surroundings of one station, in its own frame (town_map.py)
if WIN: LA0,LO0=F['o']
else: C=LINES[ID[2:] if ID.startswith('r_') else ID];la=[q[0] for q in C['way']];lo=[q[1] for q in C['way']];LA0,LO0=round((min(la)+max(la))/2,3),round((min(lo)+max(lo))/2,3)
KX=math.cos(math.radians(LA0))*111320;KY=110650
SKIP={tuple(q) for q in json.load(open(sys.argv[4]))} if len(sys.argv)>4 else set()
RC=dict(motorway=0,trunk=1,primary=1,secondary=2,tertiary=2,residential=3,unclassified=3,living_street=3)
FAR=(5000,3200,1900,1300);LANE=420;LANE_GAP=48;HALF=(5.4,4.2,3.2,2.2);BEND=(120,70,36,15);SEC=12000;STEP=6.
RAIL=np.array(F['rail']);EDGE=np.array(F['edge']);T=cKDTree(RAIL);d_=np.gradient(RAIL,axis=0);H=d_/np.hypot(*d_.T)[:,None]
LCS=np.array(F['crossings'] or [-1e9]);TUN=F['tunnels'];BR=F['bridges'];ST=F['stations']
def sd(p):
    p=np.atleast_2d(p);_,j=T.query(p);v=p-RAIL[j];return j*10+(v*H[j]).sum(1),v[:,1]*H[j,0]-v[:,0]*H[j,1],j
def cum(p): return np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]
def dense(p,step=STEP):
    c=cum(p);keep=np.r_[True,np.diff(c)>1e-6];p,c=p[keep],c[keep]
    if len(p)<2: return p
    n=max(1,math.ceil(c[-1]/step));u=np.linspace(0,c[-1],n+1);return np.c_[np.interp(u,c,p[:,0]),np.interp(u,c,p[:,1])]
# ---- the network: edges between junctions
use=collections.Counter();rows=[]
for r in pq.read_table(sys.argv[3],columns=['geometry','subtype','class','subclass','road_flags','connectors','access_restrictions']).to_pylist():
    if r['subtype']!='road' or r['class'] not in RC or r['subclass']: continue
    fl=[(v,q.get('between') or [0,1]) for q in (r['road_flags'] or []) for v in q['values']];n={v for v,_ in fl}
    if n&{'is_link','is_under_construction','is_abandoned'}: continue
    g=np.array(shapely.from_wkb(r['geometry']).coords);p=np.c_[(g[:,0]-LO0)*KX,(LA0-g[:,1])*KY];k=RC[r['class']]
    if len(p)<2 or T.query(p)[0].min()>FAR[k]+(0 if len(p)>2 else 300): continue
    ow=any(a['access_type']=='denied' and (a['when'] or {}).get('heading')=='backward' and not (a['when'] or {}).get('mode') for a in (r['access_restrictions'] or []))
    rows.append((k,p,fl,ow,r['connectors']));use.update(c['connector_id'] for c in r['connectors'])
E=[] # k, points, end nodes, one way, over / under the line
for k,p,fl,ow,con in rows:
    c=cum(p);L=c[-1]
    if L<1: continue
    cut=sorted({(q['at'],q['connector_id']) for q in con if use[q['connector_id']]>1 or q['at'] in(0,1)})
    for (a,na),(b,nb) in zip(cut,cut[1:]):
        if (b-a)*L<.3: continue
        m=(c>a*L+.05)&(c<b*L-.05);f=lambda u:[np.interp(u*L,c,p[:,0]),np.interp(u*L,c,p[:,1])];q=np.array([f(a),*p[m],f(b)]);u=(a+b)/2
        E.append(dict(k=k,p=q,a=na,b=nb,ow=ow,over=[x for v,x in fl if v=='is_bridge' and x[1]>a and x[0]<b]!=[],under=[x for v,x in fl if v=='is_tunnel' and x[1]>a and x[0]<b]!=[]))
print(ID,'map roads',len(rows),'pieces',len(E),end=' ')
at=collections.defaultdict(list)
for i,e in enumerate(E): at[e['a']].append(i);at[e['b']].append(i)
# ---- the way out from every level crossing, on both sides: to a road that stays (known from a first pass), or out of sight
PASS=os.environ.get('ROADS_PASS');import subprocess
if not PASS: r_=subprocess.run([sys.executable,*sys.argv],env={**os.environ,'ROADS_PASS':'1'},capture_output=True,text=True,check=True);SOLID=set(json.loads(r_.stdout.splitlines()[-1]))
else: SOLID=set()
import heapq
RL=shapely.LineString(RAIL);TREE=shapely.STRtree([shapely.LineString(e['p']) for e in E]);far=lambda n:T.query(E[at[n][0]]['p'][0 if E[at[n][0]]['a']==n else -1])[0]>750
for e in E: e['keep']=False
def wayout(n,not_):
    H_=[(0,n,None)];seen={};
    while H_:
        d,n,via=heapq.heappop(H_)
        if n in seen: continue
        seen[n]=via
        if n in SOLID or far(n):
            while seen[n] is not None: i,n=seen[n];E[i]['keep']=True
            return True
        if d>4000: return False
        for i in at[n]:
            if i==not_ or E[i]['rail']: continue
            m=E[i]['b'] if E[i]['a']==n else E[i]['a'];heapq.heappush(H_,(d+E[i]['len']*(1 if E[i]['k']<3 else 1.2),m,(i,n)))
    return False
for e in E: e['rail']=False;e['len']=cum(e['p'])[-1]
for i in TREE.query(RL,predicate='intersects'): E[i]['rail']=True
for q in LCS:
    if q<0 or PASS: continue
    pt=RAIL[min(len(RAIL)-1,int(round(q/10)))];best=None
    for i in TREE.query(shapely.Point(pt).buffer(30)):
        if not E[i]['rail']: continue
        for w in (lambda g:getattr(g,'geoms',[g]))(RL.intersection(shapely.LineString(E[i]['p']))):
            if w.geom_type=='Point' and abs(RL.project(w)*10*(len(RAIL)-1)/RL.length-q)<20 and not E[i]['over'] and not E[i]['under'] and (best is None or E[i]['k']<E[best]['k']): best=i
    if best is not None: E[best]['keep']=wayout(E[best]['a'],best) and wayout(E[best]['b'],best)
# ---- joined into through roads: at a junction the two pieces that run on most nearly straight belong together
def heading(e,n): p=e['p'] if e['a']==n else e['p'][::-1];i=min(len(p)-1,max(1,int(np.searchsorted(cum(p),12))));v=p[i]-p[0];return v/(np.hypot(*v) or 1)
pair={}
for n,l in at.items():
    c=[]
    for x in range(len(l)):
        for y in range(x):
            a,b=E[l[x]],E[l[y]]
            if l[x]!=l[y] and a['k']==b['k'] and (a['ow']==b['ow'] or a['k']>2 or len(l)==2):
                t=-float(heading(a,n)@heading(b,n))
                if t>(.5 if len(l)==2 else .75): c.append((t,l[x],l[y]))
    done=set()
    for t,x,y in sorted(c,reverse=True):
        if x in done or y in done: continue
        done|={x,y};pair[(x,n)]=y;pair[(y,n)]=x
used=set();LN=[]
def walk(i,n): # pieces beyond end n of piece i
    out=[]
    while (i,n) in pair and pair[(i,n)] not in used: i=pair[(i,n)];used.add(i);n2=E[i]['b'] if E[i]['a']==n else E[i]['a'];out.append((i,n,n2));n=n2
    return out
for i in range(len(E)):
    if i in used: continue
    used.add(i);e=E[i];fw=walk(i,e['b']);bw=walk(i,e['a']);seq=[(j,b,a) for j,a,b in reversed(bw)]+[(i,e['a'],e['b'])]+fw;P=[];N=[(seq[0][1],0.)];o=[]
    for j,a,b in seq:
        q=E[j]['p'] if E[j]['a']==a else E[j]['p'][::-1];P.append(q if not P else q[1:]);l=cum(np.vstack(P))[-1];N.append((b,l));o.append((l,E[j]['over'],E[j]['under'],E[j]['keep']))
    LN.append(dict(k=e['k'],p=np.vstack(P),N=N,ow=e['ow'],o=o,G=[(a,b) for (a,b,kp) in zip([0]+[q[0] for q in o],[q[0] for q in o],[q[3] for q in o]) if kp]))
# ---- a dual carriageway is one road: the middle of the two
one=[l for l in LN if l['ow'] and l['k']<3]
for l in one: l['q']=dense(l['p'],8);t=np.gradient(l['q'],axis=0) if len(l['q'])>1 else np.zeros_like(l['q']);l['t']=t/np.maximum(np.hypot(*t.T),1e-9)[:,None];l['gone']=np.zeros(len(l['q']),bool);l['merged']=False
if one:
    AQ=np.vstack([l['q'] for l in one]);AT=np.vstack([l['t'] for l in one]);AI=np.concatenate([np.full(len(l['q']),i) for i,l in enumerate(one)]);AJ=np.concatenate([np.arange(len(l['q'])) for l in one]);KT=cKDTree(AQ);extra=[]
    for i in sorted(range(len(one)),key=lambda i:-len(one[i]['q'])):
        l=one[i];n=len(l['q'])
        if l['gone'].mean()>.5: continue
        off=np.zeros(n);w=np.zeros(n);nr=np.c_[-l['t'][:,1],l['t'][:,0]]
        for j in range(n):
            if l['gone'][j]: continue
            best=None
            for m in KT.query_ball_point(l['q'][j],34):
                o=one[AI[m]]
                if AI[m]==i or o['merged'] or AT[m]@l['t'][j]>-.8: continue
                v=AQ[m]-l['q'][j]
                if abs(v@l['t'][j])>6: continue
                e=v@nr[j]
                if best is None or abs(e)<abs(best): best=e
                o['gone'][AJ[m]]=True
            if best is not None: off[j]=best/2;w[j]=1
        l['merged']=True
        if w.sum(): s=8.;v=G1(off*w,s,mode='nearest')/np.maximum(G1(w,s,mode='nearest'),1e-3);r=np.minimum(1,G1(w,3,mode='nearest')*1.5);l['p']=l['q']+nr*(v*r)[:,None];l['two']=w.mean()>.5
    for l in one:
        if not l['merged']:
            # what is left of the other carriageway
            g=l['gone'];c=cum(l['q']);i=0
            while i<len(g):
                if g[i]: i+=1;continue
                j=i
                while j+1<len(g) and not g[j+1]: j+=1
                if c[j]-c[i]>150: extra.append(dict(k=l['k'],p=l['q'][i:j+1],N=[(n,min(max(a-c[i],0),c[j]-c[i])) for n,a in l['N'] if c[i]-9<=a<=c[j]+9],ow=True,o=[(a-c[i],*x) for a,*x in l['o'] if a>c[i]],G=[]))
                i=j+1
    mg={n for l in one if not l['merged'] for n,_ in l['N']}
    LN=[l for l in LN if not('merged' in l and not l['merged'])]+extra
    # junctions of the carriageway that went belong to the road in the middle now
    big=[l for l in one if l['merged']];BQ=np.vstack([l['p'] for l in big]);BI=np.concatenate([np.full(len(l['p']),i) for i,l in enumerate(big)]);BC=np.concatenate([cum(l['p']) for l in big]);BT=cKDTree(BQ)
    for l in one:
        if l['merged']: continue
        c=cum(l['p'])
        for n,a in l['N']:
            d,m=BT.query([np.interp(a,c,l['p'][:,0]),np.interp(a,c,l['p'][:,1])])
            if d<30: q=big[BI[m]];q['N'].append((n,float(BC[m])))
for l in LN: l['N']=sorted(set(l['N']),key=lambda q:q[1]);l['len']=cum(l['p'])[-1]
print('lines',len(LN),end=' ')
# ---- where a road may be: how it meets the railway
def meet(l):
    p=dense(l['p'],4.);c=cum(p);n=len(p);l['x']=[];s,d,j=sd(p);w=HALF[l['k']]+5.2
    if l['k']<3 and n>8: # a main road close beside the track moves out by what it lacks, it is not cut
        a0,b0=EDGE[j,0]-w-1.5,EDGE[j,1]+w+1.5;m0=(EDGE[j,0]+EDGE[j,1])/2;need=np.where(d>m0,np.maximum(0,b0-d),np.minimum(0,a0-d));need[np.hypot(*(p-RAIL[j]).T)>90]=0
        for a,b in TUN: need[(s>a-9)&(s<b+9)]=0
        for b in BR: need[np.abs(s-b[0])<b[1]/2+12]=0
        for st in ST: need[(s>st['s0']-60)&(s<st['s1']+60)]=0
        side=np.sign(d-m0);cr=c[1:][(side[1:]!=side[:-1])&(np.abs(d[1:]-d[:-1])<9)]
        for q in cr: need[np.abs(c-q)<42]=0
        if need.any() and np.abs(need).max()<13:
            f=need.copy()
            for i in np.where(need)[0]:
                u=np.abs(c-c[i]);v=need[i]*np.clip(1-u/(30+9*abs(need[i])),0,1)
                f=np.where(np.abs(v)>np.abs(f),v,f)
            for q in cr: f*=np.clip((np.abs(c-q)-14)/28,0,1)
            f=G1(f,3)*np.clip(np.minimum(c,c[-1]-c)/40,0,1);p=p+f[:,None]*np.c_[-H[j,1],H[j,0]];r=c[-1];c=cum(p);l['N']=[(m,a*c[-1]/r) for m,a in l['N']];l['len']=c[-1];s,d,j=sd(p)
    if WIN: gone_=(np.abs(p[:,0])>WIN[0])|(np.abs(p[:,1])>WIN[1])
    l['p'],l['c']=p,c;near=np.hypot(*(p-RAIL[j]).T)<400
    tun=np.zeros(n,bool);sta=np.zeros(n,bool)
    for a,b in TUN: tun|=(s>a+9)&(s<b-9)
    for st in ST: sta|=(s>st['s0']-32)&(s<st['s1']+32)&(d>st['land'][0]-2.5)&(d<st['land'][1]-.5)
    lo_,hi_=EDGE[j,0]-w,EDGE[j,1]+w;hot=near&~tun&((d>lo_)&(d<hi_)|sta);bad=np.zeros(n,bool);i=0
    while i<n:
        if not hot[i]: i+=1;continue
        e=i
        while e+1<n and hot[e+1]: e+=1
        X=[m for m in range(max(i,1),e+1) if d[m-1]*d[m]<=0 and abs(d[m]-d[m-1])<9];ok=len(X)==1 and 0<i and e<n-1
        if ok:
            m=X[0];q=float(s[m]);v=p[min(n-1,m+1)]-p[max(0,m-2)];an=abs(v@H[j[m]])/(np.hypot(*v) or 1);u=next((o for o in l['o'] if o[0]>=c[m]*l['len']/max(c[-1],1e-9)-1),l['o'][-1] if l['o'] else (0,False,False,False));lc=float(np.abs(LCS-q).min())<14
            if lc: q=float(LCS[np.abs(LCS-q).argmin()])
            under=any(abs(b[0]-q)<b[1]/2+3 for b in BR);st=any(z['s0']-40<q<z['s1']+40 for z in ST);how=0 if lc else 2 if u[1] else 1 if under else 2 if l['k']<3 and not st and not u[2] else -1
            if any(a-48<q<b+48 for a,b in TUN) and how!=1: how=2
            if WIN: how=2 if u[1] and l['k']<3 and not st and an<.6 and abs(p[m,0])<WIN[0]-60 else -1
            ok=how>=0 and an<.88 and (how==2 or not sta[i:e+1].any() or how==1)
            if ok: l['x'].append([m,round(q),how])
        if not ok and l['k']<3 and any(b[2]=='doubledeck' and ((np.abs(s[i:e+1]-b[0])<b[1]/2+20)&(np.abs(d[i:e+1]-2.65)<24)).mean()>.5 for b in BR): ok=True
        if not ok: bad[max(0,i):e+1]=True
        i=e+1
    # a crossing takes room: nothing may be cut close beside it
    return bad|gone_ if WIN else bad
def part(l,i,j):
    c=l['c'];q=dict(l);q['p']=l['p'][i:j+1];q['c']=cum(q['p']);q['len']=q['c'][-1];q['N']=[(n,float(np.clip(a-c[i],0,c[j]-c[i]))) for n,a in l['N'] if c[i]-2.2<=a<=c[j]+2.2];q['x']=[[m-i,*r] for m,*r in l['x'] if i<=m<=j];q['o']=[];q['G']=[(max(a,c[i])-c[i],min(b,c[j])-c[i]) for a,b in l['G'] if b>c[i]+1 and a<c[j]-1];return q
def cuts(l,bad):
    out=[];n=len(bad);i=0
    while i<n:
        if bad[i]: i+=1;continue
        j=i
        while j+1<n and not bad[j+1]: j+=1
        if j-i>4: out.append(part(l,i,j))
        i=j+1
    return out
A=[]
for l in LN:
    if l['len']>8: A+=cuts(l,meet(l))
for l in A: l['skip']=False
if SKIP: # places the game found wanting (audit-roads.mjs): that stretch goes
    SK=np.array([q[1:3] for q in SKIP],float);KS=cKDTree(SK);B=[]
    for l in A:
        d,m=KS.query(l['p']);k_=np.array([q[0] for q in SKIP]);bad=(d<9)&(k_[m]==l['k'])
        if not bad.any(): B.append(l);continue
        for q in cuts(l,bad): q['G']=[];B.append(q)
    A=B
# ---- only what leads somewhere: trim every loose end back to the last junction, again and again
def prune(A):
    while 1:
        cnt=collections.Counter(n for l in A for n in {n for n,_ in l['N']});out=[];ch=False
        for l in A:
            c=l['c'];J=[a for n,a in l['N'] if cnt[n]>1];s,d,j=sd(l['p'][[0,-1]]);D=np.hypot(*(l['p'][[0,-1]]-RAIL[j]).T);i0,i1=0,len(c)-1
            for e in (0,1):
                end=c[0] if e==0 else c[-1]
                if any(abs(a-end)<2.5 for a in J) or WIN and l['k']<3 and (abs(l['p'][-e][1])>WIN[1]-9 or abs(l['p'][-e][0])>WIN[0]-9): continue
                if not WIN and ((l['k']<3 or l['G']) and D[e]>(900 if l['k']<3 else 700) or min(s[e],F['n']*1e9-s[e])<0 or l['k']<3 and (s[e]<60 or s[e]>len(RAIL)*10-90)): continue
                b=(min(J) if e==0 else max(J)) if J else None
                if b is None: i0,i1=1,0;break
                m=int(np.abs(c-b).argmin())
                if abs(c[m]-end)<1: continue
                ch=True
                if e==0: i0=max(i0,m)
                else: i1=min(i1,m)
            if i1-i0<3 or c[i1]-c[i0]<22:
                ch=True;continue
            out.append(l if i0==0 and i1==len(c)-1 else part(l,i0,i1))
        A=out
        if not ch: return A
A=prune(A);n0=len(A)
# ---- a lane close beside another road all the way says nothing new
def thin(A):
    A.sort(key=lambda l:(bool(l['G']),l['k'],-l['len']));keep=[];Q=collections.defaultdict(list);g=16.
    for l in A:
        if l['k']>2 and not l['x'] and not l['G'] and (T.query(l['p'])[0]<34).mean()>.4: continue
        if l['k']>1 and not l['x'] and not l['G']:
            p=l['p'][::2];t=np.gradient(p,axis=0) if len(p)>1 else p*0;t=t/np.maximum(np.hypot(*t.T),1e-9)[:,None];n=0
            for q,u in zip(p,t):
                a,b=int(q[0]//48),int(q[1]//48);hit=False
                for x in(-1,0,1):
                    for y in(-1,0,1):
                        for (z,v,r) in Q.get((a+x,b+y),()):
                            if (z[0]-q[0])**2+(z[1]-q[1])**2<(LANE_GAP if l['k']>2 else 26)**2 and abs(v@u)>.85: hit=True;break
                        if hit: break
                    if hit: break
                n+=hit
            if n/len(p)>.55: continue
        p=l['p'][::2];t=np.gradient(p,axis=0) if len(p)>1 else p*0;t=t/np.maximum(np.hypot(*t.T),1e-9)[:,None]
        for q,u in zip(p,t): Q[(int(q[0]//48),int(q[1]//48))].append((q,u,l['k']))
        keep.append(l)
    return keep
def isles(A): # groups of lanes joined to no road
    up={}
    def f(a):
        while up.setdefault(a,a)!=a: up[a]=up[up[a]];a=up[a]
        return a
    for i,l in enumerate(A):
        for n,_ in l['N']: up[f(('n',n))]=f(i)
    L=collections.Counter();big=set()
    for i,l in enumerate(A):
        L[f(i)]+=l['len']
        if l['k']<3: big.add(f(i))
    return [l for i,l in enumerate(A) if l['G'] or f(i) in big and L[f(i)]>500 or L[f(i)]>2500]
A=isles(prune(thin([l for l in A if l['k']<3 or l['G'] or T.query(l['p'])[0].min()<LANE])))
# ---- where only two ends are left at a junction the road just turns: one road, with a round bend
def rejoin(A):
    while 1:
        ends=collections.defaultdict(list);cnt=collections.Counter(n for l in A for n in {n for n,_ in l['N']})
        for i,l in enumerate(A):
            for n,a in l['N']:
                if a<4 or a>l['len']-4: ends[n].append((i,0 if a<4 else 1))
        gone=set();new=[]
        for n,v in ends.items():
            if len(v)!=2 or cnt[n]!=2: continue
            (i,e),(j,f)=v
            if i==j or i in gone or j in gone or A[i]['k']!=A[j]['k'] or A[i]['x'] and A[j]['x'] or {m for m,_ in A[i]['N']}&{m for m,_ in A[j]['N']}-{n}: continue # (a road may not run into itself)
            def turn(l):
                L=l['len'];q=dict(l);q['p']=l['p'][::-1];q['c']=cum(q['p']);q['N']=[(m,L-a) for m,a in l['N'][::-1]];q['G']=[(L-b,L-a) for a,b in l['G']];q['x']=[[len(l['p'])-1-m,*r] for m,*r in l['x']];return q
            a=A[i] if e==1 else turn(A[i]);b=A[j] if f==0 else turn(A[j]);u=a['p'][-1]-a['p'][-min(4,len(a['p']))];w=b['p'][min(3,len(b['p'])-1)]-b['p'][0]
            if u@w<-.8*np.hypot(*u)*np.hypot(*w): continue
            q=dict(a);q['p']=np.vstack([a['p'],b['p'][1:]]);q['c']=cum(q['p']);o=q['c'][len(a['p'])-1];q['len']=q['c'][-1];q['N']=a['N']+[(m,t+o) for m,t in b['N'] if m!=n];q['G']=a['G']+[(x+o,y+o) for x,y in b['G']];q['x']=a['x']+[[m+len(a['p'])-1,*r] for m,*r in b['x']];gone|={i,j};new.append(q)
        if not new: return A
        A=[l for i,l in enumerate(A) if i not in gone]+new
if PASS: print();print(json.dumps(sorted({n for l in A for n,_ in l['N']})));sys.exit()
A=rejoin(A)
# ---- one smooth curve each. The bigger road is laid first; what joins it ends on it
def radius(p):
    a=p[1:-1]-p[:-2];b=p[2:]-p[1:-1];t=np.abs(np.arctan2(a[:,0]*b[:,1]-a[:,1]*b[:,0],(a*b).sum(1)));return np.r_[1e9,(np.hypot(*a.T)+np.hypot(*b.T))/2/np.maximum(t,1e-6),1e9]
def smooth(p,k,fix,far=1): # evens out the drawing of the map, then widens every bend to the least radius of its class
    p=dense(p,STEP);n=len(p)
    if n<6: return p
    o=p.copy();pin=np.zeros(n,bool);pin[[0,-1]]=True
    for q in fix:
        i=int(np.hypot(*(p-q).T).argmin())
        if 1<i<n-2 and np.hypot(*(p[i]-q))<12: p[i]=q;pin[i]=True
    o=p.copy()
    for it in range(500):
        r=radius(p);m=r<BEND[k]
        if it>5 and not m.any(): break
        w=np.zeros(n);w[1:-1]=.12 if it<6 else 0
        if m.any(): w=np.maximum(w,.5*np.convolve(m,[.4,.8,1,.8,.4],'same').clip(0,1))
        w[[0,-1]]=0;q=p.copy();q[1:-1]=p[1:-1]+w[1:-1,None]*((p[:-2]+p[2:])/2-p[1:-1]);v=q-o;d=np.hypot(*v.T);cap=np.where(pin,.6,(14,12,10,7)[k]*far);q=o+v*np.minimum(1,cap/np.maximum(d,1e-9))[:,None];p=q
    return p
place={};A.sort(key=lambda l:(l['k'],-l['len']));cnt=collections.Counter(n for l in A for n in {n for n,_ in l['N']});tight=0
for l in A:
    p=l['p'];c=l['c'];f=lambda a:np.array([np.interp(a,c,p[:,0]),np.interp(a,c,p[:,1])]);J=[(n,a) for n,a in l['N'] if cnt[n]>1];L_=c[-1];fix=[]
    p=p.copy()
    for e,i in ((0,0),(L_,-1)): # move the end onto the road it joins, the rest of the way bends after it
        t=[n for n,a in J if abs(a-e)<7 and n in place]
        if t: v=place[t[0]]-p[i];w=np.clip(1-np.abs(c-e)/max(40,min(L_*.8,6*np.hypot(*v))),0,1);p+=v*(w*w*(3-2*w))[:,None];p[i]=place[t[0]]
    fix=[place[n] for n,a in J if n in place and 7<=a<=L_-7]
    for m,q,how in l['x']: fix.append(p[min(m,len(p)-1)])
    q=smooth(p,l['k'],fix)
    if l['k']<3 and radius(q).min()<BEND[l['k']]*.45: # held too tightly by its junctions: the side roads follow instead
        z=smooth(p,l['k'],[p[min(m,len(p)-1)] for m,*_ in l['x']],1.7)
        if radius(z).min()>radius(q).min()*1.15: q=z
    l['q']=q;g=shapely.LineString(q)
    for n,a in J:
        if n not in place: z=g.interpolate(g.project(shapely.Point(f(a))));place[n]=np.array([z.x,z.y])
    if (radius(q)<BEND[l['k']]*.45).any(): tight+=1
for l in A: # a hairpin left where two junctions held a road too tightly opens out; its side roads follow below
    if l['k']<3 and radius(dense(l['q'],STEP)).min()<8 and not l['x']: l['q']=smooth(l['q'],2,[],3)
# ---- every end lies exactly on the road it meets, also where that one was moved later
G_=[shapely.LineString(l['q']) for l in A];TR=shapely.STRtree(G_)
for i,l in enumerate(A):
    q=l['q'].copy();c=cum(q)
    for e in (0,-1):
        n=[m for m,a in l['N'] if abs(a-(0 if e==0 else l['c'][-1]))<7 and cnt[m]>1]
        if not n: continue
        z=shapely.Point(q[e]);b=min((( G_[k].distance(z),k) for k in TR.query(z.buffer(32)) if k!=i),default=(99,0))
        if .5<b[0]<32: w_=G_[b[1]].interpolate(G_[b[1]].project(z));v=np.array([w_.x,w_.y])-q[e];u=np.clip(1-np.abs(c-(c[0] if e==0 else c[-1]))/max(30,min(c[-1]*.8,7*b[0])),0,1);q+=v*(u*u*(3-2*u))[:,None]
    l['q']=q;G_[i]=shapely.LineString(q)
if WIN:
    line=shapely.LineString(RAIL);X=[]
    for l in A:
        for m,sx,how in l['x']:
            w=line.intersection(shapely.LineString(l['q']))
            for w in getattr(w,'geoms',[w]):
                if w.geom_type=='Point' and not any(abs(w.x-v[0])<60 for v in X): X.append([round(w.x),l['k']])
    print();print(json.dumps(dict(roads=[[l['k']]+np.round(np.array(shapely.LineString(l['q']).simplify(.12).coords),1).ravel().tolist() for l in A],over=X)));sys.exit()
# ---- cut at the borders of the map sections and packed
K=F['n'];OUT=f'www/assets/real/{ID}/s%d.json';R=[[] for _ in range(K)];X=[[] for _ in range(K)];org=[json.load(open(OUT%k))['o'] if os.path.exists(OUT%k) else None for k in range(K)];sec=lambda s:np.clip(s//SEC,0,K-1).astype(int);km=collections.Counter()
line=shapely.LineString(RAIL)
for l in A:
    q=l['q'];s,_,_=sd(q);z=sec(s);km[l['k']]+=cum(q)[-1]/1000;i=0
    for a in range(2,len(z)-2): # no cut within a few metres of a junction or right after another
        if z[a]!=z[a-1] and a-i<4: z[i:a]=z[a]
    while i<len(q)-1:
        j=i
        while j+1<len(q) and z[j+1]==z[i]: j+=1
        j=min(j+1,len(q)-1)
        if len(q)-1-j<4: j=len(q)-1
        k=int(z[i]);u=q[i:j+1]
        if org[k] is not None:
            g=np.array(shapely.LineString(u).simplify(.12).coords)-org[k];R[k].append([l['k']]+[int(v) if v==int(v) else v for v in np.round(g,1).ravel().tolist()])
            for m,sx,how in l['x']:
                e=line.intersection(shapely.LineString(u))
                for w in getattr(e,'geoms',[e]):
                    if w.is_empty or w.geom_type!='Point': continue
                    t=line.project(w)
                    if abs(t-sx)>40: continue
                    ln=shapely.LineString(u);d=ln.project(w);a,b=ln.interpolate(max(0,d-4)),ln.interpolate(d+4);c=[sx if how==0 else round(t),l['k'],how,round(w.x-org[k][0],1),round(w.y-org[k][1],1),round(math.atan2(b.y-a.y,b.x-a.x),2)]
                    if not any(abs(c[0]-v[0])<3 and v[1]==c[1] for v in X[k]): X[k].append(c)
        i=j
for k in range(K):
    if org[k] is None: continue
    D=json.load(open(OUT%k));D['roads']=R[k];D['cross']=X[k];D['net']=1;json.dump(D,open(OUT%k,'w'),separators=(',',':'),ensure_ascii=False)
have={c[0] for x in X for c in x if c[2]==0};lost=[int(c) for c in LCS if c>0 and c not in have]
if lost and all(o is not None for o in org): # gates where no road is left are not there either
    try: import fcntl;lk=open('scripts/real/roads.py');fcntl.flock(lk,fcntl.LOCK_EX) # several lines may run side by side
    except ImportError: pass
    f_="www/js/data/real/lines.js";t=open(f_).read().split('\n')
    for i,v in enumerate(t):
        if v.startswith('  "'+ID+'": '):
            o=json.loads(v[len(ID)+6:].rstrip(','));o['crossings']=[c for c in o['crossings'] if c not in lost];o['lc']={k:w for k,w in o['lc'].items() if int(k) not in lost};t[i]='  "'+ID+'": '+json.dumps(o,separators=(',',':'),ensure_ascii=False)+','
    open(f_,'w').write('\n'.join(t))
print('kept',len(A),'km',{k:round(v) for k,v in km.items()},'tight',tight,'gates without road',lost,'over',sum(c[2]==2 for x in X for c in x),'under',sum(c[2]==1 for x in X for c in x))
