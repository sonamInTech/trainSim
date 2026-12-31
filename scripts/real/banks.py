"""Roads beside a canal lie on its bank:  banks.py <line> <frame.json> [--dry]      (after roads.py and gates.py; needs numpy and shapely)
OpenStreetMap draws a canal as a line without a width; the lane on its bank then lies in the water of the game, which built it there on pillars
for kilometres. Every road that runs along narrow water, not across it, moves sideways onto the nearer bank, in one even curve. Side roads that
end on it are cut back or run on over the canal to its new place. Where such a lane met the railway in an opening full of water it is taken out
as far as the next junction. Rewrites 'roads' and 'cross' of www/assets/real/<line>/s<k>.json; a second run finds nothing left to do."""
import sys,json,math,numpy as np,shapely
from shapely import LineString,Point,Polygon,STRtree
from shapely.ops import substring
ID=sys.argv[1];F=json.load(open(sys.argv[2]));DRY='--dry' in sys.argv;OUT=f'www/assets/real/{ID}/s%d.json'
HALF=(5.4,4.2,3.2,2.2,1.5);RMIN=(60,34,20,7,6);STAY=dict(r_mithila=[(-2735,-5985)],r_gangetic=[(25050,19120),(25148,19130)]).get(ID,[]) # judged by eye: moved, they would meet their neighbour badly
TAPER=(130,120,75,45,40);SOFT=(15,13,8,5,4);FREE=2.4;STEP=4.;RAIL=np.array(F['rail']);LINE=LineString(RAIL);RU=np.arange(len(RAIL))*10.
def cum(p): return np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]
SEC=[json.load(open(OUT%k)) for k in range(F['n'])];R=[];W=[]
for k,D in enumerate(SEC):
    o=np.array(D['o'],float)
    for w in D['water']:
        g=Polygon(*(lambda P:(P[0],P[1:]))([np.array(r,float).reshape(-1,3)[:,:2]+o for r in w[2]])).buffer(0)
        if not g.is_empty: W.append(g)
    for r in D['roads']: R.append(dict(sec=k,k=r[0],p=np.array(r[1:],float).reshape(-1,2)+o,new=False))
WT=STRtree(W)
def water(ln,r=0): return [W[j] for j in WT.query(ln.buffer(r) if r else ln)]
def ends_at(q,tol=.4): return [(i,e) for i,r in enumerate(R) if r['p'] is not None for e in (0,-1) if np.hypot(*(r['p'][e]-q))<tol]
# pieces that go on in the next section make one road
def chain(i):
    L=[(i,1)];used={i}
    for side in (0,1):
        while True:
            j,d=L[-1] if side else L[0];q=R[j]['p'][-1 if (d>0)==bool(side) else 0]
            t=[(a,e) for a,e in ends_at(q) if a not in used];
            if len(t)!=1 or R[t[0][0]]['sec']==R[j]['sec'] or R[t[0][0]]['k']!=R[j]['k']: break
            a,e=t[0];used.add(a);L.insert(len(L) if side else 0,(a,(1 if e==0 else -1) if side else (1 if e==-1 else -1)))
    return L
def dense(p):
    o=[p[0]]
    for a,b in zip(p[:-1],p[1:]):
        n=max(1,math.ceil(np.hypot(*(b-a))/STEP))
        for t in range(1,n+1): o.append(a+(b-a)*t/n)
    return np.array(o)
def normals(p,w=3):
    n=len(p);a=np.maximum(0,np.arange(n)-w);b=np.minimum(n-1,np.arange(n)+w);t=p[b]-p[a];t/=np.maximum(np.hypot(*t.T),1e-6)[:,None];return np.c_[-t[:,1],t[:,0]]
def smooth(v,s):
    m=int(3*s)+1;g=np.exp(-.5*(np.arange(-m,m+1)/s)**2);g/=g.sum();return np.convolve(np.pad(v,m,mode='edge'),g,'valid')
