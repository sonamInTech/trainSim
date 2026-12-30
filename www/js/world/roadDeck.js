// Road bridges and their ramps as they are built in India: ramps between walls of concrete panels, crash barriers, painted black and yellow
// where the bridge begins, beams of concrete on piers with a wide head, and over the tracks girders of steel behind a fence of wire mesh.
// Used by the flyovers of the classic lines (flyover.js) and by every road of the real ones (roads.js).
import { THREE, clamp, lerp } from '../lib/util.js';
import { Kit, civil, CONC, PAINTS, BAND, LACE, mul, lin } from './civil.js';
import { pier } from './railBridge.js';

export const OUT = 0.44, SLAB = 0.42; // outer face of the barrier from the edge of the road, thickness of the road slab
const YEL = lin('#c99b22'), BLK = lin('#252422'), BARRIER = [[0, -0.02], [0.08, 0.24], [0.19, 0.86], [0.37, 0.86], [OUT, -0.32]];
const PTS = new Map(); // outline of the underside for each number of beams
const under = (m, W, D) => { const k = m + '|' + W.toFixed(2) + '|' + D; let q = PTS.get(k); if (!q) { q = [[W, -0.32], [W - 0.1, -SLAB]]; for (let i = m - 1; i >= 0; i--) { const u = lerp(-W + 0.75, W - 0.75, m > 1 ? i / (m - 1) : 0.5); q.push([u + 0.11, -SLAB], [u + 0.11, 0.24 - D], [u + 0.27, 0.12 - D], [u + 0.27, -D], [u - 0.27, -D], [u - 0.27, 0.12 - D], [u - 0.11, 0.24 - D], [u - 0.11, -SLAB]); } q.push([0.1 - W, -SLAB], [-W, -0.32]); if (PTS.size > 60) PTS.clear(); PTS.set(k, q); } return q; };

