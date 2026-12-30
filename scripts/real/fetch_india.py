"""Map data round every station of the all-India network, read in one pass from the Overture archive:
python fetch_india.py <out folder> <segment|infrastructure|building|water> [places.json]   (box of 1.7 km each way round each pin)"""
import sys,io,json,time,os,numpy as np,pyarrow as pa,pyarrow.parquet as pq,pyarrow.compute as pc
from concurrent.futures import ThreadPoolExecutor as TP
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from ov import F,keys
OUT,TYP=sys.argv[1:3];S=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../www/js/data/stations.json')));S=S if isinstance(S,list) else S['stations']
if len(sys.argv)>3: S=json.load(open(sys.argv[3])) # or round the places of a list [{code, lat, lon}] (access.mjs)
COL=dict(segment=('transportation',['id','geometry','subtype','class','subclass','road_flags','rail_flags','connectors','names','access_restrictions']),infrastructure=('base',['geometry','subtype','class','names']),building=('buildings',['geometry','subtype','class','height','num_floors']),water=('base',['geometry','subtype','class','names']))
theme,cols=COL[TYP];PAD=1700/110650;p_=os.path.join(os.path.dirname(os.path.abspath(__file__)),'pins.json');p_=json.load(open(p_)) if os.path.exists(p_) else {}
for s in S: s['lat'],s['lon']=p_.get(s['code'],[s['lat'],s['lon']])
B=np.array([[s['lon']-PAD/np.cos(np.radians(s['lat'])),s['lat']-PAD,s['lon']+PAD/np.cos(np.radians(s['lat'])),s['lat']+PAD] for s in S])
def one(kn):
    for go in range(4):
        try:
            f=pq.ParquetFile(io.BufferedReader(F(*kn),1<<20));md=f.metadata;ci={md.schema.column(i).path:i for i in range(md.num_columns)};out=[]
            for r in range(md.num_row_groups):
                st=[md.row_group(r).column(ci['bbox.'+c]).statistics for c in('xmin','ymin','xmax','ymax')];hit=(B[:,0]<=st[2].max)&(B[:,2]>=st[0].min)&(B[:,1]<=st[3].max)&(B[:,3]>=st[1].min)
                if not hit.any(): continue
                bb=f.read_row_group(r,columns=['bbox'])['bbox'].combine_chunks();x0,y0,x1,y1=(bb.field(c).to_numpy() for c in('xmin','ymin','xmax','ymax'));m=np.zeros(len(x0),bool)
                for b in B[hit]: m|=(x0<=b[2])&(x1>=b[0])&(y0<=b[3])&(y1>=b[1])
                if m.any(): out.append(f.read_row_group(r,columns=cols+['bbox']).filter(pa.array(m)))
            return pa.concat_tables(out,promote_options='default') if out else None
        except Exception as e: err=e;time.sleep(2)
    raise err
t=time.time();ks=keys(f'release/2026-12-16.0/theme={theme}/type={TYP}/')
with TP(10) as ex: L=[x for x in ex.map(one,ks) if x is not None]
T=pa.concat_tables(L,promote_options='default');pq.write_table(T,f'{OUT}/{TYP}.parquet');print(TYP,len(ks),'files',T.num_rows,'rows',f'{time.time()-t:.0f}s')
