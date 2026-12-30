"""Roads meet the railway squarely:  gates.py <line> <frame.json> [--dry] [--again]
Run after roads.py. A road that slants or bends over the rails is laid anew near the line, as the railway asks for in reality: straight and
nearly at right angles over the tracks and past the barriers (or through the opening of a bridge), then one easy curve back into its old course.
Side roads that end on the piece that moved follow it. Rewrites 'roads' and 'cross' of www/assets/real/<line>/s<k>.json and the angle 'a' of
every gate in lines.js. A crossing moves a few metres along the line where a mast or a signal would stand on the road. With --again (and a new
frame) it looks only at slanting roads that still meet a mast."""
import sys,json,math,os,collections,numpy as np,shapely
ID=sys.argv[1];F=json.load(open(sys.argv[2]));DRY='--dry' in sys.argv
HALF=(5.4,4.2,3.2,2.2,1.5);RMIN=(90,48,28,15,10);RUN=(35,50,70,95,125,160);STEP=2.5;OUT=f'www/assets/real/{ID}/s%d.json'
RAIL=np.array(F['rail']);EDGE=np.array(F['edge']);T_=np.gradient(RAIL,axis=0);T_/=np.hypot(*T_.T)[:,None];LINE=shapely.LineString(RAIL)
def cum(p): return np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]
def at(p,c,a): return np.array([np.interp(a,c,p[:,0]),np.interp(a,c,p[:,1])])
def dense(p,n0=1):
    c=cum(p);n=max(n0,math.ceil(c[-1]/STEP));u=np.linspace(0,c[-1],n+1);return np.c_[np.interp(u,c,p[:,0]),np.interp(u,c,p[:,1])]
def rail(s): u=np.arange(len(RAIL))*10.;return at(RAIL,u,s),(lambda v:v/np.hypot(*v))(at(T_,u,s)),at(EDGE,u,s)
def radius(p):
    a=p[1:-1]-p[:-2];b=p[2:]-p[1:-1];t=np.abs(np.arctan2(a[:,0]*b[:,1]-a[:,1]*b[:,0],(a*b).sum(1)));return (np.hypot(*a.T)+np.hypot(*b.T))/2/np.maximum(t,1e-6)
def smin(p): # least radius, read over some 7 m so that single points do not count
    q=dense(p);return radius(q[::3]).min() if len(q)>8 else 1e9
K=F['n'];SEC=[json.load(open(OUT%k)) for k in range(K)];R=[] # every piece: section, class, points
for k,D in enumerate(SEC):
    o=np.array(D['o'],float)
    for r in D['roads']: R.append(dict(sec=k,k=r[0],p=np.array(r[1:],float).reshape(-1,2)+o,raw=r))
def ends(r): return r['p'][0],r['p'][-1]
EN=collections.defaultdict(list)
for i,r in enumerate(R):
    for e in (0,1): q=ends(r)[e];EN[(round(q[0]/4),round(q[1]/4))].append((i,e))
def touching(q,not_,tol=.35):
    a,b=round(q[0]/4),round(q[1]/4);return [(i,e) for x in(-1,0,1) for y in(-1,0,1) for i,e in EN.get((a+x,b+y),()) if i!=not_ and np.hypot(*(ends(R[i])[e]-q))<tol]
X=[]
for k,D in enumerate(SEC):
    for c in D['cross']:
        if c[2] in (0,1): X.append((k,c))
hw=lambda k:HALF[k]
SIG=np.array(F.get('signals') or [-1e9])
def clear(s,k): # masts of the overhead line stand every 45 m, signals where they are: none of them on the road
    ok=lambda x:abs(x-round(x/45)*45)>=hw(k)+1.4 and np.abs(SIG-x).min()>=hw(k)+2 and all(abs(b[0]-x)>b[1]/2+hw(k)+3 for b in F['bridges'])
    return next((float(s+e*f) for e in range(0,11) for f in (1,-1) if ok(s+e*f)),float(s))
