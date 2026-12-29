"""Every railway line of India from the Overture archive:  python fetch_rail.py <out folder>   → rail.parquet"""
import sys,io,time,os,pyarrow as pa,pyarrow.parquet as pq,pyarrow.compute as pc
from concurrent.futures import ThreadPoolExecutor as TP
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from ov import F,keys
BOX=(68,7.8,96.5,35);COL=['geometry','class','rail_flags','connectors']
def one(kn):
    for go in range(4):
        try:
            f=pq.ParquetFile(io.BufferedReader(F(*kn),1<<20));md=f.metadata;ci={md.schema.column(i).path:i for i in range(md.num_columns)};out=[]
            for r in range(md.num_row_groups):
                st=[md.row_group(r).column(ci['bbox.'+c]).statistics for c in('xmin','ymin','xmax','ymax')]
                if st[0].min>BOX[2] or st[2].max<BOX[0] or st[1].min>BOX[3] or st[3].max<BOX[1]: continue
                su=md.row_group(r).column(ci['subtype']).statistics
                if su and su.has_min_max and (su.max<'rail' or su.min>'rail'): continue
                m=pc.equal(f.read_row_group(r,columns=['subtype'])['subtype'],'rail')
                if pc.any(m).as_py(): out.append(f.read_row_group(r,columns=COL).filter(m))
            return pa.concat_tables(out,promote_options='default') if out else None
        except Exception as e: err=e;time.sleep(2)
    raise err
t=time.time();ks=keys('release/2026-12-16.0/theme=transportation/type=segment/')
with TP(12) as ex: L=[x for x in ex.map(one,ks) if x is not None]
T=pa.concat_tables(L,promote_options='default');pq.write_table(T,sys.argv[1]+'/rail.parquet');print(len(ks),'files',T.num_rows,'rows',f'{time.time()-t:.0f}s')
