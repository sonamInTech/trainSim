"""Takes light and dark patches out of the pictures of floors, walls and roofs. A picture repeats every few metres: one dark patch in it
shows from above as rows of spots. Run it once after paving.py, civil.py or build.py have made one of these pictures anew.
Usage: python scripts/ground/even.py [name …]   (needs numpy and Pillow)"""
import pathlib, sys, numpy as np
from PIL import Image
T = pathlib.Path(__file__).resolve().parents[2] / 'www/assets/tex'
# name: size of the patches (share of the picture), how much of them goes (each colour by itself?), quality
LIST = {'block': (0.034, 0.9, 0, 80), 'paver': (0.07, 0.6, 0, 82), 'kota': (0.09, 0.55, 0, 80), 'chequer': (0.08, 0.85, 0, 80), 'granite': (0.07, 0.75, 0, 78), 'brick': (0.09, 0.85, 0, 84), 'tin': (0.05, 0.6, 1, 82), 'grass': (5, 1, 2, 80), 'verge': (5, 1, 2, 80), 'earth': (4, 1, 2, 82), 'sand': (4, 1, 2, 82), 'floor': (5, 1, 2, 80),
        # grass and the relief of the ground lie on every meadow: the first waves go entirely (here: how many), or their rows show like the stripes of a mown lawn (floor.webp had a wave of 15 % and lay wherever the map says wood)
        **{n + '-d': (5, 1, 2, 86) for n in ('earth', 'sand', 'grass', 'laterite', 'stony', 'turf')}}

def even(a, share, k, colour):
    if colour == 2:
        h, w = a.shape[:2]; r = np.hypot(np.fft.fftfreq(h)[:, None] * h, np.fft.fftfreq(w)[None, :] * w); keep = np.clip((r - share) / share, 0, 1); keep = keep * keep * (3 - 2 * keep); keep[0, 0] = 1
        return np.fft.ifft2(np.fft.fft2(a, axes=(0, 1)) * keep[..., None], axes=(0, 1)).real
    g = a if colour else a.mean(2, keepdims=True); h, w = g.shape[:2]; y = np.fft.fftfreq(h)[:, None] * h; x = np.fft.fftfreq(w)[None, :] * w; soft = np.exp(-2 * (np.pi * share) ** 2 * (x * x + y * y))[..., None]
    low = np.fft.ifft2(np.fft.fft2(g, axes=(0, 1)) * soft, axes=(0, 1)).real; b = a * (g.mean((0, 1)) / np.maximum(low, 0.05)) ** k; return b * a.mean((0, 1)) / b.mean((0, 1))

for name in sys.argv[1:] or LIST:
    share, k, colour, q = LIST[name]; f = T / f'{name}.webp'; a = np.asarray(Image.open(f).convert('RGB'), float) / 255; b = np.clip(even(a, share, k, colour), 0, 1)
    Image.fromarray((b * 255).round().astype('uint8')).save(f, quality=q, method=6); print(name, f.stat().st_size // 1024, 'KB', b.mean((0, 1)).round(3))