def runs(p,k):
    ln=LineString(p);c=water(ln)
    if not c or k<1: return []
    U=shapely.union_all(c);u=cum(p);inw=shapely.contains_xy(U,p[:,0],p[:,1]);I=np.flatnonzero(inw);o=[]
    if not len(I): return []
    h=np.unwrap(np.arctan2(*np.gradient(p,axis=0).T[::-1]));w=5;turn=np.abs(h[np.minimum(len(p)-1,I+w)]-h[np.maximum(0,I-w)]);bend=(turn>1.05)&(turn>=[turn[max(0,i-w):i+w+1].max() for i in range(len(I))]) # at a sharp bend it may change the bank
    for g in np.split(I,np.unique(np.r_[np.flatnonzero(np.diff(u[I])>45)+1,np.flatnonzero(bend)[:1] if bend.sum()==1 else np.flatnonzero(bend&~np.r_[False,bend[:-1]])])):
        if not len(g): continue
        a,b=g[0],g[-1];l=u[b]-u[a];h=float(np.mean(shapely.distance(U.boundary,shapely.points(p[g]))))
        if l>(44 if k>1 else 250) and h<14 and l>5*h+20: o.append((a,b,h))
    return o
stat=dict(kept=0,moved=0,km=0.,side=0,over=0,cut=0,bad=0);seen=set();DROP=[]
def junctions(p,me): # where other roads end on this one, or this one ends on another: length along it
    ln=LineString(p);o=[]
    for i,r in enumerate(R):
        if i in me or r['p'] is None: continue
        for e in (0,-1):
            q=Point(r['p'][e])
            if ln.distance(q)<.6: o.append(ln.project(q))
    return sorted(o)
def put(L,parts): # parts: one polyline for every piece of the chain, in the order of the chain
    for (i,d),p in zip(L,parts): R[i]['p']=None if p is None else (p if d>0 else p[::-1]);R[i]['new']=True
