// B28, the bullet train that BEML and ICF build for Mumbai-Ahmedabad: eight cars in two units of four.
// Measured from BEML's own drawing of the driving car (document FPIIC/TD/066): line of the nose, shape from above, doors, windows, bogies,
// roof units. Colours and the paint on the nose after the design shown at Rail Bhawan and the first painted coach (November 2026).
// Estimated: size of the middle cars (from 202 m for the train), the ends of the cars, the pantograph and all lettering.
// Local +X faces the cab, Y is the height above the rail. "a" is always the distance behind the tip of the nose.
import { THREE, V3, PI, Batch, box, cyl, textDecal, decal, sideDecal, FONT, lerp, clamp, smooth, canvasTex } from '../lib/util.js';
import { M, oneSided } from '../lib/materials.js';
import { bogieFIAT, makePantograph } from './components.js';
import { bogieDetails } from './vbEquipment.js';
import { makeVehicle, collectDecals } from './vehicle.js';
import { profile, winMat, entryMaterial } from './vandebharat.js';
import { buildB28Cab } from './b28Cab.js';

export const B28_LIVERIES = { saffron: { name: 'Saffron, black and cream (official design)', top: '#f2600d', stripe: '#ee4413', line: '#f4efe4', mask: '#0d0f12', body: '#ead8b6', skirt: '#4a4e54', text: '#23262b' } };
const NOSE = 7.6, SPLIT = 0.97, HW = 1.62, YT = 4.05, LEAD = 26.4, CAR = 24.8; // the nose ends at NOSE, from there all cars have one cross-section
const GAP = 0.28, WHEELS = [5.23, 22.83], PIVOT = 8.8; // bellows at the end of a car, middles of the bogies of a driving car, half their distance on a middle car

/* ---------------------------------------- the shape ---------------------------------------- */
const TOP = profile([[0, 0.94], [0.02, 1.07], [0.107, 1.21], [0.405, 1.44], [1.0, 1.71], [1.71, 2.01], [2.19, 2.225], [2.49, 2.42], [2.78, 2.62], [3.5, 3.08], [3.97, 3.33], [4.57, 3.58], [5.16, 3.78], [5.76, 3.92], [6.35, 4.01], [7.1, YT], [NOSE, YT]]);
const BOT = profile([[0, 0.94], [0.02, 0.82], [0.17, 0.69], [0.46, 0.53], [1.0, 0.42], [1.6, 0.35], [2.2, 0.28], [3.0, 0.22], [NOSE, 0.219]]);
const WID = profile([[0, 0], [0.02, 0.24], [0.11, 0.46], [0.305, 0.68], [0.61, 0.88], [1.0, 1.07], [1.45, 1.245], [1.91, 1.375], [2.47, 1.495], [3.02, 1.568], [3.9, 1.615], [5, HW], [NOSE, HW]]);
const MID = profile([[0, 0.941], [1, 0.98], [2.5, 1.12], [4, 1.42], [5.5, 1.74], [7.2, 1.95], [NOSE, 1.95]]);
const UP = profile([[0, 2.1], [2, 2.15], [4, 2.9], [5.6, 3.8], [7.2, 4.4], [NOSE, 4.4]]), UQ = profile([[0, 2.1], [2, 2.55], [4, 2.45], [7.2, 2.3], [NOSE, 2.3]]), DN = profile([[0, 2.2], [1.2, 3], [2.4, 6], [3.4, 12], [NOSE, 13]]);
const SKIRT = (y) => 1 - 0.075 * smooth(1.0, 0.22, y); // the skirts lean in a little towards the ground

