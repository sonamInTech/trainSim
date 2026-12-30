// The Chenab bridge, the highest railway bridge in the world, after photographs on Wikimedia Commons and published figures: 1,315 m long, an arch of
// 467 m span, the deck 13.5 m wide and 359 m above the river. Two ribs of steel boxes lean together at the crown; steel towers on the arch
// and on the slopes, concrete piers on the Kauri side; everything is painted dark grey-green, the footways beside the track are bare grating.
// Heights count from the rails, x runs along the line from the crown of the arch (br.arch), z across it. Scaled from a view square to the bridge.
import { THREE, lerp, clamp, smooth } from '../lib/util.js';
import { Kit, civil, lin, mul, CONC, OLDCONC, BAND } from './civil.js';

const PAINT = lin('#4b564f'), WEB = lin('#535c54'), DARK = mul(PAINT, 0.62), GRATE = lin('#8b908d'), RAIL = lin('#35503f');
const HALF = 240, RISE = 120, CROWN = -5.95, SEAT = -4.44, LEAN = 0.075, Z0 = 4.9, BAY = 48.5, N = 40, BASE = -124; // upper chord of the arch, underside of the girders, slope of the ribs, distance of the towers, panels, top of the concrete
const TOWERS = [-364, -302, 310, 360], WEST = -412; // steel towers beyond the feet of the arch; the abutment on the Bakkal side
const zAt = (y) => Z0 + LEAN * Math.max(0, CROWN - y), yTop = (x) => CROWN - RISE * (x / HALF) ** 2;
// where concrete lies on the slopes: no tree, no house (RealLand.bare)
export const chenabWorks = (bridges) => { const b = bridges.find((q) => q.type === 'chenab'); return b ? [[b.arch - 372, b.arch - 222], [b.arch + 222, b.arch + 372]] : []; };

