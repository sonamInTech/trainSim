// What bridges and walls are made of: stone, brick, concrete, riveted steel and lattice as materials that carry their colour in the
// vertices, and a small builder for solids with textures in true scale. Colours are the real surface colours; the scans only add their grain.
import { THREE, canvasTex, rng } from '../lib/util.js';
import { photo, weather } from './photo.js';
import { relief } from './surface.js';

export const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
export const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
export const blend = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const STONES = { buff: lin('#97866c'), grey: lin('#89857b'), basalt: lin('#5b5751'), laterite: lin('#87503b'), red: lin('#96604a') }, BRICK = lin('#8a4f3b'), CONC = lin('#a39e93'), OLDCONC = lin('#8d897f');
// steel is painted red oxide or aluminium, whatever the zone keeps in store; near the sea often blue or green
export const PAINTS = { oxide: lin('#6f3b31'), silver: lin('#9a9fa0'), smoke: lin('#686f71'), green: lin('#66786f'), blue: lin('#4a7488'), brown: lin('#584640') };

// the steel sheet: bands that repeat along the member. RIVET: both edges riveted, PLAIN: a smooth face, CHEQ: chequered plate, WEB: web of a plate girder
export const BAND = { rivet: [0.003, 0.122], plain: [0.135, 0.24], cheq: [0.252, 0.498], web: [0.505, 0.995] }; const PER = 1 / 1.2; // one sheet = 1.2 m
function steelSheet() {
  return canvasTex(512, 512, (g, w, h) => {
    const r = rng(5), Y = (v) => h - v * h; g.fillStyle = '#e6e6e4'; g.fillRect(0, 0, w, h);
    const dot = (x, y, R) => { for (const ox of [-w, 0, w]) { g.fillStyle = 'rgba(30,26,24,.5)'; g.beginPath(); g.arc(x + ox + R * 0.3, y + R * 0.45, R * 1.12, 0, 7); g.fill(); g.fillStyle = '#efeeea'; g.beginPath(); g.arc(x + ox, y, R, 0, 7); g.fill(); g.fillStyle = 'rgba(60,54,50,.35)'; g.beginPath(); g.arc(x + ox + R * 0.25, y + R * 0.3, R * 0.62, 0, 7); g.fill(); } };
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${90 + r() * 60},${60 + r() * 40},${40 + r() * 30},${0.03 + r() * 0.06})`; g.fillRect(r() * w, r() * h, 6 + r() * 60, 2 + r() * 5); }
    { const [a, b] = BAND.rivet; g.fillStyle = 'rgba(40,36,34,.28)'; g.fillRect(0, Y(b) + 15, w, 2); g.fillRect(0, Y(a) - 17, w, 2); for (let k = 0; k < 10; k++) for (const y of [Y(b) + 8, Y(a) - 8]) dot((k + 0.5) * w / 10, y, 4.4); }
    { const [a, b] = BAND.cheq, y0 = Y(b), y1 = Y(a); g.fillStyle = '#b9b6b0'; g.fillRect(0, y0, w, y1 - y0); const n = 32, m = 8; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const x = (i + 0.5) * w / n, y = y0 + (j + 0.5) * (y1 - y0) / m; g.save(); g.translate(x, y); g.rotate(((i + j) & 1 ? 1 : -1) * 0.78); g.fillStyle = 'rgba(40,36,32,.5)'; g.fillRect(-5.4, -0.6, 11, 3); g.fillStyle = '#e9e7e2'; g.fillRect(-5.4, -1.8, 11, 2.4); g.restore(); } }
    { const [a, b] = BAND.web; for (const y of [Y(b) + 9, Y(a) - 9]) for (let k = 0; k < 12; k++) dot((k + 0.5) * w / 12, y, 4); for (let i = 0; i < 26; i++) { const x = r() * w, y = Y(b) + r() * 60; const q = g.createLinearGradient(0, y, 0, y + 60 + r() * 130); q.addColorStop(0, `rgba(96,52,30,${0.1 + r() * 0.16})`); q.addColorStop(1, 'rgba(96,52,30,0)'); g.fillStyle = q; g.fillRect(x, y, 2 + r() * 7, 200); } }
  });
}
// lattice: upper half crossed flats, lower half a single zigzag; a gap is truly open
export const LACE = { cross: [0.51, 0.99], zig: [0.01, 0.49] };
function laceSheet() {
  return canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h); const line = (x0, y0, x1, y1, t) => { for (const o of [-w, 0, w]) { g.lineWidth = t; g.strokeStyle = '#dcdbd7'; g.beginPath(); g.moveTo(x0 + o, y0); g.lineTo(x1 + o, y1); g.stroke(); } };
    const H = h / 2; for (const [y, t] of [[4, 9], [H - 4, 9], [H + 4, 9], [h - 4, 9]]) { g.fillStyle = '#dcdbd7'; g.fillRect(0, y - t / 2, w, t); }
    for (const x of [0, w / 2]) { line(x, 2, x + w / 2, H - 2, 15); line(x + w / 2, 2, x, H - 2, 15); } for (const x of [0, w / 2]) { line(x, H + 2, x + w / 4, h - 2, 18); line(x + w / 4, h - 2, x + w / 2, H + 2, 18); }
    g.fillStyle = 'rgba(50,44,40,.5)'; for (const x of [w / 4, w * 0.75]) { g.beginPath(); g.arc(x, H / 2, 4, 0, 7); g.fill(); }
  });
}
// shuttered concrete: boards of 1.2 m, joints, the holes of the ties
const formSheet = () => canvasTex(256, 256, (g, w, h) => { const r = rng(9); g.fillStyle = '#d9d9d9'; g.fillRect(0, 0, w, h); for (let i = 0; i < 4; i++) { g.fillStyle = `rgba(${i & 1 ? 255 : 90},${i & 1 ? 255 : 88},${i & 1 ? 250 : 80},.07)`; g.fillRect((i & 1) * w / 2, (i >> 1) * h / 2, w / 2, h / 2); } g.fillStyle = 'rgba(50,48,44,.4)'; for (const p of [0, 0.5]) { g.fillRect(0, p * h, w, 1.6); g.fillRect(p * w, 0, 1.4, h); } for (const x of [0.12, 0.38, 0.62, 0.88]) for (const y of [0.25, 0.75]) { g.beginPath(); g.arc(x * w, y * h, 2, 0, 7); g.fill(); } for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(60,58,52,${r() * 0.12})`; g.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3); } });

