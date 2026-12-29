"""Bake original road surfaces for the game. Run with the directory containing
diff.jpg, rough.jpg, nor_gl.jpg from Poly Haven Asphalt 02 (CC0, Rob Tuytel).
Use the 1k JPG variants from https://api.polyhaven.com/files/asphalt_02.
The dust and unpaved verges use the game's Sandy Gravel 02 and Rocky Trail.
"""
from pathlib import Path
import sys
import numpy as np
from PIL import Image

src = Path(sys.argv[1])
out = Path(__file__).resolve().parents[2] / 'www/assets/tex'
size = 1024
rng = np.random.default_rng(724)
y, x = np.mgrid[:size, :size] / size
edge = np.minimum(x, 1-x)


def read(path):
    return np.asarray(Image.open(path).convert('RGB').resize((size,size)), dtype=np.float32)


def save(name, image, quality=86):
    Image.fromarray(np.clip(image,0,255).astype(np.uint8)).save(out/(name+'.webp'),quality=quality,method=5)


def noise(freq):
    # Periodic bilinear interpolation, including the seam between repeats.
    g = rng.standard_normal((freq, freq))
    i,j = np.floor(x*freq).astype(int), np.floor(y*freq).astype(int)
    u,v = x*freq-i, y*freq-j
    k,l = (i+1)%freq, (j+1)%freq
    return ((1-u)*g[i,j]+u*g[k,j])*(1-v)+((1-u)*g[i,l]+u*g[k,l])*v


def blend(a,b,f):
    return a+(b-a)*f[...,None]


stone = read(out/'stony.webp')
sand = read(out/'sand.webp')
soil = (stone*.42+sand*.58-128)*.86+[135,116,91]
pits = noise(32)*.32+noise(94)*.14
patch = noise(5)*.54+noise(13)*.38+pits
grit = np.clip((.065-edge+patch*.024)*13,0,.84)
tar = read(src/'diff.jpg')
tar = (tar-tar.mean((0,1)))*1.08+[74,75,74]
wear = np.exp(-((edge-.26)/.14)**2)
tar += (patch*8+noise(2)*5-wear*4)[...,None]
tar = blend(tar,soil,grit)
save('street',tar)
# Broken paint from stone relief and distributed surface wear. One dash per 8 m.
flake = np.clip(.83+pits*.51+patch*.13+(tar[:,:,0]-75)*.006,.05,.98)
white = (np.abs(edge-.043)<.008) | ((np.abs(x-.5)<.008) & (y>.31) & (y<.69))
save('highway',blend(tar,tar*.17+[204,197,183],white*flake))
stone_n = read(out/'stony-d.webp')
stone_n[:,:,2]=244
normal = read(src/'nor_gl.jpg')
save('tar-n',blend(normal,stone_n,grit),90)
rough = read(src/'rough.jpg')[:,:,0]
rough = np.clip(rough*.85+40-wear*14+grit*28,116,255)
save('tar-r',np.repeat(rough[...,None],3,axis=2),76)
save('verge',soil+(patch*9)[...,None])
save('verge-n',stone_n,86)