for i0 in range(len(R)):
    if i0 in seen or R[i0]['p'] is None: continue
    L=chain(i0);me={i for i,_ in L};seen|=me;k=R[i0]['k'];P=[R[i]['p'] if d>0 else R[i]['p'][::-1] for i,d in L];Q=[];J=[0]
    for q in P: q=dense(q);Q.append(q if not Q else q[1:]);J.append(J[-1]+len(q)-1)
    p=np.vstack(Q);G=runs(p,k)
    if not G: continue
    u=cum(p);old=p.copy();oldln=LineString(old)
    # the opening of the railway is full of water
    cut=None;x=oldln.intersection(LINE)
    for q in (x.geoms if hasattr(x,'geoms') else [x]) if not x.is_empty else []:
        s=np.interp(LINE.project(q)/LINE.length,[0,1],[0,RU[-1]])
        if any(abs(b[0]-s)<b[1]/2+3 for b in F['bridges']) and any(g.distance(q)<3 for g in water(q.buffer(4))):
            at=oldln.project(q);js=[0,*junctions(p,me),oldln.length];cut=(max(v for v in js if v<=at),min(v for v in js if v>=at));DROP.append((k,q.x,q.y,s));stat['cut']+=1
    N=normals(p);p0=p
    def shift(G):
        off=np.zeros(len(p0));p=p0
        for a,b,h in G:
            if cut and u[a]>cut[0]-20 and u[b]<cut[1]+20: continue
            A=max(0,np.searchsorted(u,u[a]-TAPER[k]));B=min(len(p)-1,np.searchsorted(u,u[b]+TAPER[k]));seg=p[A:B+1];ln=LineString(seg)
            c=[g for g in water(ln) if g.intersection(ln).length>25] or water(ln);Z=shapely.union_all([g.buffer(HALF[k]+FREE) for g in c]);best=None
            for sg in (1,-1):
                o=np.zeros(len(seg));todo=shapely.contains_xy(Z,seg[:,0],seg[:,1])
                for t in np.arange(.5,46,.5):
                    if not todo.any(): break
                    q=seg+N[A:B+1]*sg*t;now=todo&~shapely.contains_xy(Z,q[:,0],q[:,1]);o[now]=t;todo&=~now
                o[todo]=46;m=np.median(o[o>0]) if (o>0).any() else 0;o=np.minimum(o,max(2.2*m,m+7)) # a side canal that comes in is crossed, not walked round
                w=5;r=np.array([o[max(0,i-w):i+w+1].max() for i in range(len(o))]);fade=np.minimum(1,np.minimum((u[A:B+1]-u[A])/TAPER[k],(u[B]-u[A:B+1])/TAPER[k]))
                if A==0: fade[:len(fade)//2]=1
                if B==len(p)-1: fade[len(fade)//2:]=1
                r=smooth(r*fade,SOFT[k]);q=LineString(seg+N[A:B+1]*sg*r[:,None]);rail=q.distance(LINE);cost=r.mean()+(60 if rail<15 and ln.distance(LINE)>rail+.5 else 0)
                for i,R_ in enumerate(R): # side roads on this side are cut back, the others have to cross the water
                    if i in me or R_['p'] is None: continue
                    for e in (0,-1):
                        if ln.distance(Point(R_['p'][e]))<.6:
                            z=ln.project(Point(R_['p'][e]));f=min(len(seg)-1,np.searchsorted(cum(seg),z));z=R_['p'][e-1 if e else min(2,len(R_['p'])-1)]-seg[f];cost+=0 if (z@N[A+f])*sg>0 else 5
                if best is None or cost<best[0]: best=(cost,sg,r)
            off[A:B+1]=np.where(np.abs(best[1]*best[2])>np.abs(off[A:B+1]),best[1]*best[2],off[A:B+1]);
        p=p+N*off[:,None];hit=np.abs(off)>.05;soft=np.convolve(hit,np.ones(9),'same')>0
        for _ in range(10):
            q=p.copy();q[1:-1]=(p[:-2]+2*p[1:-1]+p[2:])/4;p=np.where(soft[:,None],q,p)
        p[0]=old[0]+N[0]*off[0];p[-1]=old[-1]+N[-1]*off[-1]
        for e in (0,-1): # an end stays on the road it met
            if abs(off[e])<.05: continue
            best=None
            for i,r in enumerate(R):
                if i in me or r['p'] is None: continue
                l=LineString(r['p'])
                if l.distance(Point(old[e]))<.6: z=l.interpolate(l.project(Point(p[e])));z=np.array([z.x,z.y]);d=np.hypot(*(z-p[e]));best=min(best,(d,tuple(z))) if best else (d,tuple(z))
            if best and best[0]<30:
                z=np.array(best[1])-p[e];m=min(len(p)-1,8);w=np.linspace(1,0,m+1)[:,None]
                if e==0: p[:m+1]+=z*w
                else: p[-m-1:]+=(z*w)[::-1]
        return p,off
    def soaked(q,a,b): w=LineString(q[a:b+1]);c=water(w);return w.intersection(shapely.union_all(c)).length if c else 0
    def tight(q,a,b): # least radius between two points of the road, read over 8 m
        q=q[max(0,a-20):b+21:2];v=np.diff(q,axis=0);h=np.unwrap(np.arctan2(v[:,1],v[:,0]));return (np.hypot(*v.T)[1:]/np.maximum(np.abs(np.diff(h)),1e-6)).min() if len(q)>3 else 1e9
    G=[g for g in G if not any(np.hypot(*(p0[g[0]:g[1]+1]-q).T).min()<25 for q in STAY)]
    G=[g for g in G if not(cut and u[g[0]]>cut[0]-20 and u[g[1]]<cut[1]+20)]
    while True:
        p,off=shift(G);left=[g for g in runs(p,k) if not(cut and u[g[0]]>cut[0]-25 and u[g[1]]<cut[1]+25)]
        bad=[g for g in G if any(l[0]<=g[1]+3 and l[1]>=g[0]-3 for l in left) or soaked(p,g[0],g[1])>.35*soaked(p0,g[0],g[1]) or tight(p,g[0],g[1])<min(RMIN[k],tight(p0,g[0],g[1])*.8)]
        if not bad: break
        for a,b,h in bad: stat['kept']+=1;print('  stays',R[i0]['sec'],'k',k,tuple(np.round(p0[(a+b)//2]).astype(int)),round(u[b]-u[a]),'m',round(h,1),'radius',round(float(tight(p,a,b)),1),'was',round(float(tight(p0,a,b)),1))
        G=[g for g in G if g not in bad]
    if not G and not cut: continue
    stat['moved']+=len(G);stat['km']+=sum(u[b]-u[a] for a,b,_ in G)/1000
    # what goes at the railway
    keep=[(0,len(p)-1)]
    if cut: a,b=np.searchsorted(u,cut[0]-.3),np.searchsorted(u,cut[1]+.3)-1;keep=[(0,int(a)),(int(b),len(p)-1)]
    new=LineString(p);gone=LineString(p[keep[0][1]:keep[1][0]+1]) if cut and keep[1][0]>keep[0][1] else None
    parts=[];extra=[]
    for m in range(len(P)):
        a,b=J[m],J[m+1];o=[(max(a,x),min(b,y)) for x,y in keep if min(b,y)-max(a,x)>=2];q=[p[x:y+1] for x,y in o]
        parts.append(q[0] if q else None);extra+=[(m,z) for z in q[1:]]
    nb=[(i,e) for i,r in enumerate(R) if i not in me and r['p'] is not None for e in (0,-1) if oldln.distance(Point(r['p'][e]))<.6]
    put(L,parts)
    for m,z in extra: R.append(dict(sec=R[L[m][0]]['sec'],k=k,p=z,new=True));seen.add(len(R)-1)
    for i,e in nb: # side roads
        r=R[i]['p'] if e==-1 else R[i]['p'][::-1];q=Point(r[-1])
        if new.distance(q)<.1: continue
        l=LineString(r);x=l.intersection(new);z=[v for v in sorted(l.project(g if g.geom_type=='Point' else Point(g.coords[0])) for g in (x.geoms if hasattr(x,'geoms') else [x])) if l.length-v<70] if not x.is_empty else []
        if z:
            z=z[0]
            r=np.array(substring(l,0,z).coords) if z>4 else r;stat['side']+=1
        else:
            g=new.interpolate(new.project(q));d=q.distance(g);z=np.array([g.x,g.y])
            if d>60: stat['bad']+=1;print('  side road too far',i,e,round(d));continue
            b=r[-1];far=np.array([b[0],b[1]])+(b-r[-2])/max(1e-6,np.hypot(*(b-r[-2])))*d;y=LineString([b,b+(far-b)*1.5]).intersection(new)
            if not y.is_empty and y.geom_type=='Point': z=np.array([y.x,y.y])
            r=np.vstack([r,z]);stat['over' if d>3 else 'side']+=1
        R[i]['p']=r if e==-1 else r[::-1];R[i]['new']=True
# crossings of the railway: they follow, or go with their road
n=0
for k,D in enumerate(SEC):
    o=np.array(D['o'],float);C=[]
    for c in D['cross']:
        q=np.array(c[3:5])+o
        if any(d[0]==c[1] and np.hypot(q[0]-d[1],q[1]-d[2])<12 for d in DROP): n+=1;continue
        C.append(c)
        for r in R:
            if r['new'] and r['p'] is not None and r['k']==c[1] and LineString(r['p']).distance(Point(q))>.5 and LineString(r['p']).distance(Point(q))<20:
                x=LineString(r['p']).intersection(LINE)
                if x.geom_type=='Point' and x.distance(Point(q))<25: c[0]=round(float(np.interp(LINE.project(x)/LINE.length,[0,1],[0,RU[-1]])));c[3]=round(x.x-o[0],1);c[4]=round(x.y-o[1],1);print('  crossing moved',c)
    D['cross']=C
print(ID,{a:round(b,1) for a,b in stat.items()},'crossings taken out',n,'pieces changed',sum(r['new'] for r in R),'of',len(R))
if '--plan' in sys.argv: json.dump([dict(sec=r['sec'],k=r['k'],new=r['new'],p=np.round(r['p'],1).ravel().tolist()) for r in R if r['p'] is not None],open(sys.argv[sys.argv.index('--plan')+1],'w'))
if not DRY:
    for k,D in enumerate(SEC):
        o=np.array(D['o'],float);t=[];old={}
        if not any(r['new'] for r in R if r['sec']==k): 
            continue
        for r in R:
            if r['sec']!=k or r['p'] is None: continue
            q=np.array(LineString(r['p']).simplify(.12).coords) if r['new'] else r['p'];t.append([r['k']]+[round(float(v),1) for v in (q-o).ravel()])
        D['roads']=t;json.dump(D,open(OUT%k,'w'),separators=(',',':'),ensure_ascii=False)