// half of a cross-section as fine polylines with their length: above the split from the side to the middle of the roof, below it to the middle of the belly
const RINGS = new Map();
function ring(a) {
  const key = Math.round(a * 1e4); let r = RINGS.get(key); if (r) return r;
  const T = TOP(a), B = BOT(a), W = Math.max(1e-4, WID(a)), m = MID(a), s = Math.min(m, SPLIT), p = UP(a), q = UQ(a), d = DN(a), low = (y) => W * (1 - clamp((m - y) / Math.max(1e-4, m - B), 0, 1) ** d) ** (1 / 2.3) * SKIRT(y);
  const up = [], dn = []; for (let i = 0; i < 24; i++) up.push([low(lerp(s, m, i / 24)), lerp(s, m, i / 24)]);
  const t0 = 0.72, z0 = (1 - t0 ** p) ** (1 / q); for (let i = 0; i < 40; i++) { const t = t0 * i / 40; up.push([W * (1 - t ** p) ** (1 / q), lerp(m, T, t)]); } for (let i = 0; i <= 60; i++) { const z = z0 * (1 - (i / 60)); up.push([W * z, lerp(m, T, (1 - z ** q) ** (1 / p))]); }
  const zb = (1 - 0.8 ** d) ** (1 / 2.3), yb = lerp(m, B, 0.8); for (let i = 0; i < 40; i++) { const y = lerp(s, Math.min(s, yb), i / 40); dn.push([low(y), y]); } for (let i = 0; i <= 50; i++) { const z = zb * (1 - i / 50), y = Math.min(s, lerp(m, B, (1 - z ** 2.3) ** (1 / d))); dn.push([W * z * SKIRT(y), y]); }
  const sum = (l) => { let k = 0; const o = [0]; for (let i = 1; i < l.length; i++) o.push(k += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1])); return o.map((v) => v / (k || 1)); };
  r = { up, dn, ku: sum(up), kd: sum(dn), y0: s }; RINGS.set(key, r); return r;
}
const walk = (l, k, v) => { let i = 1; while (i < k.length - 1 && k[i] < v) i++; const f = clamp((v - k[i - 1]) / Math.max(1e-9, k[i] - k[i - 1]), 0, 1); return [lerp(l[i - 1][0], l[i][0], f), lerp(l[i - 1][1], l[i][1], f)]; };
const above = (a, v) => { const r = ring(a); return walk(r.up, r.ku, v); }, below = (a, v) => { const r = ring(a); return walk(r.dn, r.kd, v); }; // v 0 at the split, 1 in the middle
// where a height (seen from the side) or a distance from the middle (seen from above) lies on the way round
const atY = (l, k, y) => { for (let i = 1; i < l.length; i++) { const p = l[i - 1][1], q = l[i][1]; if (y >= Math.min(p, q) && y <= Math.max(p, q) && p !== q) return lerp(k[i - 1], k[i], (y - p) / (q - p)); } return Math.abs(y - l[0][1]) < Math.abs(y - l.at(-1)[1]) ? 0 : 1; };
const atZ = (l, k, z) => { for (let i = l.length - 1; i > 0; i--) if (l[i - 1][0] >= z) return lerp(k[i], k[i - 1], clamp((z - l[i][0]) / Math.max(1e-9, l[i - 1][0] - l[i][0]), 0, 1)); return 0; };
const sideV = (a, y) => { const r = ring(a); return atY(r.up, r.ku, y); }, topV = (a, z) => { const r = ring(a); return atZ(r.up, r.ku, Math.abs(z)); };
const halfAt = (y, a = NOSE) => { const r = ring(a); return y >= r.y0 ? walk(r.up, r.ku, atY(r.up, r.ku, y))[0] : walk(r.dn, r.kd, atY(r.dn, r.kd, y))[0]; };
// points of the skin of a driving car: by height on side s, by distance from the middle, with their normal
function skin(a, v, s = 1) { const [z, y] = above(a, v); return new V3(LEAD / 2 - a, y, z * s); }
const sidePoint = (a, y, s) => skin(a, sideV(a, y), s), topPoint = (a, z) => skin(a, topV(a, z), z < 0 ? -1 : 1);
const normalAt = (f, u, v) => { const e = 0.012, p = f(u + e, v).sub(f(u - e, v)), q = f(u, v + e).sub(f(u, v - e)), n = p.cross(q).normalize(); const c = f(u, v); return n.dot(new V3(0.15, c.y - 1.6, c.z * 1.2)) < 0 ? n.negate() : n; };

