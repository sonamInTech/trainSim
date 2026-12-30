"""Paving of Indian stations: asphalt without edges, interlocking blocks, Kota stone, chequered tiles, granite.
The Kota stone has the riven face of a scanned slate (Granite Tile, Poly Haven, CC0), the rest but the asphalt is worked out here; the asphalt is the middle of street.webp (Asphalt 02, CC0) made to join at the edges.
Mid-grey (0.5) leaves the colour of the surface unchanged, so one picture serves red, yellow and grey tiles.
Usage: python scripts/ground/paving.py <folder with granite_tile_diff_1k.jpg>   (needs numpy and Pillow)"""
import pathlib, sys, numpy as np
from PIL import Image, ImageFilter
T = pathlib.Path(__file__).resolve().parents[2] / 'www/assets/tex'; R = np.random.default_rng(11)

def noise(n, f, k=1.0):  # smooth noise that joins at the edges: f lumps across
    s = np.zeros((n, n)); a = 1.0
    while f < n:
        g = R.standard_normal((f, f)); g = np.pad(g, ((0, 1), (0, 1)), mode='wrap'); t = np.arange(n) * f / n; i = t.astype(int); u = t - i; u = u * u * (3 - 2 * u)
        r = g[i][:, i] * (1 - u)[None, :] + g[i][:, i + 1] * u[None, :]; q = g[i + 1][:, i] * (1 - u)[None, :] + g[i + 1][:, i + 1] * u[None, :]; s += a * (r * (1 - u)[:, None] + q * u[:, None]); a *= 0.55 * k; f *= 2
    return s / s.std()
