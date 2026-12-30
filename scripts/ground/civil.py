"""What Indian railway walls, bridges and roofs are made of, from CC0 scans of Poly Haven: shuttered concrete, stained plaster, painted and
riveted steel, corrugated sheet. Mid-grey leaves the colour of the surface unchanged (the colour comes from the vertices, civil.js).
Usage: python scripts/ground/civil.py <folder with the 1k jpg scans, <name>_diff_1k.jpg, <name>_nor_1k.jpg, <name>_disp_1k.jpg>
  concrete_wall_008, painted_plaster_wall, rough_plasterbrick_05, green_metal_rust, rusty_metal_02, corrugated_iron_03"""
import pathlib, sys, numpy as np
from PIL import Image, ImageFilter
D = pathlib.Path(sys.argv[1]); T = pathlib.Path(__file__).resolve().parents[2] / 'www/assets/tex'; R = np.random.default_rng(7); GREY = 0.2140  # linear value of 0.5 in sRGB
def load(n, m='diff', s=1024): return np.asarray(Image.open(D / f'{n}_{m}_1k.jpg').convert('RGB').resize((s, s), Image.LANCZOS), float) / 255
def lin(a): return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
def srgb(a): a = np.clip(a, 0, 1); return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)
def even(a, r=90):  # takes the light and dark halves of the picture out, so that it does not show how often it repeats
    p = 256; q = np.pad(a.mean(2), p, mode='wrap'); q = np.asarray(Image.fromarray((np.clip(q, 0, 1) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(r)), float)[p:-p, p:-p, None] / 255; return a / np.maximum(q, 0.02)
def save(n, a, size, q=82):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype('uint8')).resize((size, size), Image.LANCZOS); im.save(T / f'{n}.webp', quality=q, method=6); print(n, size, (T / f'{n}.webp').stat().st_size // 1024, 'KB', np.asarray(im, float).mean((0, 1)).round(1))
def colour(n, a, size, keep=1.0, k=1.0, q=82):  # a: linear. keep: how much of its own hues stays; k: contrast
    a = a / a.mean((0, 1)); g = a.mean(2, keepdims=True); a = np.maximum(1 + (g + (a - g) * keep - 1) * k, 0.02); save(n, srgb(a / a.mean((0, 1)) * GREY), size, q)
def normal(n, a, size, k=1.0, q=86): v = a * 2 - 1; v[..., :2] *= k; v /= np.linalg.norm(v, axis=2, keepdims=True); save(n, v * 0.5 + 0.5, size, q)
def relief(h, k):  # normals (OpenGL) of a height picture that joins at the edges
    x = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k; y = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k; v = np.stack([-x, y, np.ones_like(h)], 2); return v / np.linalg.norm(v, axis=2, keepdims=True)

# concrete cast between boards, 2.71 m
colour('conc', even(lin(load('concrete_wall_008'))), 768, 0.7, 1.5); normal('conc-n', load('concrete_wall_008', 'nor'), 512, 5)
# planks of a precast boundary wall, 30 cm high, 2.4 m: the same concrete, each plank its own tone, a dark open joint under every one
n = 1024; k = 8; h = n // k; y = np.arange(n) % h; e = np.minimum(y, h - 1 - y); a = np.roll(even(lin(load('concrete_wall_008'))), 170, 1); a = a / a.mean((0, 1)); P = np.zeros((n, n, 3)); O = R.integers(0, n, k)
for i in range(k): P[i * h:(i + 1) * h] = np.roll(a, O[i], 1)[(i * 211) % (n - h):][:h] * (1 + R.normal(0, 0.09))
top = np.clip(1 - y / (h * 0.55), 0, 1) ** 2; st = np.asarray(Image.fromarray((R.random((1, n)) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(5)), float)[0]; st = np.clip((st - st.mean()) / st.std(), -1, 2.2)
P *= (1 - 0.16 * top[:, None] * (1 + 0.6 * st[None, :]))[..., None]; P *= (1 - 0.78 * np.clip(1 - e / 4.5, 0, 1))[:, None, None]; colour('plank', P, 512, 0.7, 1.35)
H = np.repeat(np.clip(e / 12, 0, 1)[:, None], n, 1); N = relief(H, 6); q = load('concrete_wall_008', 'nor') * 2 - 1; N[..., :2] += q[..., :2] * 2; normal('plank-n', N / np.linalg.norm(N, axis=2, keepdims=True) * 0.5 + 0.5, 512)
# painted plaster after a few monsoons, 2 m: the smooth wall with the stains of the rough one
a = lin(load('painted_plaster_wall')); b = lin(load('rough_plasterbrick_05')); a = even(a / a.mean((0, 1)) * 0.4) ; b = even(b / b.mean((0, 1)) * 0.4)
colour('plaster', (1 + (a / a.mean() - 1) * 1.7) * (1 + (b / b.mean() - 1) * 0.34), 512, 0.6); q = load('painted_plaster_wall', 'nor'); w = load('rough_plasterbrick_05', 'nor'); q[..., :2] = 0.5 + (q[..., :2] - 0.5) + (w[..., :2] - 0.5) * 0.8; normal('plaster-n', q, 512, 1.3, 82)
# corrugated sheet with its nails, 2 m, rust here and there
a = even(lin(load('corrugated_iron_03'))); a = a / a.mean((0, 1))
def rust(): r = lin(load('rusty_metal_02')); return np.clip((r[..., 0] - r[..., 2]) / (r[..., 0] + 0.05) * 1.4 - 0.45, 0, 1)
def run(m, n, k):  # rain draws it down the sheet
    o = m.copy()
    for i in range(1, n): o = np.maximum(o, np.roll(m, i, 0) * (1 - i / n) ** k)
    return o
L = np.asarray(Image.fromarray((np.pad(rust(), 128, mode='wrap') * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(45)), float)[128:-128, 128:-128] / 255; nail = np.clip(1 - lin(load('corrugated_iron_03')).mean(2) / 0.075, 0, 1); m = run(np.clip(rust() * np.clip((L - np.percentile(L, 62)) * 9, 0, 1), 0, 1), 60, 1.6) * 0.72; m = np.maximum(m, run(np.clip(nail * 1.6, 0, 1), 110, 1.3) * 0.7)[..., None]
colour('tin', a * (1 - m) + (0.35 + 0.65 * a.mean(2, keepdims=True)) * np.array([0.66, 0.33, 0.17]) * m, 512, 0.85, 1.1); normal('tin-n', load('corrugated_iron_03', 'nor'), 512, 1.0)

# steel, 1.2 m: the bands of BAND in civil.js, from below: edge riveted twice, smooth, chequered plate, web of a plate girder
n = 1024; Y = lambda v: n - v * n; y, x = np.mgrid[0:n, 0:n]; H = np.zeros((n, n)); Z = np.zeros((n, n)); drip = np.zeros((n, n))
def dome(cx, cy, r):
    global H
    dx = (x - cx + n / 2) % n - n / 2; d = np.hypot(dx, y - cy); H = np.maximum(H, np.sqrt(np.clip(1 - (d / r) ** 2, 0, 1)) * 0.9); Z[(d < r * 1.35) & (d > r * 0.92)] = 1; drip[(np.abs(dx) < r * 0.7) & (y > cy) & (y < cy + 46)] = np.maximum(drip, 1 - (y - cy) / 46)[(np.abs(dx) < r * 0.7) & (y > cy) & (y < cy + 46)]
for k in range(10):
    for v in (Y(0.122) + 16, Y(0.003) - 16): dome((k + 0.5) * n / 10, v, 9)
for k in range(12):
    for v in (Y(0.995) + 18, Y(0.505) - 18): dome((k + 0.5) * n / 12, v, 8.5)
for v in (Y(0.122) + 32, Y(0.003) - 33): H[int(v):int(v) + 4] -= 0.35; Z[int(v):int(v) + 4] = 1
y0, y1 = Y(0.498), Y(0.252); c = n / 32; i = np.floor(x / c); j = np.floor((y - y0) / c); u = (x / c) % 1 - 0.5; w = ((y - y0) / c) % 1 - 0.5; s = np.where((i + j) % 2 == 0, 1, -1); p = (u + w * s) * 0.7071; o = (u - w * s) * 0.7071; bar = np.clip(1 - np.maximum(np.abs(p) / 0.36, np.abs(o) / 0.1), 0, 1); band = (y > y0) & (y < y1); H = np.where(band, np.clip(bar * 3, 0, 1) * 0.5, H)
g = lin(load('green_metal_rust')); scar = np.clip((g[..., 0] / (g[..., 1] + 1e-3) - 0.62) * 3.2, 0, 1); g = even(g / g.mean((0, 1)) * 0.4); g = g.mean(2, keepdims=True); g = np.clip(1 + (g / g.mean() - 1) * 1.6, 0.5, 1.35); m = rust()
near = np.asarray(Image.fromarray((np.clip(Z, 0, 1) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(9)), float) / 255; near = np.clip(near * 2.2 + drip * 0.7, 0, 1); m = np.clip(np.maximum(m * (0.14 + near) + Z * 0.25, scar * np.where(y < Y(0.505), 1, 0.3)), 0, 0.88)[..., None]
C = g * (1 - m) + np.array([0.60, 0.28, 0.15]) * (0.7 + 0.3 * g) * m; C *= (1 - 0.35 * np.clip(Z, 0, 1))[..., None]; C[band] *= (0.8 + 0.35 * np.clip(H, 0, 1))[band][:, None]; colour('steel', C, 768); N = relief(np.asarray(Image.fromarray((np.clip(H * 0.5 + 0.4, 0, 1) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(0.8)), float) / 255, 5) ; q = load('green_metal_rust', 'nor') * 2 - 1; N[..., :2] += q[..., :2] * 0.6; normal('steel-n', N / np.linalg.norm(N, axis=2, keepdims=True) * 0.5 + 0.5, 512)