// a net of points; it always faces away from the inside of the train. f(u, v) -> [point, tu, tv]
function net(cols, rows, f, out = null) {
  const xyz = [], uv = [], idx = []; for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { const [p, u, v] = f(i / cols, j / rows, i, j); xyz.push(p.x, p.y, p.z); uv.push(u, v); if (i && j) { const a = j * (cols + 1) + i, b = a - cols - 1; idx.push(b - 1, b, a, a, a - 1, b - 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const P = g.attributes.position, N = g.attributes.normal; let k = 0; for (let i = 0; i < P.count; i++) k += out ? N.getX(i) * out[0] + N.getY(i) * out[1] + N.getZ(i) * out[2] : N.getY(i) * (P.getY(i) - 1.6) + N.getZ(i) * P.getZ(i) * 1.5;
  if (k < 0) { const x = g.index.array; for (let i = 0; i < x.length; i += 3) { const t = x[i]; x[i] = x[i + 1]; x[i + 1] = t; } g.computeVertexNormals(); }
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { const n = j * (cols + 1) + i, at = (m) => N.getX(m) ** 2 + N.getY(m) ** 2 + N.getZ(m) ** 2; if (at(n) < 0.2) for (const m of [n - 1, n + 1, n + cols + 1, n - cols - 1]) if (m >= 0 && m < N.count && at(m) > 0.2) { N.setXYZ(n, N.getX(m), N.getY(m), N.getZ(m)); break; } }
  return g;
}

// Pieces of the shell meet along the split and where the nose ends: there both sides take the normal of the whole skin, or a step of light shows
function weld(g, cols, tip) {
  const P = g.attributes.position, N = g.attributes.normal, side = (a) => { const r = ring(a), z = lerp(r.up[1][0], r.dn[1][0], 0.5); return [z, r.y0]; };
  for (let n = 0; n < P.count; n++) {
    const i = n % (cols + 1), a = tip - P.getX(n), end = Math.abs(a - NOSE) < 1e-4; if (i && i !== cols && !end) continue; const s = P.getZ(n) < 0 ? -1 : 1, q = clamp(a, 0.05, NOSE);
    if (end && i && i !== cols) { N.setX(n, 0); const l = Math.hypot(N.getY(n), N.getZ(n)) || 1; N.setXYZ(n, 0, N.getY(n) / l, N.getZ(n) / l); continue; }
    const u = above(q, 0.03), d = below(q, 0.03), f = side(Math.max(0.02, q - 0.03)), b = side(Math.min(NOSE, q + 0.03)), t = new V3(0, u[1] - d[1], u[0] - d[0]), l = new V3(a >= NOSE - 1e-4 ? 1 : 0.06, 0, a >= NOSE - 1e-4 ? 0 : f[0] - b[0]), c = l.cross(t).normalize(); if (c.z < 0) c.negate(); N.setXYZ(n, c.x, c.y, c.z * s);
  }
  return g;
}

/* ---------------------------------------- the paint ---------------------------------------- */
// One picture for the whole train: across = along the nose (its right edge is the straight body of every car), up = round the cross-section.
const PW = 1536, PH = 1024, LOW = 0.2, across = (a) => clamp(a / NOSE, 0, 1) ** (1 / 1.7), along = (u) => NOSE * u ** 1.7;
const PAINT = new Map();
function paint(id, lv) {
  if (PAINT.has(id)) return PAINT.get(id);
  const tex = canvasTex(PW, PH, (g) => {
    const X = (a) => across(a) * PW, U = (v) => (1 - LOW - (1 - LOW) * v) * PH, side = (l) => l.map(([a, y]) => [X(a), U(sideV(a, y))]), top = (l) => l.map(([a, z]) => [X(a), U(topV(a, z))]);
    const fine = (l, n = 14) => { const o = []; for (let i = 0; i < l.length - 1; i++) { const p = l[Math.max(0, i - 1)], a = l[i], b = l[i + 1], q = l[Math.min(l.length - 1, i + 2)]; for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t; o.push([0, 1].map((e) => 0.5 * (2 * a[e] + (b[e] - p[e]) * t + (2 * p[e] - 5 * a[e] + 4 * b[e] - q[e]) * t2 + (3 * a[e] - p[e] - 3 * b[e] + q[e]) * t3))); } } o.push(l.at(-1)); return o; };
    const fill = (pts, c) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = c; g.fill(); }, line = (pts, c, w) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.strokeStyle = c; g.lineWidth = w; g.stroke(); };
    g.fillStyle = lv.body; g.fillRect(0, 0, PW, PH);
    // the edge of the roof colour comes down from the top of the windscreen to the windows
    const roof = [...top(fine([[4.42, 0], [4.45, 0.3], [4.54, 0.62], [4.7, 0.9]])), ...side(fine([[4.72, 3.42], [5.1, 3.36], [5.7, 3.19], [6.3, 3.03], [6.8, 2.96], [NOSE, 2.95]]))];
    const band = fine([[1.3, 1.66], [1.6, 1.8], [2.0, 1.99], [2.4, 2.16], [2.8, 2.3], [3.2, 2.34], [3.7, 2.24], [4.2, 2.07], [4.9, 1.88], [5.6, 1.8], [6.6, 1.79], [NOSE, 1.79]]), under = fine([[1.31, 1.645], [1.6, 1.75], [2.0, 1.915], [2.4, 2.07], [2.8, 2.19], [3.2, 2.21], [3.7, 2.09], [4.2, 1.91], [4.9, 1.71], [5.6, 1.63], [6.6, 1.62], [NOSE, 1.62]]);
    const black = fine([[1.28, 1.62], [1.6, 1.57], [2.0, 1.6], [2.4, 1.69], [2.8, 1.84], [3.15, 1.97], [3.4, 2.01], [3.8, 1.95], [4.2, 1.81], [4.9, 1.62], [5.6, 1.555], [6.6, 1.545], [NOSE, 1.545]]);
    fill([...roof, [PW, 0], [0, 0]], lv.top); // everything above, the part before the windscreen is painted over below
    const front = top(fine([[1.94, 0], [1.97, 0.3], [2.07, 0.55], [2.24, 0.77], [2.45, 0.955]]));
    fill([[0, 0], ...front, ...side(band).filter(([x]) => x > X(2.46)), [PW, U(1)], [0, 0]].slice(1), lv.mask);
    fill([[X(1.0), 0], [X(1.94), 0], ...front, ...side(band).filter(([x]) => x < X(2.45)).reverse(), [X(1.0), U(sideV(1, 1.3))]], lv.body);
    fill([...roof, [PW, 0], [X(4.42), 0]], lv.top);
    fill([...side(band), ...side(under).reverse()], lv.stripe); fill([...side(under), ...side(black).reverse()], lv.mask);
    line(roof, lv.line, 5.5); line(front, '#5b5a56', 1.5);
    // lamp unit: silver reflector behind the glass
    const eye = side(fine([[1.62, 1.66], [1.9, 1.82], [2.3, 1.98], [2.7, 2.1], [2.96, 2.13], [2.9, 1.99], [2.6, 1.85], [2.2, 1.72], [1.9, 1.65], [1.62, 1.63]], 8)); const sh = g.createLinearGradient(X(1.62), 0, X(2.96), 0); sh.addColorStop(0, '#c9d2d8'); sh.addColorStop(0.5, '#8d98a1'); sh.addColorStop(1, '#2b3138'); fill(eye, sh); line([...eye, eye[0]], '#23282e', 2);
    // side window of the cab
    const quad = side(fine([[4.5, 2.62], [4.62, 2.76], [4.86, 2.86], [4.96, 2.8], [5.14, 2.18], [5.1, 2.08], [4.8, 2.05], [4.68, 2.1], [4.5, 2.62]], 6)); fill(quad, '#232b33'); line(quad, '#4b5158', 3);
    // joints: doors over the coupler, the removable front, the end of the nose; the edge of the roof fairing
    const cover = '#6f6656'; line([[X(0.62), 0], [X(0.62), PH]], cover, 3); g.fillStyle = cover; g.fillRect(0, 0, X(0.62), 1.5);
    line(top([[2.4, 0], [2.45, 0.3], [2.58, 0.6], [2.78, 0.74]]), '#2c3036', 3); line(side([[3.5, 1.9], [3.62, 1.5], [3.72, 0.98]]), '#8a7f6b', 2); line(side([[5.75, 3.17], [5.35, 2.4], [5.2, 1.84]]), '#25292e', 2); line(side([[5.2, 1.58], [5.16, 1.2], [5.16, 0.98]]), '#8a7f6b', 2); line(side([[6.1, 3.62], [NOSE, 3.62]]), '#a8430c', 2.5);
    // the side of the coupler doors, then the skirts: the grey comes up behind the front of the train and runs over the wheels
    const D = (a, y) => { const r = ring(a); return [X(a), (1 - LOW + LOW * atY(r.dn, r.kd, y)) * PH]; }; g.save(); g.beginPath(); g.rect(0, (1 - LOW) * PH, PW, LOW * PH + 1); g.clip(); fill([D(5.4, 0.97), D(4.6, 0.92), D(3.9, 0.8), D(3.3, 0.64), D(2.8, 0.5), D(2.35, 0.38), D(1.95, 0.32), [X(1.85), PH], [PW, PH], [PW, (1 - LOW) * PH - 1]], lv.skirt); g.fillStyle = '#23262a'; g.fillRect(X(2.6), PH * (1 - LOW * 0.3), PW, PH); g.restore();
    line([[X(5.4), U(0) - 1], [PW, U(0) - 1]], '#2a2d31', 3);
  });
  const m = oneSided(new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.3, metalness: 0.04, clearcoat: 0.55, clearcoatRoughness: 0.18 })); PAINT.set(id, m); return m;
}
const EDGE = 1 - 0.6 / PW, vUp = (v) => LOW + (1 - LOW) * v, vDn = (v) => LOW * (1 - v);

