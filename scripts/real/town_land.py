"""Land cover, colours seen from space and heights round every station, on the frame of town_map.py:
python town_land.py <work folder> <part/of>     (sources as in make.py: ESA WorldCover, Sentinel-2, Copernicus DEM)"""
import sys,os,json,glob,time,numpy as np
HERE=os.path.dirname(os.path.abspath(__file__));sys.path.insert(0,HERE);WK=os.path.abspath(sys.argv[1]);part=sys.argv[2];a,b=map(int,part.split('/'))
os.makedirs(f'{WK}/land{a}',exist_ok=True);os.chdir(f'{WK}/land{a}');sys.argv=['make.py','punjab','none']
import make as M
from scipy.ndimage import map_coordinates,gaussian_filter,minimum_filter
M.C=dict(season=(2024,11,2024,12));M.W=f'{WK}/land{a}/';BAND0=dict(M.BAND)
F=sorted(f for f in glob.glob(WK+'/*.json') if not f.endswith('_land.json'));P=[]
for f in F: d=json.load(open(f));P.append((round(d['lat']),d['lon'],f))
P.sort();P=P[len(P)*a//b:len(P)*(a+1)//b]
for _,_,f in P:
    out=f[:-5]+'_land.json'
    if os.path.exists(out): continue
    t=time.time();D=json.load(open(f));code=D['code'];U=D['U'];V=640
    try:
        M.LA0,M.LO0=D['lat'],D['lon'];M.KX=np.cos(np.radians(M.LA0))*111320;M.DEMS.clear();pad=.03;M.BOX=(M.LO0-pad,M.LA0-pad,M.LO0+pad,M.LA0+pad)
        ax=np.array(D['axis']);H=np.gradient(ax,axis=0);H/=np.hypot(*H.T)[:,None];ua=(np.arange(len(ax))-(len(ax)-1)/2)*20
        def at(u,v): x,z,hx,hz=(np.interp(u,ua,q) for q in(ax[:,0],ax[:,1],H[:,0],H[:,1]));n=np.hypot(hx,hz);return x-hz/n*v,z+hx/n*v
        def grid(st): u=np.arange(-U+st/2,U,st);v=np.arange(-V+st/2,V,st);return np.meshgrid(u,v)
        x,z=at(*grid(20.));x0,x1,z0,z1=x.min()-60,x.max()+60,z.min()-60,z.max()+60;xs=np.arange(x0,x1,10.);zs=np.arange(z0,z1,10.)
        cv=M.cover(xs,zs);C=cv[np.clip(np.round((z-z0)/10).astype(int),0,len(zs)-1),np.clip(np.round((x-x0)/10).astype(int),0,len(xs)-1)]
        # clouds or an empty corner of the picture: another season, then the picture of the neighbouring square
        best=None;own=set(M.mgrs.MGRS().toMGRS(M.toLat(q),M.toLon(p),MGRSPrecision=0) for p in(x0,x1) for q in(z0,z1));near=[None]+sorted({M.mgrs.MGRS().toMGRS(D['lat']+i,D['lon']+j,MGRSPrecision=0) for i in(-.25,0,.25) for j in(-.5,0,.5)}-own)
        for se,nb in [((2024,11,2024,12),None),((2025,1,2025,2),None),((2025,3,2025,4),None),((2023,10,2023,11),None)]+[((2024,11,2024,12),n) for n in near[1:]]:
            M.C=dict(season=se)
            if (se,nb)!=((2024,11,2024,12),None):
                if os.path.exists('scenes.json'): os.remove('scenes.json')
            M.BAND=dict({t:nb for t in own},**{}) if nb else BAND0
            try: q=M.sat(xs,zs)
            except Exception as e: print(code,'picture',se,nb,repr(e)[:80],flush=True);continue
            bad=float((q.sum(-1)<.02).mean())+float((q.min(-1)>.72).mean())
            if best is None or bad<best[0]: best=(bad,q)
            if bad<.03: break
        M.BAND=BAND0;sa=gaussian_filter(best[1],(.9,.9,0));x,z=at(*grid(25.));S=np.stack([map_coordinates(sa[...,k],[(z-z0)/10,(x-x0)/10],order=1,mode='nearest') for k in range(3)],-1)
        # heights: the model sees roofs and trees, so the lowest of the points around, evened out; measured from the railway itself
        x,z=at(*grid(40.));lo,la=M.toLon(xs[::3]),M.toLat(zs[::3]);lo,la=np.meshgrid(lo,la);h=M.dem(lo,la);h=gaussian_filter(minimum_filter(h,3),1.2);R=map_coordinates(h,[(z-z0)/30,(x-x0)/30],order=1,mode='nearest');nv=len(R);R=R-np.median(R[nv//2-1:nv//2+1],0)[None,:]
        json.dump(dict(c=M.b64(C.astype(np.uint8).tobytes()),nc=[C.shape[1],C.shape[0]],s=M.webp(S,70),rel=np.round(R).astype(int).tolist()),open(out,'w'),separators=(',',':'))
        print(code,'cover',np.bincount(C.ravel(),minlength=10).tolist(),'sat',S.mean((0,1)).round(3).tolist(),'dark',round(float((S.sum(-1)<.02).mean()),2),'relief',np.percentile(R,[2,98]).round().tolist(),f'{time.time()-t:.0f}s',flush=True)
    except Exception as e: print(code,'FAILED',repr(e)[:200],flush=True)