export function* chenabGen(path, ground, br) {
  const g = new THREE.Group(), K = new Kit(), Q = civil(), C = br.arch, x0 = br.s - br.len / 2 - C, x1 = br.s + br.len / 2 - C, q0 = {}, land = (x, z) => ground.height(C + x, z) - path.at(C + x, q0).y;
  const low = (xa, xb, w, f = Math.min) => { let h = f === Math.min ? 1e9 : -1e9; for (const x of [xa, (xa + xb) / 2, xb]) for (const z of [-w, -w / 2, 0, w / 2, w]) h = f(h, land(x, z)); return h; };
  const done = (o = {}) => { K.along(path, C); const M = K.build(g, o); K.shade = null; return M; }; K.along(path, C);
  // a solid with a convex side view, [[x, y], ...] anticlockwise as seen from the right hand side of the line
  const solid = (mat, P, za, zb, c) => { for (let i = 0; i < P.length; i++) { const [ax, ay] = P[i], [bx, by] = P[(i + 1) % P.length]; K.quad(mat, [ax, ay, za], [bx, by, za], [bx, by, zb], [ax, ay, zb], c, [0, (zb - za) * mat.userData.per, 0, Math.hypot(bx - ax, by - ay) * mat.userData.per].map((v, k) => (k === 1 ? Math.hypot(bx - ax, by - ay) * mat.userData.per : k === 3 ? (zb - za) * mat.userData.per : 0))); } K.face(mat, P.map(([x, y]) => [x, y, zb, x, y]), c); K.face(mat, [...P].reverse().map(([x, y]) => [x, y, za, -x, y]), c); };
  const bar = (a, b, w, h, c = PAINT, ends = false) => K.bar(a, b, w, h, c, { band: BAND.plain, ends });

  /* ---- the deck: two deep girders, cross frames between them, plate, footways of grating, a trough for the track ---- */
  { const n = Math.round((x1 - x0) / 8.08), X = (i) => x0 + (x1 - x0) * i / n; let from = 0; const S = Q.steel, P = S.userData.per;
    for (let i = 0; i < n; i++) {
      const a = X(i), b = X(i + 1), u = [0, (b - a) * P], t = 1 + 0.05 * Math.sin(i * 7.3), W = mul(WEB, t), w0 = 6.25, w1 = 5.62, yt = -0.62, yb = SEAT + 0.06;
      for (const e of [-1, 1]) { const o = (f) => (e > 0 ? f : [f[1], f[0], f[3], f[2]]), z = (v) => e * v;
        K.quad(S, ...o([[a, yb, z(w1)], [b, yb, z(w1)], [b, yt, z(w0)], [a, yt, z(w0)]]), W, [0, (b - a) * P * 0.12, ...BAND.plain]); // outer face, a hair inwards at the foot
        K.quad(S, ...o([[b, yb, z(w1 - 0.05)], [a, yb, z(w1 - 0.05)], [a, yt, z(w0 - 0.05)], [b, yt, z(w0 - 0.05)]]), DARK, [...u, ...BAND.plain]);
        bar([a, yb, z(w1)], [b, yb, z(w1)], 0.95, 0.09, W); // lower flange
        K.quad(S, ...o([[a, -0.55, z(6.75)], [b, -0.55, z(6.75)], [b, -0.2, z(6.75)], [a, -0.2, z(6.75)]]), mul(PAINT, 0.9), [...u, ...BAND.rivet]); // edge beam
        K.quad(S, ...o([[a, -0.2, z(6.75)], [b, -0.2, z(6.75)], [b, -0.2, z(1.52)], [a, -0.2, z(1.52)]]), mul(GRATE, t), [0, (b - a) * P * 2, BAND.cheq[0], BAND.cheq[1]]); // footway
        K.quad(S, ...o([[b, -0.55, z(1.52)], [a, -0.55, z(1.52)], [a, -0.2, z(1.52)], [b, -0.2, z(1.52)]]), DARK, [...u, ...BAND.plain]);
        bar([a, -0.5, z(0.86)], [b, -0.5, z(0.86)], 0.42, 0.24, DARK); // bearers under the rails
        for (const x of [a + 0.2, (a + b) / 2]) bar([x, -0.56, z(6.7)], [x, -0.95, z(6.18)], 0.1, 0.12); } // brackets of the footway
      K.quad(S, [a, -0.56, 1.6], [b, -0.56, 1.6], [b, -0.56, -1.6], [a, -0.56, -1.6], mul(PAINT, 0.7), [...u, ...BAND.plain]); K.quad(S, [a, -0.64, -6.75], [b, -0.64, -6.75], [b, -0.64, 6.75], [a, -0.64, 6.75], DARK, [...u, ...BAND.plain]);
      bar([a, -1.0, -6.1], [a, -1.0, 6.1], 0.3, 0.6, DARK); bar([a, yb + 0.2, -5.6], [a, yb + 0.2, 5.6], 0.3, 0.3, DARK); for (const e of [-1, 1]) { bar([a, yb + 0.25, e * 5.5], [a, -1.2, 0], 0.24, 0.24, DARK); bar([a, yb + 0.15, e * 5.5], [b, yb + 0.15, e * -5.5], 0.22, 0.2, DARK); }
      if (i - from >= 13 || i === n - 1) { done(); // railings, drawn near by only
        for (let k = from; k <= i; k++) for (const z of [-6.62, 6.62]) { const c = X(k), d = X(k + 1); for (const y of [0.12, 0.5, 0.94]) bar([c, y, z], [d, y, z], 0.05, 0.05, RAIL); for (let j = 0; j < 4; j++) { const x = lerp(c, d, j / 4); bar([x, -0.2, z], [x, 0.94, z], 0.06, 0.06, RAIL); } }
        for (const m of done({ cast: false })) { m.userData.nearAt = m.geometry.boundingSphere.center.clone(); m.userData.nearOnly = m.geometry.boundingSphere.radius + 170; } from = i + 1; yield; }
      else if (i % 5 === 4) yield;
    } }

  /* ---- a steel tower: four legs, crossed bars on every side; foot(x): height of its base ---- */
  const tower = (x, foot, hx = 1.95) => {
    const y1 = SEAT - 1.35, yb = Math.min(foot(x - hx), foot(x + hx)); bar([x, SEAT - 0.82, -6.1], [x, SEAT - 0.82, 6.1], 2.9, 1.0, WEB, true); for (const e of [-1, 1]) K.box(Q.steel, x - 0.6, x + 0.6, SEAT - 0.32, SEAT, e * 5.55 - 0.45, e * 5.55 + 0.45, DARK); // head beam and bearings
    if (y1 - yb < 1.2) return; const legs = [[-hx, -1], [hx, -1], [hx, 1], [-hx, 1]], at = ([dx, e], y) => [x + dx, y, e * zAt(y)];
    const lv = [y1]; for (let y = y1; ;) { const h = clamp(2 * zAt(y) * 0.72, 7.6, 14.5); if (y - h * 1.45 < yb) break; y -= h; lv.push(y); } lv.push(yb); const deep = y1 - yb > 5;
    for (const l of legs) { const f = foot(x + l[0]); bar(at(l, y1 + 0.4), at(l, f - 0.4), 0.92, 0.92); }
    for (let k = 0; k + 1 < lv.length; k++) { const t = lv[k], b = lv[k + 1] + (k + 2 === lv.length ? 0.5 : 0); if (!deep && k === 0) { for (const dx of [-hx, hx]) bar(at([dx, -1], b), at([dx, 1], t), 0.36, 0.36); break; }
      for (const dx of [-hx, hx]) { const f = Math.max(b, foot(x + dx) + 0.5); bar(at([dx, -1], f), at([dx, 1], t), 0.42, 0.42); bar(at([dx, 1], f), at([dx, -1], t), 0.42, 0.42); bar(at([dx, -1], f), at([dx, 1], f), 0.46, 0.5); }
      const m = Math.max(1, Math.round((t - b) / 5)); for (const e of [-1, 1]) for (let j = 0; j < m; j++) { const p = lerp(t, b, j / m), q = lerp(t, b, (j + 1) / m), s = j & 1 ? -1 : 1; bar(at([-hx * s, e], q), at([hx * s, e], p), 0.32, 0.32); bar(at([-hx, e], q), at([hx, e], q), 0.32, 0.32); } }
    if (deep) { const y = SEAT - 1.5; for (const e of [-1, 1]) { K.box(Q.steel, x - 3.1, x + 3.1, y, y + 0.08, e * 6 - 1.2, e * 6 + 1.2, mul(GRATE, 0.7)); for (const X of [-3.05, 3.05]) bar([x + X, y, e * 7.15], [x + X, y + 1.1, e * 7.15], 0.07, 0.07); bar([x - 3.05, y + 1.1, e * 7.15], [x + 3.05, y + 1.1, e * 7.15], 0.06, 0.06); bar([x - 3.05, y + 0.6, e * 7.15], [x + 3.05, y + 0.6, e * 7.15], 0.05, 0.05); } } // platform for the inspection of the bearings
  };

  /* ---- the arch: each rib a truss of two box chords, both ribs tied together above and below ---- */
  { const node = (i, e, up) => { const x = (i / N * 2 - 1) * HALF, y = yTop(x), m = -2 * RISE * x / (HALF * HALF), l = Math.hypot(m, 1), t = up ? 0 : lerp(9.5, 14, Math.abs(x / HALF) ** 1.5), px = x + m / l * t, py = y - t / l; return [px, py, e * zAt(py)]; };
    for (let i = 0; i < N; i++) { const j = i + 1; for (const e of [-1, 1]) { bar(node(i, e, 1), node(j, e, 1), 1.15, 1.45, WEB); bar(node(i, e, 0), node(j, e, 0), 1.1, 1.3); bar(node(i, e, 0), node(i, e, 1), 0.62, 0.62); const d = i < N / 2 ? 1 : 0; bar(node(i, e, d), node(j, e, 1 - d), 0.56, 0.56); }
      for (const up of [0, 1]) { bar(node(i, -1, up), node(i, 1, up), 0.5, 0.5); if (i % 2 === 0) { bar(node(i, -1, up), node(i + 2, 1, up), 0.38, 0.38); bar(node(i, 1, up), node(i + 2, -1, up), 0.38, 0.38); } }
      if (i % 4 === 2) { bar(node(i, -1, 0), node(i, 1, 1), 0.36, 0.36); bar(node(i, 1, 0), node(i, -1, 1), 0.36, 0.36); }
      if (i % 10 === 9) { if (j === N) for (const e of [-1, 1]) bar(node(N, e, 0), node(N, e, 1), 0.62, 0.62); done(); yield; } }
    for (let k = -4; k <= 4; k++) { const x = k * BAY; if (!k) { for (const e of [-1, 1]) K.box(Q.steel, -0.8, 0.8, CROWN + 0.7, SEAT - 0.3, e * 5 - 0.6, e * 5 + 0.6, WEB); bar([0, SEAT - 0.18, -6], [0, SEAT - 0.18, 6], 1.6, 0.36, WEB, true); continue; } tower(x, (q) => yTop(q) + 0.7); done(); yield; } }

  /* ---- concrete: feet of the arch, benches cut into the rock behind them, bases of the towers ---- */
  const grey = mul(CONC, 0.98), old = mul(OLDCONC, 0.92), M = Q.conc;
  for (const e of [-1, 1]) { const f = (P) => { const q = P.map(([x, y]) => [x * e, y]); return e > 0 ? q : q.reverse(); }, at = HALF + 6, w = zAt(BASE), b = Math.min(low(e * 216, e * 264, 26) - 9, -150);
    K.shade = (x, y) => lerp(0.72, 1, smooth(-165, -128, y)); for (const z of [-w, w]) solid(M, f([[227, b], [263, b], [263, BASE], [HALF + 0.6, BASE], [227, -137.6]]), z - 4.2, z + 4.2, grey); // one block for each rib, its face square to the thrust
    solid(M, f([[232, b - 2], [268, b - 2], [268, -131], [244, -131], [232, -143]]), -w - 8.5, w + 8.5, old); solid(M, f([[222, b - 2], [240, b - 2], [240, -148], [222, -158]]), -w - 9.5, w + 9.5, mul(old, 0.94)); done(); yield;
    tower(e * at, () => BASE); done(); yield;
    // benches: each stands clear of the land from its front edge to the next one
    let x = 262, i = 0; K.shade = null; while (x < 372 && i < 20) { const wide = lerp(21, 13, i / 13) + 1.4 * Math.sin(i * 2.4), top = low(e * x, e * x, wide, Math.max) + 6.2; if (top > -24) break; let n = x + 2; while (n < 380 && low(e * n, e * n, wide * 0.94, Math.max) < top) n += 1;
      const y0 = low(e * (x - 2), e * (n + 1), wide + 6) - 5, h = top - y0, t = mul(grey, 0.8 + 0.1 * ((i * 37 % 10) / 10)), R = (y, o, c = 0) => { const k = (top - y) * 0.09, w = wide + (top - y) * 0.3 + o, p = e * (x - k - o), q = e * (n + 1), a = Math.min(p, q), b = Math.max(p, q); return [[a, y, w], [b, y, w], [b, y, -w], [a, y, -w]]; };
      K.loft(M, [R(y0, 0), R(top - 0.5, 0), R(top - 0.5, 0.12), R(top, 0.12)], [mul(t, h > 14 ? 0.72 : 0.86), t, mul(t, 1.14), mul(t, 1.14)]); x = n; i++; } // sprayed concrete, leaning into the slope
    done(); yield; }
  for (const x of TOWERS) { const y = low(x - 4, x + 4, 11, Math.max) + 9; if (y > -14) continue; const b = low(x - 4, x + 4, 11) - 6, z = zAt(y), top = y; for (const e of [-1, 1]) K.box(M, x - 3.6, x + 3.6, b, top, e * z - 2.4, e * z + 2.4, grey, 'y'); K.box(M, x - 4.2, x + 4.2, b, top - 1.6, -z - 3.4, z + 3.4, old, 'y'); done(); tower(x, () => top); done(); yield; }

  /* ---- the Kauri side: slender concrete piers with a flared head and a small door at the foot ---- */
  for (let x = 410; x < x1 - 14; x += 50) { const h = low(x - 1.6, x + 1.6, 4) - 4, head = SEAT - 0.35; if (h > head - 3.5) continue; const box = (a, w) => [[x - a, 0, w], [x + a, 0, w], [x + a, 0, -w], [x - a, 0, -w]], R = (y, a, w) => box(a, w).map(([X, , Z]) => [X, y, Z]), hi = Math.min(3.6, (head - h) * 0.4);
    K.shade = (X, y) => lerp(0.7, 1, smooth(h + 3, h + 9, y)); K.loft(M, [R(h, 1.75, 3.7), R(head - hi, 1.75, 3.7), R(head - 1.1, 1.95, 6.7), R(head, 1.95, 6.7)], grey); K.shade = null; for (const e of [-1, 1]) K.box(Q.steel, x - 0.6, x + 0.6, head - 0.02, SEAT, e * 5.55 - 0.45, e * 5.55 + 0.45, DARK);
    const g0 = low(x - 1.8, x + 1.8, 2, Math.max); if (head - g0 > 12) K.box(M, x - 1.78, x + 1.78, g0 + 1.4, g0 + 3.4, -0.55, 0.55, mul(old, 0.1), 'yY'); }
  done(); yield;
  // both ends: a breast wall under the girders, side walls into the slope
  for (const [x, e] of [[x0, -1], [x1, 1]]) { const b = low(x - 3, x + 3, 9) - 5, a = Math.min(x, x + e * 2.4), c = Math.max(x, x + e * 2.4), i = Math.min(x - e * 1.6, x), j = Math.max(x - e * 1.6, x); K.box(M, a, c, b, -0.66, -7.2, 7.2, grey, 'y'); K.box(M, i, j, b, SEAT - 0.3, -7.2, 7.2, grey, 'y'); for (const z of [-1, 1]) { K.box(Q.steel, x - e * 0.8 - 0.5, x - e * 0.8 + 0.5, SEAT - 0.3, SEAT, z * 5.55 - 0.45, z * 5.55 + 0.45, DARK); K.box(M, Math.min(x, x + e * 9), Math.max(x, x + e * 9), b, -0.2, z * 7 - 0.3, z * 7 + 0.3, old, 'y'); } }
  done(); return g;
}