def save(name, a, q=82):
    if a.ndim == 2: a = np.repeat(a[..., None], 3, 2)
    Image.fromarray((np.clip(a, 0, 1) * 255).astype('uint8')).save(T / f'{name}.webp', quality=q, method=6); print(name, a.shape, (T / f'{name}.webp').stat().st_size // 1024, 'KB', a.mean((0, 1)).round(3))
def soft(m, r): return np.asarray(Image.fromarray((np.clip(m, 0, 1) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(r)), float) / 255

# asphalt, 3 m: the clean middle of the street, crossfaded with itself
S = np.asarray(Image.open(T / 'street.webp').convert('RGB'), float) / 255; h, w = S.shape[:2]; M = S[:, int(w * 0.13):int(w * 0.87)]; M = np.asarray(Image.fromarray((M * 255).astype('uint8')).resize((1400, 1024), Image.LANCZOS), float) / 255
o = 1400 - 1024; f = np.linspace(0, 1, o)[None, :, None]; A = M[:, :1024].copy(); A[:, :o] = M[:, 1024:] * (1 - f) + A[:, :o] * f; L = A.mean(2, keepdims=True); low = np.asarray(Image.fromarray((np.clip(L[..., 0], 0, 1) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(70)), float)[..., None] / 255
A = A / np.maximum(low, 0.05); A = np.where(L < 0.09, 0.62 + 0.38 * A, A); A = 0.5 * A / A.mean(); save('tar', 0.5 + (A - 0.5) * 0.6, 76)

# interlocking blocks 20 x 10 cm laid in herringbone, 2.4 m
n = 1024; c = n // 24; B = np.zeros((n, n)); J = np.ones((n, n)); done = np.zeros((24, 24), bool); n = c * 24; B = np.zeros((n, n)); J = np.ones((n, n))
for i in range(24):
    for j in range(24):
        k = (i - j) % 4  # 90 degree herringbone on a grid of half blocks
        if k == 0: cells = [(i, j), (i, (j + 1) % 24)]
        elif k == 1: cells = [(i, j), ((i + 1) % 24, j)]
        else: continue
        t = R.normal(0, 0.085) + (0.1 if R.random() < 0.06 else 0) - (0.12 if R.random() < 0.05 else 0)
        for a, b in cells: B[a * c:(a + 1) * c, b * c:(b + 1) * c] = t
        horizontal = k == 0; m = np.zeros((c * (1 if horizontal else 2), c * (2 if horizontal else 1))); y, x = np.mgrid[0:m.shape[0], 0:m.shape[1]]; e = np.minimum(np.minimum(x, m.shape[1] - 1 - x), np.minimum(y, m.shape[0] - 1 - y)); m = np.clip((e - 0.6) / 2.6, 0, 1)
        ys = (np.arange(m.shape[0]) + i * c) % n; xs = (np.arange(m.shape[1]) + j * c) % n; J[np.ix_(ys, xs)] = m
g = noise(n, 128) * 0.03 + noise(n, 4) * 0.045; Z = (0.5 + B * 0.55 + g) * (0.36 + 0.64 * J); Z = np.asarray(Image.fromarray((np.clip(Z, 0, 1) * 255).astype('uint8')).resize((768, 768), Image.LANCZOS), float) / 255; save('block', Z * 0.5 / Z.mean(), 80)

# Kota stone, slabs of about 90 x 55 cm in broken rows, 3.6 m: green-grey, blue-grey, a few brown ones, worn and never quite clean
n = 1024; K = np.zeros((n, n, 3)); J = np.ones((n, n)); rows = 6; P = np.array([[0.90, 0.95, 0.89], [0.96, 0.99, 0.97], [0.86, 0.91, 0.93], [1.05, 1.03, 0.95], [1.12, 1.03, 0.90], [0.80, 0.86, 0.83]])
ys = np.round(np.linspace(0, n, rows + 1) + np.r_[0, R.integers(-14, 15, rows - 1), 0]).astype(int)
for r in range(rows):
    cuts = np.sort((np.cumsum(R.uniform(0.75, 1.3, 4)) / 4.1 * n + R.uniform(0, n)) % n).astype(int); y0, y1 = ys[r], ys[r + 1]
    for q in range(4):
        a, b = cuts[q], cuts[(q + 1) % 4]; b = b if b > a else b + n; xs = np.arange(a, b) % n; col = P[R.choice(6, p=[0.27, 0.25, 0.2, 0.14, 0.06, 0.08])] * (1 + R.normal(0, 0.05)); K[y0:y1][:, xs] = col
        x = np.arange(b - a)[None, :]; y = np.arange(y1 - y0)[:, None]; e = np.minimum(np.minimum(x, b - a - 1 - x), np.minimum(y, y1 - y0 - 1 - y)); J[y0:y1][:, xs] = np.clip((e - 0.8) / 2.4, 0, 1)
v = noise(n, 6)[..., None] * 0.055 + noise(n, 40)[..., None] * 0.03 + noise(n, 200)[..., None] * 0.02; stain = np.clip(noise(n, 5) - 1.2, 0, 1.4)[..., None] * 0.13; G = np.asarray(Image.open(pathlib.Path(sys.argv[1]) / 'granite_tile_diff_1k.jpg').convert('L'), float) / 255; q = np.pad(G, 48, mode='wrap'); G = G / np.maximum(np.asarray(Image.fromarray((q * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(16)), float)[48:-48, 48:-48] / 255, 0.02) - 1; G = np.clip(G / G.std(), -2.5, 2.5); W = np.zeros((n, n)); R2 = np.random.default_rng(5) # the face of split stone; every slab from another place, some turned round
for turn in (0, 1):  # the joints of the scan are covered with the stone beside them
    m = np.abs(np.median(G, 0)); bad = np.convolve(np.r_[m[-6:], m, m[:6]] > 0.45, np.ones(13), 'valid') > 0; G = np.where(bad[None, :], np.roll(G, 60, 1), G).T
for r in range(rows):
    W[ys[r]:ys[r + 1]] = np.roll(G if r % 2 else G[::-1, ::-1], int(R2.integers(0, n)), 1)[ys[r]:ys[r + 1]]
K = K * 0.5 * (1 + v) * (1 - stain) * (1 + W[..., None] * 0.045); K = K * (0.42 + 0.58 * J[..., None]) + (1 - J[..., None]) * np.array([0.05, 0.045, 0.035]); save('kota', K * 0.5 / K.mean(), 80)

# chequered cement tiles, 30 cm, with 5 x 5 raised squares, 1.2 m
n = 600; t = n // 4; y, x = np.mgrid[0:n, 0:n]; u = (x % t) / t; v = (y % t) / t; e = np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v)); a = ((u - 0.03) / 0.94 * 5) % 1; b = ((v - 0.03) / 0.94 * 5) % 1; s = np.minimum(np.minimum(a, 1 - a), np.minimum(b, 1 - b)); H = np.clip((s - 0.10) / 0.09, 0, 1) * np.clip((e - 0.02) / 0.02, 0, 1); jt = np.clip((e - 0.008) / 0.012, 0, 1)
tone = R.normal(0, 0.06, (4, 4))[(y // t).clip(0, 3), (x // t).clip(0, 3)]; Z = (0.44 + 0.13 * H + tone * 0.5 + noise(n, 60)[:n, :n] * 0.018 + noise(n, 4)[:n, :n] * 0.03) * (0.74 + 0.26 * jt); save('chequer', np.asarray(Image.fromarray((np.clip(Z * 0.5 / Z.mean(), 0, 1) * 255).astype('uint8')).resize((512, 512), Image.LANCZOS), float) / 255, 80)

# granite or vitrified tiles of 60 cm on renewed platforms, 2.4 m
n = 1024; t = n // 4; y, x = np.mgrid[0:n, 0:n]; u = (x % t) / t; v = (y % t) / t; e = np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v)) * t; J = np.clip((e - 0.5) / 1.6, 0, 1); tone = R.normal(0, 0.035, (4, 4))[y // t, x // t]; sp = R.random((n, n)); sp = soft(sp, 0.8); sp = (sp - sp.mean()) / sp.std()
Z = (0.5 + tone + sp * 0.035 + noise(n, 5) * 0.022) * (0.55 + 0.45 * J); save('granite', Z * 0.5 / Z.mean(), 78)