/* ---------------------------------------- body ---------------------------------------- */
const arch = (y) => 2.2 - 0.95 * clamp((y - 0.5) / 0.45, 0, 1) ** 1.25; // half the length of the opening round a bogie at height y
function shell(add, mat, dark, driving, x0, x1, wheels) {
  const M1 = 30, tip = LEAD / 2, front = driving ? tip - NOSE : x1;
  const round = (f) => (u, v) => { const k = 2 * u - 1; return f(1 - Math.abs(k), k < 0 ? -1 : 1, v); };
  if (driving) add(weld(net(2 * M1, 60, round((k, s, v) => { const a = along(v); if (!v) return [new V3(tip, 0.94, 0), 0, vUp(k)]; return [skin(a, k, s), Math.min(EDGE, v), vUp(k)]; })), 2 * M1, tip), mat);
  add(weld(net(2 * M1, 1, round((k, s, v) => { const [z, y] = above(NOSE, k); return [new V3(lerp(front, x0, v), y, z * s), EDGE, vUp(k)]; })), 2 * M1, driving ? tip : 1e3), mat);
  // below the split: closed skirts and belly between the bogies
  const n = 14, piece = (lo, hi, rows, tex) => { add(weld(net(2 * n, rows, round((k, s, v) => { const y = below(NOSE, k)[1], a = lerp(lo(y), hi(y), tex ? v ** 1.7 : v); if (tex) { const q = Math.max(1e-6, tip - a); if (!v) return [new V3(tip, 0.94, 0), 0, vDn(k)]; const [z, h] = below(q, k); return [new V3(a, h, z * s), Math.min(EDGE, across(q)), vDn(k)]; } const [z] = below(NOSE, k); return [new V3(a, y, z * s), EDGE, vDn(k)]; })), 2 * n, driving ? tip : 1e3), mat); };
  const w = [...wheels].sort((a, b) => b - a), cut = (x, d) => { const pts = []; for (let i = 0; i <= n; i++) pts.push(below(NOSE, i / n)); add(net(1, n, (u, v, i, j) => { const [z, y] = pts[j]; return [new V3(x(y), y, (2 * u - 1) * z), 0, 0]; }, [d, 0, 0]), dark); };
  if (driving) { piece(() => tip, (y) => w[0] + arch(y), 34, true); cut((y) => w[0] + arch(y), -1); } else { piece(() => x1, (y) => w[0] + arch(y), 1); cut((y) => w[0] + arch(y), -1); cut(() => x1, 1); }
  piece((y) => w[0] - arch(y), (y) => w[1] + arch(y), 1); cut((y) => w[0] - arch(y), 1); cut((y) => w[1] + arch(y), -1); piece((y) => w[1] - arch(y), () => x0, 1); cut((y) => w[1] - arch(y), 1); cut(() => x0, -1);
}
// flat things on the sides follow the curve of the wall: a rounded pane, and a line along a rounded frame
const wall = (x, y, s, lift) => new V3(x, y, s * (halfAt(y) + lift));
function pane(x, y, w, h, r, s, lift, u0 = 0, u1 = 1) {
  const ys = [0, 0.13, 0.32, 0.6, 1].map((k) => k * r).concat([0.25, 0.5, 0.75].map((k) => r + k * (h - 2 * r)), [1, 0.6, 0.32, 0.13, 0].map((k) => h - k * r)), half = (q) => { const d = Math.max(0, r - Math.min(q, h - q)); return w / 2 - r + Math.sqrt(Math.max(0, r * r - d * d)); };
  return net(1, ys.length - 1, (u, v, i, j) => { const k = half(ys[j]) * (2 * u - 1); return [wall(x + k * s, y - h / 2 + ys[j], s, lift), lerp(u0, u1, k / w + 0.5), ys[j] / h]; }, [0, 0, s]);
}
function edge(x, y, w, h, r, t, s, lift) {
  const c = []; for (const [a, b, q] of [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, 1], [-w / 2 + r, -h / 2 + r, 2], [w / 2 - r, -h / 2 + r, 3]]) { for (let i = 0; i <= 5; i++) { const f = (q + i / 5) * PI / 2; c.push([a + r * Math.cos(f), b + r * Math.sin(f), Math.cos(f), Math.sin(f)]); } if (q === 0 || q === 2) c.push(...[]); else for (let i = 1; i < 10; i++) c.push([a - (q === 1 ? r : -r), lerp(b, -b, i / 10), q === 1 ? -1 : 1, 0]); } c.push(c[0]);
  return net(c.length - 1, 1, (u, v, i) => { const [a, b, nx, ny] = c[i]; return [wall(x + (a - v * t * nx), y + b - v * t * ny, s, lift), 0, 0]; }, [0, 0, s]);
}
const roofY = (z) => { const r = ring(NOSE); return walk(r.up, r.ku, atZ(r.up, r.ku, Math.abs(z)))[1]; };
const roofPane = (x, l, w, lift) => net(10, 1, (u, v) => { const z = (2 * u - 1) * w; return [new V3(x + (v - 0.5) * l, roofY(z) + lift, z), u, v]; }, [0, 1, 0]);

