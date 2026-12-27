# reads only the parts of the Overture parquet files that touch a box, over plain https ranges
import sys,io,json,time,re,requests,pyarrow.parquet as pq,pyarrow as pa
from concurrent.futures import ThreadPoolExecutor as TP
from requests.adapters import HTTPAdapter
B='https://overturemaps-us-west-2.s3.amazonaws.com/';S=requests.Session();S.mount('https://',HTTPAdapter(pool_maxsize=32,max_retries=3));S.headers['User-Agent']='game-build/1.0'
class F(io.RawIOBase):
    def __init__(s,k,n): s.k,s.n,s.p=k,n,0
    def readable(s): return True
    def seekable(s): return True
    def tell(s): return s.p
    def seek(s,o,w=0): s.p=o if w==0 else s.p+o if w==1 else s.n+o; return s.p
    def read(s,m=-1):
        m=s.n-s.p if m<0 else min(m,s.n-s.p)
        if m<=0: return b''
        r=S.get(B+s.k,headers={'Range':f'bytes={s.p}-{s.p+m-1}'},timeout=60); r.raise_for_status(); s.p+=len(r.content); return r.content
    def readinto(s,b): d=s.read(len(b)); b[:len(d)]=d; return len(d)
def keys(pre):
    out=[];tok=''
    while 1:
        t=S.get(B,params={'list-type':2,'prefix':pre,**({'continuation-token':tok} if tok else {})},timeout=30).text
        out+=[(k,int(n)) for k,n in re.findall(r'<Key>([^<]*\.parquet)</Key>.*?<Size>(\d+)</Size>',t)]
        m=re.search(r'<NextContinuationToken>([^<]*)<',t)
        if not m: return out
        tok=m.group(1)
def fetch(theme,typ,box,cols,rel='2026-12-16.0'):
    x0,y0,x1,y1=box;ks=keys(f'release/{rel}/theme={theme}/type={typ}/');t=time.time()
    def one(kn):
        f=pq.ParquetFile(io.BufferedReader(F(*kn),1<<20));md=f.metadata;ci={md.schema.column(i).path:i for i in range(md.num_columns)};g=[]
        for r in range(md.num_row_groups):
            st=lambda c:md.row_group(r).column(ci['bbox.'+c]).statistics
            if st('xmin').min<=x1 and st('xmax').max>=x0 and st('ymin').min<=y1 and st('ymax').max>=y0: g.append(r)
        if not g: return None
        tb=f.read_row_groups(g,columns=cols+['bbox']);b=tb['bbox'].combine_chunks();import pyarrow.compute as pc
        return tb.filter(pc.and_(pc.and_(pc.less_equal(b.field('xmin'),x1),pc.greater_equal(b.field('xmax'),x0)),pc.and_(pc.less_equal(b.field('ymin'),y1),pc.greater_equal(b.field('ymax'),y0)))).drop_columns(['bbox'])
    with TP(24) as ex: L=[x for x in ex.map(one,ks) if x is not None]
    T=pa.concat_tables(L,promote_options='default') if L else None; print(typ,'files',len(ks),'rows',T.num_rows if T else 0,f'{time.time()-t:.0f}s',flush=True); return T
if __name__=='__main__':
    typ,theme=sys.argv[1:3]; box=[float(v) for v in sys.argv[3].split(',')]; T=fetch(theme,typ,box,sys.argv[5].split(','));
    if T: pq.write_table(T,sys.argv[4])