// corrugated sheets, 1.2 m wide and lapped, with the hooks along each purlin and rust running down from them
const tinSheet = () => canvasTex(512, 512, (g, w, h) => { const r = rng(31), n = 24; for (let i = 0; i < n; i++) { const q = g.createLinearGradient(i * w / n, 0, (i + 1) * w / n, 0); q.addColorStop(0, '#9c9c9c'); q.addColorStop(0.3, '#e9e9e9'); q.addColorStop(0.55, '#dadada'); q.addColorStop(0.85, '#8d8d8d'); q.addColorStop(1, '#9c9c9c'); g.fillStyle = q; g.fillRect(i * w / n, 0, w / n + 1, h); } for (const x of [0, w / 2]) { g.fillStyle = 'rgba(40,38,36,.35)'; g.fillRect(x, 0, 2, h); } for (const y of [h * 0.25, h * 0.75]) for (let i = 1; i < n; i += 3) { g.fillStyle = 'rgba(60,44,34,.8)'; g.beginPath(); g.arc((i + 0.35) * w / n, y, 3, 0, 7); g.fill(); if (r() < 0.6) { const q = g.createLinearGradient(0, y, 0, y + 70); q.addColorStop(0, 'rgba(104,62,38,.5)'); q.addColorStop(1, 'rgba(104,62,38,0)'); g.fillStyle = q; g.fillRect((i + 0.35) * w / n - 3, y, 6, 70); } } for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '96,66,46' : '60,58,54'},${r() * 0.12})`; g.fillRect(r() * w, r() * h, 10 + r() * 70, 20 + r() * 120); } });

let CM = null;
export function civil() {
  if (CM) return CM; const V = { vertexColors: true }, S = (m, per, r, g, b) => { m.color.setRGB(r, g, b); m.userData.per = per; return m; }; CM = {};
  CM.stone = S(relief(weather(new THREE.MeshStandardMaterial({ ...V, map: photo('masonry'), normalMap: photo('masonry-n', { srgb: false }), roughness: 0.95 }), { k: 0.8, scale: 0.21, bump: 0 }), 'masonry', { depth: 0.02, steps: 7, near: 9, far: 24, wet: 0.35 }), 1 / 2.1, 4.43, 4.41, 4.42);
  CM.brick = S(relief(weather(new THREE.MeshStandardMaterial({ ...V, map: photo('brick'), normalMap: photo('brick-n', { srgb: false }), roughness: 0.94 }), { k: 0.85, scale: 0.24, bump: 0 }), 'brick', { depth: 0.012, steps: 6, near: 8, far: 20, hollow: 0.55, wet: 0.35 }), 1 / 1.03, 4.08, 8, 11.6);
  CM.conc = S(weather(new THREE.MeshStandardMaterial({ ...V, map: formSheet(), roughness: 0.93 }), { k: 0.95, scale: 0.36, bump: 0.6 }), 1 / 2.4, 1.42, 1.42, 1.42);
  CM.render = S(weather(new THREE.MeshStandardMaterial({ ...V, roughness: 0.94 }), { k: 1, scale: 0.4, bump: 0.6 }), 1, 1, 1, 1);
  CM.steel = S(weather(new THREE.MeshStandardMaterial({ ...V, map: steelSheet(), roughness: 0.68, metalness: 0.1 }), { k: 0.8, scale: 0.6, bump: 0 }), PER, 1.25, 1.25, 1.25);
  CM.lace = S(new THREE.MeshStandardMaterial({ ...V, map: laceSheet(), roughness: 0.7, metalness: 0.1, side: THREE.DoubleSide, alphaTest: 0.42 }), 1, 1.3, 1.3, 1.3); CM.lace.map.anisotropy = 4;
  CM.tin = S(weather(new THREE.MeshStandardMaterial({ ...V, map: tinSheet(), roughness: 0.72, metalness: 0.08, side: THREE.DoubleSide }), { k: 0.8, scale: 0.12, bump: 0 }), 1 / 2.4, 1.25, 1.25, 1.25);
  for (const m of [CM.steel, CM.conc, CM.lace, CM.tin]) m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping; return CM;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a) => Math.hypot(a[0], a[1], a[2]), unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const v3 = new THREE.Vector3();
// Collects faces by material. m: where the pieces that follow stand; shade(x, y, z): a factor for the colour by place (damp foot of a pier).
export class Kit {
  constructor() { this.parts = new Map(); this.m = null; this.shade = null; this.w = null; }
  part(mat) { let p = this.parts.get(mat); if (!p) this.parts.set(mat, (p = { pos: [], nor: [], uv: [], col: [], idx: [] })); return p; }
  at(m) { this.m = m; this.w = null; if (m) this.nm = new THREE.Matrix3().getNormalMatrix(m); return this; }
  // from here on x runs along a line from kilometre s0, z lies across it: everything bends with the track
  along(path, s0 = 0) { this.m = null; this.w = { path, s0, p: {} }; return this; }
  _v(p, P, N, u, v, c) { let k = 1; if (this.shade) k = this.shade(P[0], P[1], P[2]); if (this.w) { const q = this.w.path.at(this.w.s0 + P[0], this.w.p), S = Math.sin(q.h), C = Math.cos(q.h); p.pos.push(q.x - S * P[2], q.y + P[1], q.z + C * P[2]); p.nor.push(N[0] * C - N[2] * S, N[1], N[0] * S + N[2] * C); } else if (this.m) { v3.set(P[0], P[1], P[2]).applyMatrix4(this.m); p.pos.push(v3.x, v3.y, v3.z); v3.set(N[0], N[1], N[2]).applyMatrix3(this.nm).normalize(); p.nor.push(v3.x, v3.y, v3.z); } else { p.pos.push(P[0], P[1], P[2]); p.nor.push(N[0], N[1], N[2]); } p.uv.push(u, v); p.col.push(c[0] * k, c[1] * k, c[2] * k); }
  // four corners, anticlockwise seen from outside, a to b along the texture. uv: [u0, u1, v0, v1] or true lengths; N: normals of their own (round shapes)
  quad(mat, a, b, c, d, col, uv = null, N = null) {
    const p = this.part(mat), o = p.pos.length / 3, n = N ? null : unit(cross(sub(b, a), sub(d, a))), K = mat.userData.per || 1, [u0, u1, v0, v1] = uv || [0, len(sub(b, a)) * K, 0, len(sub(d, a)) * K];
    const C = typeof col[0] === 'number' ? null : col; /* one colour, or one for each corner */
    this._v(p, a, n || N[0], u0, v0, C ? C[0] : col); this._v(p, b, n || N[1], u1, v0, C ? C[1] : col); this._v(p, c, n || N[2], u1, v1, C ? C[2] : col); this._v(p, d, n || N[3], u0, v1, C ? C[3] : col); p.idx.push(o, o + 1, o + 2, o, o + 2, o + 3); return this;
  }
  // a flat face with any outline (convex), texture by the two axes given: [[x, y, z, u, v], ...] in metres. col: one, or one for each corner
  face(mat, P, col) { const p = this.part(mat), o = p.pos.length / 3, n = unit(cross(sub(P[1], P[0]), sub(P[2], P[0]))), K = mat.userData.per || 1; const many = typeof col[0] !== 'number'; P.forEach((q, i) => this._v(p, q, n, q[3] * K, q[4] * K, many ? col[i] : col)); for (let i = 2; i < P.length; i++) p.idx.push(o, o + i - 1, o + i); return this; }
  // upright block with true-scale texture; skip: faces nobody sees ('x' the low end, 'X' the high end, the same for y and z)
  box(mat, x0, x1, y0, y1, z0, z1, col, skip = '') {
    const K = mat.userData.per || 1, U = (a, b, c, d) => [a * K, b * K, c * K, d * K]; const no = (f) => skip.includes(f);
    if (!no('Z')) this.quad(mat, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col, U(x0, x1, y0, y1)); if (!no('z')) this.quad(mat, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col, U(-x1, -x0, y0, y1));
    if (!no('X')) this.quad(mat, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col, U(-z1, -z0, y0, y1)); if (!no('x')) this.quad(mat, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col, U(z0, z1, y0, y1));
    if (!no('Y')) this.quad(mat, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], col, U(x0, x1, -z1, -z0)); if (!no('y')) this.quad(mat, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col, U(x0, x1, z0, z1)); return this;
  }
  // the same block cut into lengths, for use along a bending line
  run(mat, x0, x1, y0, y1, z0, z1, col, skip = '', step = 6) { const n = Math.max(1, Math.ceil((x1 - x0) / step)); for (let i = 0; i < n; i++) this.box(mat, x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n, y0, y1, z0, z1, col, skip + (i ? 'x' : '') + (i < n - 1 ? 'X' : '')); return this; }
  // an outline [[y, z], ...] drawn along x in steps: top from right to left, down the left side, back along the bottom, up the right
  prism(mat, x0, x1, pts, col, { step = 6, closed = true, ends = false } = {}) {
    const K = mat.userData.per || 1, n = Math.max(1, Math.ceil((x1 - x0) / step)), m = closed ? pts.length : pts.length - 1; let v = 0;
    for (let j = 0; j < m; j++) { const [ya, za] = pts[j], [yb, zb] = pts[(j + 1) % pts.length], l = Math.hypot(yb - ya, zb - za), up = Math.abs(yb - ya) > Math.abs(zb - za), v0 = up ? ya * K : v * K, v1 = up ? yb * K : (v + l) * K; v += l; for (let i = 0; i < n; i++) { const a = x0 + (x1 - x0) * i / n, b = x0 + (x1 - x0) * (i + 1) / n; this.quad(mat, [a, ya, za], [b, ya, za], [b, yb, zb], [a, yb, zb], col, [a * K, b * K, v0, v1]); } }
    if (ends) for (const x of [x0, x1]) { const q = pts.map(([y, z]) => [x, y, z, z, y]); this.face(mat, x === x0 ? q.reverse() : q, col); } return this;
  }
  // straight member from p to q, w wide (sideways) and h high; band: strip of the steel sheet; ends: closed
  bar(p, q, w, h, col, { band = BAND.plain, mat = civil().steel, up = [0, 1, 0], ends = false, sides = band } = {}) {
    const d = sub(q, p), L = len(d); if (L < 0.01) return this; let s = cross(d, up); if (len(s) < 1e-4) s = cross(d, [1, 0, 0]); s = unit(s); const t = unit(cross(s, d)), W = w / 2, H = h / 2, c = (o, a, b) => [o[0] + s[0] * a * W + t[0] * b * H, o[1] + s[1] * a * W + t[1] * b * H, o[2] + s[2] * a * W + t[2] * b * H], u = L * (mat.userData.per || 1), B = [0, u, ...band], S = [0, u, ...sides];
    this.quad(mat, c(p, 1, -1), c(q, 1, -1), c(q, 1, 1), c(p, 1, 1), col, S); this.quad(mat, c(q, -1, -1), c(p, -1, -1), c(p, -1, 1), c(q, -1, 1), col, S); this.quad(mat, c(p, 1, 1), c(q, 1, 1), c(q, -1, 1), c(p, -1, 1), col, B); this.quad(mat, c(p, -1, -1), c(q, -1, -1), c(q, 1, -1), c(p, 1, -1), col, B);
    if (ends) { const E = [0, w, ...BAND.plain]; this.quad(mat, c(p, -1, -1), c(p, 1, -1), c(p, 1, 1), c(p, -1, 1), col, E); this.quad(mat, c(q, 1, -1), c(q, -1, -1), c(q, -1, 1), c(q, 1, 1), col, E); } return this;
  }
  // round bar with n sides
  rod(p, q, r, col, n = 5, mat = civil().steel) { const d = sub(q, p), L = len(d); if (L < 0.01) return this; let s = cross(d, [0, 1, 0]); if (len(s) < 1e-4) s = [1, 0, 0]; s = unit(s); const t = unit(cross(s, d)), u = L * (mat.userData.per || 1), D = [], P = (o, k) => [o[0] + D[k][0] * r, o[1] + D[k][1] * r, o[2] + D[k][2] * r]; for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2, x = Math.cos(a), y = Math.sin(a); D.push([s[0] * x + t[0] * y, s[1] * x + t[1] * y, s[2] * x + t[2] * y]); } for (let k = 0; k < n; k++) this.quad(mat, P(p, k), P(q, k), P(q, k + 1), P(p, k + 1), col, [0, u, ...BAND.plain], [D[k], D[k], D[k + 1], D[k + 1]]); return this; }
  // lattice between two edges a-b and d-c, seen from both sides
  lace(a, b, c, d, col, band = LACE.cross, pitch = 0) { const w = (len(sub(d, a)) + len(sub(c, b))) / 2, L = (len(sub(b, a)) + len(sub(c, d))) / 2, k = Math.max(1, Math.round(L / (pitch || w * 2))); return this.quad(civil().lace, a, b, c, d, col, [0, k, ...band]); }
  // rings of points (the same number in each, anticlockwise seen from above), from the lowest up. Edges that turn by less than 40 degrees are drawn round. col may be one colour for each ring
  loft(mat, rings, col, { cap = true, floor = false, open = false } = {}) {
    const K = mat.userData.per || 1, n = rings[0].length, m = open ? n - 1 : n; const E = [], U = [0]; { const R = rings[0]; for (let j = 0; j < m; j++) { const a = R[j], b = R[(j + 1) % n], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1e-6; E.push([-dz / l, dx / l, l]); U.push(U[j] + l); } }
    const nor = (j, e) => { const o = e ? (j + 1) % m : (j - 1 + m) % m, a = E[j], b = E[o]; if (open && (e ? j === m - 1 : j === 0)) return [a[0], 0, a[1]]; if (a[0] * b[0] + a[1] * b[1] < 0.76) return [a[0], 0, a[1]]; return unit([a[0] + b[0], 0, a[1] + b[1]]); }; const many = Array.isArray(col[0]);
    for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < m; j++) { if (E[j][2] < 1e-3) continue; const A = rings[i], B = rings[i + 1], k = (j + 1) % n, p = this.part(mat), o = p.pos.length / 3, N0 = nor(j, 0), N1 = nor(j, 1), c0 = many ? col[i] : col, c1 = many ? col[i + 1] : col; this._v(p, A[j], N0, U[j] * K, A[j][1] * K, c0); this._v(p, A[k], N1, U[j + 1] * K, A[k][1] * K, c0); this._v(p, B[k], N1, U[j + 1] * K, B[k][1] * K, c1); this._v(p, B[j], N0, U[j] * K, B[j][1] * K, c1); p.idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    const lid = (R, up, c) => { const p = this.part(mat), o = p.pos.length / 3; for (const q of R) this._v(p, q, [0, up, 0], q[0] * K, q[2] * K, c); for (let i = 2; i < R.length; i++) up > 0 ? p.idx.push(o, o + i - 1, o + i) : p.idx.push(o, o + i, o + i - 1); }; if (cap) lid(rings.at(-1), 1, many ? col.at(-1) : col); if (floor) lid(rings[0], -1, many ? col[0] : col); return this;
  }
  get empty() { return this.parts.size === 0; }
  geometry(mat) { const p = this.parts.get(mat), g = new THREE.BufferGeometry(), n = p.pos.length / 3; g.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3)); const N = new Int8Array(n * 4), C = new Uint8Array(n * 4); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { N[i * 4 + k] = Math.round(p.nor[i * 3 + k] * 127); C[i * 4 + k] = Math.max(0, Math.min(255, Math.round(p.col[i * 3 + k] * 255))); } g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2)); const c = new THREE.BufferAttribute(C, 4, true); g.setAttribute('color', c); for (let i = 3; i < C.length; i += 4) C[i] = 255; g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(p.idx, 1) : new THREE.Uint16BufferAttribute(p.idx, 1)); g.computeBoundingSphere(); return g; }
  // everything collected as meshes in a group
  build(group, { cast = true } = {}) { const out = []; for (const mat of this.parts.keys()) { const m = new THREE.Mesh(this.geometry(mat), mat); m.castShadow = cast; m.receiveShadow = true; group.add(m); out.push(m); } this.parts.clear(); return out; }
}