const WIN = { w: 1.54, h: 0.79, y: 2.365 }, DOOR = { w: 1.0, h: 2.08, y: 2.2 };
let SCREEN = null; const screenMat = () => SCREEN ||= oneSided(new THREE.MeshPhysicalMaterial({ color: 0x131c24, roughness: 0.05, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.02 }));

export function buildB28Car(kind, liveryId = 'saffron', label = 'C1', reversed = false) {
  const lv = B28_LIVERIES[liveryId] || B28_LIVERIES.saffron, driving = kind === 'DTC', L = driving ? LEAD : CAR, tip = L / 2;
  const group = new THREE.Group(), body = new THREE.Group(), H = new THREE.Group(); group.add(body); body.add(H); const b = new Batch();
  const mat = paint(liveryId in B28_LIVERIES ? liveryId : 'saffron', lv), wheels = driving ? WHEELS.map((a) => tip - a) : [PIVOT, -PIVOT], x0 = -tip + GAP, x1 = tip - GAP;
  const add = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; H.add(o); };
  shell(add, mat, M.dark, driving, x0, x1, wheels);
  // floor over the bogies, out to the skin, and in the nose as wide as the nose
  const flat = driving ? tip - NOSE : x1; b.add(box(flat - x0 - 0.02, 0.06, 2 * halfAt(1.03) - 0.02), M.dark, (x0 + flat) / 2, 1.0, 0);
  if (driving) b.add(net(1, 10, (u, v) => { const a = lerp(NOSE, 2.2, v); return [new V3(tip - a, 0.985, (2 * u - 1) * (above(a, 1)[0] - 0.012)), 0, 0]; }, [0, -1, 0]), M.dark);

  // the ends: a full bellows all round, as drawn, and the door behind it
  for (const e of driving ? [-1] : [-1, 1]) {
    const xe = e < 0 ? x0 : x1, outline = (k, u) => { const q = 2 * u - 1, [z, y] = above(NOSE, 1 - Math.abs(q)); return new V3(0, lerp(2.4, y, k), z * k * (q < 0 ? -1 : 1)); };
    for (let i = 0; i < 4; i++) { const p = [0.955, 0.985, 0.955, 0.985, 0.955]; b.add(net(40, 1, (u, v) => { const o = outline(p[i + (v ? 1 : 0)], u); o.x = xe + e * (i + v) * (GAP - 0.02) / 4; return [o, 0, 0]; }), M.rubber); }
    b.add(net(40, 1, (u, v) => { const o = outline(v ? 1 : 0.95, u); o.x = xe; return [o, 0, 0]; }, [e, 0, 0]), M.dark);
    b.add(net(40, 1, (u, v) => { const o = outline(v ? 0.955 : 0.4, u); o.x = xe + e * (GAP - 0.02); return [o, 0, 0]; }, [e, 0, 0]), M.rubber);
    b.add(net(1, 8, (u, v) => { const y = lerp(0.985, 2.6, v); return [new V3(xe + e * (GAP - 0.035), y, (2 * u - 1) * 0.955 * halfAt(Math.max(1, y))), 0, 0]; }, [e, 0, 0]), M.rubber); b.add(box(GAP + 0.02, 0.05, 1.92 * halfAt(1)), M.rubber, xe + e * GAP * 0.45, 1.0, 0); b.add(box(0.05, 2.2, 1.2), M.midGrey, xe + e * (GAP - 0.05), 2.35, 0);
    b.add(box(GAP + 0.2, 0.25, 0.4), M.dark, xe + e * 0.1, 0.72, 0);
  }

  // windows: one narrow and six wide ones in the driving car, nine wide ones in the others
  const exec = kind === 'EX', view = exec ? 3 : 0, wide = driving ? [1.58, -0.38, -2.39, -4.49, -6.5, -8.44] : Array.from({ length: 9 }, (_, i) => (i - 4) * 2.02).filter((x, i) => !(kind === 'TC' && i === 8)), slim = driving ? [3.07] : kind === 'TC' ? [-9.65] : [-9.65, 9.65];
  const doors = driving ? [tip - 8.3, x0 + 0.62] : [x1 - 0.62, x0 + 0.62];
  for (const s of [-1, 1]) {
    wide.forEach((x, i) => { const n = view || [1, 2, 0, 1, 0, 2, 1, 0, 2][i], m = (i < wide.length / 2) === (s < 0); b.add(pane(x, WIN.y, WIN.w + 0.07, WIN.h + 0.07, 0.13, s, 0.011), M.black); b.add(pane(x, WIN.y, WIN.w, WIN.h, 0.1, s, 0.021, (n + (m ? 0.995 : 0.005)) / 4, (n + (m ? 0.005 : 0.995)) / 4), winMat()); });
    for (const x of slim) { b.add(pane(x, WIN.y, 0.58, WIN.h + 0.07, 0.13, s, 0.011), M.black); b.add(pane(x, WIN.y, 0.51, WIN.h, 0.1, s, 0.021), entryMaterial()); }
    for (const x of doors) {
      b.add(edge(x, DOOR.y, DOOR.w, DOOR.h, 0.11, 0.032, s, 0.012), M.rubber); b.add(pane(x, 2.36, 0.46, 0.88, 0.14, s, 0.011), M.black); b.add(pane(x, 2.36, 0.39, 0.81, 0.11, s, 0.021), entryMaterial());
      b.add(pane(x, 2.98, 0.52, 0.17, 0.03, s, 0.012), M.black); b.add(box(0.05, 0.13, 0.02), M.steel, x - 0.38 * s, 1.95, s * (halfAt(1.95) + 0.012)); b.add(box(0.9, 0.05, 0.1), M.steel, x, 1.135, s * (halfAt(1.13) - 0.02));
    }
    // skirts: covers with their joints, grilles for the cooling air, locks
    const lo = wheels[1] + 2.35, hi = wheels[0] - 2.35, n = Math.round((hi - lo) / 1.55); for (let i = 0; i <= n; i++) { const x = lerp(lo, hi, i / n); b.add(net(1, 6, (u, v) => { const y = lerp(0.3, 0.945, v); return [wall(x + (u - 0.5) * 0.022, y, s, 0.012), 0, 0]; }, [0, 0, s]), M.rubber); if (i < n) for (const q of [0.12, 0.88]) b.add(cyl(0.017, 0.012, 8), M.steel, lerp(x, lerp(lo, hi, (i + 1) / n), q), 0.88, s * (halfAt(0.88) + 0.005), PI / 2); }
    const grille = driving ? [2, 5, 6] : kind === 'MC' ? [1, 2, 5, 6] : [3, 4]; for (const i of grille) if (i < n) { const x = lerp(lo, hi, (i + 0.5) / n), w = (hi - lo) / n - 0.28; b.add(pane(x, 0.66, w, 0.4, 0.03, s, 0.011), M.black); for (let k = 0; k < 7; k++) { const y = 0.5 + k * 0.053; b.add(box(w - 0.06, 0.012, 0.02), M.grey, x, y, s * (halfAt(y) + 0.02)); } }
    b.add(net(1, 1, (u, v) => [wall(lerp(x0, driving ? tip - NOSE : x1, u), lerp(1.0, 1.03, v), s, 0.011), 0, 0], [0, 0, s]), M.black);
  }

  // roof: air-conditioners sunk into the fairing at both ends, lifting eyes, antennas
  for (const x of driving ? [tip - 10.45, tip - 24.25] : kind === 'MC' ? [9.0, -9.0] : [9.0]) {
    b.add(roofPane(x, 2.95, 0.94, 0.014), M.midGrey); b.add(roofPane(x, 2.75, 0.84, 0.026), M.black);
    for (const d of [-0.86, 0, 0.86]) { const y = roofY(0) + 0.03; b.add(cyl(0.35, 0.03, 22), M.dark, x + d, y, 0); b.add(cyl(0.3, 0.034, 22), M.black, x + d, y + 0.012, 0); b.add(cyl(0.07, 0.04, 12), M.midGrey, x + d, y + 0.022, 0); for (let k = 0; k < 4; k++) b.add(box(0.6, 0.012, 0.018), M.midGrey, x + d, y + 0.036, 0, 0, k * PI / 4); }
    for (const z of [-0.6, 0.6]) for (let i = 0; i < 15; i++) b.add(box(0.03, 0.022, 0.38), M.midGrey, x - 1.26 + i * 0.18, roofY(z) + 0.036, z, z > 0 ? 0.2 : -0.2);
  }
  for (const x of driving ? [tip - 8.6] : [-0.6]) { b.add(cyl(0.11, 0.05, 16), M.black, x, YT + 0.02, 0); b.add(box(0.26, 0.09, 0.05), M.black, x, YT + 0.08, 0); }

  const pantos = [];
  if (kind === 'TC' || kind === 'EX') { // the pantograph stands between two low side walls in the colour of the roof
    const px = -6.4, p = makePantograph(YT - 0.02, { insulH: 0.2, armMat: M.midGrey }); p.group.position.x = px; p.target = 1; p.set(1); H.add(p.group); pantos.push(p);
    b.add(roofPane(px, 3.7, 1.0, 0.014), M.midGrey); const cover = M_COVER(lv);
    for (const s of [-1, 1]) b.add(net(14, 5, (u, v) => { const h = 0.44 * smooth(0, 0.2, u) * smooth(1, 0.8, u), k = v < 0.5 ? v * 2 : 2 - v * 2, z = v < 0.5 ? lerp(1.24, 1.12, k) : lerp(0.98, 1.09, k); return [new V3(px + (u - 0.5) * 4.6, roofY(z) - 0.03 + (h + 0.03) * k, s * z), 0, 0]; }), cover);
    b.add(cyl(0.025, 6.2, 8), M.copper, px + 4.4, YT + 0.17, 0.35, 0, 0, PI / 2); for (const d of [1.6, 3.4, 5.2, 7]) b.add(cyl(0.045, 0.16, 10), M.insulGrey, px + d, YT + 0.08, 0.35); b.add(box(0.7, 0.2, 0.5), M.grey, px + 7.7, YT + 0.09, 0.35);
  }

  if (driving) {
    // windscreen, laid on the skin; one wiper, parked upright
    const half = (a) => lerp(0.6, 0.93, clamp((a - 2.52) / 1.23, 0, 1)), lay = (f, a, z, lift) => { const n = normalAt((p, q) => topPoint(p, q), a, z); return topPoint(a, z).addScaledVector(n, lift); };
    const glass = (grow, lift, m) => b.add(net(24, 16, (u, v) => { const a = lerp(2.52 - grow, 3.78 + grow, v), r = 0.16, c = Math.min(a - 2.52 + grow, 3.78 + grow - a), cut = c < r ? r - Math.sqrt(Math.max(0, r * r - (r - c) ** 2)) : 0; const z = (2 * u - 1) * (half(a) + grow - cut * 0.8); return [lay(0, a, z, lift), u, v]; }, [0.7, 0.7, 0]), m);
    glass(0.045, 0.01, M.rubber); glass(0, 0.02, screenMat());
    const P = (a, z, l) => lay(0, a, z, l); b.rod(P(2.42, -0.16, 0.05), P(3.0, -0.27, 0.075), 0.016, M.black, 8); b.rod(P(2.42, -0.09, 0.05), P(2.95, -0.2, 0.075), 0.012, M.black, 8); b.rod(P(2.68, -0.3, 0.045), P(3.5, -0.4, 0.05), 0.014, M.black, 6); b.add(cyl(0.05, 0.06, 12), M.dark, ...P(2.4, -0.125, 0.03).toArray());
    // lamps: a big round projector and a small one before it, white in front and red behind
    for (const s of [-1, 1]) for (const [a, y, r] of [[2.44, 1.905, 0.088], [2.1, 1.77, 0.05]]) {
      const c = sidePoint(a, y, s), n = normalAt((p, q) => sidePoint(p, q, s), a, y).lerp(new V3(1, 0, 0), 0.45).normalize(), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), n));
      for (const [q, h, off, m] of [[r * 1.3, 0.05, -0.012, M.black], [r * 1.12, 0.02, 0.018, M.chrome], [r * 0.94, 0.016, 0.028, reversed ? (r > 0.06 ? M.lensRed : M.black) : M.lens]]) { const o = c.clone().addScaledVector(n, off); b.add(cyl(q, h, 22), m, o.x, o.y, o.z, e.x, e.y, e.z); }
    }
    sideDecal(H, textDecal('B28', `800 90px ${FONT.bar}`, lv.text, 0.3), tip - 6.6, 1.3, halfAt(1.3));
  }
  b.build(H);

  // coach number on the display over each door, plain number on the cream
  const plate = decal(160, 52, (g, w, h) => { g.fillStyle = '#07090c'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffb12e'; g.font = `700 44px ${FONT.bar}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, w / 2, h * 0.55, w * 0.9); }, 0.15, { emissive: true });
  for (const x of doors) for (const s of [-1, 1]) { const m = plate.clone(); m.position.copy(wall(x, 2.98, s, 0.024)); m.rotation.set(s * -0.1, s > 0 ? 0 : PI, 0, 'YXZ'); H.add(m); }
  sideDecal(H, textDecal(`B28 · ${label}`, `700 60px ${FONT.bar}`, lv.text, 0.13), driving ? -11.1 : -10.35, 1.3, halfAt(1.3));

  const motor = kind === 'MC', bogies = wheels.map((x, i) => ({ ...bogieFIAT({ motor, dir: i ? -1 : 1 }), x: reversed ? -x : x })); for (const q of bogies) bogieDetails(q);
  const v = makeVehicle({ group, body, bogies, length: L, mass: motor ? 54 : 48, kind: driving ? 'dtc' : 'car', pantos, name: 'B28 ' + kind, cab: driving && !reversed ? { x: tip - 4.25, y: 2.8, z: 0, pitch: -0.12, yaw: 0, fov: 68 } : null });
  if (driving && !reversed) { v.cabKit = () => buildB28Cab({ skin, sideV, topV, TIP: tip }); v.headlight = { x: tip - 2, y: 1.9 }; }
  v.decals = collectDecals(body); v.doors = doors.map((x) => (reversed ? -x : x)); if (reversed) { v.orientation = -1; H.rotation.y = PI; }
  return v;
}
const COVERS = new Map(), M_COVER = (lv) => { let m = COVERS.get(lv.top); if (!m) COVERS.set(lv.top, (m = new THREE.MeshPhysicalMaterial({ color: lv.top, roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.2 }))); return oneSided(m); };