AGAIN='--again' in sys.argv;stat=collections.Counter();worst=[];LCA={}
def tree(): return shapely.STRtree([shapely.LineString(r['p']) for r in R])
TR=tree();stale=set()
for sec,c in sorted(X,key=lambda q:(q[1][1],q[1][0])):
    if AGAIN and c[2]==1: continue
    s,k,how=c[:3];o=np.array(SEC[sec]['o'],float);X0=np.array(c[3:5])+o;s_=float(s);br=None
    if how==1:
        br=min(F['bridges'],key=lambda b:abs(b[0]-s));
        if br[1]>42: stat['long bridge']+=1;continue
        same=[q for _,q in X if q[2]==1 and abs(q[0]-br[0])<br[1]/2+4 and q is not c]
        if not same and br[1]>=2*hw(k)+2: s_=float(br[0])
    elif AGAIN: # only where a slanting road still meets a mast or a signal beside the track
        g=c[5]-math.atan2(*rail(s_)[1][::-1]);cot=math.cos(g)/math.sin(g);w=hw(k)/abs(math.sin(g))+.6;ok=lambda x:all(abs(a-x-d*cot)>=w for a,d in F['posts'] if abs(a-x)<30)
        if ok(s): continue
        s_=next((float(s+e*f) for e in range(1,13) for f in (1,-1) if ok(s+e*f)),s_)
    else: s_=clear(s,k)
    Xc,T,E=rail(s_);N=np.array([-T[1],T[0]])
    if np.hypot(*(Xc-X0))>14: Xc,T,E=rail(s);N=np.array([-T[1],T[0]])
    # the piece of road that crosses here
    near=[(shapely.LineString(R[i]['p']).distance(shapely.Point(X0)),i) for i in TR.query(shapely.Point(X0).buffer(30)) if R[i]['k']==k];near=[q for q in near if q[0]<2.5]
    if not near: stat['no road']+=1;continue
    i0=min(near)[1];chain=[(i0,False)];P=[R[i0]['p']]
    for side in (1,0): # over the border of a section it runs on in another file
        i=i0;e=side
        q=ends(R[i])[e];t=touching(q,i);t=[(j,f) for j,f in t if R[j]['sec']!=R[i]['sec'] and R[j]['k']==k]
        if len(t)==1 and len(touching(q,i))==1:
            j,f=t[0];p=R[j]['p'] if (f==0)==(side==1) else R[j]['p'][::-1]
            if side: chain.append((j,f==1));P.append(p)
            else: chain.insert(0,(j,f==0));P.insert(0,p)
    whole=np.vstack([P[0]]+[p[1:] for p in P[1:]]);cw=cum(whole);cut=np.cumsum([0]+[cum(p)[-1] for p in P]) # where each piece begins
    c0=shapely.LineString(whole).project(shapely.Point(X0));v=at(whole,cw,min(cw[-1],c0+5))-at(whole,cw,max(0,c0-5));v/=np.hypot(*v);sg=1 if v@N>=0 else -1
    phi=math.atan2(v@T,sg*(v@N)) # slant: 0 = square to the track
    a,b=whole[cw<c0-1e-6],whole[cw>c0+1e-6];X_=at(whole,cw,c0);A=dense(np.vstack([X_[None],a[::-1]]),2)[::-1] if len(a) else X_[None];B=dense(np.vstack([X_[None],b]),2) if len(b) else X_[None]
    old=np.vstack([A,B[1:]]);m=len(A)-1;co=cum(old);co-=co[m];n=len(old)
    lo,hi=E[0],E[1];far=(12 if k<3 else 10) if how==0 else 7;ha,hb=(far-lo,far+hi) if sg>0 else (far+hi,far-lo) # straight that far before and after the main track
    others=[co[int(np.argmin(np.hypot(*(old-(np.array(q[3:5])+np.array(SEC[z]['o'],float))).T)))] for z,q in X if q is not c and abs(q[0]-s)<700 and shapely.LineString(old).distance(shapely.Point(np.array(q[3:5])+np.array(SEC[z]['o'],float)))<2.5]
    la=min(abs(z)/2 for z in others if z<-1) if any(z<-1 for z in others) else 1e9;lb=min(z/2 for z in others if z>1) if any(z>1 for z in others) else 1e9
    mates=set(j for j,_ in chain);NEAR=[j for j in TR.query(shapely.LineString(old[(co>-190)&(co<190)] if n>1 else old).buffer(14)) if j not in mates]
    LS={j:shapely.LineString(R[j]['p']) for j in NEAR};feet=[(j,e) for j in NEAR for e in (0,1) if shapely.LineString(old).distance(shapely.Point(ends(R[j])[e]))<.8]
    def host(q): h=[(LS[j].distance(shapely.Point(q)),j) for j in NEAR if (j,0) not in feet and (j,1) not in feet or min(np.hypot(*(ends(R[j])[0]-q)),np.hypot(*(ends(R[j])[1]-q)))>3];h=min(h,default=(9,0));return h[1] if h[0]<1 else None
    base=shapely.LineString(old);cross0={j for j in NEAR if base.crosses(LS[j])}
    ground=[z for z in F['stations'] if z['s0']-60<s<z['s1']+60]
    def lateral(p): u=np.array([LINE.project(shapely.Point(q)) for q in p]);w=np.array([LINE.interpolate(z).coords[0] for z in u]);f=u/LINE.length*(len(RAIL)-1);i=np.clip(np.round(f).astype(int),0,len(RAIL)-1);d=p-w;return i*10.,d[:,0]*-T_[i,1]+d[:,1]*T_[i,0],i
    best=None
    for f in (0,.2,.4,.6,.8,1.):
        ph=phi*f if abs(phi)>.03 else 0;u=sg*N*math.cos(ph)+T*math.sin(ph);h1,h2=ha/math.cos(ph),hb/math.cos(ph)
        if abs(ph)>1.15: continue
        for D1 in RUN:
            res=None
            ca,cb=max(co[0],-min(h1+D1,la)),min(co[-1],min(h2+D1,lb));ia,ib=int(np.searchsorted(co,ca)),int(np.searchsorted(co,cb,side='right')-1);hs1,hs2=min(h1,-co[ia]*.8),min(h2,co[ib]*.8)
            t=co.copy();fixv=np.full((n,2),np.nan);w=(co>=-hs1-1e-6)&(co<=hs2+1e-6);fixv[w]=Xc+co[w][:,None]*u
            for side,ie in ((-1,ia),(1,ib)):
                rng=(np.arange(n)<=ie) if side<0 else (np.arange(n)>=ie);fixv[rng]=np.where(np.isnan(fixv[rng]),old[rng],fixv[rng])
                if ie in (0,n-1): # an end on another road may slide along it
                    j=host(old[ie])
                    if j is not None:
                        L=LS[j];g=shapely.LineString([Xc,Xc+u*co[ie]*2.2]).intersection(L);g=[z for z in getattr(g,'geoms',[g]) if z.geom_type=='Point' and not z.is_empty];g=min(g,key=lambda z:z.distance(shapely.Point(old[ie])),default=None)
                        if g is not None and g.distance(shapely.Point(old[ie]))<34 and 6<L.project(g)<L.length-6: fixv[ie]=[g.x,g.y]
            free=np.where(np.isnan(fixv[:,0]))[0];p=np.where(np.isnan(fixv),0,fixv)
            if len(free):
                lo_,hi_=max(1,free[0]-1),min(n-2,free[-1]+1);rows=np.arange(lo_,hi_+1);M=np.zeros((len(rows),n));M[np.arange(len(rows)),rows-1]=1;M[np.arange(len(rows)),rows]=-2;M[np.arange(len(rows)),rows+1]=1
                sol,*_=np.linalg.lstsq(M[:,free],-M@p,rcond=None);p[free]=sol
            z=slice(max(0,ia-4),min(n,ib+5));r=smin(p[z]);r0=smin(old[z]) if n>8 else 1e9
            if np.hypot(*np.diff(p[z],axis=0).T).min()<.5: continue
            q=shapely.LineString(p)
            if not q.is_simple and base.is_simple or {j for j in NEAR if q.crosses(LS[j])}-cross0-{j for j,_ in feet}: continue
            sm,d,ix=lateral(p[z]);out=np.maximum(EDGE[ix,0]-d,d-EDGE[ix,1]);cz=co[z];mid=(cz>=-hs1-1)&(cz<=hs2+1);_,d0,i1=lateral(old[z]);out0=np.maximum(EDGE[i1,0]-d0,d0-EDGE[i1,1])
            if ((out<hw(k)+5)&~mid&(out<out0-.3)).any(): continue
            bad=False
            for st in ground: g=lambda dd,oo:(dd>st['land'][0]-2)&(dd<st['land'][1]-.5)&(sm>st['s0']-32)&(sm<st['s1']+32);bad|=bool((g(d,out)&~g(d0,out0)&~mid).any())
            if bad: continue
            room=1. # keeps its distance from roads it does not meet
            for j in NEAR:
                if (j,0) in feet or (j,1) in feet or j in cross0: continue
                g=LS[j].distance(q);g0=LS[j].distance(base)
                if g0>1 and g<min(g0-.5,hw(k)+hw(R[j]['k'])+2): room=0
            if not room: continue
            res=(min(r/RMIN[k],1),ia,ib,p,ph,r,u)
            if best is None or res[0]>best[0]+.02 and best[0]<1: best=res
            if r>=RMIN[k]: break
        if best is not None and best[0]>=1: break
    if best is None and how==0: # it stays as it is: the gate goes where it really runs between the barriers
        p1,p2=at(old,co,-(5-lo if sg>0 else 5+hi)),at(old,co,5+hi if sg>0 else 5-lo);u=(p2-p1)/np.hypot(*(p2-p1));z=p1-Xc;s2=s_+z@T-(z@N)*(u@T)/(u@N);c[0]=round(s2);v=Xc+T*(s2-s_)-o;c[3:6]=[round(float(v[0]),1),round(float(v[1]),1),round(math.atan2(u[1],u[0]),3)];LCA[str(s)]=(c[0],c[5])
    if best is None: stat['kept']+=1;worst.append((round(s),k,how,round(math.degrees(phi)),'kept'));continue
    _,wa,wb,p,ph,r,u=best;moved=np.hypot(*(p-old).T)
    stat['gate' if how==0 else 'under']+=1
    if r<RMIN[k]*.6: worst.append((round(s),k,how,round(math.degrees(phi)),round(math.degrees(ph)),'radius',round(float(r),1)))
    # back into the pieces, side roads after it
    for (j,rev),a,b in zip(chain,cut[:-1]-c0,cut[1:]-c0):
        z=R[j]['p'][::-1] if rev else R[j]['p'];cz=a+cum(z);w=(co>=max(a,co[wa])-1e-6)&(co<=min(b,co[wb])+1e-6);q=p[w];e0,e1=co[w][0] if w.any() else 0,co[w][-1] if w.any() else 0 # only the part that moved is drawn anew
        for g in (a,b): # the border of two files: both get the same new point
            if len(q) and 0<np.searchsorted(cut-c0,g-1e-9)<len(chain) and co[wa]<g<co[wb]:
                h=at(p,co,g)[None]
                if g==a: q=np.vstack([h,q]);e0=g
                else: q=np.vstack([q,h]);e1=g
        if len(q)<2: continue
        q=np.array(shapely.LineString(q).simplify(.06).coords);q=np.vstack([z[cz<e0-.3],q,z[cz>e1+.3]]);R[j]['p']=q[::-1] if rev else q;R[j]['new']=True
    for j,e in feet:
        q=ends(R[j])[e];i=int(np.argmin(np.hypot(*(old-q).T)));g=shapely.LineString(p);v0=p[i]-old[i]
        if np.hypot(*v0)<.02: continue
        tgt=q+v0;g_=g.interpolate(g.project(shapely.Point(tgt)));v0=np.array([g_.x,g_.y])-q;z=R[j]['p'];cz=cum(z);pp=dense(z,2);cc=cum(pp);w=np.clip(1-np.abs(cc-(0 if e==0 else cc[-1]))/max(24,min(cc[-1]*.85,7*np.hypot(*v0))),0,1);pp=(pp+v0*(w*w*(3-2*w))[:,None])[w>0];m_=(cz>cc[w>0][-1]+.3) if e==0 else (cz<cc[w>0][0]-.3)
        pp=np.array(shapely.LineString(pp).simplify(.08).coords) if len(pp)>1 else pp;R[j]['p']=np.vstack([pp,z[m_]] if e==0 else [z[m_],pp]);R[j]['new']=True;stat['side roads']+=1
    TR=tree();c[0]=round(s_);v=np.round(Xc-o,1);c[3:5]=[float(v[0]),float(v[1])];c[5]=round(math.atan2(u[1],u[0]),3)
    if how==0: LCA[str(s)]=(c[0],c[5]);stat['shifted']+=c[0]!=s
    for z,q in X:
        if q is not c and q[0]==s and q[1]==k and q[2]==how: v=Xc-np.array(SEC[z]['o'],float);q[0]=c[0];q[3:6]=[round(float(v[0]),1),round(float(v[1]),1),c[5]]
