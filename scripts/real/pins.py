"""Where the stations of the all-India network really stand:  python pins.py <stations and platforms.parquet>  → pins.json {code: [lat, lon]}
(the pins of stations.json are up to some kilometres off; matched by name with the stations of OpenStreetMap)"""
import json,sys,os,re,difflib,numpy as np,pyarrow.parquet as pq,shapely
H=os.path.dirname(os.path.abspath(__file__));S=json.load(open(H+'/../../www/js/data/stations.json'));S=S if isinstance(S,list) else S['stations']
FIX={'SINA':'srinagar','VID':'vilavade','MCTM':'udhampur','SMVB':'visvesvaraya terminal','PCOI':'chheoki','KDKN':'kendukona','BNC':'bengaluru cantonment','ALLP':'alappuzha','DLI':'delhi junction','MLDT':'malda town','BSR':'vasai road','DKAE':'dankuni','SBC':'bengaluru','MAS':'chennai central'}
clean=lambda t:re.sub(r'\b(jn|junction|jct|railway|station|cantt|cantonment|halt|rd|road|terminus|terminal|city|town|central)\b|[^a-z ]',' ',t.lower().replace('\u0101','a')).split()
N=[];P=[]
for q in pq.read_table(sys.argv[1]).to_pylist():
    c=shapely.from_wkb(q['geometry']).centroid
    if q['class']=='platform': P.append((c.y,c.x));continue
    nm=q['names'] or {};com=dict(nm.get('common') or []);t={v for v in(nm.get('primary'),com.get('en')) if v};N.append((c.y,c.x,' | '.join(t),[' '.join(clean(v)) for v in t]))
A=np.array([q[:2] for q in N]);B=np.array(P);out={};bad=[]
for s in S:
    k=np.cos(np.radians(s['lat']))*111320;d=np.hypot((A[:,0]-s['lat'])*110650,(A[:,1]-s['lon'])*k);me=' '.join(clean(FIX.get(s['code'],s['name'])));best=None
    for i in ([] if s['code']=='BNC' else np.where(d<26000)[0]):
        if not N[i][3]: continue
        r=max(difflib.SequenceMatcher(None,me,v).ratio() if v else 0 for v in N[i][3]);r=max(r,.9 if any(me and me in v for v in N[i][3]) else 0);sc=r-d[i]/40000+.3*max(difflib.SequenceMatcher(None,FIX.get(s['code'],s['name']).lower().replace('cantt','cantonment').replace(' jn',' junction'),v.lower()).ratio() for v in N[i][2].split(' | '))
        if r>.72 and (best is None or sc>best[0]): best=(sc,i,r)
    if best: i=best[1];out[s['code']]=[round(float(A[i][0]),6),round(float(A[i][1]),6)];off=d[i]
    else:
        i=d.argmin();off=d[i];p=np.hypot((B[:,0]-s['lat'])*110650,(B[:,1]-s['lon'])*k)
        if d[i]<350: out[s['code']]=[round(float(A[i][0]),6),round(float(A[i][1]),6)]
        elif (p<350).any(): out[s['code']]=[round(float(v),6) for v in B[p<350].mean(0)]
        bad.append((s['code'],s['name'],round(d[i]),N[i][2],int((p<350).sum())));continue
    if off>1500: print('moved',s['code'],s['name'],round(off),N[i][2])
print('no name match');[print(' ',*q) for q in bad];json.dump(out,open(H+'/pins.json','w'),separators=(',',':'));print(len(out),'of',len(S))
