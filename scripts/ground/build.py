"""Ground textures of the game from Poly Haven scans (CC0). python build.py <folder with <name>_diff.jpg, _nor_gl.jpg, _disp.jpg at 1k> <www/assets/tex/>
Colours are divided by their own average (mid-grey = unchanged), so every region keeps its own; -d holds the normal in R, G and the height in B."""
import sys,os,numpy as np
from PIL import Image,ImageFilter
P,O=sys.argv[1],sys.argv[2];A=lambda n,s=1024:np.asarray(Image.open(P+n).convert('RGB').resize((s,s),Image.LANCZOS)).astype(np.float32)
def big(a,r): # wide unevenness, wrapped round the edges
    s=a.shape[0];t=np.tile(a,(3,3,1))[s//2:-s//2,s//2:-s//2];return np.asarray(Image.fromarray(np.clip(t,0,255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32)[s//2:-s//2,s//2:-s//2]
def colour(src,out,flat=.6,k=1.,sat=1.,size=1024,q=80,r=90):
    a=A(src+'_diff.jpg',size);m=a.mean((0,1));b=big(a,r*size/1024);a=a-(b-m)*flat;d=a/np.maximum(m,1);l=d.mean(2,keepdims=True);d=l+(d-l)*sat;d=1+(d-1)*k;d/=d.mean((0,1));x=np.clip(128*d,0,255).astype(np.uint8);Image.fromarray(x).save(O+out,quality=q,method=6);print(out,os.path.getsize(O+out)//1024,'KB sd',x.std((0,1)).round(1))
def shape(src,out,size=1024,q=78):
    n=A(src+'_nor_gl.jpg',size);h=A(src+'_disp.jpg',size)[...,:1];lo,hi=np.percentile(h,[1,99]);h=np.clip((h-lo)/(hi-lo+1e-6),0,1)*255;h=np.clip(h-h.mean()+128,0,255);Image.fromarray(np.clip(np.concatenate([n[...,:2],h],2),0,255).astype(np.uint8)).save(O+out,quality=q,method=6);print(out,os.path.getsize(O+out)//1024,'KB')
colour('dry_mud_field_001','earth.webp',.5,1.5,1.2);shape('dry_mud_field_001','earth-d.webp')
colour('red_laterite_soil_stones','laterite.webp',.5,1.25,.9);shape('red_laterite_soil_stones','laterite-d.webp')
colour('sandy_gravel_02','sand.webp',.5,1.5,1.);shape('sandy_gravel_02','sand-d.webp')
colour('rocky_trail','stony.webp',.5,1.,1.);shape('rocky_trail','stony-d.webp')
colour('forrest_ground_01','turf.webp',.4,1.1,.7);shape('forrest_ground_01','turf-d.webp')
colour('aerial_ground_rock','aerial.webp',.7,1.35,.35,1024,78)
colour('forest_leaves_03','litter.webp',.5,.9,1.,512,80)