num=lambda v:int(v) if v==int(v) else v
for z,q in list(X): # where the road goes on in the next file near the rails, that file knows the crossing too (or the game cuts the road there)
    w=np.array(q[3:5])+np.array(SEC[z]['o'],float);g=shapely.Point(w)
    for y in (z-1,z+1):
        if 0<=y<K and not any(abs(f[0]-q[0])<14 and f[1]==q[1] and f[2]==q[2] for f in SEC[y]['cross']) and any(r['sec']==y and r['k']==q[1] and shapely.LineString(r['p']).distance(g)<30 and min(np.hypot(*(e-w)) for e in ends(r))<30 and any(R[j]['sec']==z for e in (0,1) for j,_ in touching(ends(r)[e],-1)) for r in R):
            v=np.round(w-np.array(SEC[y]['o'],float),1);SEC[y]['cross'].append([*q[:3],float(v[0]),float(v[1]),*q[5:]]);stat['shared']+=1
for k,D in enumerate(SEC):
    o=np.array(D['o'],float);D['roads']=[[r['k']]+[num(v) for v in np.round(r['p']-o,2).ravel().tolist()] if r.get('new') else r['raw'] for r in R if r['sec']==k]
    if not DRY: json.dump(D,open(OUT%k,'w'),separators=(',',':'),ensure_ascii=False)
if LCA and not DRY:
    f_='www/js/data/real/lines.js';t=open(f_,newline='').read().split('\n')
    for i,v in enumerate(t):
        if v.startswith('  "'+ID+'": '):
            o=json.loads(v[len(ID)+6:].rstrip().rstrip(','))
            for g,(z,a) in LCA.items():
                if g in o['lc']: o['lc'][g]['a']=a
            to={g:z for g,(z,a) in LCA.items()};o['crossings']=[to.get(str(g),g) for g in o['crossings']];o['lc']={str(to.get(g,g)):v for g,v in o['lc'].items()}
            t[i]='  "'+ID+'": '+json.dumps(o,separators=(',',':'),ensure_ascii=False)+','
    open(f_,'w',newline='').write('\n'.join(t))
print(ID,dict(stat),worst)