// One length of road between p and q = { x, y, z, nx, nz across the road, w half width, s along it, gl, gr ground on both sides }.
// deck: on beams (else on walls down to the ground); steel: paint of the girders over the tracks; stripe: painted barriers
export function roadSeg(K, p, q, { deck = false, steel = null, stripe = false, depth = 1.35, col = CONC, sides = [-1, 1] } = {}) {
  const Q = civil(), k = Q.conc.userData.per, at = (o, u, h) => [o.x + o.nx * u, o.y + h, o.z + o.nz * u], L = q.s - p.s, band = (mat, a, b, u0, h0, u1, h1, c, v0, v1, rev) => { const A = at(a, u0(a), h0), B = at(b, u0(b), h0), C = at(b, u1(b), h1), D = at(a, u1(a), h1), t = mat.userData.per || 1, uv = [a.s * t, b.s * t, v0 * t, v1 * t]; rev ? K.quad(mat, B, A, D, C, c, [uv[1], uv[0], uv[2], uv[3]]) : K.quad(mat, A, B, C, D, c, uv); };
  const mix = (t) => { const o = {}; for (const n of ['x', 'y', 'z', 'nx', 'nz', 'w', 's']) o[n] = lerp(p[n], q[n], t); return o; };
  for (const sd of sides) {
    const n = stripe ? Math.max(1, Math.round(L / 1.1)) : 1; for (let j = 0; j < n; j++) { const a = n > 1 ? mix(j / n) : p, b = n > 1 ? mix((j + 1) / n) : q; let v = 0; for (let i = 0; i < 4; i++) { const [u0, h0] = BARRIER[i], [u1, h1] = BARRIER[i + 1], l = Math.hypot(u1 - u0, h1 - h0); band(Q.conc, a, b, (o) => sd * (o.w + u0), h0, (o) => sd * (o.w + u1), h1, stripe && i < 3 ? ((Math.round(a.s / 1.1) & 1) ? YEL : BLK) : mul(col, i === 3 ? 0.98 : 1.08), v, v + l, sd > 0); v += l; } }
    if (!deck) { // the ramp stands between walls of cast panels under a plain band
      const f = sd > 0 ? 'gr' : 'gl', t = k, a = at(p, sd * (p.w + OUT - 0.06), -0.3), b = at(q, sd * (q.w + OUT - 0.06), -0.3), d = [a[0], Math.min(p[f], a[1] - 0.05), a[2]], e = [b[0], Math.min(q[f], b[1] - 0.05), b[2]], uv = (o, y) => [o.s * t, y * t], P = K.part(Q.conc), o = P.pos.length / 3, N = [sd * (p.nx + q.nx) / 2, 0, sd * (p.nz + q.nz) / 2], c = mul(col, 0.94);
      for (const [r, m] of [[d, p], [e, q], [b, q], [a, p]]) K._v(P, r, N, sd * m.s * t, r[1] * t, r === d || r === e ? mul(c, 0.72) : c); void uv; sd > 0 ? P.idx.push(o, o + 1, o + 2, o, o + 2, o + 3) : P.idx.push(o, o + 2, o + 1, o, o + 3, o + 2);
    }
  }
  if (deck && !steel) { const w = (p.w + q.w) / 2 + OUT, m = clamp(Math.round(w * 2 / 2.5), 2, 7), pts = under(m, w, depth); let v = 0; for (let i = 0; i + 1 < pts.length; i++) { const [u0, h0] = pts[i], [u1, h1] = pts[i + 1], l = Math.hypot(u1 - u0, h1 - h0); band(Q.conc, p, q, (o) => u0 * (o.w + OUT) / w, h0, (o) => u1 * (o.w + OUT) / w, h1, mul(col, i === 0 || i === pts.length - 2 ? 0.98 : h0 === h1 ? 0.8 : 0.9), v, v + l, true); v += l; } }
  if (deck && steel) {
    const w = (p.w + q.w) / 2, m = clamp(Math.round(w / 1.4) + 1, 3, 6), y1 = -SLAB, y0 = -depth, c = steel; band(Q.conc, p, q, (o) => o.w + OUT, -0.32, (o) => o.w + OUT - 0.08, -SLAB, col, 0, 0.1, true); band(Q.conc, p, q, (o) => o.w + OUT - 0.08, -SLAB, (o) => -o.w - OUT + 0.08, -SLAB, mul(col, 0.62), 0, 2 * w, true); band(Q.conc, p, q, (o) => -o.w - OUT + 0.08, -SLAB, (o) => -o.w - OUT, -0.32, col, 0, 0.1, true);
    for (let i = 0; i < m; i++) { const u = lerp(-1, 1, i / (m - 1)), U = (o) => u * (o.w - 0.25), A = at(p, U(p), (y0 + y1) / 2), B = at(q, U(q), (y0 + y1) / 2); K.bar(A, B, 0.05, y1 - y0, c, { sides: BAND.plain }); for (const y of [y0 + 0.03, y1 - 0.03]) K.bar(at(p, U(p), y), at(q, U(q), y), 0.4, 0.06, c); if (i === 0 || i === m - 1) { const s = Math.sign(u), n = Math.max(1, Math.round(L / 1.5)); for (let j = 0; j <= n; j++) { const o = mix(j / n), e = U(o) + s * 0.1; K.bar(at(o, e, y0 + 0.06), at(o, e, y1 - 0.06), 0.17, 0.03, mul(c, 0.95), { up: [o.nx, 0, o.nz] }); } } else if (L > 3) for (const t of [0.25, 0.75]) { const o = mix(t), v = lerp(-1, 1, (i - 1) / (m - 1)) * (o.w - 0.25); K.bar(at(o, v, y0 + 0.15), at(o, U(o), y1 - 0.15), 0.08, 0.08, mul(c, 0.8)); } }
    for (const sd of [-1, 1]) { const U = (o) => sd * (o.w + 0.28), n = Math.max(1, Math.round(L / 2.4)), H = 2.05, r = PAINTS.silver; for (let j = 0; j <= n; j++) { const o = mix(j / n); K.bar(at(o, U(o), 0.8), at(o, U(o), 0.86 + H), 0.06, 0.06, r, { up: [1, 0, 0] }); } for (const h of [0.95, 0.86 + H]) K.bar(at(p, U(p), h), at(q, U(q), h), 0.045, 0.045, r); for (let i = 0; i < 3; i++) K.lace(at(p, U(p), 0.95 + i * 0.65), at(q, U(q), 0.95 + i * 0.65), at(q, U(q), 1.6 + i * 0.65), at(p, U(p), 1.6 + i * 0.65), mul(r, 0.8), LACE.cross, 0.65); }
  }
}
const M4 = new THREE.Matrix4();
// a pier under the road at (x, z): y = underside of the beams, g = ground; bands: safety paint at the foot
export function roadPier(K, x, z, y, g, nx, nz, w, { bands = false, col = CONC, t = 1.7 } = {}) {
  K.at(M4.clone().makeBasis(new THREE.Vector3(nz, 0, -nx), new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, 0, nz)).setPosition(x, y, z)); const half = w - 0.1, h = y - g, two = w > 5.6; if (h < 1.4) { K.at(null); return; }
  const lo = two ? -w * 0.34 : 0, hi = -lo; pier(K, { lo: 0, hi: 0, y1: -0.14, y0: -h - 1, wet: -h, make: 'conc', C: col, t, half, twin: true, two: two ? [lo, hi] : null }); const m = clamp(Math.round((w + OUT) * 2 / 2.5), 2, 7), W = w + OUT; for (let i = 0; i < m; i++) { const u = lerp(-W + 0.75, W - 0.75, i / (m - 1)); if (Math.abs(u) < half) K.box(civil().render, -0.3, 0.3, -0.15, 0.01, u - 0.24, u + 0.24, BLK, 'y'); }
  if (bands && h > 4) { const r = clamp(0.55 + (h - 0.14) * 0.022, 0.75, 1.5) * (two ? 1 : 1.35) + h * 0.004 + 0.04; for (const c of two ? [lo, hi] : [0]) for (let k = 0; k < 5; k++) { const R = []; for (let j = 0; j < 14; j++) { const a = j / 14 * Math.PI * 2; R.push([Math.cos(a) * r, c - Math.sin(a) * r]); } const y0 = -h + 0.1 + k * 0.32; K.loft(civil().render, [R.map(([a, b]) => [a, y0, b]), R.map(([a, b]) => [a, y0 + 0.32, b])], k & 1 ? YEL : BLK, { cap: k === 4 }); } }
  K.at(null);
}
// four corners of a face in any order round: turned so that it looks along (nx, ny, nz)
export function facing(K, mat, a, b, c, d, col, nx, ny, nz) { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], k = (u[1] * v[2] - u[2] * v[1]) * nx + (u[2] * v[0] - u[0] * v[2]) * ny + (u[0] * v[1] - u[1] * v[0]) * nz; return k > 0 ? K.quad(mat, a, b, c, d, col) : K.quad(mat, b, a, d, c, col); }
