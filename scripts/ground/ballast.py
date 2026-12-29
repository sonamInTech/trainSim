"""Bake seamless stone colour, normals, relief, roughness and occlusion.
Run from any folder with numpy, scipy and Pillow. No external assets.
"""
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter
from PIL import Image

out = Path(__file__).resolve().parents[2] / 'www/assets/tex'
rng = np.random.default_rng(1676)
N = 1024   # ~2.4 mm per pixel, 2.4 x 2.55 m
z = np.zeros((N,N))
rgb = np.full((N,N,3),95.)
rough = np.full_like(z,221.)
# A chipped stone is the lower envelope of several fracture planes.
# Stamp a bed of fines first, then a course of larger angular stones.
for count, r0, r1, lift in [(8200,3,9,1), (5250,7,15,4)]:
    for _ in range(count):
        cx,cy = rng.integers(N,size=2)
        r = rng.uniform(r0,r1)
        a = rng.uniform(0,np.pi)
        ix = np.arange(-int(r*1.45),int(r*1.45)+1)
        x = ix[None,:]
        y = ix[:,None]
        u = x*np.cos(a) + y*np.sin(a)
        v = (y*np.cos(a)-x*np.sin(a))*rng.uniform(1,1.75)
        top = rng.uniform(.56,.96)*r
        h = top+u*rng.uniform(-.45,.45)+v*rng.uniform(-.46,.46)
        for angle in np.arange(6)*np.pi/3 + rng.uniform(-.35,.35,6):
            edge = r*rng.uniform(.74,1.1)-u*np.cos(angle)-v*np.sin(angle)
            h = np.minimum(h,edge*rng.uniform(1.1,2.4))
        p = np.ix_((cy+ix)%N,(cx+ix)%N)
        high = h+lift
        exposed = (high>z[p]) & (h>0)
        z[p] = np.where(exposed,high,z[p])
        shade = rng.uniform(84,177)
        tint = rng.choice([[4,1,-2],[-5,-1,5],[0,1,2],[11,0,-14]],p=[.31,.35,.24,.1])
        rgb[p] = np.where(exposed[...,None],shade+tint,rgb[p])
        rough[p] = np.where(exposed,rng.uniform(170,240),rough[p])

def blur(a,k):
    return gaussian_filter(a,k,mode='wrap')

def save(name,a):
    Image.fromarray(np.clip(a,0,255).astype(np.uint8)).save(out/name,quality=89,method=6)

grain = rng.normal(size=z.shape)
z = blur(z,.64) + grain*.25
dx = (np.roll(z,1,1)-np.roll(z,-1,1))*.36
dy = (np.roll(z,-1,0)-np.roll(z,1,0))*.36
n = np.stack((dx,dy,np.ones_like(z)),axis=-1)
save('ballast-n.webp',127.5*(1+n/np.linalg.norm(n,axis=2,keepdims=True)))
ao = np.clip(1+(z-blur(z,5))*.085,.32,1)
save('ballast-x.webp',np.stack([z*13,rough,255*ao],axis=2))
flecks = grain*10+blur(grain,1)*22
save('ballast.webp',(rgb+flecks[...,None])*(.7+.3*ao[...,None]))
